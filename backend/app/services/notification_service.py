from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.dates import utc_now
from app.core.exceptions import AppError
from app.models.user import User
from app.repositories.notification_repository import NotificationRepository
from app.schemas.notification import (
    NotificationPreferencesRead,
    NotificationPreferencesUpdate,
    NotificationRead,
    PushSubscriptionCreate,
    PushSubscriptionRead,
    VapidPublicKeyResponse,
)


class NotificationService:
    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
        self._settings = settings
        self._repo = NotificationRepository(session)

    async def list_notifications(
        self,
        user: User,
        *,
        status_filter: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[NotificationRead], int]:
        items, total = await self._repo.list_notifications(
            user.id,
            status=status_filter,
            limit=limit,
            offset=offset,
        )
        return [NotificationRead.model_validate(n) for n in items], total

    async def unread_count(self, user: User) -> int:
        return await self._repo.unread_count(user.id)

    async def mark_read(self, user: User, notification_id: UUID) -> NotificationRead:
        notif = await self._repo.get_by_id(user.id, notification_id)
        if notif is None:
            raise AppError(
                code="NOT_FOUND",
                message="Notification not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if notif.status == "unread":
            notif.status = "read"
            notif.read_at = utc_now()
            await self._session.commit()
            await self._session.refresh(notif)
        return NotificationRead.model_validate(notif)

    async def mark_all_read(self, user: User) -> int:
        updated = await self._repo.mark_all_read(user.id)
        await self._session.commit()
        return updated

    async def dismiss(self, user: User, notification_id: UUID) -> None:
        notif = await self._repo.get_by_id(user.id, notification_id)
        if notif is None:
            raise AppError(
                code="NOT_FOUND",
                message="Notification not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        notif.status = "dismissed"
        await self._session.commit()

    async def get_preferences(self, user: User) -> NotificationPreferencesRead:
        return NotificationPreferencesRead.model_validate(user.preferences)

    async def update_preferences(
        self, user: User, payload: NotificationPreferencesUpdate
    ) -> NotificationPreferencesRead:
        prefs = user.preferences
        fields_set = payload.model_fields_set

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
                    message=(
                        "quiet_hours_start and quiet_hours_end are required "
                        "when enabling quiet hours"
                    ),
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                )
            prefs.quiet_hours_enabled = payload.quiet_hours_enabled

        await self._session.commit()
        await self._session.refresh(prefs)
        return NotificationPreferencesRead.model_validate(prefs)

    def get_vapid_public_key(self) -> VapidPublicKeyResponse:
        configured = bool(
            self._settings.vapid_public_key and self._settings.vapid_private_key
        )
        return VapidPublicKeyResponse(
            configured=configured,
            public_key=self._settings.vapid_public_key if configured else None,
        )

    async def register_push_subscription(
        self, user: User, payload: PushSubscriptionCreate
    ) -> PushSubscriptionRead:
        sub = await self._repo.upsert_push_subscription(
            user_id=user.id,
            endpoint=str(payload.endpoint),
            p256dh_key=payload.keys.p256dh,
            auth_key=payload.keys.auth,
            user_agent=payload.user_agent,
        )
        await self._session.commit()
        await self._session.refresh(sub)
        return PushSubscriptionRead.model_validate(sub)

    async def list_push_subscriptions(self, user: User) -> list[PushSubscriptionRead]:
        subs = await self._repo.list_push_subscriptions(user.id)
        return [PushSubscriptionRead.model_validate(s) for s in subs]

    async def delete_push_subscription(self, user: User, subscription_id: UUID) -> None:
        sub = await self._repo.get_push_subscription(user.id, subscription_id)
        if sub is None:
            raise AppError(
                code="NOT_FOUND",
                message="Push subscription not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        await self._repo.delete_push_subscription(sub)
        await self._session.commit()
