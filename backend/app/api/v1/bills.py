from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.bill import (
    BillCreate,
    BillingCycle,
    BillPaymentCreate,
    BillPaymentRead,
    BillRead,
    BillsSummaryRead,
    BillStatus,
    BillUpdate,
    BillWithPaymentResponse,
)
from app.schemas.common import PaginatedResponse
from app.services.bill_service import BillService

router = APIRouter(prefix="/bills", tags=["Bills"])


@router.get("/summary", response_model=BillsSummaryRead)
async def get_bills_summary(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    days_ahead: Annotated[int, Query(ge=1, le=90)] = 30,
) -> BillsSummaryRead:
    service = BillService(session)
    return await service.get_summary(current_user, days_ahead=days_ahead)


@router.get("", response_model=PaginatedResponse[BillRead])
async def list_bills(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    status_filter: Annotated[BillStatus | None, Query(alias="status")] = None,
    billing_cycle: BillingCycle | None = None,
    category: Annotated[str | None, Query(max_length=50)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[BillRead]:
    service = BillService(session)
    items, total = await service.list_bills(
        current_user,
        billing_cycle=billing_cycle,
        category=category,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("", response_model=BillRead, status_code=status.HTTP_201_CREATED)
async def create_bill(
    payload: BillCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillRead:
    service = BillService(session)
    return await service.create_bill(current_user, payload)


@router.get("/{bill_id}", response_model=BillRead)
async def get_bill(
    bill_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillRead:
    service = BillService(session)
    return await service.get_bill(current_user, bill_id)


@router.patch("/{bill_id}", response_model=BillRead)
async def update_bill(
    bill_id: UUID,
    payload: BillUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillRead:
    service = BillService(session)
    return await service.update_bill(current_user, bill_id, payload)


@router.delete("/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bill(
    bill_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    service = BillService(session)
    await service.delete_bill(current_user, bill_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{bill_id}/payments",
    response_model=BillWithPaymentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def log_bill_payment(
    bill_id: UUID,
    payload: BillPaymentCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillWithPaymentResponse:
    service = BillService(session)
    return await service.log_payment(current_user, bill_id, payload)


@router.get("/{bill_id}/payments", response_model=PaginatedResponse[BillPaymentRead])
async def list_bill_payments(
    bill_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[BillPaymentRead]:
    service = BillService(session)
    items, total = await service.list_payments(
        current_user,
        bill_id,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)
