import hashlib
import hmac
import json
import shutil
import time
import zipfile
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.dates import utc_now
from app.core.exceptions import AppError
from app.core.security import AuthenticatedClaims, PasswordHashingService
from app.core.storage import StorageClient
from app.models.audit_log import AuditLog
from app.models.bill import Bill
from app.models.bill_payment import BillPayment
from app.models.document import Document
from app.models.document_extraction import DocumentExtraction
from app.models.event import Event
from app.models.notification import Notification
from app.models.push_subscription import PushSubscription
from app.models.reminder import Reminder
from app.models.task import Task
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.schemas.auth import UserPreferencesRead
from app.schemas.settings import (
    DataExportResponse,
    SettingsPreferencesUpdate,
)


def _row_to_dict(obj: Any, *, exclude: set[str] | None = None) -> dict[str, Any]:
    skip = exclude or set()
    data: dict[str, Any] = {}
    for col in obj.__table__.columns:
        if col.name in skip:
            continue
        val = getattr(obj, col.name)
        if isinstance(val, UUID):
            data[col.name] = str(val)
        elif hasattr(val, "isoformat"):
            data[col.name] = val.isoformat()
        elif val is not None and not isinstance(val, (str, int, float, bool, dict, list)):
            data[col.name] = str(val)
        else:
            data[col.name] = val
    return data


