from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import advance_reminder_datetime, get_zone, utc_now
from app.core.exceptions import AppError
from app.models.reminder import Reminder
from app.models.user import User
from app.repositories.bill_repository import BillRepository
from app.repositories.job_repository import JobRepository
from app.repositories.reminder_repository import ReminderRepository
from app.repositories.task_repository import TaskRepository
from app.schemas.reminder import (
    ReminderCreate,
    ReminderRead,
    ReminderSnoozeRequest,
    ReminderUpdate,
)


def _resolve_remind_at(
    *,
    remind_at: datetime | None,
    remind_date: date | None,
    remind_time: time | None,
    timezone_name: str,
) -> datetime:
    tz = get_zone(timezone_name)
    if remind_at is not None:
        aware = remind_at if remind_at.tzinfo is not None else remind_at.replace(tzinfo=tz)
        return aware.astimezone(UTC)
    if remind_date is not None:
        effective_time = remind_time or time(9, 0)
        return datetime.combine(remind_date, effective_time, tzinfo=tz).astimezone(UTC)
    raise AppError(
        code="VALIDATION_ERROR",
        message="Either remind_at or remind_date must be provided",
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
    )


def serialize_reminder(reminder: Reminder) -> ReminderRead:
    now = utc_now()
    effective_at = (
        reminder.snoozed_until
        if reminder.status == "snoozed" and reminder.snoozed_until is not None
        else reminder.remind_at
    )
    is_overdue = reminder.status in {"scheduled", "snoozed"} and effective_at < now
    return ReminderRead(
        id=reminder.id,
        user_id=reminder.user_id,
        entity_type=reminder.entity_type,
        entity_id=reminder.entity_id,
        title=reminder.title,
        notes=reminder.notes,
        remind_at=reminder.remind_at,
        effective_at=effective_at,
        recurrence_rule=reminder.recurrence_rule,
        channel=reminder.channel,
        status=reminder.status,
        is_overdue=is_overdue,
        snoozed_until=reminder.snoozed_until,
        completed_at=reminder.completed_at,
        sent_at=reminder.sent_at,
        created_at=reminder.created_at,
        updated_at=reminder.updated_at,
    )


