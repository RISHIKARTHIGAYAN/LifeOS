import os
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import pytest
from dotenv import load_dotenv
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Settings, get_settings
from app.core.security import JWTService
from app.db.session import get_db_session
from app.main import create_app
from app.models import Base

TEST_JWT_SECRET = "test-only-hs256-secret-key-with-at-least-32-bytes"

# Use file-relative path to load .env reliably regardless of CWD
# conftest.py is at backend/tests/conftest.py, .env is at backend/.env
_env_path = os.path.join(os.path.dirname(__file__), "..", ".env")
load_dotenv(_env_path)


def resolve_isolated_test_database_url() -> str:
    url = os.getenv("TEST_DATABASE_URL") or get_settings().test_database_url
    if not url:
        raise RuntimeError(
            "TEST_DATABASE_URL is not configured. Set it in env or backend/.env."
        )
    parsed = make_url(url)
    if parsed.database != "lifeos_test":
        raise RuntimeError(
            f"Refusing to run destructive test fixtures on non-test DB: {parsed.database!r}"
        )
    return url


TEST_DATABASE_URL = resolve_isolated_test_database_url()


def get_test_settings() -> Settings:
    return Settings(
        environment="test",
        database_url=TEST_DATABASE_URL,
        jwt_secret_key=TEST_JWT_SECRET,
        local_signed_url_secret=os.getenv(
            "LOCAL_SIGNED_URL_SECRET",
            "test-only-signed-url-secret-at-least-32-bytes",
        ),
    )


def make_hs256_token(
    *,
    user_id: UUID | None = None,
    email: str = "user@example.com",
    full_name: str | None = "Test User",
    secret: str = TEST_JWT_SECRET,
    audience: str = "lifeos-web",
    issuer: str = "lifeos-api",
    expires_delta: timedelta = timedelta(minutes=30),
) -> str:
    if secret == TEST_JWT_SECRET and audience == "lifeos-web" and issuer == "lifeos-api":
        token, _ = JWTService(get_test_settings()).create_access_token(
            user_id=user_id or uuid4(),
            email=email,
            full_name=full_name,
            auth_method="test_jit",
            expires_delta=expires_delta,
        )
        return token

    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id or uuid4()),
        "email": email,
        "type": "access",
        "auth_method": "test_jit",
        "aud": audience,
        "iss": issuer,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
        "jti": str(uuid4()),
        "full_name": full_name,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


@pytest.fixture
async def db_engine():
    resolve_isolated_test_database_url()
    engine = create_async_engine(TEST_DATABASE_URL, future=True)
    async with engine.begin() as conn:
        active_db = (await conn.execute(text("SELECT current_database()"))).scalar_one()
        if active_db != "lifeos_test":
            raise RuntimeError(
                f"Refusing to reset schema on non-test database: {active_db!r}"
            )
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        async with engine.begin() as conn:
            active_db = (await conn.execute(text("SELECT current_database()"))).scalar_one()
            if active_db == "lifeos_test":
                await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()


@pytest.fixture
async def db_session(db_engine) -> AsyncGenerator[AsyncSession, None]:
    session_factory = async_sessionmaker(
        bind=db_engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session


@pytest.fixture
async def client(db_engine) -> AsyncGenerator[AsyncClient, None]:
    app = create_app()
    session_factory = async_sessionmaker(
        bind=db_engine, class_=AsyncSession, expire_on_commit=False
    )

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_settings] = get_test_settings
    app.dependency_overrides[get_db_session] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client
