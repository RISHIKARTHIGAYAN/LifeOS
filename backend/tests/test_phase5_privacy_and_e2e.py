import io
import json
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import jwt
import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.dates import today_in_tz
from app.core.email import EmailUnavailableError
from app.core.llm import ExtractionResult, parse_and_validate_llm_json
from app.core.ocr import OCRUnavailableError
from app.core.push import PushUnavailableError
from app.core.storage import LocalDevStorageClient
from app.models.audit_log import AuditLog
from app.models.bill import Bill
from app.models.document import Document
from app.models.notification import Notification
from app.models.task import Task
from app.models.user import User
from app.workers.document_pipeline import run_extraction_batch
from app.workers.notification_pipeline import (
    run_notification_dispatch_batch,
    schedule_due_notifications,
)
from tests.conftest import (
    TEST_DATABASE_URL,
    TEST_JWT_SECRET,
    make_hs256_token,
)


def _make_sample_pdf() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (200, 60), color="white").save(buf, format="PDF")
    return buf.getvalue()


SAMPLE_PDF = _make_sample_pdf()


class _TestOCR:
    async def extract_text(self, image_bytes: bytes) -> str:
        del image_bytes
        return "BESCOM Electricity Bill Amount 1420.50 Due 2026-12-28"


class _TestLLM:
    async def extract_document_fields(
        self, *, text: str, user_currency: str, user_locale: str
    ) -> ExtractionResult:
        del text, user_currency, user_locale
        return parse_and_validate_llm_json(
            raw_json_text=json.dumps(
                {
                    "extracted": {
                        "document_type": "bill",
                        "title": "BESCOM Dec Bill",
                        "vendor_name": "BESCOM",
                        "amount": "1420.50",
                        "currency_code": "INR",
                        "due_date": "2026-12-28",
                        "billing_cycle": "monthly",
                        "suggested_category": "utilities",
                    },
                    "confidence_scores": {"title": 0.95, "amount": 0.85},
                }
            ),
            provider="test_llm",
            model_name="test-v1",
        )


class _UnavailableEmail:
    async def send_email(self, **_kwargs) -> str:
        raise EmailUnavailableError("No email credentials")


class _UnavailablePush:
    async def send_push(self, **_kwargs) -> None:
        raise PushUnavailableError("No VAPID credentials")


class _UnavailableOCR:
    async def extract_text(self, image_bytes: bytes) -> str:
        del image_bytes
        raise OCRUnavailableError("No OCR")


@pytest.fixture(autouse=True)
def isolated_local_dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    storage_dir = tmp_path / "vault"
    export_dir = tmp_path / "exports"
    storage_dir.mkdir(parents=True, exist_ok=True)
    export_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("LOCAL_EXPORT_DIR", str(export_dir))
    monkeypatch.setenv("LOCAL_SIGNED_URL_SECRET", "test-signed-url-secret-32-bytes-long")
    from app.core.config import get_settings

    get_settings.cache_clear()
    return tmp_path


