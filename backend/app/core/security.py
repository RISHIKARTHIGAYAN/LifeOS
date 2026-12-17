import base64
import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import status

from app.core.config import Settings
from app.core.exceptions import AppError


# Minimal JWT-related exceptions
class InvalidTokenError(RuntimeError):
    """Raised when JWT token is invalid or malformed."""
    pass

_EPHEMERAL_DEV_JWT_SECRET = secrets.token_urlsafe(48)


def _b64url_encode(data: bytes) -> str:
    """Base64url encoding per RFC 7515."""
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("utf-8")


def _b64url_decode(s: str) -> bytes:
    """Base64url decoding per RFC 7515."""
    # Add padding if needed
    padding = 4 - len(s) % 4
    if padding != 4:
        s += "=" * padding
    return base64.urlsafe_b64decode(s)


def _jwt_encode_compact(header: dict, payload: dict, secret: str) -> str:
    """Minimal JWT encoding (HS256 only)."""
    b64header = _b64url_encode(json.dumps(header, separators=(",", ":")).encode())
    b64payload = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode())
    signing_input = f"{b64header}.{b64payload}".encode()
    signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
    b64signature = _b64url_encode(signature)
    return f"{b64header}.{b64payload}.{b64signature}"


def _jwt_decode_compact(
    token: str,
    secret: str,
    algorithms: list[str] | None = None,
    *,
    audience: str | None = None,
    issuer: str | None = None,
) -> dict:
    """Minimal JWT decoding (HS256 only) with signature, exp, aud, and iss validation."""
    parts = token.split(".")
    if len(parts) != 3:
        raise InvalidTokenError("Invalid JWT format")
    b64header, b64payload, b64signature = parts
    try:
        signing_input = f"{b64header}.{b64payload}".encode()
        expected_signature = hmac.new(secret.encode(), signing_input, hashlib.sha256).digest()
        b64signature_stored = _b64url_decode(b64signature)
    except Exception as exc:
        raise InvalidTokenError("Malformed JWT encoding") from exc
    if not hmac.compare_digest(expected_signature, b64signature_stored):
        raise InvalidTokenError("Invalid JWT signature")
    try:
        payload = json.loads(_b64url_decode(b64payload).decode("utf-8"))
    except Exception as exc:
        raise InvalidTokenError("Malformed JWT payload") from exc
    if not isinstance(payload, dict):
        raise InvalidTokenError("JWT payload must be a JSON object")
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or datetime.now(UTC).timestamp() >= float(exp):
        raise InvalidTokenError("JWT token has expired")
    if audience is not None and payload.get("aud") != audience:
        raise InvalidTokenError("Invalid JWT audience")
    if issuer is not None and payload.get("iss") != issuer:
        raise InvalidTokenError("Invalid JWT issuer")
    return payload


@dataclass(frozen=True, slots=True)
class AuthenticatedClaims:
    user_id: UUID
    email: str
    full_name: str | None
    avatar_url: str | None
    issued_at: int | None = None
    email_verified: bool | None = None
    auth_method: str | None = None


class PasswordHashingService:
    """Argon2id password hashing and verification service."""

    def __init__(self) -> None:
        self._hasher = PasswordHasher(
            time_cost=3,
            memory_cost=65536,
            parallelism=2,
            hash_len=32,
            salt_len=16,
            type=Type.ID,
        )

    def hash_password(self, password: str) -> str:
        return self._hasher.hash(password)

    def verify_password(self, password: str, password_hash: str) -> bool:
        if not password or not password_hash:
            return False
        try:
            return self._hasher.verify(password_hash, password)
        except (VerifyMismatchError, InvalidHashError, VerificationError):
            return False

    def needs_rehash(self, password_hash: str) -> bool:
        try:
            return self._hasher.check_needs_rehash(password_hash)
        except InvalidHashError:
            return True


def generate_opaque_token(nbytes: int = 48) -> str:
    """Generate a URL-safe cryptographically random opaque token."""
    return secrets.token_urlsafe(nbytes)


def hash_opaque_token(raw_token: str) -> str:
    """Hash an opaque token with SHA-256 for safe database storage."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def verify_opaque_token(raw_token: str, expected_hash: str) -> bool:
    """Constant-time comparison between a raw opaque token and its stored SHA-256 hash."""
    if not raw_token or not expected_hash:
        return False
    return hmac.compare_digest(hash_opaque_token(raw_token), expected_hash)


class JWTService:
    """Self-managed short-lived access JWT issuer and verifier."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._algorithm = settings.jwt_algorithm or "HS256"

    def _get_signing_secret(self) -> str:
        secret = self._settings.jwt_secret_key
        if secret and len(secret) >= 32:
            return secret
        if self._settings.environment in {"development", "test"} and not secret:
            return _EPHEMERAL_DEV_JWT_SECRET
        raise AppError(
            code="AUTH_NOT_CONFIGURED",
            message="JWT signing secret is not configured or is too short",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    def create_access_token(
        self,
        *,
        user_id: UUID,
        email: str,
        email_verified: bool = True,
        full_name: str | None = None,
        avatar_url: str | None = None,
        auth_method: str = "password",
        expires_delta: timedelta | None = None,
    ) -> tuple[str, int]:
        secret = self._get_signing_secret()
        now = datetime.now(UTC)
        delta = expires_delta or timedelta(minutes=self._settings.access_token_expire_minutes)
        exp = now + delta
        iat = int(now.timestamp())
        payload: dict[str, Any] = {
            "sub": str(user_id),
            "email": email.strip().lower(),
            "email_verified": email_verified,
            "auth_method": auth_method,
            "type": "access",
            "iss": self._settings.jwt_issuer,
            "aud": self._settings.jwt_audience,
            "iat": iat,
            "auth_time": iat,
            "exp": int(exp.timestamp()),
            "jti": str(uuid4()),
        }
        if full_name:
            payload["full_name"] = full_name.strip()
        if avatar_url:
            payload["avatar_url"] = avatar_url.strip()
        token = _jwt_encode_compact({"alg": self._algorithm, "typ": "JWT"}, payload, secret)
        return token, max(1, int(delta.total_seconds()))

    def verify_access_token(self, token: str) -> AuthenticatedClaims:
        if not token:
            raise AppError(
                code="UNAUTHORIZED",
                message="Missing authentication token",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        secret = self._get_signing_secret()
        try:
            payload = _jwt_decode_compact(
                token,
                secret,
                audience=self._settings.jwt_audience,
                issuer=self._settings.jwt_issuer,
            )
        except InvalidTokenError as exc:
            raise AppError(
                code="UNAUTHORIZED",
                message="Invalid or expired authentication token",
                status_code=status.HTTP_401_UNAUTHORIZED,
            ) from exc

        if payload.get("type") != "access":
            raise AppError(
                code="UNAUTHORIZED",
                message="Invalid token type",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        try:
            user_id = UUID(str(payload["sub"]))
        except (KeyError, ValueError) as exc:
            raise AppError(
                code="UNAUTHORIZED",
                message="Token subject is invalid",
                status_code=status.HTTP_401_UNAUTHORIZED,
            ) from exc

        email = str(payload.get("email") or "").strip().lower()
        if not email:
            raise AppError(
                code="UNAUTHORIZED",
                message="Token is missing required email claim",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        raw_iat = payload.get("auth_time") or payload.get("iat")
        issued_at = int(raw_iat) if isinstance(raw_iat, (int, float)) else None
        full_name = payload.get("full_name")
        avatar_url = payload.get("avatar_url")
        email_verified = payload.get("email_verified")
        auth_method = payload.get("auth_method")

        return AuthenticatedClaims(
            user_id=user_id,
            email=email,
            full_name=str(full_name).strip() if full_name else None,
            avatar_url=str(avatar_url).strip() if avatar_url else None,
            issued_at=issued_at,
            email_verified=bool(email_verified) if email_verified is not None else None,
            auth_method=str(auth_method) if auth_method else None,
        )
