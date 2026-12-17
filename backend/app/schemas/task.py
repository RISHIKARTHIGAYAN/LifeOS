from datetime import date, datetime, time
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

TaskPriority = Literal["low", "medium", "high", "urgent"]
TaskStatus = Literal["pending", "in_progress", "completed", "cancelled"]
TaskSortBy = Literal["due_at", "priority", "created_at"]
SortOrder = Literal["asc", "desc"]


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str = Field(default="personal", min_length=1, max_length=50)
    priority: TaskPriority = "medium"
    status: TaskStatus = "pending"
    due_at: datetime | None = None
    due_date: date | None = None
    due_time: time | None = None
    has_due_time: bool | None = None
    bill_id: UUID | None = None
    document_id: UUID | None = None

    @field_validator("title", "category")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @field_validator("description")
    @classmethod
    def strip_optional_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, min_length=1, max_length=50)
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    due_at: datetime | None = None
    due_date: date | None = None
    due_time: time | None = None
    has_due_time: bool | None = None
    clear_due_date: bool = False
    bill_id: UUID | None = None
    document_id: UUID | None = None

    @field_validator("title", "category")
    @classmethod
    def strip_non_empty_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    bill_id: UUID | None
    document_id: UUID | None
    title: str
    description: str | None
    category: str
    priority: str
    status: str
    due_at: datetime | None
    has_due_time: bool
    is_overdue: bool = False
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime
