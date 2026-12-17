import logging
from datetime import timedelta
from urllib.parse import urlencode
from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.dates import utc_now
from app.core.email import (
    EmailProvider,
    EmailUnavailableError,
    get_email_provider,
    render_auth_action_email,
)
from app.core.exceptions import AppError
from app.core.security import (
    AuthenticatedClaims,
    JWTService,
    PasswordHashingService,
)
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.auth_token_repository import AuthTokenRepository
from app.repositories.user_repository import UserRepository
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserProfileUpdate,
)

logger = logging.getLogger(__name__)
_DUMMY_ARGON2_HASH = PasswordHashingService().hash_password("dummy-timing-guard-password-1")


class AuthService:
    """Handles self-managed authentication, legacy provisioning, and auth audit logging."""

    def __init__(
        self,
        session: AsyncSession,
        *,
        settings: Settings | None = None,
        email_provider: EmailProvider | None = None,
    ) -> None:
        self._session = session
        self._settings = settings or get_settings()
        self._email_provider = email_provider or get_email_provider(self._settings)
        self._users = UserRepository(session)
        self._tokens = AuthTokenRepository(session)
        self._audit = AuditRepository(session)
        self._hasher = PasswordHashingService()
        self._jwt = JWTService(self._settings)

    async def get_or_provision_user(
        self,
        claims: AuthenticatedClaims,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> User:
        user = await self._users.get_by_id(claims.user_id)
        if user is None:
            if not (
                self._settings.environment == "test" and claims.auth_method == "test_jit"
            ):
                raise AppError(
                    code="UNAUTHORIZED",
                    message="User account not found",
                    status_code=status.HTTP_401_UNAUTHORIZED,
                )
            user = await self._users.create_with_defaults(
                user_id=claims.user_id,
                email=claims.email,
                full_name=claims.full_name,
                avatar_url=claims.avatar_url,
            )
            await self._audit.record(
                user_id=user.id,
                action="user.provisioned",
                resource_type="user",
                resource_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
            )
            await self._session.commit()
            await self._session.refresh(user)
            return user

        if not user.is_active or user.deleted_at is not None:
            raise AppError(
                code="ACCOUNT_DISABLED",
                message="User account is inactive or deleted",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if (
            self._settings.environment == "production"
            and user.auth_provider == "password"
            and not user.email_verified
        ):
            raise AppError(
                code="EMAIL_NOT_VERIFIED",
                message="Email address must be verified before accessing LifeOS",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if user.email != claims.email:
            user.email = claims.email
            await self._session.commit()
            await self._session.refresh(user)

        return user

    async def register(
        self,
        payload: RegisterRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> User:
        existing = await self._users.get_by_email(payload.email)
        if existing is not None:
            raise AppError(
                code="EMAIL_ALREADY_EXISTS",
                message="An account with this email already exists",
                status_code=status.HTTP_409_CONFLICT,
            )

        password_hash = self._hasher.hash_password(payload.password)
        user = await self._users.create_local_user_with_defaults(
            email=payload.email,
            password_hash=password_hash,
            full_name=payload.full_name,
            email_verified=False,
        )

        expires_at = utc_now() + timedelta(
            hours=self._settings.email_verification_token_expire_hours
        )
        _record, raw_token = await self._tokens.create_action_token(
            user_id=user.id,
            token_type="email_verify",
            expires_at=expires_at,
        )

        await self._audit.record(
            user_id=user.id,
            action="user.registered",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()
        await self._session.refresh(user)

        await self._send_verification_email(user.email, raw_token)
        return user

    async def login(
        self,
        payload: LoginRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[str, int, str, User]:
        user = await self._users.get_by_email(payload.email)
        if user is None or user.password_hash is None:
            self._hasher.verify_password(payload.password, _DUMMY_ARGON2_HASH)
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        if not user.is_active or user.deleted_at is not None:
            self._hasher.verify_password(payload.password, _DUMMY_ARGON2_HASH)
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        now = utc_now()
        if user.locked_until is not None and user.locked_until > now:
            raise AppError(
                code="ACCOUNT_LOCKED",
                message="Account is temporarily locked due to too many failed login attempts",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        if not self._hasher.verify_password(payload.password, user.password_hash):
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= self._settings.auth_max_failed_attempts:
                user.locked_until = now + timedelta(minutes=self._settings.auth_lockout_minutes)
            await self._audit.record(
                user_id=user.id,
                action="user.login_failed",
                resource_type="user",
                resource_id=user.id,
                ip_address=ip_address,
                user_agent=user_agent,
            )
            await self._session.commit()
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Invalid email or password",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        user.failed_login_attempts = 0
        user.locked_until = None
        if self._hasher.needs_rehash(user.password_hash):
            user.password_hash = self._hasher.hash_password(payload.password)

        if self._settings.environment == "production" and not user.email_verified:
            await self._session.commit()
            raise AppError(
                code="EMAIL_NOT_VERIFIED",
                message="Please verify your email address before signing in",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        access_token, expires_in = self._jwt.create_access_token(
            user_id=user.id,
            email=user.email,
            email_verified=user.email_verified,
            full_name=user.full_name,
            avatar_url=user.avatar_url,
            auth_method=user.auth_provider,
        )
        refresh_expires = now + timedelta(days=self._settings.refresh_token_expire_days)
        _refresh_record, raw_refresh = await self._tokens.create_refresh_token(
            user_id=user.id,
            expires_at=refresh_expires,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._audit.record(
            user_id=user.id,
            action="user.login",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()
        await self._session.refresh(user)
        return access_token, expires_in, raw_refresh, user

    async def refresh_session(
        self,
        raw_refresh_token: str | None,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[str, int, str, User]:
        if not raw_refresh_token:
            raise AppError(
                code="INVALID_REFRESH_TOKEN",
                message="Missing refresh token",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        token_record = await self._tokens.get_refresh_token_by_raw(raw_refresh_token)
        if token_record is None:
            raise AppError(
                code="INVALID_REFRESH_TOKEN",
                message="Invalid or expired refresh token",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        if token_record.revoked_at is not None:
            await self._tokens.revoke_token_family(token_record.family_id)
            await self._audit.record(
                user_id=token_record.user_id,
                action="user.refresh_reuse_detected",
                resource_type="user",
                resource_id=token_record.user_id,
                ip_address=ip_address,
                user_agent=user_agent,
            )
            await self._session.commit()
            raise AppError(
                code="INVALID_REFRESH_TOKEN",
                message="Refresh token reuse detected; session revoked",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        now = utc_now()
        if token_record.expires_at <= now:
            raise AppError(
                code="INVALID_REFRESH_TOKEN",
                message="Invalid or expired refresh token",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        user = await self._users.get_by_id(token_record.user_id)
        if user is None or not user.is_active or user.deleted_at is not None:
            await self._tokens.revoke_token_family(token_record.family_id)
            await self._session.commit()
            raise AppError(
                code="ACCOUNT_DISABLED",
                message="User account is inactive or deleted",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        if (
            self._settings.environment == "production"
            and user.auth_provider == "password"
            and not user.email_verified
        ):
            raise AppError(
                code="EMAIL_NOT_VERIFIED",
                message="Email address must be verified",
                status_code=status.HTTP_403_FORBIDDEN,
            )

        refresh_expires = now + timedelta(days=self._settings.refresh_token_expire_days)
        new_record, new_raw_refresh = await self._tokens.create_refresh_token(
            user_id=user.id,
            expires_at=refresh_expires,
            family_id=token_record.family_id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._tokens.revoke_refresh_token(token_record, replaced_by_id=new_record.id)

        access_token, expires_in = self._jwt.create_access_token(
            user_id=user.id,
            email=user.email,
            email_verified=user.email_verified,
            full_name=user.full_name,
            avatar_url=user.avatar_url,
            auth_method=user.auth_provider,
        )
        await self._session.commit()
        await self._session.refresh(user)
        return access_token, expires_in, new_raw_refresh, user

    async def logout(
        self,
        *,
        user_id: UUID | None,
        raw_refresh_token: str | None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        token_record = None
        if raw_refresh_token:
            token_record = await self._tokens.get_refresh_token_by_raw(raw_refresh_token)
            if token_record is not None:
                await self._tokens.revoke_refresh_token(token_record)

        fallback_id = token_record.user_id if token_record else None
        actor_id = user_id if user_id is not None else fallback_id
        if actor_id is not None:
            await self._audit.record(
                user_id=actor_id,
                action="user.logout",
                resource_type="user",
                resource_id=actor_id,
                ip_address=ip_address,
                user_agent=user_agent,
            )
        await self._session.commit()

    async def logout_all(
        self,
        user: User,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        await self._tokens.revoke_all_user_refresh_tokens(user.id)
        await self._audit.record(
            user_id=user.id,
            action="user.logout_all",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()

    async def verify_email(self, raw_token: str) -> None:
        token_record = await self._tokens.get_valid_action_token(
            raw_token=raw_token,
            token_type="email_verify",
        )
        if token_record is None:
            raise AppError(
                code="INVALID_TOKEN",
                message="Verification token is invalid or expired",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user = await self._users.get_by_id(token_record.user_id)
        if user is None or not user.is_active or user.deleted_at is not None:
            raise AppError(
                code="INVALID_TOKEN",
                message="Verification token is invalid or expired",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user.email_verified = True
        user.email_verified_at = utc_now()
        await self._tokens.mark_action_token_used(token_record)
        await self._audit.record(
            user_id=user.id,
            action="user.email_verified",
            resource_type="user",
            resource_id=user.id,
        )
        await self._session.commit()

    async def resend_verification(self, email: str) -> None:
        user = await self._users.get_by_email(email)
        if (
            user is None
            or not user.is_active
            or user.deleted_at is not None
            or user.email_verified
        ):
            return

        expires_at = utc_now() + timedelta(
            hours=self._settings.email_verification_token_expire_hours
        )
        _record, raw_token = await self._tokens.create_action_token(
            user_id=user.id,
            token_type="email_verify",
            expires_at=expires_at,
        )
        await self._session.commit()
        await self._send_verification_email(user.email, raw_token)

    async def forgot_password(self, email: str) -> None:
        user = await self._users.get_by_email(email)
        if user is None or not user.is_active or user.deleted_at is not None:
            return

        expires_at = utc_now() + timedelta(
            minutes=self._settings.password_reset_token_expire_minutes
        )
        _record, raw_token = await self._tokens.create_action_token(
            user_id=user.id,
            token_type="password_reset",
            expires_at=expires_at,
        )
        await self._audit.record(
            user_id=user.id,
            action="user.password_reset_requested",
            resource_type="user",
            resource_id=user.id,
        )
        await self._session.commit()
        await self._send_password_reset_email(user.email, raw_token)

    async def reset_password(
        self,
        payload: ResetPasswordRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        token_record = await self._tokens.get_valid_action_token(
            raw_token=payload.token,
            token_type="password_reset",
        )
        if token_record is None:
            raise AppError(
                code="INVALID_TOKEN",
                message="Password reset token is invalid or expired",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user = await self._users.get_by_id(token_record.user_id)
        if user is None or not user.is_active or user.deleted_at is not None:
            raise AppError(
                code="INVALID_TOKEN",
                message="Password reset token is invalid or expired",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        now = utc_now()
        user.password_hash = self._hasher.hash_password(payload.new_password)
        user.password_changed_at = now
        user.failed_login_attempts = 0
        user.locked_until = None
        if not user.email_verified:
            user.email_verified = True
            user.email_verified_at = now

        await self._tokens.mark_action_token_used(token_record)
        await self._tokens.revoke_all_user_refresh_tokens(user.id)
        await self._audit.record(
            user_id=user.id,
            action="user.password_reset",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()

    async def change_password(
        self,
        user: User,
        payload: ChangePasswordRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        if user.password_hash is None or not self._hasher.verify_password(
            payload.current_password, user.password_hash
        ):
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Current password is incorrect",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        user.password_hash = self._hasher.hash_password(payload.new_password)
        user.password_changed_at = utc_now()
        await self._tokens.revoke_all_user_refresh_tokens(user.id)
        await self._audit.record(
            user_id=user.id,
            action="user.password_changed",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()

    async def update_profile(self, user: User, payload: UserProfileUpdate) -> User:
        fields_set = payload.model_fields_set
        await self._users.update_profile(
            user,
            full_name=payload.full_name,
            avatar_url=str(payload.avatar_url) if payload.avatar_url is not None else None,
            update_full_name="full_name" in fields_set,
            update_avatar_url="avatar_url" in fields_set,
        )
        await self._session.commit()
        await self._session.refresh(user)
        return user

    async def record_logout(
        self,
        user: User,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        await self._audit.record(
            user_id=user.id,
            action="user.logout",
            resource_type="user",
            resource_id=user.id,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        await self._session.commit()

    async def _send_verification_email(self, email: str, raw_token: str) -> None:
        base = self._settings.frontend_base_url.rstrip("/")
        action_url = f"{base}/verify-email?{urlencode({'token': raw_token})}"
        html_body, text_body = render_auth_action_email(
            title="Verify your LifeOS email",
            intro="Confirm your email address to activate your LifeOS account.",
            action_label="Verify Email",
            action_url=action_url,
            expires_note=(
                f"This link expires in "
                f"{self._settings.email_verification_token_expire_hours} hours."
            ),
        )
        try:
            await self._email_provider.send_email(
                to_email=email,
                subject="Verify your LifeOS email",
                html_body=html_body,
                text_body=text_body,
            )
        except EmailUnavailableError as exc:
            logger.warning("Unable to send verification email: %s", exc)

    async def _send_password_reset_email(self, email: str, raw_token: str) -> None:
        base = self._settings.frontend_base_url.rstrip("/")
        action_url = f"{base}/reset-password?{urlencode({'token': raw_token})}"
        html_body, text_body = render_auth_action_email(
            title="Reset your LifeOS password",
            intro="We received a request to reset your LifeOS password.",
            action_label="Reset Password",
            action_url=action_url,
            expires_note=(
                f"This link expires in "
                f"{self._settings.password_reset_token_expire_minutes} minutes."
            ),
        )
        try:
            await self._email_provider.send_email(
                to_email=email,
                subject="Reset your LifeOS password",
                html_body=html_body,
                text_body=text_body,
            )
        except EmailUnavailableError as exc:
            logger.warning("Unable to send password reset email: %s", exc)