@pytest.mark.asyncio
async def test_e2e_scenarios_a_through_e(
    client: AsyncClient, db_session: AsyncSession, isolated_local_dirs: Path
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    headers_a = {
        "Authorization": f"Bearer {make_hs256_token(user_id=user_a, email='e2e_a@example.com')}"
    }
    headers_b = {
        "Authorization": f"Bearer {make_hs256_token(user_id=user_b, email='e2e_b@example.com')}"
    }

    today_ist = today_in_tz("Asia/Kolkata")
    due_soon = (today_ist + timedelta(days=2)).isoformat()

    # --- Scenario A: New user workflow ---
    dash = await client.get("/api/v1/dashboard/summary", headers=headers_a)
    assert dash.status_code == 200

    await client.post(
        "/api/v1/tasks",
        headers=headers_a,
        json={"title": "E2E Task", "due_date": due_soon, "priority": "high"},
    )
    await client.post(
        "/api/v1/reminders",
        headers=headers_a,
        json={"title": "E2E Reminder", "remind_date": due_soon, "remind_time": "10:00:00"},
    )
    await client.post(
        "/api/v1/bills",
        headers=headers_a,
        json={"title": "E2E Broadband", "amount": "999.00", "due_date": due_soon},
    )
    await client.post(
        "/api/v1/events",
        headers=headers_a,
        json={
            "title": "E2E Doctor Visit",
            "event_type": "health",
            "starts_at": f"{due_soon}T11:00:00+05:30",
        },
    )
    end_str = (today_ist + timedelta(days=5)).isoformat()
    feed = await client.get(
        f"/api/v1/calendar/feed?start={today_ist.isoformat()}&end={end_str}",
        headers=headers_a,
    )
    assert feed.status_code == 200
    assert {"task", "reminder", "bill", "event"}.issubset(
        {i["item_type"] for i in feed.json()["items"]}
    )

    # --- Scenario B: Document workflow ---
    up = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("bescom.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "BESCOM Bill", "document_type": "bill", "auto_extract": "true"},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    storage = LocalDevStorageClient(
        Settings(
            environment="test",
            database_url=TEST_DATABASE_URL,
            jwt_secret_key=TEST_JWT_SECRET,
            local_storage_dir=str(isolated_local_dirs / "vault"),
            local_export_dir=str(isolated_local_dirs / "exports"),
            local_signed_url_secret="test-signed-url-secret-32-bytes-long",
        )
    )
    await run_extraction_batch(
        session=db_session,
        storage=storage,
        ocr_provider=_TestOCR(),
        llm_provider=_TestLLM(),
    )
    ext = (await client.get(f"/api/v1/documents/{doc_id}/extraction", headers=headers_a)).json()
    assert ext["status"] == "pending_review"

    await client.patch(
        f"/api/v1/extractions/{ext['id']}",
        headers=headers_a,
        json={"extracted_json": {**ext["extracted_json"], "amount": "1499.00"}},
    )
    conf = await client.post(
        f"/api/v1/extractions/{ext['id']}/confirm",
        headers=headers_a,
        json={
            "create_bill": {
                "title": "BESCOM Dec Bill",
                "amount": "1499.00",
                "billing_cycle": "monthly",
                "due_date": due_soon,
            }
        },
    )
    assert conf.status_code == 200
    assert conf.json()["created_bill_id"] is not None

    # --- Scenario C & E: Notification workflow & Restart/Recovery ---
    now = datetime.now(UTC)
    created_notifs = await schedule_due_notifications(session=db_session, now_utc=now)
    assert created_notifs >= 2
    # Restart simulation: second run creates 0 duplicates
    assert await schedule_due_notifications(session=db_session, now_utc=now) == 0

    await run_notification_dispatch_batch(
        session=db_session,
        email_provider=_UnavailableEmail(),
        push_provider=_UnavailablePush(),
    )
    notifs = (await client.get("/api/v1/notifications", headers=headers_a)).json()["items"]
    assert len(notifs) >= 2
    mark = await client.patch(
        f"/api/v1/notifications/{notifs[0]['id']}/read", headers=headers_a
    )
    assert mark.json()["status"] == "read"

    # --- Scenario D: Privacy workflow (Export + Cross-user isolation + Account Deletion) ---
    # Create User B data that MUST survive User A deletion
    await client.post(
        "/api/v1/tasks",
        headers=headers_b,
        json={"title": "User B Intact Task"},
    )
    await client.post(
        "/api/v1/push-subscriptions",
        headers=headers_a,
        json={
            "endpoint": "https://push.example.com/sub/a1",
            "keys": {"p256dh": "BTestP256dhSecretKey12345", "auth": "SecretAuth123"},
        },
    )

    exp_resp = await client.post(
        "/api/v1/settings/export",
        headers=headers_a,
        json={"format": "zip"},
    )
    assert exp_resp.status_code == 200
    exp_meta = exp_resp.json()
    assert exp_meta["record_counts"]["bills"] == 2
    assert exp_meta["record_counts"]["documents"] == 1

    # User B cannot download User A's export
    assert (
        await client.get(exp_meta["download_url"], headers=headers_b)
    ).status_code == 403

    # User A downloads & verifies ZIP contents
    zip_resp = await client.get(exp_meta["download_url"], headers=headers_a)
    assert zip_resp.status_code == 200
    with zipfile.ZipFile(io.BytesIO(zip_resp.content)) as zf:
        names = set(zf.namelist())
        assert "manifest.json" in names
        assert "data.json" in names
        assert any(n.startswith("documents/") for n in names)
        exported_json = json.loads(zf.read("data.json").decode("utf-8"))
        # Push secrets must never be exported
        assert "p256dh_key" not in exported_json["push_subscriptions"][0]
        assert "auth_key" not in exported_json["push_subscriptions"][0]

    # Wrong confirmation rejected
    bad_del = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers_a,
        json={"confirmation": "delete"},
    )
    assert bad_del.status_code == 422

    # Permanent account deletion
    del_resp = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers_a,
        json={"confirmation": "DELETE MY ACCOUNT"},
    )
    assert del_resp.status_code == 204

    # Verify User A records & local files are removed
    assert (
        await db_session.execute(select(User).where(User.id == user_a))
    ).scalar_one_or_none() is None
    assert (
        await db_session.execute(select(Bill).where(Bill.user_id == user_a))
    ).scalars().all() == []
    assert (
        await db_session.execute(select(Document).where(Document.user_id == user_a))
    ).scalars().all() == []
    assert (
        await db_session.execute(select(Notification).where(Notification.user_id == user_a))
    ).scalars().all() == []
    assert not (isolated_local_dirs / "vault" / str(user_a)).exists()
    assert not (isolated_local_dirs / "exports" / str(user_a)).exists()

    # Audit log anonymized
    anon_logs = (
        await db_session.execute(
            select(AuditLog).where(AuditLog.action == "account.deleted")
        )
    ).scalars().all()
    assert len(anon_logs) == 1
    assert anon_logs[0].user_id is None

    # User B data remains intact
    b_tasks = (
        await db_session.execute(select(Task).where(Task.user_id == user_b))
    ).scalars().all()
    assert len(b_tasks) == 1
    assert b_tasks[0].title == "User B Intact Task"


