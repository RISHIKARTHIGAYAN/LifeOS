import logging
import re
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1 import auth as auth_router
from app.core.config import Settings, get_settings
from app.core.dates import utc_now
from app.core.email import ConsoleEmailProvider, UnconfiguredEmailProvider, get_email_provider
from app.core.security import JWTService, hash_opaque_token
from app.models.auth_action_token import AuthActionToken
from app.models.refresh_token import RefreshToken
from app.models.user import User
from tests.conftest import TEST_DATABASE_URL

PHASE2_JWT_SECRET = "phase2-self-managed-test-jwt-secret-32-bytes"


def _extract_token_from_logs(caplog: pytest.LogCaptureFixture, path_fragment: str) -> str:
    for record in reversed(caplog.records):
        msg = record.getMessage()
        if path_fragment in msg:
            match = re.search(r"https?://\S+", msg)
            assert match is not None
            parsed = urlparse(match.group(0))
            token_vals = parse_qs(parsed.query).get("token")
            assert token_vals
            return token_vals[0]
    raise AssertionError(f"Expected URL containing {path_fragment!r} in logs")


@pytest.fixture(autouse=True)
def _reset_rate_limiters() -> None:
    auth_router._register_limiter._buckets.clear()
    auth_router._login_limiter._buckets.clear()
    auth_router._recovery_limiter._buckets.clear()
    auth_router._refresh_limiter._buckets.clear()


def _override_settings(client: AsyncClient, **kwargs) -> Settings:
    settings = Settings(
        environment=kwargs.pop("environment", "test"),
        database_url=TEST_DATABASE_URL,
        jwt_secret_key=kwargs.pop("jwt_secret_key", PHASE2_JWT_SECRET),
        **kwargs,
    )
    app = client._transport.app  # type: ignore[attr-defined]
    app.dependency_overrides[get_settings] = lambda: settings
    return settings


@pytest.mark.asyncio
async def test_register_duplicate_and_weak_password(
    client: AsyncClient,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _override_settings(client)
    caplog.set_level(logging.INFO)

    weak_resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "weak@example.com", "password": "onlyletters"},
    )
    assert weak_resp.status_code == 422

    reg_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "  Aarav@Example.COM ",
            "password": "StrongPassword123!",
            "full_name": "Aarav Sharma",
        },
    )
    assert reg_resp.status_code == 201
    body = reg_resp.json()
    assert body["email_verification_required"] is False
    assert body["user"]["email"] == "aarav@example.com"
    assert body["user"]["email_verified"] is False
    assert body["user"]["preferences"]["currency_code"] == "INR"
    assert "password" not in body["user"]
    assert "password_hash" not in body["user"]

    user = (
        await db_session.execute(select(User).where(User.email == "aarav@example.com"))
    ).scalar_one()
    assert user.password_hash is not None
    assert user.password_hash.startswith("$argon2id$")

    token = _extract_token_from_logs(caplog, "/verify-email")
    assert len(token) >= 16

    dup_resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "aarav@example.com", "password": "AnotherPassword123!"},
    )
    assert dup_resp.status_code == 409
    assert dup_resp.json()["error"]["code"] == "EMAIL_ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_login_lockout_and_access_token_validation(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    settings = _override_settings(client, auth_max_failed_attempts=3, auth_lockout_minutes=15)

    await client.post(
        "/api/v1/auth/register",
        json={"email": "login@example.com", "password": "ValidPassword1!"},
    )

    bad_pw = await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword1!"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["error"]["code"] == "INVALID_CREDENTIALS"

    unknown = await client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "WrongPassword1!"},
    )
    assert unknown.status_code == 401
    assert unknown.json()["error"]["code"] == "INVALID_CREDENTIALS"

    await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword1!"},
    )
    await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "WrongPassword1!"},
    )

    locked_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "login@example.com", "password": "ValidPassword1!"},
    )
    assert locked_resp.status_code == 429
    assert locked_resp.json()["error"]["code"] == "ACCOUNT_LOCKED"

    user = (
        await db_session.execute(select(User).where(User.email == "login@example.com"))
    ).scalar_one()
    user.locked_until = utc_now() - timedelta(minutes=1)
    await db_session.commit()

    ok_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "LOGIN@example.com", "password": "ValidPassword1!"},
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    assert "refresh_token" not in data
    assert data["token_type"] == "bearer"
    assert settings.refresh_cookie_name in ok_resp.cookies

    me_resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "login@example.com"

    expired_jwt, _ = JWTService(settings).create_access_token(
        user_id=user.id,
        email=user.email,
        expires_delta=timedelta(seconds=-5),
    )
    exp_resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_jwt}"},
    )
    assert exp_resp.status_code == 401


