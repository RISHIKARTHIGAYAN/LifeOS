from datetime import timedelta
from uuid import uuid4

import pytest

from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.security import (
    JWTService,
    PasswordHashingService,
    generate_opaque_token,
    hash_opaque_token,
    verify_opaque_token,
)

DEV_JWT_SECRET = "dev-test-jwt-secret-key-at-least-32-chars-long"


def test_argon2id_password_hash_and_verify() -> None:
    hasher = PasswordHashingService()
    password = "StrongPassword!123"
    hashed = hasher.hash_password(password)

    assert hashed.startswith("$argon2id$")
    assert hasher.verify_password(password, hashed) is True
    assert hasher.verify_password("WrongPassword!123", hashed) is False
    assert hasher.verify_password("", hashed) is False
    assert hasher.verify_password(password, "not-a-valid-hash") is False
    assert hasher.needs_rehash(hashed) is False
    assert hasher.needs_rehash("not-a-valid-hash") is True


def test_opaque_token_generation_and_verification() -> None:
    raw_a = generate_opaque_token()
    raw_b = generate_opaque_token()
    assert raw_a != raw_b
    assert len(raw_a) >= 40

    digest = hash_opaque_token(raw_a)
    assert len(digest) == 64
    assert digest != raw_a
    assert verify_opaque_token(raw_a, digest) is True
    assert verify_opaque_token(raw_b, digest) is False
    assert verify_opaque_token("", digest) is False


def test_jwt_service_issue_and_verify_access_token() -> None:
    settings = Settings(
        environment="test",
        jwt_secret_key=DEV_JWT_SECRET,
        jwt_issuer="lifeos-api",
        jwt_audience="lifeos-web",
        access_token_expire_minutes=15,
    )
    service = JWTService(settings)
    user_id = uuid4()

    token, expires_in = service.create_access_token(
        user_id=user_id,
        email="Aarav@Example.com",
        email_verified=True,
        full_name="Aarav Sharma",
        auth_method="password",
    )
    assert expires_in == 900

    claims = service.verify_access_token(token)
    assert claims.user_id == user_id
    assert claims.email == "aarav@example.com"
    assert claims.email_verified is True
    assert claims.full_name == "Aarav Sharma"
    assert claims.auth_method == "password"
    assert claims.issued_at is not None


def test_jwt_service_rejects_expired_and_tampered_tokens() -> None:
    settings = Settings(
        environment="test",
        jwt_secret_key=DEV_JWT_SECRET,
    )
    service = JWTService(settings)
    user_id = uuid4()

    expired, _ = service.create_access_token(
        user_id=user_id,
        email="user@example.com",
        expires_delta=timedelta(seconds=-10),
    )
    with pytest.raises(AppError) as exc_info:
        service.verify_access_token(expired)
    assert exc_info.value.status_code == 401

    other_service = JWTService(
        Settings(
            environment="test",
            jwt_secret_key="different-secret-key-also-at-least-32-chars",
        )
    )
    foreign_token, _ = other_service.create_access_token(
        user_id=user_id,
        email="user@example.com",
    )
    with pytest.raises(AppError) as exc_info_2:
        service.verify_access_token(foreign_token)
    assert exc_info_2.value.status_code == 401


def test_jwt_service_requires_secret_in_production() -> None:
    prod_settings = Settings(environment="production", jwt_secret_key="")
    service = JWTService(prod_settings)
    with pytest.raises(AppError) as exc_info:
        service.create_access_token(user_id=uuid4(), email="user@example.com")
    assert exc_info.value.code == "AUTH_NOT_CONFIGURED"
