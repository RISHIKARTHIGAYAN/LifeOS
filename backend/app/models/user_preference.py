from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class UserPreference(Base):
    __tablename__ = "user_preferences"
    __table_args__ = (
        CheckConstraint(
            "reminder_lead_days >= 0 AND reminder_lead_days <= 30",
            name="ck_user_preferences_reminder_lead_days",
        ),
        CheckConstraint(
            "bill_lead_days >= 0 AND bill_lead_days <= 30",
            name="ck_user_preferences_bill_lead_days",
        ),
        CheckConstraint(
            "event_lead_minutes >= 0 AND event_lead_minutes <= 43200",
            name="ck_user_preferences_event_lead_minutes",
        ),
        CheckConstraint(
            "task_lead_hours >= 0 AND task_lead_hours <= 168",
            name="ck_user_preferences_task_lead_hours",
        ),
        CheckConstraint(
            "date_format IN ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')",
            name="ck_user_preferences_date_format",
        ),
    )

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    currency_code: Mapped[str] = mapped_column(String(3), nullable=False, server_default="INR")
    locale: Mapped[str] = mapped_column(String(16), nullable=False, server_default="en-IN")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, server_default="Asia/Kolkata")
    date_format: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="DD/MM/YYYY"
    )
    in_app_notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="true"
    )
    email_notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="true"
    )
    push_notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    ai_auto_extract_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="true"
    )
    reminder_lead_days: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default="3"
    )
    bill_lead_days: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default="3"
    )
    event_lead_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default="60"
    )
    task_lead_hours: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default="24"
    )
    quiet_hours_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    quiet_hours_start: Mapped[str | None] = mapped_column(String(5), nullable=True)
    quiet_hours_end: Mapped[str | None] = mapped_column(String(5), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="preferences")
