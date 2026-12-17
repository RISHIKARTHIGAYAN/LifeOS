from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.notification import NotificationPreferencesUpdate


class SettingsPreferencesUpdate(NotificationPreferencesUpdate):
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)
    locale: str | None = Field(default=None, min_length=2, max_length=16)
    date_format: Literal["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] | None = None
    ai_auto_extract_enabled: bool | None = None

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("currency_code must be a 3-letter ISO 4217 code")
        return cleaned


class DataExportRequest(BaseModel):
    format: Literal["json", "zip"] = "zip"


class DataExportResponse(BaseModel):
    export_id: UUID
    format: Literal["json", "zip"]
    download_url: str
    expires_in: int
    record_counts: dict[str, int]


class AccountDeleteRequest(BaseModel):
    confirmation: str = Field(min_length=1, max_length=64)
    current_password: str | None = Field(default=None, min_length=1, max_length=128)

    @field_validator("confirmation")
    @classmethod
    def check_confirmation(cls, value: str) -> str:
        if value.strip() != "DELETE MY ACCOUNT":
            raise ValueError('Confirmation must be exactly "DELETE MY ACCOUNT"')
        return value.strip()
