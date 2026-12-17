from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        UniqueConstraint("user_id", "dedup_key", name="uq_notifications_user_dedup_key"),
        CheckConstraint(
            "status IN ('unread', 'read', 'dismissed')",
            name="ck_notifications_status",
        ),
        CheckConstraint(
            "in_app_status IN ('delivered', 'disabled')",
            name="ck_notifications_in_app_status",
        ),
        CheckConstraint(
            "email_status IN ('pending', 'sent', 'failed', 'skipped', 'disabled')",
            name="ck_notifications_email_status",
        ),
        CheckConstraint(
            "push_status IN ('pending', 'sent', 'failed', 'skipped', 'disabled')",
            name="ck_notifications_push_status",
        ),
        Index(
            "ix_notifications_user_status_created",
            "user_id",
            "status",
            "created_at",
        ),
    )

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    reminder_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("reminders.id", ondelete="SET NULL"),
        nullable=True,
    )
    dedup_key: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    notification_type: Mapped[str] = mapped_column(String(32), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(20), nullable=False)
    resource_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="unread")
    in_app_status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="delivered"
    )
    email_status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="pending"
    )
    push_status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="pending"
    )
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
