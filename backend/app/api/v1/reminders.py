from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.reminder import (
    ReminderCreate,
    ReminderEntityType,
    ReminderRead,
    ReminderSnoozeRequest,
    ReminderStatus,
    ReminderUpdate,
)
from app.services.reminder_service import ReminderService

router = APIRouter(prefix="/reminders", tags=["Reminders"])


@router.get("", response_model=PaginatedResponse[ReminderRead])
async def list_reminders(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    status_filter: Annotated[ReminderStatus | None, Query(alias="status")] = None,
    entity_type: ReminderEntityType | None = None,
    entity_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[ReminderRead]:
    service = ReminderService(session)
    items, total = await service.list_reminders(
        current_user,
        status_filter=status_filter,
        entity_type=entity_type,
        entity_id=entity_id,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("", response_model=ReminderRead, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    payload: ReminderCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.create_reminder(current_user, payload)


@router.get("/{reminder_id}", response_model=ReminderRead)
async def get_reminder(
    reminder_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.get_reminder(current_user, reminder_id)


@router.patch("/{reminder_id}", response_model=ReminderRead)
async def update_reminder(
    reminder_id: UUID,
    payload: ReminderUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.update_reminder(current_user, reminder_id, payload)


@router.post("/{reminder_id}/snooze", response_model=ReminderRead)
async def snooze_reminder(
    reminder_id: UUID,
    payload: ReminderSnoozeRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.snooze_reminder(current_user, reminder_id, payload)


@router.post("/{reminder_id}/dismiss", response_model=ReminderRead)
async def dismiss_reminder(
    reminder_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.dismiss_reminder(current_user, reminder_id)


@router.post("/{reminder_id}/complete", response_model=ReminderRead)
async def complete_reminder(
    reminder_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ReminderRead:
    service = ReminderService(session)
    return await service.complete_reminder(current_user, reminder_id)


@router.delete("/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_reminder(
    reminder_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    service = ReminderService(session)
    await service.delete_reminder(current_user, reminder_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
