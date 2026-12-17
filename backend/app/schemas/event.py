from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

EventCategory = Literal[
    "personal",
    "work",
    "education",
    "family",
    "health",
    "travel",
    "appointment",
    "renewal",
    "warranty_expiry",
    "other",
]

CalendarFeedItemType = Literal["event", "task", "bill", "reminder", "document"]


class EventCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    event_type: EventCategory = "personal"
    starts_at: datetime
    ends_at: datetime | None = None
    all_day: bool = False
    location: str | None = Field(default=None, max_length=255)
    reminder_minutes_before: int | None = Field(default=None, ge=0, le=10080)
    document_id: UUID | None = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned

    @field_validator("description", "location")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_range(self) -> "EventCreate":
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("ends_at cannot be earlier than starts_at")
        return self


class EventUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    event_type: EventCategory | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    all_day: bool | None = None
    location: str | None = Field(default=None, max_length=255)
    reminder_minutes_before: int | None = Field(default=None, ge=0, le=10080)

    @field_validator("title")
    @classmethod
    def clean_optional_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned


class EventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    document_id: UUID | None
    title: str
    description: str | None
    event_type: str
    starts_at: datetime
    ends_at: datetime | None
    all_day: bool
    location: str | None
    reminder_minutes_before: int | None
    created_at: datetime
    updated_at: datetime


class CalendarFeedItem(BaseModel):
    id: str
    item_type: CalendarFeedItemType
    title: str
    description: str | None = None
    starts_at: datetime
    ends_at: datetime | None = None
    all_day: bool = False
    status: str
    resource_id: UUID
    action_url: str


class CalendarFeedResponse(BaseModel):
    timezone: str
    start: str
    end: str
    items: list[CalendarFeedItem]
    total: int
    limit: int
    offset: int
