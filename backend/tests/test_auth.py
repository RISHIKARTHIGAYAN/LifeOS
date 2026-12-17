from datetime import timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import JWTService
from app.models.audit_log import AuditLog
from tests.conftest import get_test_settings, make_hs256_token


@pytest.mark.asyncio
async def test_me_requires_authentication(client: AsyncClient) -> None:
    response = await client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_me_rejects_invalid_signature(client: AsyncClient) -> None:
    bad_token = make_hs256_token(secret="wrong-secret-key-that-should-fail-verification")
    response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {bad_token}"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_me_rejects_expired_token(client: AsyncClient) -> None:
    expired_token = make_hs256_token(expires_delta=timedelta(minutes=-5))
    response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_me_rejects_wrong_audience(client: AsyncClient) -> None:
    wrong_aud = make_hs256_token(audience="anon")
    response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {wrong_aud}"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_me_provisions_user_with_indian_defaults(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    token = make_hs256_token(
        user_id=user_id,
        email="aarav@example.com",
        full_name="Aarav Sharma",
    )

    response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == str(user_id)
    assert data["email"] == "aarav@example.com"
    assert data["full_name"] == "Aarav Sharma"
    assert data["preferences"]["currency_code"] == "INR"
    assert data["preferences"]["timezone"] == "Asia/Kolkata"
    assert data["preferences"]["date_format"] == "DD/MM/YYYY"

    audit_rows = (
        await db_session.execute(select(AuditLog).where(AuditLog.user_id == user_id))
    ).scalars().all()
    assert len(audit_rows) == 1
    assert audit_rows[0].action == "user.provisioned"


@pytest.mark.asyncio
async def test_me_rejects_unknown_password_user_token(client: AsyncClient) -> None:
    token, _ = JWTService(get_test_settings()).create_access_token(
        user_id=uuid4(),
        email="unknown@example.com",
        auth_method="password",
    )
    response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_patch_me_updates_only_authenticated_user(client: AsyncClient) -> None:
    user_a = uuid4()
    user_b = uuid4()
    token_a = make_hs256_token(user_id=user_a, email="a@example.com", full_name="User A")
    token_b = make_hs256_token(user_id=user_b, email="b@example.com", full_name="User B")

    await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_a}"})
    await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_b}"})

    patch_resp = await client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"full_name": "Updated User A"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["full_name"] == "Updated User A"

    get_b = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token_b}"})
    assert get_b.status_code == 200
    assert get_b.json()["full_name"] == "User B"


@pytest.mark.asyncio
async def test_logout_records_audit_log(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    user_id = uuid4()
    token = make_hs256_token(user_id=user_id, email="logout@example.com")

    await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    logout_resp = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert logout_resp.status_code == 204

    actions = (
        await db_session.execute(
            select(AuditLog.action)
            .where(AuditLog.user_id == user_id)
            .order_by(AuditLog.created_at)
        )
    ).scalars().all()
    assert actions == ["user.provisioned", "user.logout"]
