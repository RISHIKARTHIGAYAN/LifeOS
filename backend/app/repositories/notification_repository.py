from uuid import UUID

from sqlalchemy import desc, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import utc_now
from app.models.notification import Notification
from app.models.push_subscription import PushSubscription


class NotificationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID, notification_id: UUID) -> Notification | None:
        stmt = select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_unscoped(self, notification_id: UUID) -> Notification | None:
        stmt = select(Notification).where(Notification.id == notification_id)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_notifications(
        self,
        user_id: UUID,
        *,
        status: str | None = None,
        include_dismissed: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Notification], int]:
        filters = [Notification.user_id == user_id]
        if status:
            filters.append(Notification.status == status)
        elif not include_dismissed:
            filters.append(Notification.status != "dismissed")

        count_stmt = select(func.count(Notification.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        stmt = (
            select(Notification)
            .where(*filters)
            .order_by(desc(Notification.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def unread_count(self, user_id: UUID) -> int:
        stmt = select(func.count(Notification.id)).where(
            Notification.user_id == user_id,
            Notification.status == "unread",
        )
        return int((await self._session.execute(stmt)).scalar_one())

    async def mark_all_read(self, user_id: UUID) -> int:
        stmt = (
            update(Notification)
            .where(
                Notification.user_id == user_id,
                Notification.status == "unread",
            )
            .values(status="read", read_at=utc_now())
        )
        result = await self._session.execute(stmt)
        return int(result.rowcount or 0)

    async def create_idempotent(
        self,
        *,
        user_id: UUID,
        reminder_id: UUID | None = None,
        dedup_key: str,
        title: str,
        body: str,
        notification_type: str,
        resource_type: str,
        resource_id: UUID | None,
        action_url: str | None,
        in_app_status: str,
        email_status: str,
        push_status: str,
    ) -> Notification | None:
        """Insert notification idempotently; returns None if dedup_key already exists."""
        stmt = (
            pg_insert(Notification)
            .values(
                user_id=user_id,
                reminder_id=reminder_id,
                dedup_key=dedup_key,
                title=title,
                body=body,
                notification_type=notification_type,
                resource_type=resource_type,
                resource_id=resource_id,
                action_url=action_url,
                status="unread",
                in_app_status=in_app_status,
                email_status=email_status,
                push_status=push_status,
            )
            .on_conflict_do_nothing(constraint="uq_notifications_user_dedup_key")
            .returning(Notification.id)
        )
        result = await self._session.execute(stmt)
        inserted_id = result.scalar_one_or_none()
        if inserted_id is None:
            return None
        return await self.get_by_id_unscoped(inserted_id)

    async def list_push_subscriptions(
        self, user_id: UUID, *, active_only: bool = False
    ) -> list[PushSubscription]:
        filters = [PushSubscription.user_id == user_id]
        if active_only:
            filters.append(PushSubscription.is_active.is_(True))
        stmt = (
            select(PushSubscription)
            .where(*filters)
            .order_by(desc(PushSubscription.created_at))
        )
        return list((await self._session.execute(stmt)).scalars().all())

    async def get_push_subscription(
        self, user_id: UUID, subscription_id: UUID
    ) -> PushSubscription | None:
        stmt = select(PushSubscription).where(
            PushSubscription.id == subscription_id,
            PushSubscription.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def upsert_push_subscription(
        self,
        *,
        user_id: UUID,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        user_agent: str | None,
    ) -> PushSubscription:
        stmt = select(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.endpoint == endpoint,
        )
        existing = (await self._session.execute(stmt)).scalar_one_or_none()
        if existing is not None:
            existing.p256dh_key = p256dh_key
            existing.auth_key = auth_key
            existing.user_agent = user_agent
            existing.is_active = True
            await self._session.flush()
            return existing

        sub = PushSubscription(
            user_id=user_id,
            endpoint=endpoint,
            p256dh_key=p256dh_key,
            auth_key=auth_key,
            user_agent=user_agent,
            is_active=True,
        )
        self._session.add(sub)
        await self._session.flush()
        return sub

    async def delete_push_subscription(self, sub: PushSubscription) -> None:
        await self._session.delete(sub)
        await self._session.flush()
