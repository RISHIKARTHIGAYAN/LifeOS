from datetime import timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import (
    advance_bill_due_date,
    compute_bill_effective_status,
    today_in_tz,
    utc_now,
)
from app.core.exceptions import AppError
from app.models.bill import Bill
from app.models.bill_payment import BillPayment
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.bill_repository import BillRepository
from app.schemas.bill import (
    BillCreate,
    BillPaymentCreate,
    BillPaymentRead,
    BillRead,
    BillsSummaryRead,
    BillUpdate,
    BillWithPaymentResponse,
)


def _quantize_money(amount: Decimal) -> Decimal:
    return amount.quantize(Decimal("0.01"))


def serialize_bill(bill: Bill, user: User) -> BillRead:
    today_local = today_in_tz(user.preferences.timezone)
    effective_due = bill.next_due_date if bill.next_due_date is not None else bill.due_date
    effective_status = compute_bill_effective_status(
        effective_due_date=effective_due,
        stored_status=bill.status,
        today_local=today_local,
        lead_days=user.preferences.reminder_lead_days,
    )
    return BillRead(
        id=bill.id,
        user_id=bill.user_id,
        document_id=bill.document_id,
        title=bill.title,
        vendor_name=bill.vendor_name,
        category=bill.category,
        amount=_quantize_money(Decimal(bill.amount)),
        currency_code=bill.currency_code,
        billing_cycle=bill.billing_cycle,
        due_date=bill.due_date,
        next_due_date=bill.next_due_date,
        effective_due_date=effective_due,
        auto_pay=bill.auto_pay,
        status=bill.status,
        effective_status=effective_status,
        notes=bill.notes,
        created_at=bill.created_at,
        updated_at=bill.updated_at,
    )


