from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

ReminderEntityType = Literal["task", "bill", "document", "event", "custom"]
ReminderChannel = Literal["in_app", "email", "push", "all"]
ReminderStatus = Literal["scheduled", "sent", "snoozed", "dismissed", "completed", "failed"]
ReminderRecurrence = Literal["none", "daily", "weekly", "monthly", "yearly"]


class ReminderCreate(BaseModel):
    entity_type: ReminderEntityType = "custom"
    entity_id: UUID | None = None
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    remind_at: datetime | None = None
    remind_date: date | None = None
    remind_time: time | None = None
    recurrence_rule: ReminderRecurrence = "none"
    channel: ReminderChannel = "in_app"

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned

    @model_validator(mode="after")
    def validate_datetime_input(self) -> "ReminderCreate":
        if self.remind_at is None and self.remind_date is None:
            raise ValueError("Either remind_at or remind_date must be provided")
        return self


class ReminderUpdate(BaseModel):
    entity_type: ReminderEntityType | None = None
    entity_id: UUID | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    remind_at: datetime | None = None
    remind_date: date | None = None
    remind_time: time | None = None
    recurrence_rule: ReminderRecurrence | None = None
    channel: ReminderChannel | None = None

    @field_validator("title")
    @classmethod
    def clean_optional_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned


class ReminderSnoozeRequest(BaseModel):
    snoozed_until: datetime | None = None
    minutes: int | None = Field(default=None, ge=1, le=43200)

    @model_validator(mode="after")
    def validate_snooze_target(self) -> "ReminderSnoozeRequest":
        if self.snoozed_until is None and self.minutes is None:
            raise ValueError("Provide either snoozed_until or minutes")
        return self


class ReminderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    entity_type: str
    entity_id: UUID | None
    title: str
    notes: str | None
    remind_at: datetime
    effective_at: datetime
    recurrence_rule: str
    channel: str
    status: str
    is_overdue: bool = False
    snoozed_until: datetime | None
    completed_at: datetime | None
    sent_at: datetime | None
    created_at: datetime
    updated_at: datetime
