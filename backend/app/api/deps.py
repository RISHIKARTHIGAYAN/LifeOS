from typing import Annotated

from fastapi import Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.security import AuthenticatedClaims, JWTService
from app.core.storage import StorageClient, get_storage_client
from app.db.session import get_db_session
from app.models.user import User
from app.services.auth_service import AuthService

bearer_scheme = HTTPBearer(auto_error=False)


def get_jwt_service(
    settings: Annotated[Settings, Depends(get_settings)],
) -> JWTService:
    return JWTService(settings)


def get_storage(
    settings: Annotated[Settings, Depends(get_settings)],
) -> StorageClient:
    return get_storage_client(settings)


async def get_current_claims(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    jwt_service: Annotated[JWTService, Depends(get_jwt_service)],
) -> AuthenticatedClaims:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(
            code="UNAUTHORIZED",
            message="Missing or invalid Authorization header",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return jwt_service.verify_access_token(credentials.credentials)


async def get_optional_claims(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    jwt_service: Annotated[JWTService, Depends(get_jwt_service)],
) -> AuthenticatedClaims | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        return jwt_service.verify_access_token(credentials.credentials)
    except AppError:
        return None


async def get_current_user(
    request: Request,
    claims: Annotated[AuthenticatedClaims, Depends(get_current_claims)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> User:
    service = AuthService(session, settings=settings)
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    return await service.get_or_provision_user(
        claims,
        ip_address=ip_address,
        user_agent=user_agent,
    )