class BillService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = BillRepository(session)
        self._audit = AuditRepository(session)

    async def list_bills(
        self,
        user: User,
        *,
        billing_cycle: str | None = None,
        category: str | None = None,
        status_filter: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[BillRead], int]:
        today_local = today_in_tz(user.preferences.timezone)
        bills, total = await self._repo.list_bills(
            user.id,
            billing_cycle=billing_cycle,
            category=category,
            status=status_filter,
            today_local=today_local,
            lead_days=user.preferences.reminder_lead_days,
            limit=limit,
            offset=offset,
        )
        return [serialize_bill(bill, user) for bill in bills], total

    async def get_summary(self, user: User, *, days_ahead: int = 30) -> BillsSummaryRead:
        today_local = today_in_tz(user.preferences.timezone)
        end_local = today_local + timedelta(days=days_ahead)
        upcoming_totals, upcoming_count = await self._repo.totals_by_currency(
            user.id,
            today_local=today_local,
            end_date_local=end_local,
            overdue_only=False,
        )
        overdue_totals, overdue_count = await self._repo.totals_by_currency(
            user.id,
            today_local=today_local,
            end_date_local=None,
            overdue_only=True,
        )
        return BillsSummaryRead(
            upcoming_totals_by_currency=upcoming_totals,
            overdue_totals_by_currency=overdue_totals,
            upcoming_count=upcoming_count,
            overdue_count=overdue_count,
        )

    async def get_bill(self, user: User, bill_id: UUID) -> BillRead:
        bill = await self._repo.get_by_id(user.id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return serialize_bill(bill, user)

    async def create_bill(self, user: User, payload: BillCreate) -> BillRead:
        today_local = today_in_tz(user.preferences.timezone)
        currency = payload.currency_code or user.preferences.currency_code
        initial_status = compute_bill_effective_status(
            effective_due_date=payload.due_date,
            stored_status="upcoming",
            today_local=today_local,
            lead_days=user.preferences.reminder_lead_days,
        )
        bill = Bill(
            user_id=user.id,
            document_id=payload.document_id,
            title=payload.title,
            vendor_name=payload.vendor_name,
            category=payload.category,
            amount=_quantize_money(payload.amount),
            currency_code=currency,
            billing_cycle=payload.billing_cycle,
            due_date=payload.due_date,
            next_due_date=payload.due_date,
            auto_pay=payload.auto_pay,
            status=initial_status,
            notes=payload.notes,
        )
        await self._repo.create(bill)
        await self._audit.record(
            user_id=user.id,
            action="bill.created",
            resource_type="bill",
            resource_id=bill.id,
        )
        await self._session.commit()
        await self._session.refresh(bill)
        return serialize_bill(bill, user)

    async def update_bill(self, user: User, bill_id: UUID, payload: BillUpdate) -> BillRead:
        bill = await self._repo.get_by_id(user.id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "title" in fields_set and payload.title is not None:
            bill.title = payload.title
        if "vendor_name" in fields_set:
            bill.vendor_name = payload.vendor_name.strip() if payload.vendor_name else None
        if "category" in fields_set and payload.category is not None:
            bill.category = payload.category
        if "amount" in fields_set and payload.amount is not None:
            bill.amount = _quantize_money(payload.amount)
        if "currency_code" in fields_set and payload.currency_code is not None:
            bill.currency_code = payload.currency_code
        if "billing_cycle" in fields_set and payload.billing_cycle is not None:
            bill.billing_cycle = payload.billing_cycle
        if "due_date" in fields_set and payload.due_date is not None:
            bill.due_date = payload.due_date
            if "next_due_date" not in fields_set:
                bill.next_due_date = payload.due_date
        if "next_due_date" in fields_set:
            bill.next_due_date = payload.next_due_date
        if "auto_pay" in fields_set and payload.auto_pay is not None:
            bill.auto_pay = payload.auto_pay
        if "notes" in fields_set:
            bill.notes = payload.notes.strip() if payload.notes else None

        today_local = today_in_tz(user.preferences.timezone)
        if "status" in fields_set and payload.status is not None:
            if payload.status in {"paused", "cancelled"}:
                bill.status = payload.status
            else:
                bill.status = compute_bill_effective_status(
                    bill.next_due_date or bill.due_date,
                    "upcoming",
                    today_local,
                    user.preferences.reminder_lead_days,
                )
        elif bill.status not in {"paid", "paused", "cancelled"}:
            bill.status = compute_bill_effective_status(
                bill.next_due_date or bill.due_date,
                bill.status,
                today_local,
                user.preferences.reminder_lead_days,
            )

        await self._session.commit()
        await self._session.refresh(bill)
        return serialize_bill(bill, user)

    async def delete_bill(self, user: User, bill_id: UUID) -> None:
        bill = await self._repo.get_by_id(user.id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        bill.deleted_at = utc_now()
        await self._audit.record(
            user_id=user.id,
            action="bill.deleted",
            resource_type="bill",
            resource_id=bill.id,
        )
        await self._session.commit()

    async def log_payment(
        self,
        user: User,
        bill_id: UUID,
        payload: BillPaymentCreate,
    ) -> BillWithPaymentResponse:
        # Row-level lock ensures concurrent payment calls cannot double-advance next_due_date
        bill = await self._repo.get_by_id_for_update(user.id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if bill.status == "cancelled":
            raise AppError(
                code="BILL_CANCELLED",
                message="Cannot record payment for a cancelled bill",
                status_code=status.HTTP_409_CONFLICT,
            )
        if bill.billing_cycle == "one_time" and bill.status == "paid":
            raise AppError(
                code="BILL_ALREADY_PAID",
                message="This one-time bill has already been marked as paid",
                status_code=status.HTTP_409_CONFLICT,
            )

        payment_amount = _quantize_money(
            payload.amount if payload.amount is not None else Decimal(bill.amount)
        )
        payment_currency = payload.currency_code or bill.currency_code
        paid_at = payload.paid_at or utc_now()

        payment = BillPayment(
            bill_id=bill.id,
            user_id=user.id,
            document_id=payload.document_id,
            amount=payment_amount,
            currency_code=payment_currency,
            paid_at=paid_at,
            payment_method=payload.payment_method.strip() if payload.payment_method else None,
            reference_note=payload.reference_note.strip() if payload.reference_note else None,
        )
        await self._repo.create_payment(payment)

        today_local = today_in_tz(user.preferences.timezone)
        current_cycle_due = bill.next_due_date or bill.due_date
        if bill.billing_cycle == "one_time":
            bill.status = "paid"
            bill.next_due_date = None
        else:
            next_due = advance_bill_due_date(
                current_cycle_due,
                bill.billing_cycle,
                anchor_day=bill.due_date.day,
            )
            bill.next_due_date = next_due
            if bill.status != "paused":
                bill.status = compute_bill_effective_status(
                    next_due,
                    "upcoming",
                    today_local,
                    user.preferences.reminder_lead_days,
                )

        await self._audit.record(
            user_id=user.id,
            action="bill.payment_logged",
            resource_type="bill",
            resource_id=bill.id,
            metadata={
                "payment_id": str(payment.id),
                "amount": str(payment_amount),
                "currency_code": payment_currency,
            },
        )
        await self._session.commit()
        await self._session.refresh(bill)
        await self._session.refresh(payment)

        return BillWithPaymentResponse(
            bill=serialize_bill(bill, user),
            payment=BillPaymentRead.model_validate(payment),
        )

    async def list_payments(
        self,
        user: User,
        bill_id: UUID,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[BillPaymentRead], int]:
        bill = await self._repo.get_by_id(user.id, bill_id)
        if bill is None:
            raise AppError(
                code="NOT_FOUND",
                message="Bill not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        payments, total = await self._repo.list_payments(
            user.id,
            bill.id,
            limit=limit,
            offset=offset,
        )
        return [BillPaymentRead.model_validate(p) for p in payments], total
