from datetime import datetime
from uuid import UUID

from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.event import Event


class EventRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID, event_id: UUID) -> Event | None:
        stmt = select(Event).where(
            Event.id == event_id,
            Event.user_id == user_id,
            Event.deleted_at.is_(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_events(
        self,
        user_id: UUID,
        *,
        event_type: str | None = None,
        search: str | None = None,
        starts_after: datetime | None = None,
        starts_before: datetime | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Event], int]:
        filters = [Event.user_id == user_id, Event.deleted_at.is_(None)]
        if event_type:
            filters.append(Event.event_type == event_type)
        if search:
            pattern = f"%{search.strip()}%"
            filters.append(
                or_(
                    Event.title.ilike(pattern),
                    Event.description.ilike(pattern),
                    Event.location.ilike(pattern),
                )
            )
        if starts_after is not None:
            filters.append(Event.starts_at >= starts_after)
        if starts_before is not None:
            filters.append(Event.starts_at <= starts_before)

        count_stmt = select(func.count(Event.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        stmt = (
            select(Event)
            .where(*filters)
            .order_by(asc(Event.starts_at), desc(Event.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def list_in_range(
        self,
        user_id: UUID,
        *,
        start_utc: datetime,
        end_utc: datetime,
    ) -> list[Event]:
        stmt = (
            select(Event)
            .where(
                Event.user_id == user_id,
                Event.deleted_at.is_(None),
                Event.starts_at >= start_utc,
                Event.starts_at < end_utc,
            )
            .order_by(asc(Event.starts_at))
        )
        return list((await self._session.execute(stmt)).scalars().all())

    async def create(self, event: Event) -> Event:
        self._session.add(event)
        await self._session.flush()
        return event
