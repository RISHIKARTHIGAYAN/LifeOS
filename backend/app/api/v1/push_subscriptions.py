from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter, client_rate_key
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.notification import (
    PushSubscriptionCreate,
    PushSubscriptionRead,
    VapidPublicKeyResponse,
)
from app.services.notification_service import NotificationService

router = APIRouter(prefix="/push-subscriptions", tags=["Push Subscriptions"])
_sub_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)


@router.get("/vapid-public-key", response_model=VapidPublicKeyResponse)
async def get_vapid_public_key(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> VapidPublicKeyResponse:
    del current_user
    service = NotificationService(session, settings)
    return service.get_vapid_public_key()


@router.get("", response_model=list[PushSubscriptionRead])
async def list_push_subscriptions(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> list[PushSubscriptionRead]:
    service = NotificationService(session, settings)
    return await service.list_push_subscriptions(current_user)


@router.post("", response_model=PushSubscriptionRead, status_code=status.HTTP_201_CREATED)
async def register_push_subscription(
    request: Request,
    payload: PushSubscriptionCreate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> PushSubscriptionRead:
    _sub_limiter.check(client_rate_key(request, f"push_sub:{current_user.id}"))
    service = NotificationService(session, settings)
    return await service.register_push_subscription(current_user, payload)


@router.delete("/{subscription_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_push_subscription(
    subscription_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    service = NotificationService(session, settings)
    await service.delete_push_subscription(current_user, subscription_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
