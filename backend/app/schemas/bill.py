from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

BillingCycle = Literal["one_time", "weekly", "monthly", "quarterly", "yearly"]
BillStatus = Literal["upcoming", "due_soon", "overdue", "paid", "paused", "cancelled"]
EditableBillStatus = Literal["upcoming", "paused", "cancelled"]


def _validate_currency_code(value: str) -> str:
    cleaned = value.strip().upper()
    if len(cleaned) != 3 or not cleaned.isalpha():
        raise ValueError("currency_code must be a 3-letter ISO 4217 code")
    return cleaned


class BillCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    vendor_name: str | None = Field(default=None, max_length=150)
    category: str = Field(default="utilities", min_length=1, max_length=50)
    amount: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=2)
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)
    billing_cycle: BillingCycle = "monthly"
    due_date: date
    auto_pay: bool = False
    notes: str | None = Field(default=None, max_length=5000)
    document_id: UUID | None = None

    @field_validator("title", "category")
    @classmethod
    def clean_required_str(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @field_validator("vendor_name", "notes")
    @classmethod
    def clean_optional_str(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_currency_code(value)


class BillUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    vendor_name: str | None = Field(default=None, max_length=150)
    category: str | None = Field(default=None, min_length=1, max_length=50)
    amount: Decimal | None = Field(default=None, gt=Decimal("0"), max_digits=12, decimal_places=2)
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)
    billing_cycle: BillingCycle | None = None
    due_date: date | None = None
    next_due_date: date | None = None
    auto_pay: bool | None = None
    status: EditableBillStatus | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("title", "category")
    @classmethod
    def clean_optional_required(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_currency_code(value)


class BillPaymentCreate(BaseModel):
    amount: Decimal | None = Field(default=None, gt=Decimal("0"), max_digits=12, decimal_places=2)
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)
    paid_at: datetime | None = None
    payment_method: str | None = Field(default=None, max_length=50)
    reference_note: str | None = Field(default=None, max_length=255)
    document_id: UUID | None = None

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_currency_code(value)


class BillPaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    bill_id: UUID
    user_id: UUID
    document_id: UUID | None
    amount: Decimal
    currency_code: str
    paid_at: datetime
    payment_method: str | None
    reference_note: str | None
    created_at: datetime


class BillRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    document_id: UUID | None
    title: str
    vendor_name: str | None
    category: str
    amount: Decimal
    currency_code: str
    billing_cycle: str
    due_date: date
    next_due_date: date | None
    effective_due_date: date | None = None
    auto_pay: bool
    status: str
    effective_status: str
    notes: str | None
    created_at: datetime
    updated_at: datetime


class BillWithPaymentResponse(BaseModel):
    bill: BillRead
    payment: BillPaymentRead


class BillsSummaryRead(BaseModel):
    upcoming_totals_by_currency: dict[str, Decimal]
    overdue_totals_by_currency: dict[str, Decimal]
    upcoming_count: int
    overdue_count: int
