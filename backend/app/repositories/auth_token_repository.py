from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import utc_now
from app.core.security import generate_opaque_token, hash_opaque_token
from app.models.auth_action_token import AuthActionToken
from app.models.refresh_token import RefreshToken


class AuthTokenRepository:
    """Manages hashed refresh tokens and single-use auth action tokens."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_refresh_token(
        self,
        *,
        user_id: UUID,
        expires_at: datetime,
        family_id: UUID | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[RefreshToken, str]:
        raw_token = generate_opaque_token(48)
        record = RefreshToken(
            id=uuid4(),
            user_id=user_id,
            token_hash=hash_opaque_token(raw_token),
            family_id=family_id or uuid4(),
            expires_at=expires_at,
            ip_address=ip_address,
            user_agent=user_agent,
        )
        self._session.add(record)
        await self._session.flush()
        return record, raw_token

    async def get_refresh_token_by_raw(self, raw_token: str) -> RefreshToken | None:
        token_hash = hash_opaque_token(raw_token)
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def revoke_refresh_token(
        self,
        token: RefreshToken,
        *,
        replaced_by_id: UUID | None = None,
    ) -> None:
        if token.revoked_at is None:
            token.revoked_at = utc_now()
        if replaced_by_id is not None:
            token.replaced_by_id = replaced_by_id
        await self._session.flush()

    async def revoke_token_family(self, family_id: UUID) -> int:
        now = utc_now()
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.family_id == family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        result = await self._session.execute(stmt)
        return int(result.rowcount or 0)

    async def revoke_all_user_refresh_tokens(self, user_id: UUID) -> int:
        now = utc_now()
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        result = await self._session.execute(stmt)
        return int(result.rowcount or 0)

    async def create_action_token(
        self,
        *,
        user_id: UUID,
        token_type: str,
        expires_at: datetime,
    ) -> tuple[AuthActionToken, str]:
        raw_token = generate_opaque_token(32)
        record = AuthActionToken(
            id=uuid4(),
            user_id=user_id,
            token_type=token_type,
            token_hash=hash_opaque_token(raw_token),
            expires_at=expires_at,
        )
        self._session.add(record)
        await self._session.flush()
        return record, raw_token

    async def get_valid_action_token(
        self,
        *,
        raw_token: str,
        token_type: str,
    ) -> AuthActionToken | None:
        token_hash = hash_opaque_token(raw_token)
        now = utc_now()
        stmt = select(AuthActionToken).where(
            AuthActionToken.token_hash == token_hash,
            AuthActionToken.token_type == token_type,
            AuthActionToken.used_at.is_(None),
            AuthActionToken.expires_at > now,
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def mark_action_token_used(self, token: AuthActionToken) -> None:
        token.used_at = utc_now()
        await self._session.flush()
