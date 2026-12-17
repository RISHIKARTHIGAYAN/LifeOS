from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_optional_claims
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter, client_rate_key
from app.core.security import AuthenticatedClaims
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    UserProfileRead,
    UserProfileUpdate,
    VerifyEmailRequest,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])

_register_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=300)
_login_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=300)
_recovery_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)
_refresh_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    return ip_address, user_agent


def _set_refresh_cookie(response: Response, raw_refresh: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=raw_refresh,
        max_age=settings.refresh_token_expire_days * 86400,
        path=f"{settings.api_v1_prefix}/auth",
        httponly=True,
        secure=settings.is_refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_v1_prefix}/auth",
        httponly=True,
        secure=settings.is_refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(
    request: Request,
    payload: RegisterRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> RegisterResponse:
    _register_limiter.check(client_rate_key(request, "auth:register"))
    ip_address, user_agent = _client_meta(request)
    service = AuthService(session, settings=settings)
    user = await service.register(payload, ip_address=ip_address, user_agent=user_agent)
    return RegisterResponse(
        message="Account created. Please check your email to verify your account.",
        email_verification_required=(settings.environment == "production"),
        user=UserProfileRead.model_validate(user),
    )


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    _login_limiter.check(client_rate_key(request, "auth:login"))
    ip_address, user_agent = _client_meta(request)
    service = AuthService(session, settings=settings)
    access_token, expires_in, raw_refresh, user = await service.login(
        payload,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    _set_refresh_cookie(response, raw_refresh, settings)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserProfileRead.model_validate(user),
    )


@router.post("/refresh", response_model=AuthTokenResponse)
async def refresh_token(
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    _refresh_limiter.check(client_rate_key(request, "auth:refresh"))
    ip_address, user_agent = _client_meta(request)
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    service = AuthService(session, settings=settings)
    try:
        access_token, expires_in, new_raw_refresh, user = await service.refresh_session(
            raw_refresh,
            ip_address=ip_address,
            user_agent=user_agent,
        )
    except Exception:
        _clear_refresh_cookie(response, settings)
        raise
    _set_refresh_cookie(response, new_raw_refresh, settings)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=UserProfileRead.model_validate(user),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    claims: Annotated[AuthenticatedClaims | None, Depends(get_optional_claims)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Revoke refresh session and record a server-side logout audit event."""
    ip_address, user_agent = _client_meta(request)
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    service = AuthService(session, settings=settings)
    await service.logout(
        user_id=claims.user_id if claims is not None else None,
        raw_refresh_token=raw_refresh,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response, settings)
    return response


@router.post("/logout-all", status_code=status.HTTP_204_NO_CONTENT)
async def logout_all(
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Revoke all active refresh sessions for the authenticated user."""
    ip_address, user_agent = _client_meta(request)
    service = AuthService(session, settings=settings)
    await service.logout_all(current_user, ip_address=ip_address, user_agent=user_agent)
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response, settings)
    return response


@router.post("/verify-email", response_model=MessageResponse)
async def verify_email(
    payload: VerifyEmailRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> MessageResponse:
    service = AuthService(session, settings=settings)
    await service.verify_email(payload.token)
    return MessageResponse(message="Email address verified successfully.")


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def resend_verification(
    request: Request,
    payload: ResendVerificationRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> MessageResponse:
    _recovery_limiter.check(client_rate_key(request, "auth:resend-verification"))
    service = AuthService(session, settings=settings)
    await service.resend_verification(payload.email)
    return MessageResponse(
        message="If an unverified account exists for that email, a verification link has been sent."
    )


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> MessageResponse:
    _recovery_limiter.check(client_rate_key(request, "auth:forgot-password"))
    service = AuthService(session, settings=settings)
    await service.forgot_password(payload.email)
    return MessageResponse(
        message="If an account exists for that email, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    request: Request,
    response: Response,
    payload: ResetPasswordRequest,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> MessageResponse:
    _recovery_limiter.check(client_rate_key(request, "auth:reset-password"))
    ip_address, user_agent = _client_meta(request)
    service = AuthService(session, settings=settings)
    await service.reset_password(payload, ip_address=ip_address, user_agent=user_agent)
    _clear_refresh_cookie(response, settings)
    return MessageResponse(message="Password has been reset successfully.")


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    request: Request,
    response: Response,
    payload: ChangePasswordRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> MessageResponse:
    ip_address, user_agent = _client_meta(request)
    service = AuthService(session, settings=settings)
    await service.change_password(
        current_user,
        payload,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    _clear_refresh_cookie(response, settings)
    return MessageResponse(message="Password changed successfully. Please sign in again.")


@router.get("/me", response_model=UserProfileRead)
async def get_me(
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Return the authenticated user's profile and preferences."""
    return current_user


@router.patch("/me", response_model=UserProfileRead)
async def update_me(
    payload: UserProfileUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> User:
    """Update the authenticated user's own profile."""
    service = AuthService(session, settings=settings)
    return await service.update_profile(current_user, payload)
