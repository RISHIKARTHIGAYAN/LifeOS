from decimal import Decimal

from pydantic import BaseModel

from app.schemas.bill import BillPaymentRead, BillRead
from app.schemas.reminder import ReminderRead
from app.schemas.task import TaskRead


class DashboardAttentionToday(BaseModel):
    overdue_bills: list[BillRead]
    due_today_bills: list[BillRead]
    overdue_tasks: list[TaskRead]
    due_today_tasks: list[TaskRead]
    overdue_reminders: list[ReminderRead]


class DashboardDueSoon(BaseModel):
    days_ahead: int
    bills: list[BillRead]
    totals_by_currency: dict[str, Decimal]
    overdue_totals_by_currency: dict[str, Decimal]


class DashboardUpcomingResponsibilities(BaseModel):
    upcoming_reminders: list[ReminderRead]
    upcoming_tasks: list[TaskRead]
    pending_extractions_count: int = 0


class DashboardRecentActivity(BaseModel):
    recent_tasks: list[TaskRead]
    recent_bills: list[BillRead]
    recent_payments: list[BillPaymentRead]


class DashboardSummaryResponse(BaseModel):
    timezone: str
    currency_code: str
    attention_today: DashboardAttentionToday
    due_soon: DashboardDueSoon
    upcoming_responsibilities: DashboardUpcomingResponsibilities
    recent_activity: DashboardRecentActivity
