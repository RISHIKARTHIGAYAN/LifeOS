from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_claims, get_current_user, get_storage
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter, client_rate_key
from app.core.security import AuthenticatedClaims
from app.core.storage import StorageClient
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.auth import UserPreferencesRead
from app.schemas.settings import (
    AccountDeleteRequest,
    DataExportRequest,
    DataExportResponse,
    SettingsPreferencesUpdate,
)
from app.services.settings_service import SettingsService

router = APIRouter(prefix="/settings", tags=["Settings"])
_export_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)


@router.get("/preferences", response_model=UserPreferencesRead)
async def get_preferences(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserPreferencesRead:
    service = SettingsService(session, storage, settings)
    return await service.get_preferences(current_user)


@router.patch("/preferences", response_model=UserPreferencesRead)
async def update_preferences(
    payload: SettingsPreferencesUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserPreferencesRead:
    service = SettingsService(session, storage, settings)
    return await service.update_preferences(current_user, payload)


@router.post("/export", response_model=DataExportResponse)
async def export_user_data(
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
    payload: DataExportRequest | None = None,
) -> DataExportResponse:
    _export_limiter.check(client_rate_key(request, f"export:{current_user.id}"))
    export_format = payload.format if payload else "zip"
    service = SettingsService(session, storage, settings)
    return await service.create_export(current_user, export_format=export_format)


@router.get("/exports/{export_id}")
async def download_export(
    export_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
    format: Annotated[Literal["json", "zip"], Query()] = "zip",
    expires: Annotated[int, Query()] = 0,
    sig: Annotated[str, Query(min_length=32, max_length=128)] = "",
) -> Response:
    service = SettingsService(session, storage, settings)
    content, media_type, filename = service.read_signed_export(
        current_user,
        export_id=export_id,
        export_format=format,
        expires=expires,
        sig=sig,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    payload: AccountDeleteRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    claims: Annotated[AuthenticatedClaims, Depends(get_current_claims)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    service = SettingsService(session, storage, settings)
    await service.delete_account(
        current_user,
        claims,
        current_password=payload.current_password,
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_v1_prefix}/auth",
        httponly=True,
        secure=settings.is_refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )
    return response