@pytest.mark.asyncio
async def test_refresh_rotation_reuse_detection_and_logout(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    settings = _override_settings(client)
    await client.post(
        "/api/v1/auth/register",
        json={"email": "rotate@example.com", "password": "RotatePassword1!"},
    )
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "rotate@example.com", "password": "RotatePassword1!"},
    )
    first_refresh = login_resp.cookies.get(settings.refresh_cookie_name)
    assert first_refresh is not None

    # Verify DB stores only hash
    stored = (await db_session.execute(select(RefreshToken))).scalars().all()
    assert len(stored) == 1
    assert stored[0].token_hash == hash_opaque_token(first_refresh)
    assert stored[0].token_hash != first_refresh

    refresh_resp = await client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: first_refresh},
    )
    assert refresh_resp.status_code == 200
    second_refresh = refresh_resp.cookies.get(settings.refresh_cookie_name)
    assert second_refresh is not None
    assert second_refresh != first_refresh

    # Replay first_refresh -> reuse detected, revokes entire family including second_refresh
    replay_resp = await client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: first_refresh},
    )
    assert replay_resp.status_code == 401

    second_after_replay = await client.post(
        "/api/v1/auth/refresh",
        cookies={settings.refresh_cookie_name: second_refresh},
    )
    assert second_after_replay.status_code == 401

    # New login -> logout & logout-all
    login2 = await client.post(
        "/api/v1/auth/login",
        json={"email": "rotate@example.com", "password": "RotatePassword1!"},
    )
    access2 = login2.json()["access_token"]
    refresh2 = login2.cookies.get(settings.refresh_cookie_name)
    assert refresh2 is not None

    logout_resp = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access2}"},
        cookies={settings.refresh_cookie_name: refresh2},
    )
    assert logout_resp.status_code == 204
    assert (
        await client.post(
            "/api/v1/auth/refresh",
            cookies={settings.refresh_cookie_name: refresh2},
        )
    ).status_code == 401

    login3 = await client.post(
        "/api/v1/auth/login",
        json={"email": "rotate@example.com", "password": "RotatePassword1!"},
    )
    access3 = login3.json()["access_token"]
    refresh3 = login3.cookies.get(settings.refresh_cookie_name)
    assert refresh3 is not None

    logout_all_resp = await client.post(
        "/api/v1/auth/logout-all",
        headers={"Authorization": f"Bearer {access3}"},
    )
    assert logout_all_resp.status_code == 204
    assert (
        await client.post(
            "/api/v1/auth/refresh",
            cookies={settings.refresh_cookie_name: refresh3},
        )
    ).status_code == 401


