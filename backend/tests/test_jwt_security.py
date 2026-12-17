from datetime import timedelta
from uuid import uuid4

import pytest

from app.core.config import Settings
from app.core.exceptions import AppError
from app.core.security import JWTService


def _make_settings() -> Settings:
    return Settings(
        environment="test",
        jwt_secret_key="test-jwt-secret-key-must-be-at-least-32-chars",
        jwt_audience="lifeos-web",
        jwt_issuer="lifeos-api",
    )


def test_jwt_valid_token_roundtrip() -> None:
    svc = JWTService(_make_settings())
    uid = uuid4()
    token, _ = svc.create_access_token(user_id=uid, email="Alice@Example.com")
    claims = svc.verify_access_token(token)
    assert claims.user_id == uid
    assert claims.email == "alice@example.com"


def test_jwt_expired_token_rejected() -> None:
    svc = JWTService(_make_settings())
    token, _ = svc.create_access_token(
        user_id=uuid4(),
        email="alice@example.com",
        expires_delta=timedelta(seconds=-10),
    )
    with pytest.raises(AppError) as exc:
        svc.verify_access_token(token)
    assert exc.value.status_code == 401


def test_jwt_tampered_token_rejected() -> None:
    svc = JWTService(_make_settings())
    token, _ = svc.create_access_token(user_id=uuid4(), email="alice@example.com")
    header, payload, sig = token.split(".")
    tampered = f"{header}.{payload}.{sig[:-2]}aa"
    with pytest.raises(AppError) as exc:
        svc.verify_access_token(tampered)
    assert exc.value.status_code == 401


def test_jwt_wrong_audience_rejected() -> None:
    issuer_settings = _make_settings()
    verifier_settings = Settings(
        environment="test",
        jwt_secret_key=issuer_settings.jwt_secret_key,
        jwt_audience="other-audience",
        jwt_issuer="lifeos-api",
    )
    token, _ = JWTService(issuer_settings).create_access_token(
        user_id=uuid4(),
        email="alice@example.com",
    )
    with pytest.raises(AppError) as exc:
        JWTService(verifier_settings).verify_access_token(token)
    assert exc.value.status_code == 401
