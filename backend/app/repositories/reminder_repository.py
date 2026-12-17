from datetime import datetime
from uuid import UUID

from sqlalchemy import asc, case, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.reminder import Reminder


class ReminderRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    @staticmethod
    def _effective_time_expr():
        return case(
            (
                Reminder.status == "snoozed",
                func.coalesce(Reminder.snoozed_until, Reminder.remind_at),
            ),
            else_=Reminder.remind_at,
        )

    async def get_by_id(self, user_id: UUID, reminder_id: UUID) -> Reminder | None:
        stmt = select(Reminder).where(
            Reminder.id == reminder_id,
            Reminder.user_id == user_id,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_reminders(
        self,
        user_id: UUID,
        *,
        status: str | None = None,
        entity_type: str | None = None,
        entity_id: UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Reminder], int]:
        filters = [Reminder.user_id == user_id]
        if status:
            filters.append(Reminder.status == status)
        if entity_type:
            filters.append(Reminder.entity_type == entity_type)
        if entity_id:
            filters.append(Reminder.entity_id == entity_id)

        count_stmt = select(func.count(Reminder.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        effective_time = self._effective_time_expr()
        stmt = (
            select(Reminder)
            .where(*filters)
            .order_by(asc(effective_time), desc(Reminder.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def list_active_windows(
        self,
        user_id: UUID,
        *,
        now_utc: datetime,
        upcoming_end_utc: datetime,
        limit: int = 10,
    ) -> tuple[list[Reminder], list[Reminder]]:
        effective_time = self._effective_time_expr()
        active = [
            Reminder.user_id == user_id,
            Reminder.status.in_(["scheduled", "snoozed"]),
        ]
        overdue_stmt = (
            select(Reminder)
            .where(*active, effective_time < now_utc)
            .order_by(asc(effective_time))
            .limit(limit)
        )
        upcoming_stmt = (
            select(Reminder)
            .where(*active, effective_time >= now_utc, effective_time <= upcoming_end_utc)
            .order_by(asc(effective_time))
            .limit(limit)
        )
        overdue = list((await self._session.execute(overdue_stmt)).scalars().all())
        upcoming = list((await self._session.execute(upcoming_stmt)).scalars().all())
        return overdue, upcoming

    async def create(self, reminder: Reminder) -> Reminder:
        self._session.add(reminder)
        await self._session.flush()
        return reminder

    async def delete(self, reminder: Reminder) -> None:
        await self._session.delete(reminder)
        await self._session.flush()