class SettingsService:
    def __init__(
        self,
        session: AsyncSession,
        storage: StorageClient,
        settings: Settings,
    ) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings
        self._audit = AuditRepository(session)
        self._hasher = PasswordHashingService()
        self._export_root = Path(settings.local_export_dir).resolve()
        self._export_secret = settings.local_signed_url_secret.strip()

    def _require_export_secret(self) -> str:
        if len(self._export_secret) < 32:
            raise AppError(
                code="STORAGE_NOT_CONFIGURED",
                message="LOCAL_SIGNED_URL_SECRET must be configured with at least 32 characters",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return self._export_secret

    def _sign_export_token(
        self, user_id: UUID, export_id: UUID, ext: str, expires_ts: int
    ) -> str:
        secret = self._require_export_secret()
        msg = f"export:{user_id}:{export_id}:{ext}:{expires_ts}".encode()
        return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()

    def _verify_export_token(
        self, user_id: UUID, export_id: UUID, ext: str, expires_ts: int, sig: str
    ) -> bool:
        if expires_ts < int(time.time()):
            return False
        expected = self._sign_export_token(user_id, export_id, ext, expires_ts)
        return hmac.compare_digest(expected, sig)

    def cleanup_expired_exports(self) -> int:
        """Delete temporary export files older than export_ttl_seconds."""
        if not self._export_root.exists():
            return 0
        cutoff = time.time() - self._settings.export_ttl_seconds
        removed = 0
        for file_path in self._export_root.rglob("*"):
            if file_path.is_file() and file_path.stat().st_mtime < cutoff:
                file_path.unlink(missing_ok=True)
                removed += 1
        return removed

    async def get_preferences(self, user: User) -> UserPreferencesRead:
        return UserPreferencesRead.model_validate(user.preferences)

    async def update_preferences(
        self, user: User, payload: SettingsPreferencesUpdate
    ) -> UserPreferencesRead:
        prefs = user.preferences
        fields_set = payload.model_fields_set

        if "currency_code" in fields_set and payload.currency_code is not None:
            prefs.currency_code = payload.currency_code
        if "locale" in fields_set and payload.locale is not None:
            prefs.locale = payload.locale
        if "date_format" in fields_set and payload.date_format is not None:
            prefs.date_format = payload.date_format
        if (
            "ai_auto_extract_enabled" in fields_set
            and payload.ai_auto_extract_enabled is not None
        ):
            prefs.ai_auto_extract_enabled = payload.ai_auto_extract_enabled
        if "timezone" in fields_set and payload.timezone is not None:
            prefs.timezone = payload.timezone
        if (
            "in_app_notifications_enabled" in fields_set
            and payload.in_app_notifications_enabled is not None
        ):
            prefs.in_app_notifications_enabled = payload.in_app_notifications_enabled
        if (
            "email_notifications_enabled" in fields_set
            and payload.email_notifications_enabled is not None
        ):
            prefs.email_notifications_enabled = payload.email_notifications_enabled
        if (
            "push_notifications_enabled" in fields_set
            and payload.push_notifications_enabled is not None
        ):
            prefs.push_notifications_enabled = payload.push_notifications_enabled
        if "reminder_lead_days" in fields_set and payload.reminder_lead_days is not None:
            prefs.reminder_lead_days = payload.reminder_lead_days
        if "bill_lead_days" in fields_set and payload.bill_lead_days is not None:
            prefs.bill_lead_days = payload.bill_lead_days
        if "event_lead_minutes" in fields_set and payload.event_lead_minutes is not None:
            prefs.event_lead_minutes = payload.event_lead_minutes
        if "task_lead_hours" in fields_set and payload.task_lead_hours is not None:
            prefs.task_lead_hours = payload.task_lead_hours
        if "quiet_hours_start" in fields_set:
            prefs.quiet_hours_start = payload.quiet_hours_start
        if "quiet_hours_end" in fields_set:
            prefs.quiet_hours_end = payload.quiet_hours_end
        if "quiet_hours_enabled" in fields_set and payload.quiet_hours_enabled is not None:
            if payload.quiet_hours_enabled and (
                not prefs.quiet_hours_start or not prefs.quiet_hours_end
            ):
                raise AppError(
                    code="VALIDATION_ERROR",
                    message="quiet_hours_start and quiet_hours_end are required",
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            prefs.quiet_hours_enabled = payload.quiet_hours_enabled

        await self._session.commit()
        await self._session.refresh(prefs)
        return UserPreferencesRead.model_validate(prefs)

    async def create_export(
        self, user: User, *, export_format: str = "zip"
    ) -> DataExportResponse:
        self.cleanup_expired_exports()

        tasks = (
            await self._session.execute(select(Task).where(Task.user_id == user.id))
        ).scalars().all()
        reminders = (
            await self._session.execute(
                select(Reminder).where(Reminder.user_id == user.id)
            )
        ).scalars().all()
        bills = (
            await self._session.execute(select(Bill).where(Bill.user_id == user.id))
        ).scalars().all()
        payments = (
            await self._session.execute(
                select(BillPayment).where(BillPayment.user_id == user.id)
            )
        ).scalars().all()
        documents = (
            await self._session.execute(
                select(Document).where(Document.user_id == user.id)
            )
        ).scalars().all()
        extractions = (
            await self._session.execute(
                select(DocumentExtraction).where(DocumentExtraction.user_id == user.id)
            )
        ).scalars().all()
        events = (
            await self._session.execute(select(Event).where(Event.user_id == user.id))
        ).scalars().all()
        notifications = (
            await self._session.execute(
                select(Notification).where(Notification.user_id == user.id)
            )
        ).scalars().all()
        push_subs = (
            await self._session.execute(
                select(PushSubscription).where(PushSubscription.user_id == user.id)
            )
        ).scalars().all()
        audit_logs = (
            await self._session.execute(
                select(AuditLog).where(AuditLog.user_id == user.id)
            )
        ).scalars().all()

        record_counts = {
            "tasks": len(tasks),
            "reminders": len(reminders),
            "bills": len(bills),
            "bill_payments": len(payments),
            "documents": len(documents),
            "document_extractions": len(extractions),
            "events": len(events),
            "notifications": len(notifications),
            "push_subscriptions": len(push_subs),
            "audit_logs": len(audit_logs),
        }

        manifest = {
            "exported_at": utc_now().isoformat(),
            "user_id": str(user.id),
            "format": export_format,
            "record_counts": record_counts,
        }

        export_data = {
            "profile": _row_to_dict(user),
            "preferences": _row_to_dict(user.preferences),
            "tasks": [_row_to_dict(t) for t in tasks],
            "reminders": [_row_to_dict(r) for r in reminders],
            "bills": [_row_to_dict(b) for b in bills],
            "bill_payments": [_row_to_dict(p) for p in payments],
            "documents": [_row_to_dict(d, exclude={"storage_key"}) for d in documents],
            "document_extractions": [_row_to_dict(e) for e in extractions],
            "events": [_row_to_dict(ev) for ev in events],
            "notifications": [_row_to_dict(n) for n in notifications],
            # Never export push subscription cryptographic secrets
            "push_subscriptions": [
                _row_to_dict(s, exclude={"p256dh_key", "auth_key"}) for s in push_subs
            ],
            "audit_logs": [_row_to_dict(a) for a in audit_logs],
        }

        export_id = uuid4()
        user_export_dir = (self._export_root / str(user.id)).resolve()
        if not user_export_dir.is_relative_to(self._export_root):
            raise AppError(
                code="INVALID_EXPORT_PATH",
                message="Invalid export path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        user_export_dir.mkdir(parents=True, exist_ok=True)

        if export_format == "zip":
            target_file = user_export_dir / f"{export_id}.zip"
            with zipfile.ZipFile(target_file, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr("manifest.json", json.dumps(manifest, indent=2))
                zf.writestr("data.json", json.dumps(export_data, indent=2))
                for doc in documents:
                    if doc.deleted_at is not None:
                        continue
                    try:
                        raw_bytes = await self._storage.download_bytes(doc.storage_key)
                        zf.writestr(
                            f"documents/{doc.id}_{doc.original_filename}",
                            raw_bytes,
                        )
                    except AppError:
                        continue
        else:
            target_file = user_export_dir / f"{export_id}.json"
            target_file.write_text(
                json.dumps({"manifest": manifest, "data": export_data}, indent=2),
                encoding="utf-8",
            )

        await self._audit.record(
            user_id=user.id,
            action="settings.exported",
            resource_type="user",
            resource_id=user.id,
            metadata={"export_id": str(export_id), "format": export_format},
        )
        await self._session.commit()

        ttl = self._settings.export_ttl_seconds
        expires_ts = int(time.time()) + ttl
        sig = self._sign_export_token(user.id, export_id, export_format, expires_ts)
        download_url = (
            f"{self._settings.api_v1_prefix}/settings/exports/{export_id}"
            f"?format={export_format}&expires={expires_ts}&sig={sig}"
        )
        return DataExportResponse(
            export_id=export_id,
            format="zip" if export_format == "zip" else "json",
            download_url=download_url,
            expires_in=ttl,
            record_counts=record_counts,
        )

    def read_signed_export(
        self,
        user: User,
        *,
        export_id: UUID,
        export_format: str,
        expires: int,
        sig: str,
    ) -> tuple[bytes, str, str]:
        if not self._verify_export_token(user.id, export_id, export_format, expires, sig):
            raise AppError(
                code="FORBIDDEN",
                message="Invalid or expired export download token",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        ext = "zip" if export_format == "zip" else "json"
        candidate = (self._export_root / str(user.id) / f"{export_id}.{ext}").resolve()
        if not candidate.is_relative_to(self._export_root) or not candidate.exists():
            raise AppError(
                code="NOT_FOUND",
                message="Export archive not found or expired",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        media_type = "application/zip" if ext == "zip" else "application/json"
        filename = f"lifeos-export-{export_id}.{ext}"
        return candidate.read_bytes(), media_type, filename

    async def delete_account(
        self,
        user: User,
        claims: AuthenticatedClaims,
        *,
        current_password: str | None = None,
    ) -> None:
        # 1. Require current password for password-authenticated accounts
        #    (extensible for future OAuth methods where auth_provider != "password")
        if (
            user.auth_provider == "password"
            and user.password_hash is not None
            and (
                not current_password
                or not self._hasher.verify_password(current_password, user.password_hash)
            )
        ):
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Current password is required to delete your account",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        # 2. Enforce recent authentication when iat/auth_time claim is present
        if claims.issued_at is not None:
            age = int(time.time()) - claims.issued_at
            if age > self._settings.account_delete_max_auth_age_seconds:
                raise AppError(
                    code="REAUTHENTICATION_REQUIRED",
                    message="Please sign in again before permanently deleting your account",
                    status_code=status.HTTP_403_FORBIDDEN,
                )

        # 3. Purge user documents in storage FIRST so storage failure prevents partial deletion
        await self._storage.delete_user_prefix(user.id)

        # 4. Remove any temporary export files for this user
        user_export_dir = (self._export_root / str(user.id)).resolve()
        if user_export_dir.is_relative_to(self._export_root) and user_export_dir.exists():
            shutil.rmtree(user_export_dir)

        # 5. Anonymize existing audit logs for this user and record an anonymized deletion event
        await self._session.execute(
            update(AuditLog)
            .where(AuditLog.user_id == user.id)
            .values(
                user_id=None,
                ip_address=None,
                user_agent=None,
                metadata_={"anonymized": True},
            )
        )
        await self._audit.record(
            user_id=None,
            action="account.deleted",
            resource_type="user",
            resource_id=None,
            metadata={"anonymized": True},
        )

        # 6. Hard-delete user row (cascades to preferences, tokens, tasks, reminders, bills,
        #    payments, documents, extractions, events, notifications, push_subscriptions, jobs)
        await self._session.delete(user)
        await self._session.commit()