@pytest.mark.asyncio
async def test_account_deletion_rejects_stale_auth_and_aborts_on_storage_error(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    now = datetime.now(UTC)
    stale_token = jwt.encode(
        {
            "sub": str(user_id),
            "email": "stale@example.com",
            "type": "access",
            "auth_method": "test_jit",
            "aud": "lifeos-web",
            "iss": "lifeos-api",
            "jti": str(uuid4()),
            "iat": int((now - timedelta(hours=2)).timestamp()),
            "exp": int((now + timedelta(minutes=30)).timestamp()),
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )
    fresh_token = make_hs256_token(user_id=user_id, email="stale@example.com")

    # Provision user first
    await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {fresh_token}"})

    # Stale JWT rejected with 403 REAUTHENTICATION_REQUIRED
    stale_resp = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers={"Authorization": f"Bearer {stale_token}"},
        json={"confirmation": "DELETE MY ACCOUNT"},
    )
    assert stale_resp.status_code == 403
    assert stale_resp.json()["error"]["code"] == "REAUTHENTICATION_REQUIRED"

    # Storage failure aborts deletion so partial deletion is never reported
    with patch(
        "app.core.storage.LocalDevStorageClient.delete_user_prefix",
        side_effect=RuntimeError("Storage unreachable"),
    ), pytest.raises(RuntimeError, match="Storage unreachable"):
        await client.request(
            "DELETE",
            "/api/v1/settings/account",
            headers={"Authorization": f"Bearer {fresh_token}"},
            json={"confirmation": "DELETE MY ACCOUNT"},
        )

    assert (
        await db_session.execute(select(User).where(User.id == user_id))
    ).scalar_one_or_none() is not None
