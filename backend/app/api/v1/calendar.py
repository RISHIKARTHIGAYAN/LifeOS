from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.event import CalendarFeedItemType, CalendarFeedResponse
from app.services.event_service import CalendarService

router = APIRouter(prefix="/calendar", tags=["Calendar"])


@router.get("/feed", response_model=CalendarFeedResponse)
async def get_calendar_feed(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    start: Annotated[date, Query()],
    end: Annotated[date, Query()],
    item_types: Annotated[list[CalendarFeedItemType] | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> CalendarFeedResponse:
    service = CalendarService(session)
    return await service.get_feed(
        current_user,
        start_date=start,
        end_date=end,
        item_types=set(item_types) if item_types else None,
        limit=limit,
        offset=offset,
    )
