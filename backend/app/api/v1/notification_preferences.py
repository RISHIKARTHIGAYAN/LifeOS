from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.notification import (
    NotificationPreferencesRead,
    NotificationPreferencesUpdate,
)
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/notification-preferences", tags=["Notification Preferences"])


@router.get("", response_model=NotificationPreferencesRead)
async def get_notification_preferences(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> NotificationPreferencesRead:
    service = NotificationService(session, settings)
    return await service.get_preferences(current_user)


@router.patch("", response_model=NotificationPreferencesRead)
async def update_notification_preferences(
    payload: NotificationPreferencesUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> NotificationPreferencesRead:
    service = NotificationService(session, settings)
    return await service.update_preferences(current_user, payload)