@pytest.mark.asyncio
async def test_email_verification_expiry_and_reuse(
    client: AsyncClient,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _override_settings(client)
    caplog.set_level(logging.INFO)

    await client.post(
        "/api/v1/auth/register",
        json={"email": "verify@example.com", "password": "VerifyPassword1!"},
    )
    verify_token = _extract_token_from_logs(caplog, "/verify-email")

    verify_resp = await client.post("/api/v1/auth/verify-email", json={"token": verify_token})
    assert verify_resp.status_code == 200

    # Reuse fails
    reuse_resp = await client.post("/api/v1/auth/verify-email", json={"token": verify_token})
    assert reuse_resp.status_code == 400

    # Resend returns 202 uniformly
    resend_resp = await client.post(
        "/api/v1/auth/resend-verification",
        json={"email": "nonexistent@example.com"},
    )
    assert resend_resp.status_code == 202

    # Register second user & expire token
    caplog.clear()
    await client.post(
        "/api/v1/auth/register",
        json={"email": "expired_v@example.com", "password": "VerifyPassword1!"},
    )
    exp_token = _extract_token_from_logs(caplog, "/verify-email")
    action_row = (
        await db_session.execute(
            select(AuthActionToken).where(
                AuthActionToken.token_hash == hash_opaque_token(exp_token)
            )
        )
    ).scalar_one()
    action_row.expires_at = utc_now() - timedelta(minutes=1)
    await db_session.commit()

    exp_resp = await client.post("/api/v1/auth/verify-email", json={"token": exp_token})
    assert exp_resp.status_code == 400


@pytest.mark.asyncio
async def test_forgot_reset_and_change_password_revoke_sessions(
    client: AsyncClient,
    caplog: pytest.LogCaptureFixture,
) -> None:
    settings = _override_settings(client)
    caplog.set_level(logging.INFO)

    await client.post(
        "/api/v1/auth/register",
        json={"email": "recover@example.com", "password": "InitialPassword1!"},
    )
    login1 = await client.post(
        "/api/v1/auth/login",
        json={"email": "recover@example.com", "password": "InitialPassword1!"},
    )
    refresh1 = login1.cookies.get(settings.refresh_cookie_name)
    assert refresh1 is not None

    # Uniform 202 for unknown email
    unknown_forgot = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "missing@example.com"},
    )
    assert unknown_forgot.status_code == 202

    caplog.clear()
    known_forgot = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "recover@example.com"},
    )
    assert known_forgot.status_code == 202
    reset_token = _extract_token_from_logs(caplog, "/reset-password")

    reset_resp = await client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "ResetPassword2!"},
    )
    assert reset_resp.status_code == 200

    # Reset token cannot be reused
    assert (
        await client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "ResetPassword3!"},
        )
    ).status_code == 400

    # Prior refresh session revoked
    assert (
        await client.post(
            "/api/v1/auth/refresh",
            cookies={settings.refresh_cookie_name: refresh1},
        )
    ).status_code == 401

    # Login with new password -> change password -> revokes new session
    login2 = await client.post(
        "/api/v1/auth/login",
        json={"email": "recover@example.com", "password": "ResetPassword2!"},
    )
    access2 = login2.json()["access_token"]
    refresh2 = login2.cookies.get(settings.refresh_cookie_name)
    assert refresh2 is not None

    wrong_change = await client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {access2}"},
        json={"current_password": "WrongPassword1!", "new_password": "ChangedPassword3!"},
    )
    assert wrong_change.status_code == 401

    ok_change = await client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {access2}"},
        json={"current_password": "ResetPassword2!", "new_password": "ChangedPassword3!"},
    )
    assert ok_change.status_code == 200

    assert (
        await client.post(
            "/api/v1/auth/refresh",
            cookies={settings.refresh_cookie_name: refresh2},
        )
    ).status_code == 401


@pytest.mark.asyncio
async def test_rate_limiting_on_forgot_password(client: AsyncClient) -> None:
    _override_settings(client)
    for _ in range(5):
        resp = await client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "rl@example.com"},
        )
        assert resp.status_code == 202

    blocked = await client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "rl@example.com"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


@pytest.mark.asyncio
async def test_production_enforces_email_verification_and_no_console_logging(
    client: AsyncClient,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    dev_settings = Settings(environment="development", jwt_secret_key=PHASE2_JWT_SECRET)
    assert isinstance(get_email_provider(dev_settings), ConsoleEmailProvider)

    prod_settings = _override_settings(client, environment="production")
    assert isinstance(get_email_provider(prod_settings), UnconfiguredEmailProvider)

    caplog.set_level(logging.INFO)
    reg_resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "prod@example.com", "password": "ProdPassword1!"},
    )
    assert reg_resp.status_code == 201
    assert reg_resp.json()["email_verification_required"] is True

    # Never log verification tokens in production
    for record in caplog.records:
        assert "/verify-email?token=" not in record.getMessage()

    login_unverified = await client.post(
        "/api/v1/auth/login",
        json={"email": "prod@example.com", "password": "ProdPassword1!"},
    )
    assert login_unverified.status_code == 403
    assert login_unverified.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"

    user = (
        await db_session.execute(select(User).where(User.email == "prod@example.com"))
    ).scalar_one()
    prod_token, _ = JWTService(prod_settings).create_access_token(
        user_id=user.id,
        email=user.email,
        email_verified=False,
        auth_method="password",
    )
    me_unverified = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {prod_token}"},
    )
    assert me_unverified.status_code == 403
    assert me_unverified.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"

    # Mark verified -> login succeeds
    user.email_verified = True
    user.email_verified_at = utc_now()
    await db_session.commit()

    login_ok = await client.post(
        "/api/v1/auth/login",
        json={"email": "prod@example.com", "password": "ProdPassword1!"},
    )
    assert login_ok.status_code == 200
    assert uuid4() != user.id
