from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import asc, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.bill import Bill
from app.models.bill_payment import BillPayment


class BillRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID, bill_id: UUID) -> Bill | None:
        stmt = select(Bill).where(
            Bill.id == bill_id,
            Bill.user_id == user_id,
            Bill.deleted_at.is_(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_for_update(self, user_id: UUID, bill_id: UUID) -> Bill | None:
        stmt = (
            select(Bill)
            .where(
                Bill.id == bill_id,
                Bill.user_id == user_id,
                Bill.deleted_at.is_(None),
            )
            .with_for_update()
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_bills(
        self,
        user_id: UUID,
        *,
        billing_cycle: str | None = None,
        category: str | None = None,
        status: str | None = None,
        today_local: date | None = None,
        lead_days: int = 3,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Bill], int]:
        filters = [Bill.user_id == user_id, Bill.deleted_at.is_(None)]
        if billing_cycle:
            filters.append(Bill.billing_cycle == billing_cycle)
        if category:
            filters.append(Bill.category == category)

        effective_due = func.coalesce(Bill.next_due_date, Bill.due_date)
        active_statuses = ["upcoming", "due_soon", "overdue"]
        if status and today_local is not None:
            if status in {"paid", "paused", "cancelled"}:
                filters.append(Bill.status == status)
            elif status == "overdue":
                filters.append(Bill.status.in_(active_statuses))
                filters.append(effective_due < today_local)
            elif status == "due_soon":
                from datetime import timedelta

                filters.append(Bill.status.in_(active_statuses))
                filters.append(effective_due >= today_local)
                filters.append(effective_due <= today_local + timedelta(days=max(lead_days, 0)))
            elif status == "upcoming":
                from datetime import timedelta

                filters.append(Bill.status.in_(active_statuses))
                filters.append(effective_due > today_local + timedelta(days=max(lead_days, 0)))
        elif status:
            filters.append(Bill.status == status)

        count_stmt = select(func.count(Bill.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        stmt = (
            select(Bill)
            .where(*filters)
            .order_by(asc(effective_due), desc(Bill.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def get_due_windows(
        self,
        user_id: UUID,
        *,
        today_local: date,
        end_date_local: date,
        limit: int = 20,
    ) -> tuple[list[Bill], list[Bill], list[Bill]]:
        effective_due = func.coalesce(Bill.next_due_date, Bill.due_date)
        active = [
            Bill.user_id == user_id,
            Bill.deleted_at.is_(None),
            Bill.status.in_(["upcoming", "due_soon", "overdue"]),
        ]
        overdue_stmt = (
            select(Bill)
            .where(*active, effective_due < today_local)
            .order_by(asc(effective_due))
            .limit(limit)
        )
        due_today_stmt = (
            select(Bill)
            .where(*active, effective_due == today_local)
            .order_by(desc(Bill.amount))
            .limit(limit)
        )
        due_soon_stmt = (
            select(Bill)
            .where(*active, effective_due >= today_local, effective_due <= end_date_local)
            .order_by(asc(effective_due))
            .limit(limit)
        )
        overdue = list((await self._session.execute(overdue_stmt)).scalars().all())
        due_today = list((await self._session.execute(due_today_stmt)).scalars().all())
        due_soon = list((await self._session.execute(due_soon_stmt)).scalars().all())
        return overdue, due_today, due_soon

    async def totals_by_currency(
        self,
        user_id: UUID,
        *,
        today_local: date,
        end_date_local: date | None,
        overdue_only: bool = False,
    ) -> tuple[dict[str, Decimal], int]:
        effective_due = func.coalesce(Bill.next_due_date, Bill.due_date)
        filters = [
            Bill.user_id == user_id,
            Bill.deleted_at.is_(None),
            Bill.status.in_(["upcoming", "due_soon", "overdue"]),
        ]
        if overdue_only:
            filters.append(effective_due < today_local)
        else:
            filters.append(effective_due >= today_local)
            if end_date_local is not None:
                filters.append(effective_due <= end_date_local)

        stmt = (
            select(
                Bill.currency_code,
                func.coalesce(func.sum(Bill.amount), Decimal("0.00")),
                func.count(Bill.id),
            )
            .where(*filters)
            .group_by(Bill.currency_code)
        )
        rows = (await self._session.execute(stmt)).all()
        totals: dict[str, Decimal] = {}
        count = 0
        for currency, total_amt, row_count in rows:
            totals[str(currency)] = Decimal(total_amt).quantize(Decimal("0.01"))
            count += int(row_count)
        return totals, count

    async def list_recent_bills(self, user_id: UUID, limit: int = 5) -> list[Bill]:
        stmt = (
            select(Bill)
            .where(Bill.user_id == user_id, Bill.deleted_at.is_(None))
            .order_by(desc(Bill.created_at))
            .limit(limit)
        )
        return list((await self._session.execute(stmt)).scalars().all())

    async def create(self, bill: Bill) -> Bill:
        self._session.add(bill)
        await self._session.flush()
        return bill

    async def create_payment(self, payment: BillPayment) -> BillPayment:
        self._session.add(payment)
        await self._session.flush()
        return payment

    async def list_payments(
        self,
        user_id: UUID,
        bill_id: UUID,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[BillPayment], int]:
        filters = [BillPayment.bill_id == bill_id, BillPayment.user_id == user_id]
        count_stmt = select(func.count(BillPayment.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        stmt = (
            select(BillPayment)
            .where(*filters)
            .order_by(desc(BillPayment.paid_at), desc(BillPayment.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def list_recent_payments(self, user_id: UUID, limit: int = 5) -> list[BillPayment]:
        stmt = (
            select(BillPayment)
            .where(BillPayment.user_id == user_id)
            .order_by(desc(BillPayment.paid_at), desc(BillPayment.created_at))
            .limit(limit)
        )
        return list((await self._session.execute(stmt)).scalars().all())
