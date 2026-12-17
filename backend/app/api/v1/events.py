from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.rate_limit import SlidingWindowRateLimiter, client_rate_key
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.event import EventCategory, EventCreate, EventRead, EventUpdate
from app.services.event_service import EventService

router = APIRouter(prefix="/events", tags=["Events"])
_write_limiter = SlidingWindowRateLimiter(max_requests=60, window_seconds=60)


@router.get("", response_model=PaginatedResponse[EventRead])
async def list_events(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    event_type: EventCategory | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    timeframe: Annotated[str | None, Query(pattern="^(upcoming|past)$")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[EventRead]:
    service = EventService(session)
    items, total = await service.list_events(
        current_user,
        event_type=event_type,
        search=q,
        timeframe=timeframe,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("", response_model=EventRead, status_code=status.HTTP_201_CREATED)
async def create_event(
    request: Request,
    payload: EventCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> EventRead:
    _write_limiter.check(client_rate_key(request, f"events:{current_user.id}"))
    service = EventService(session)
    return await service.create_event(current_user, payload)


@router.get("/{event_id}", response_model=EventRead)
async def get_event(
    event_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> EventRead:
    service = EventService(session)
    return await service.get_event(current_user, event_id)


@router.patch("/{event_id}", response_model=EventRead)
async def update_event(
    event_id: UUID,
    payload: EventUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> EventRead:
    service = EventService(session)
    return await service.update_event(current_user, event_id, payload)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    service = EventService(session)
    await service.delete_event(current_user, event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
