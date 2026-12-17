from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.models.user_preference import UserPreference


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID) -> User | None:
        stmt = select(User).where(User.id == user_id)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        stmt = select(User).where(User.email == normalized)
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def create_local_user_with_defaults(
        self,
        *,
        email: str,
        password_hash: str,
        full_name: str | None = None,
        email_verified: bool = False,
    ) -> User:
        user_id = uuid4()
        user = User(
            id=user_id,
            email=email.strip().lower(),
            full_name=full_name,
            password_hash=password_hash,
            email_verified=email_verified,
            auth_provider="password",
            preferences=UserPreference(user_id=user_id),
        )
        self._session.add(user)
        await self._session.flush()
        return user

    async def create_with_defaults(
        self,
        *,
        user_id: UUID,
        email: str,
        full_name: str | None = None,
        avatar_url: str | None = None,
    ) -> User:
        user = User(
            id=user_id,
            email=email,
            full_name=full_name,
            avatar_url=avatar_url,
            preferences=UserPreference(user_id=user_id),
        )
        self._session.add(user)
        await self._session.flush()
        return user

    async def update_profile(
        self,
        user: User,
        *,
        full_name: str | None = None,
        avatar_url: str | None = None,
        update_full_name: bool = False,
        update_avatar_url: bool = False,
    ) -> User:
        if update_full_name:
            user.full_name = full_name
        if update_avatar_url:
            user.avatar_url = avatar_url
        await self._session.flush()
        return user
