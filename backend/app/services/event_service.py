from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import status
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import day_bounds_utc, get_zone, today_in_tz, utc_now
from app.core.exceptions import AppError
from app.models.bill import Bill
from app.models.document import Document
from app.models.event import Event
from app.models.reminder import Reminder
from app.models.task import Task
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.event_repository import EventRepository
from app.schemas.event import (
    CalendarFeedItem,
    CalendarFeedResponse,
    EventCreate,
    EventRead,
    EventUpdate,
)


def _normalize_dt(dt: datetime, timezone_name: str) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=get_zone(timezone_name)).astimezone(UTC)
    return dt.astimezone(UTC)


class EventService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = EventRepository(session)
        self._docs = DocumentRepository(session)
        self._audit = AuditRepository(session)

    async def list_events(
        self,
        user: User,
        *,
        event_type: str | None = None,
        search: str | None = None,
        timeframe: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[EventRead], int]:
        now = utc_now()
        starts_after = now if timeframe == "upcoming" else None
        starts_before = now if timeframe == "past" else None
        events, total = await self._repo.list_events(
            user.id,
            event_type=event_type,
            search=search,
            starts_after=starts_after,
            starts_before=starts_before,
            limit=limit,
            offset=offset,
        )
        return [EventRead.model_validate(e) for e in events], total

    async def get_event(self, user: User, event_id: UUID) -> EventRead:
        event = await self._repo.get_by_id(user.id, event_id)
        if event is None:
            raise AppError(
                code="NOT_FOUND",
                message="Event not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return EventRead.model_validate(event)

    async def create_event(self, user: User, payload: EventCreate) -> EventRead:
        if payload.document_id is not None:
            doc = await self._docs.get_by_id(user.id, payload.document_id)
            if doc is None:
                raise AppError(
                    code="NOT_FOUND",
                    message="Linked document not found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )

        tz_name = user.preferences.timezone
        starts_at = _normalize_dt(payload.starts_at, tz_name)
        ends_at = _normalize_dt(payload.ends_at, tz_name) if payload.ends_at else None
        if ends_at is not None and ends_at < starts_at:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Event end time cannot be before start time",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        event = Event(
            user_id=user.id,
            document_id=payload.document_id,
            title=payload.title,
            description=payload.description,
            event_type=payload.event_type,
            starts_at=starts_at,
            ends_at=ends_at,
            all_day=payload.all_day,
            location=payload.location,
            reminder_minutes_before=payload.reminder_minutes_before,
        )
        await self._repo.create(event)
        await self._audit.record(
            user_id=user.id,
            action="event.created",
            resource_type="event",
            resource_id=event.id,
        )
        await self._session.commit()
        await self._session.refresh(event)
        return EventRead.model_validate(event)

    async def update_event(
        self, user: User, event_id: UUID, payload: EventUpdate
    ) -> EventRead:
        event = await self._repo.get_by_id(user.id, event_id)
        if event is None:
            raise AppError(
                code="NOT_FOUND",
                message="Event not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        tz_name = user.preferences.timezone
        fields_set = payload.model_fields_set
        if "title" in fields_set and payload.title is not None:
            event.title = payload.title
        if "description" in fields_set:
            event.description = payload.description.strip() if payload.description else None
        if "event_type" in fields_set and payload.event_type is not None:
            event.event_type = payload.event_type
        if "all_day" in fields_set and payload.all_day is not None:
            event.all_day = payload.all_day
        if "location" in fields_set:
            event.location = payload.location.strip() if payload.location else None
        if "reminder_minutes_before" in fields_set:
            event.reminder_minutes_before = payload.reminder_minutes_before
        if "starts_at" in fields_set and payload.starts_at is not None:
            event.starts_at = _normalize_dt(payload.starts_at, tz_name)
        if "ends_at" in fields_set:
            event.ends_at = (
                _normalize_dt(payload.ends_at, tz_name)
                if payload.ends_at is not None
                else None
            )

        if event.ends_at is not None and event.ends_at < event.starts_at:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Event end time cannot be before start time",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        await self._session.commit()
        await self._session.refresh(event)
        return EventRead.model_validate(event)

    async def delete_event(self, user: User, event_id: UUID) -> None:
        event = await self._repo.get_by_id(user.id, event_id)
        if event is None:
            raise AppError(
                code="NOT_FOUND",
                message="Event not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        event.deleted_at = utc_now()
        await self._audit.record(
            user_id=user.id,
            action="event.deleted",
            resource_type="event",
            resource_id=event.id,
        )
        await self._session.commit()


class CalendarService:
    """Aggregates events, tasks, bills, reminders, and confirmed document expiries."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._events = EventRepository(session)

    async def get_feed(
        self,
        user: User,
        *,
        start_date: date,
        end_date: date,
        item_types: set[str] | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> CalendarFeedResponse:
        if end_date < start_date:
            raise AppError(
                code="VALIDATION_ERROR",
                message="end date must be on or after start date",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )
        if (end_date - start_date).days > 93:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Calendar feed range cannot exceed 93 days",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            )

        tz_name = user.preferences.timezone
        tz = get_zone(tz_name)
        start_utc, _ = day_bounds_utc(start_date, tz_name)
        _, end_utc = day_bounds_utc(end_date, tz_name)
        today_local = today_in_tz(tz_name)
        allowed = item_types or {"event", "task", "bill", "reminder", "document"}

        feed_items: list[CalendarFeedItem] = []

        if "event" in allowed:
            events = await self._events.list_in_range(
                user.id, start_utc=start_utc, end_utc=end_utc
            )
            for ev in events:
                feed_items.append(
                    CalendarFeedItem(
                        id=f"event:{ev.id}",
                        item_type="event",
                        title=ev.title,
                        description=ev.description or ev.location,
                        starts_at=ev.starts_at,
                        ends_at=ev.ends_at,
                        all_day=ev.all_day,
                        status=ev.event_type,
                        resource_id=ev.id,
                        action_url=f"/calendar?eventId={ev.id}",
                    )
                )

        if "task" in allowed:
            task_stmt = select(Task).where(
                Task.user_id == user.id,
                Task.deleted_at.is_(None),
                Task.due_at.is_not(None),
                Task.due_at >= start_utc,
                Task.due_at < end_utc,
            )
            tasks = (await self._session.execute(task_stmt)).scalars().all()
            for t in tasks:
                assert t.due_at is not None
                feed_items.append(
                    CalendarFeedItem(
                        id=f"task:{t.id}",
                        item_type="task",
                        title=t.title,
                        description=t.description,
                        starts_at=t.due_at,
                        ends_at=None,
                        all_day=not t.has_due_time,
                        status=t.status,
                        resource_id=t.id,
                        action_url="/tasks",
                    )
                )

        if "bill" in allowed:
            effective_due = func.coalesce(Bill.next_due_date, Bill.due_date)
            bill_stmt = select(Bill).where(
                Bill.user_id == user.id,
                Bill.deleted_at.is_(None),
                Bill.status != "cancelled",
                effective_due >= start_date,
                effective_due <= end_date,
            )
            bills = (await self._session.execute(bill_stmt)).scalars().all()
            for b in bills:
                due_d = b.next_due_date or b.due_date
                starts_local = datetime.combine(due_d, time(9, 0), tzinfo=tz).astimezone(UTC)
                eff_status = (
                    "overdue"
                    if b.status not in {"paid", "paused", "cancelled"} and due_d < today_local
                    else b.status
                )
                feed_items.append(
                    CalendarFeedItem(
                        id=f"bill:{b.id}",
                        item_type="bill",
                        title=f"{b.title} ({b.currency_code} {b.amount})",
                        description=b.vendor_name or b.category,
                        starts_at=starts_local,
                        ends_at=None,
                        all_day=True,
                        status=eff_status,
                        resource_id=b.id,
                        action_url="/bills",
                    )
                )

        if "reminder" in allowed:
            rem_time = func.coalesce(Reminder.snoozed_until, Reminder.remind_at)
            rem_stmt = select(Reminder).where(
                Reminder.user_id == user.id,
                Reminder.status.in_(["scheduled", "snoozed"]),
                rem_time >= start_utc,
                rem_time < end_utc,
            )
            rems = (await self._session.execute(rem_stmt)).scalars().all()
            for r in rems:
                eff_at = (
                    r.snoozed_until
                    if r.status == "snoozed" and r.snoozed_until is not None
                    else r.remind_at
                )
                feed_items.append(
                    CalendarFeedItem(
                        id=f"reminder:{r.id}",
                        item_type="reminder",
                        title=r.title,
                        description=r.notes,
                        starts_at=eff_at,
                        ends_at=None,
                        all_day=False,
                        status=r.status,
                        resource_id=r.id,
                        action_url="/reminders",
                    )
                )

        if "document" in allowed:
            doc_stmt = select(Document).where(
                and_(
                    Document.user_id == user.id,
                    Document.deleted_at.is_(None),
                    Document.extraction_status == "confirmed",
                    Document.expiry_date.is_not(None),
                    Document.expiry_date >= start_date,
                    Document.expiry_date <= end_date,
                )
            )
            docs = (await self._session.execute(doc_stmt)).scalars().all()
            for d in docs:
                assert d.expiry_date is not None
                starts_local = datetime.combine(
                    d.expiry_date, time(9, 0), tzinfo=tz
                ).astimezone(UTC)
                feed_items.append(
                    CalendarFeedItem(
                        id=f"document:{d.id}",
                        item_type="document",
                        title=f"Expiry: {d.title}",
                        description=d.document_type,
                        starts_at=starts_local,
                        ends_at=None,
                        all_day=True,
                        status="confirmed",
                        resource_id=d.id,
                        action_url=f"/vault/{d.id}",
                    )
                )

        feed_items.sort(key=lambda item: item.starts_at)
        total = len(feed_items)
        paged = feed_items[offset : offset + limit]

        return CalendarFeedResponse(
            timezone=tz_name,
            start=start_date.isoformat(),
            end=(end_date + timedelta(days=0)).isoformat(),
            items=paged,
            total=total,
            limit=limit,
            offset=offset,
        )