class ReminderService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = ReminderRepository(session)
        self._tasks = TaskRepository(session)
        self._bills = BillRepository(session)
        self._jobs = JobRepository(session)

    async def _verify_entity_ownership(
        self, user_id: UUID, entity_type: str, entity_id: UUID | None
    ) -> None:
        if entity_id is None:
            return
        if entity_type == "task":
            task = await self._tasks.get_by_id(user_id, entity_id)
            if task is None:
                raise AppError(
                    code="NOT_FOUND",
                    message="Linked task not found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
        elif entity_type == "bill":
            bill = await self._bills.get_by_id(user_id, entity_id)
            if bill is None:
                raise AppError(
                    code="NOT_FOUND",
                    message="Linked bill not found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )

    async def _enqueue_schedule_job(self, reminder: Reminder, run_at: datetime) -> None:
        await self._jobs.enqueue(
            user_id=reminder.user_id,
            job_type="reminder_schedule",
            payload={
                "reminder_id": str(reminder.id),
                "entity_type": reminder.entity_type,
                "channel": reminder.channel,
            },
            run_after=run_at,
        )

    async def list_reminders(
        self,
        user: User,
        *,
        status_filter: str | None = None,
        entity_type: str | None = None,
        entity_id: UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ReminderRead], int]:
        reminders, total = await self._repo.list_reminders(
            user.id,
            status=status_filter,
            entity_type=entity_type,
            entity_id=entity_id,
            limit=limit,
            offset=offset,
        )
        return [serialize_reminder(r) for r in reminders], total

    async def get_reminder(self, user: User, reminder_id: UUID) -> ReminderRead:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return serialize_reminder(reminder)

    async def create_reminder(self, user: User, payload: ReminderCreate) -> ReminderRead:
        await self._verify_entity_ownership(user.id, payload.entity_type, payload.entity_id)
        remind_at = _resolve_remind_at(
            remind_at=payload.remind_at,
            remind_date=payload.remind_date,
            remind_time=payload.remind_time,
            timezone_name=user.preferences.timezone,
        )
        reminder = Reminder(
            user_id=user.id,
            entity_type=payload.entity_type,
            entity_id=payload.entity_id,
            title=payload.title,
            notes=payload.notes.strip() if payload.notes else None,
            remind_at=remind_at,
            recurrence_rule=payload.recurrence_rule,
            channel=payload.channel,
            status="scheduled",
        )
        await self._repo.create(reminder)
        await self._enqueue_schedule_job(reminder, remind_at)
        await self._session.commit()
        await self._session.refresh(reminder)
        return serialize_reminder(reminder)

    async def update_reminder(
        self, user: User, reminder_id: UUID, payload: ReminderUpdate
    ) -> ReminderRead:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        target_type = (
            payload.entity_type if payload.entity_type is not None else reminder.entity_type
        )
        target_id = payload.entity_id if "entity_id" in fields_set else reminder.entity_id
        if "entity_type" in fields_set or "entity_id" in fields_set:
            await self._verify_entity_ownership(user.id, target_type, target_id)
            reminder.entity_type = target_type
            reminder.entity_id = target_id

        if "title" in fields_set and payload.title is not None:
            reminder.title = payload.title
        if "notes" in fields_set:
            reminder.notes = payload.notes.strip() if payload.notes else None
        if "recurrence_rule" in fields_set and payload.recurrence_rule is not None:
            reminder.recurrence_rule = payload.recurrence_rule
        if "channel" in fields_set and payload.channel is not None:
            reminder.channel = payload.channel

        if any(k in fields_set for k in ("remind_at", "remind_date", "remind_time")):
            new_remind_at = _resolve_remind_at(
                remind_at=payload.remind_at,
                remind_date=payload.remind_date,
                remind_time=payload.remind_time,
                timezone_name=user.preferences.timezone,
            )
            reminder.remind_at = new_remind_at
            reminder.snoozed_until = None
            if reminder.status in {"snoozed", "sent", "failed"}:
                reminder.status = "scheduled"
            await self._enqueue_schedule_job(reminder, new_remind_at)

        await self._session.commit()
        await self._session.refresh(reminder)
        return serialize_reminder(reminder)

    async def snooze_reminder(
        self, user: User, reminder_id: UUID, payload: ReminderSnoozeRequest
    ) -> ReminderRead:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if reminder.status in {"dismissed", "completed"}:
            raise AppError(
                code="INVALID_STATE",
                message=f"Cannot snooze a {reminder.status} reminder",
                status_code=status.HTTP_409_CONFLICT,
            )

        now = utc_now()
        if payload.snoozed_until is not None:
            tz = get_zone(user.preferences.timezone)
            aware = (
                payload.snoozed_until
                if payload.snoozed_until.tzinfo is not None
                else payload.snoozed_until.replace(tzinfo=tz)
            )
            target = aware.astimezone(UTC)
        else:
            target = now + timedelta(minutes=payload.minutes or 60)

        if target <= now:
            raise AppError(
                code="VALIDATION_ERROR",
                message="snoozed_until must be in the future",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        reminder.status = "snoozed"
        reminder.snoozed_until = target
        await self._enqueue_schedule_job(reminder, target)
        await self._session.commit()
        await self._session.refresh(reminder)
        return serialize_reminder(reminder)

    async def dismiss_reminder(self, user: User, reminder_id: UUID) -> ReminderRead:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        reminder.status = "dismissed"
        reminder.snoozed_until = None
        await self._session.commit()
        await self._session.refresh(reminder)
        return serialize_reminder(reminder)

    async def complete_reminder(self, user: User, reminder_id: UUID) -> ReminderRead:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        now = utc_now()
        reminder.completed_at = now
        reminder.snoozed_until = None

        if reminder.recurrence_rule != "none":
            next_at = advance_reminder_datetime(
                reminder.remind_at,
                reminder.recurrence_rule,
                user.preferences.timezone,
            )
            reminder.remind_at = next_at
            reminder.status = "scheduled"
            await self._enqueue_schedule_job(reminder, next_at)
        else:
            reminder.status = "completed"

        await self._session.commit()
        await self._session.refresh(reminder)
        return serialize_reminder(reminder)

    async def delete_reminder(self, user: User, reminder_id: UUID) -> None:
        reminder = await self._repo.get_by_id(user.id, reminder_id)
        if reminder is None:
            raise AppError(
                code="NOT_FOUND",
                message="Reminder not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        await self._repo.delete(reminder)
        await self._session.commit()
