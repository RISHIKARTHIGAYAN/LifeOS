from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import day_bounds_utc, today_in_tz, utc_now
from app.models.user import User
from app.repositories.bill_repository import BillRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.reminder_repository import ReminderRepository
from app.repositories.task_repository import TaskRepository
from app.schemas.bill import BillPaymentRead
from app.schemas.dashboard import (
    DashboardAttentionToday,
    DashboardDueSoon,
    DashboardRecentActivity,
    DashboardSummaryResponse,
    DashboardUpcomingResponsibilities,
)
from app.services.bill_service import serialize_bill
from app.services.reminder_service import serialize_reminder
from app.services.task_service import serialize_task


class DashboardService:
    def __init__(self, session: AsyncSession) -> None:
        self._tasks = TaskRepository(session)
        self._reminders = ReminderRepository(session)
        self._bills = BillRepository(session)
        self._documents = DocumentRepository(session)

    async def get_summary(self, user: User, *, days_ahead: int = 7) -> DashboardSummaryResponse:
        tz_name = user.preferences.timezone
        now = utc_now()
        today_local = today_in_tz(tz_name, now)
        start_utc, end_utc = day_bounds_utc(today_local, tz_name)
        upcoming_end_local = today_local + timedelta(days=days_ahead)
        _, upcoming_end_utc = day_bounds_utc(upcoming_end_local, tz_name)

        overdue_tasks, due_today_tasks, upcoming_tasks = (
            await self._tasks.list_due_range_and_overdue(
                user.id,
                start_utc=start_utc,
                end_utc=end_utc,
                upcoming_end_utc=upcoming_end_utc,
            )
        )
        overdue_reminders, upcoming_reminders = await self._reminders.list_active_windows(
            user.id,
            now_utc=now,
            upcoming_end_utc=upcoming_end_utc,
        )
        overdue_bills, due_today_bills, due_soon_bills = await self._bills.get_due_windows(
            user.id,
            today_local=today_local,
            end_date_local=upcoming_end_local,
        )
        upcoming_totals, _ = await self._bills.totals_by_currency(
            user.id,
            today_local=today_local,
            end_date_local=upcoming_end_local,
            overdue_only=False,
        )
        overdue_totals, _ = await self._bills.totals_by_currency(
            user.id,
            today_local=today_local,
            end_date_local=None,
            overdue_only=True,
        )

        recent_tasks = await self._tasks.list_recent(user.id, limit=5)
        recent_bills = await self._bills.list_recent_bills(user.id, limit=5)
        recent_payments = await self._bills.list_recent_payments(user.id, limit=5)
        pending_extractions = await self._documents.count_pending_extractions(user.id)

        return DashboardSummaryResponse(
            timezone=tz_name,
            currency_code=user.preferences.currency_code,
            attention_today=DashboardAttentionToday(
                overdue_bills=[serialize_bill(b, user) for b in overdue_bills],
                due_today_bills=[serialize_bill(b, user) for b in due_today_bills],
                overdue_tasks=[serialize_task(t, tz_name) for t in overdue_tasks],
                due_today_tasks=[serialize_task(t, tz_name) for t in due_today_tasks],
                overdue_reminders=[serialize_reminder(r) for r in overdue_reminders],
            ),
            due_soon=DashboardDueSoon(
                days_ahead=days_ahead,
                bills=[serialize_bill(b, user) for b in due_soon_bills],
                totals_by_currency=upcoming_totals,
                overdue_totals_by_currency=overdue_totals,
            ),
            upcoming_responsibilities=DashboardUpcomingResponsibilities(
                upcoming_reminders=[serialize_reminder(r) for r in upcoming_reminders],
                upcoming_tasks=[serialize_task(t, tz_name) for t in upcoming_tasks],
                pending_extractions_count=pending_extractions,
            ),
            recent_activity=DashboardRecentActivity(
                recent_tasks=[serialize_task(t, tz_name) for t in recent_tasks],
                recent_bills=[serialize_bill(b, user) for b in recent_bills],
                recent_payments=[BillPaymentRead.model_validate(p) for p in recent_payments],
            ),
        )
