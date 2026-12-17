from datetime import datetime
from uuid import UUID

from sqlalchemy import asc, case, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.task import Task


class TaskRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID, task_id: UUID) -> Task | None:
        stmt = select(Task).where(
            Task.id == task_id,
            Task.user_id == user_id,
            Task.deleted_at.is_(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_tasks(
        self,
        user_id: UUID,
        *,
        status: str | None = None,
        priority: str | None = None,
        category: str | None = None,
        search: str | None = None,
        overdue_before: datetime | None = None,
        upcoming_from: datetime | None = None,
        sort_by: str = "due_at",
        sort_order: str = "asc",
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        filters = [Task.user_id == user_id, Task.deleted_at.is_(None)]
        if status:
            filters.append(Task.status == status)
        if priority:
            filters.append(Task.priority == priority)
        if category:
            filters.append(Task.category == category)
        if search:
            pattern = f"%{search.strip()}%"
            filters.append(or_(Task.title.ilike(pattern), Task.description.ilike(pattern)))
        if overdue_before is not None:
            filters.append(Task.due_at.is_not(None))
            filters.append(Task.due_at < overdue_before)
            filters.append(Task.status.in_(["pending", "in_progress"]))
        if upcoming_from is not None:
            filters.append(Task.due_at.is_not(None))
            filters.append(Task.due_at >= upcoming_from)
            filters.append(Task.status.in_(["pending", "in_progress"]))

        count_stmt = select(func.count(Task.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        if sort_by == "priority":
            priority_rank = case(
                (Task.priority == "urgent", 4),
                (Task.priority == "high", 3),
                (Task.priority == "medium", 2),
                else_=1,
            )
            order_col = desc(priority_rank) if sort_order == "desc" else asc(priority_rank)
        elif sort_by == "created_at":
            order_col = desc(Task.created_at) if sort_order == "desc" else asc(Task.created_at)
        else:
            order_col = (
                desc(Task.due_at).nulls_last()
                if sort_order == "desc"
                else asc(Task.due_at).nulls_last()
            )

        stmt = (
            select(Task)
            .where(*filters)
            .order_by(order_col, desc(Task.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def list_due_range_and_overdue(
        self,
        user_id: UUID,
        *,
        start_utc: datetime,
        end_utc: datetime,
        upcoming_end_utc: datetime,
        limit: int = 20,
    ) -> tuple[list[Task], list[Task], list[Task]]:
        active = [
            Task.user_id == user_id,
            Task.deleted_at.is_(None),
            Task.status.in_(["pending", "in_progress"]),
            Task.due_at.is_not(None),
        ]
        overdue_stmt = (
            select(Task)
            .where(*active, Task.due_at < start_utc)
            .order_by(asc(Task.due_at))
            .limit(limit)
        )
        today_stmt = (
            select(Task)
            .where(*active, Task.due_at >= start_utc, Task.due_at < end_utc)
            .order_by(asc(Task.due_at))
            .limit(limit)
        )
        upcoming_stmt = (
            select(Task)
            .where(*active, Task.due_at >= end_utc, Task.due_at < upcoming_end_utc)
            .order_by(asc(Task.due_at))
            .limit(limit)
        )
        overdue = list((await self._session.execute(overdue_stmt)).scalars().all())
        today = list((await self._session.execute(today_stmt)).scalars().all())
        upcoming = list((await self._session.execute(upcoming_stmt)).scalars().all())
        return overdue, today, upcoming

    async def list_recent(self, user_id: UUID, limit: int = 5) -> list[Task]:
        stmt = (
            select(Task)
            .where(Task.user_id == user_id, Task.deleted_at.is_(None))
            .order_by(desc(Task.created_at))
            .limit(limit)
        )
        return list((await self._session.execute(stmt)).scalars().all())

    async def create(self, task: Task) -> Task:
        self._session.add(task)
        await self._session.flush()
        return task
