import re
from datetime import datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

NotificationStatus = Literal["unread", "read", "dismissed"]

_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    reminder_id: UUID | None
    title: str
    body: str
    notification_type: str
    resource_type: str
    resource_id: UUID | None
    action_url: str | None
    status: str
    in_app_status: str
    email_status: str
    push_status: str
    read_at: datetime | None
    created_at: datetime


class UnreadCountResponse(BaseModel):
    unread_count: int


class NotificationPreferencesRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    timezone: str
    in_app_notifications_enabled: bool
    email_notifications_enabled: bool
    push_notifications_enabled: bool
    reminder_lead_days: int
    bill_lead_days: int
    event_lead_minutes: int
    task_lead_hours: int
    quiet_hours_enabled: bool
    quiet_hours_start: str | None
    quiet_hours_end: str | None


class NotificationPreferencesUpdate(BaseModel):
    timezone: str | None = Field(default=None, min_length=1, max_length=64)
    in_app_notifications_enabled: bool | None = None
    email_notifications_enabled: bool | None = None
    push_notifications_enabled: bool | None = None
    reminder_lead_days: int | None = Field(default=None, ge=0, le=30)
    bill_lead_days: int | None = Field(default=None, ge=0, le=30)
    event_lead_minutes: int | None = Field(default=None, ge=0, le=43200)
    task_lead_hours: int | None = Field(default=None, ge=0, le=168)
    quiet_hours_enabled: bool | None = None
    quiet_hours_start: str | None = None
    quiet_hours_end: str | None = None

    @field_validator("timezone")
    @classmethod
    def validate_iana_timezone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        try:
            ZoneInfo(cleaned)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Unknown IANA timezone: {cleaned}") from exc
        return cleaned

    @field_validator("quiet_hours_start", "quiet_hours_end")
    @classmethod
    def validate_hhmm(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        cleaned = value.strip()
        if not _HHMM_RE.match(cleaned):
            raise ValueError("Quiet hours time must be in HH:MM 24-hour format")
        return cleaned

    @model_validator(mode="after")
    def validate_quiet_pair(self) -> "NotificationPreferencesUpdate":
        if self.quiet_hours_enabled is True and (
            not self.quiet_hours_start or not self.quiet_hours_end
        ):
            raise ValueError(
                "Both quiet_hours_start and quiet_hours_end are required "
                "when quiet hours are enabled"
            )
        return self


class PushSubscriptionKeys(BaseModel):
    p256dh: str = Field(min_length=10, max_length=512)
    auth: str = Field(min_length=8, max_length=256)


class PushSubscriptionCreate(BaseModel):
    endpoint: HttpUrl
    keys: PushSubscriptionKeys
    user_agent: str | None = Field(default=None, max_length=512)


class PushSubscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    endpoint: str
    user_agent: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class VapidPublicKeyResponse(BaseModel):
    configured: bool
    public_key: str | None = None
