from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Reminder(Base):
    __tablename__ = "reminders"
    __table_args__ = (
        CheckConstraint(
            "entity_type IN ('task', 'bill', 'document', 'event', 'custom')",
            name="ck_reminders_entity_type",
        ),
        CheckConstraint(
            "channel IN ('in_app', 'email', 'push', 'all')",
            name="ck_reminders_channel",
        ),
        CheckConstraint(
            "status IN ('scheduled', 'sent', 'snoozed', 'dismissed', 'completed', 'failed')",
            name="ck_reminders_status",
        ),
        CheckConstraint(
            "recurrence_rule IN ('none', 'daily', 'weekly', 'monthly', 'yearly')",
            name="ck_reminders_recurrence_rule",
        ),
        Index(
            "ix_reminders_status_remind_at",
            "status",
            "remind_at",
            postgresql_where=text("status IN ('scheduled', 'snoozed')"),
        ),
        Index("ix_reminders_user_remind_at", "user_id", "remind_at"),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    entity_type: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default="custom"
    )
    entity_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    remind_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    recurrence_rule: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default="none"
    )
    channel: Mapped[str] = mapped_column(String(16), nullable=False, server_default="in_app")
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="scheduled")
    snoozed_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
