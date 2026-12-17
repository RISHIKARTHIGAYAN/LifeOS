from datetime import UTC, date, datetime, time
from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import get_zone, today_in_tz, utc_now
from app.core.exceptions import AppError
from app.models.task import Task
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.bill_repository import BillRepository
from app.repositories.task_repository import TaskRepository
from app.schemas.task import TaskCreate, TaskRead, TaskUpdate


def _resolve_task_due(
    *,
    due_at: datetime | None,
    due_date: date | None,
    due_time: time | None,
    has_due_time: bool | None,
    timezone_name: str,
) -> tuple[datetime | None, bool]:
    if due_at is not None:
        aware = (
            due_at if due_at.tzinfo is not None else due_at.replace(tzinfo=get_zone(timezone_name))
        )
        return aware.astimezone(UTC), True if has_due_time is None else has_due_time
    if due_date is not None:
        tz = get_zone(timezone_name)
        if due_time is not None:
            local_dt = datetime.combine(due_date, due_time, tzinfo=tz)
            return local_dt.astimezone(UTC), True
        local_dt = datetime.combine(due_date, time(23, 59, 59), tzinfo=tz)
        return local_dt.astimezone(UTC), False
    return None, False


def serialize_task(task: Task, timezone_name: str) -> TaskRead:
    now = utc_now()
    today_local = today_in_tz(timezone_name, now)
    is_overdue = False
    if task.status in {"pending", "in_progress"} and task.due_at is not None:
        if task.has_due_time:
            is_overdue = task.due_at < now
        else:
            is_overdue = task.due_at.astimezone(get_zone(timezone_name)).date() < today_local

    return TaskRead(
        id=task.id,
        user_id=task.user_id,
        bill_id=task.bill_id,
        document_id=task.document_id,
        title=task.title,
        description=task.description,
        category=task.category,
        priority=task.priority,
        status=task.status,
        due_at=task.due_at,
        has_due_time=task.has_due_time,
        is_overdue=is_overdue,
        completed_at=task.completed_at,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


class TaskService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = TaskRepository(session)
        self._bills = BillRepository(session)
        self._audit = AuditRepository(session)

    async def _verify_bill_ownership(self, user_id: UUID, bill_id: UUID | None) -> None:
        if bill_id is None:
            return
        bill = await self._bills.get_by_id(user_id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Linked bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

    async def list_tasks(
        self,
        user: User,
        *,
        status_filter: str | None = None,
        priority: str | None = None,
        category: str | None = None,
        search: str | None = None,
        timeframe: str | None = None,
        sort_by: str = "due_at",
        sort_order: str = "asc",
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[TaskRead], int]:
        tz_name = user.preferences.timezone
        now = utc_now()
        overdue_before = now if timeframe == "overdue" else None
        upcoming_from = now if timeframe == "upcoming" else None

        tasks, total = await self._repo.list_tasks(
            user.id,
            status=status_filter,
            priority=priority,
            category=category,
            search=search,
            overdue_before=overdue_before,
            upcoming_from=upcoming_from,
            sort_by=sort_by,
            sort_order=sort_order,
            limit=limit,
            offset=offset,
        )
        return [serialize_task(task, tz_name) for task in tasks], total

    async def get_task(self, user: User, task_id: UUID) -> TaskRead:
        task = await self._repo.get_by_id(user.id, task_id)
        if task is None:
            raise AppError(
                code="NOT_FOUND",
                message="Task not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return serialize_task(task, user.preferences.timezone)

    async def create_task(self, user: User, payload: TaskCreate) -> TaskRead:
        await self._verify_bill_ownership(user.id, payload.bill_id)
        tz_name = user.preferences.timezone
        resolved_due_at, resolved_has_time = _resolve_task_due(
            due_at=payload.due_at,
            due_date=payload.due_date,
            due_time=payload.due_time,
            has_due_time=payload.has_due_time,
            timezone_name=tz_name,
        )
        completed_at = utc_now() if payload.status == "completed" else None

        task = Task(
            user_id=user.id,
            bill_id=payload.bill_id,
            document_id=payload.document_id,
            title=payload.title,
            description=payload.description,
            category=payload.category,
            priority=payload.priority,
            status=payload.status,
            due_at=resolved_due_at,
            has_due_time=resolved_has_time,
            completed_at=completed_at,
        )
        await self._repo.create(task)
        await self._audit.record(
            user_id=user.id,
            action="task.created",
            resource_type="task",
            resource_id=task.id,
        )
        await self._session.commit()
        await self._session.refresh(task)
        return serialize_task(task, tz_name)

    async def update_task(self, user: User, task_id: UUID, payload: TaskUpdate) -> TaskRead:
        task = await self._repo.get_by_id(user.id, task_id)
        if task is None:
            raise AppError(
                code="NOT_FOUND",
                message="Task not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "bill_id" in fields_set:
            await self._verify_bill_ownership(user.id, payload.bill_id)
            task.bill_id = payload.bill_id
        if "document_id" in fields_set:
            task.document_id = payload.document_id
        if "title" in fields_set and payload.title is not None:
            task.title = payload.title
        if "description" in fields_set:
            task.description = payload.description.strip() if payload.description else None
        if "category" in fields_set and payload.category is not None:
            task.category = payload.category
        if "priority" in fields_set and payload.priority is not None:
            task.priority = payload.priority

        tz_name = user.preferences.timezone
        if payload.clear_due_date:
            task.due_at = None
            task.has_due_time = False
        elif any(k in fields_set for k in ("due_at", "due_date", "due_time")):
            resolved_due_at, resolved_has_time = _resolve_task_due(
                due_at=payload.due_at,
                due_date=payload.due_date,
                due_time=payload.due_time,
                has_due_time=payload.has_due_time,
                timezone_name=tz_name,
            )
            task.due_at = resolved_due_at
            task.has_due_time = resolved_has_time

        if "status" in fields_set and payload.status is not None:
            task.status = payload.status
            if payload.status == "completed":
                task.completed_at = utc_now()
            elif payload.status in {"pending", "in_progress"}:
                task.completed_at = None

        await self._session.commit()
        await self._session.refresh(task)
        return serialize_task(task, tz_name)

    async def delete_task(self, user: User, task_id: UUID) -> None:
        task = await self._repo.get_by_id(user.id, task_id)
        if task is None:
            raise AppError(
                code="NOT_FOUND",
                message="Task not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        task.deleted_at = utc_now()
        await self._audit.record(
            user_id=user.id,
            action="task.deleted",
            resource_type="task",
            resource_id=task.id,
        )
        await self._session.commit()
