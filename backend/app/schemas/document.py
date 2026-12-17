from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.bill import BillCreate
from app.schemas.reminder import ReminderCreate
from app.schemas.task import TaskCreate

DocumentCategory = Literal[
    "bill",
    "receipt",
    "warranty",
    "insurance",
    "id_reference",
    "vehicle",
    "education",
    "medical",
    "other",
]

ExtractionStatus = Literal[
    "not_requested",
    "queued",
    "processing",
    "pending_review",
    "confirmed",
    "rejected",
    "failed",
]

ExtractionRecordStatus = Literal["pending_review", "confirmed", "rejected", "failed"]


class DocumentExtractionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: ExtractionRecordStatus
    overall_confidence: Decimal | None
    created_at: datetime
    reviewed_at: datetime | None


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    title: str
    original_filename: str
    mime_type: str
    file_size_bytes: int
    sha256_hash: str
    document_type: str
    extraction_status: str
    document_date: date | None
    expiry_date: date | None
    notes: str | None
    created_at: datetime
    updated_at: datetime
    latest_extraction: DocumentExtractionSummary | None = None


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    document_type: DocumentCategory | None = None
    document_date: date | None = None
    expiry_date: date | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("title cannot be blank")
        return cleaned


class SignedDownloadUrlResponse(BaseModel):
    url: str
    expires_in: int
    storage_backend: Literal["local", "local_dev", "s3"]


class ExtractionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    user_id: UUID
    provider: str
    model_name: str
    extracted_json: dict[str, Any]
    confidence_scores: dict[str, Any]
    overall_confidence: Decimal | None
    status: str
    error_message: str | None
    reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    raw_text_excerpt: str | None = None


class ExtractionUpdateRequest(BaseModel):
    extracted_json: dict[str, Any]


class ExtractionConfirmDocumentPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    document_type: DocumentCategory | None = None
    document_date: date | None = None
    expiry_date: date | None = None


class ExtractionConfirmRequest(BaseModel):
    extracted_json: dict[str, Any] | None = None
    create_bill: BillCreate | None = None
    create_task: TaskCreate | None = None
    create_reminder: ReminderCreate | None = None
    update_document: ExtractionConfirmDocumentPatch | None = None


class ExtractionConfirmResponse(BaseModel):
    extraction_id: UUID
    document_id: UUID
    status: str
    created_bill_id: UUID | None = None
    created_task_id: UUID | None = None
    created_reminder_id: UUID | None = None


class ExtractionTriggerResponse(BaseModel):
    document_id: UUID
    extraction_status: str
    job_id: UUID | None = None
