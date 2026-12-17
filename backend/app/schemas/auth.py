import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, field_validator

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_HAS_LETTER_RE = re.compile(r"[A-Za-z]")
_HAS_DIGIT_OR_SYMBOL_RE = re.compile(r"[0-9!@#$%^&*()_+\-=\[\]{};':\"\\|,.<>/?`~]")


def _validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long")
    if len(value) > 128:
        raise ValueError("Password must be at most 128 characters long")
    if not value.strip():
        raise ValueError("Password cannot be blank")
    if not _HAS_LETTER_RE.search(value) or not _HAS_DIGIT_OR_SYMBOL_RE.search(value):
        raise ValueError(
            "Password must include at least one letter and one number or special character"
        )
    return value


def _sanitize_optional_name(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if _CONTROL_CHARS_RE.search(cleaned):
        raise ValueError("full_name contains invalid control characters")
    return cleaned


class UserPreferencesRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    currency_code: str
    locale: str
    timezone: str
    date_format: str
    in_app_notifications_enabled: bool
    email_notifications_enabled: bool
    push_notifications_enabled: bool
    ai_auto_extract_enabled: bool
    reminder_lead_days: int
    bill_lead_days: int
    event_lead_minutes: int
    task_lead_hours: int
    quiet_hours_enabled: bool
    quiet_hours_start: str | None
    quiet_hours_end: str | None


class UserProfileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: str | None
    avatar_url: str | None
    role: str
    email_verified: bool = False
    created_at: datetime
    preferences: UserPreferencesRead


class UserProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: HttpUrl | None = None

    @field_validator("full_name")
    @classmethod
    def sanitize_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("full_name cannot be blank")
        if _CONTROL_CHARS_RE.search(cleaned):
            raise ValueError("full_name contains invalid control characters")
        return cleaned


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_password_strength(value)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        return _sanitize_optional_name(value)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserProfileRead


class RegisterResponse(BaseModel):
    message: str
    email_verification_required: bool
    user: UserProfileRead


class MessageResponse(BaseModel):
    message: str


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class ResendVerificationRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _validate_password_strength(value)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _validate_password_strength(value)
