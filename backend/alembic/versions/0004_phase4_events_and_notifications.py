"""Phase 4: events, notifications, push_subscriptions, and extended notification preferences

Revision ID: 0004_phase4_calendar_notify
Revises: 0003_phase3_documents
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_phase4_calendar_notify"
down_revision: str | Sequence[str] | None = "0003_phase3_documents"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "user_preferences",
        sa.Column(
            "in_app_notifications_enabled",
            sa.Boolean(),
            server_default="true",
            nullable=False,
        ),
    )
    op.add_column(
        "user_preferences",
        sa.Column("bill_lead_days", sa.SmallInteger(), server_default="3", nullable=False),
    )
    op.add_column(
        "user_preferences",
        sa.Column("event_lead_minutes", sa.Integer(), server_default="60", nullable=False),
    )
    op.add_column(
        "user_preferences",
        sa.Column("task_lead_hours", sa.SmallInteger(), server_default="24", nullable=False),
    )
    op.add_column(
        "user_preferences",
        sa.Column(
            "quiet_hours_enabled", sa.Boolean(), server_default="false", nullable=False
        ),
    )
    op.add_column(
        "user_preferences",
        sa.Column("quiet_hours_start", sa.String(length=5), nullable=True),
    )
    op.add_column(
        "user_preferences",
        sa.Column("quiet_hours_end", sa.String(length=5), nullable=True),
    )
    op.create_check_constraint(
        "ck_user_preferences_bill_lead_days",
        "user_preferences",
        "bill_lead_days >= 0 AND bill_lead_days <= 30",
    )
    op.create_check_constraint(
        "ck_user_preferences_event_lead_minutes",
        "user_preferences",
        "event_lead_minutes >= 0 AND event_lead_minutes <= 43200",
    )
    op.create_check_constraint(
        "ck_user_preferences_task_lead_hours",
        "user_preferences",
        "task_lead_hours >= 0 AND task_lead_hours <= 168",
    )

    op.create_table(
        "events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "event_type", sa.String(length=32), server_default="personal", nullable=False
        ),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("all_day", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("location", sa.String(length=255), nullable=True),
        sa.Column("reminder_minutes_before", sa.SmallInteger(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "event_type IN ('personal', 'work', 'education', 'family', 'health', "
            "'travel', 'appointment', 'renewal', 'warranty_expiry', 'other')",
            name="ck_events_event_type",
        ),
        sa.CheckConstraint(
            "ends_at IS NULL OR ends_at >= starts_at",
            name="ck_events_ends_after_starts",
        ),
        sa.CheckConstraint(
            "reminder_minutes_before IS NULL OR "
            "(reminder_minutes_before >= 0 AND reminder_minutes_before <= 10080)",
            name="ck_events_reminder_minutes",
        ),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_events_user_starts_at",
        "events",
        ["user_id", "starts_at"],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )

    op.create_table(
        "notifications",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reminder_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("dedup_key", sa.String(length=255), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("notification_type", sa.String(length=32), nullable=False),
        sa.Column("resource_type", sa.String(length=20), nullable=False),
        sa.Column("resource_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("action_url", sa.String(length=255), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="unread", nullable=False),
        sa.Column(
            "in_app_status", sa.String(length=16), server_default="delivered", nullable=False
        ),
        sa.Column(
            "email_status", sa.String(length=16), server_default="pending", nullable=False
        ),
        sa.Column(
            "push_status", sa.String(length=16), server_default="pending", nullable=False
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('unread', 'read', 'dismissed')",
            name="ck_notifications_status",
        ),
        sa.CheckConstraint(
            "in_app_status IN ('delivered', 'disabled')",
            name="ck_notifications_in_app_status",
        ),
        sa.CheckConstraint(
            "email_status IN ('pending', 'sent', 'failed', 'skipped', 'disabled')",
            name="ck_notifications_email_status",
        ),
        sa.CheckConstraint(
            "push_status IN ('pending', 'sent', 'failed', 'skipped', 'disabled')",
            name="ck_notifications_push_status",
        ),
        sa.ForeignKeyConstraint(["reminder_id"], ["reminders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "dedup_key", name="uq_notifications_user_dedup_key"),
    )
    op.create_index(
        "ix_notifications_user_status_created",
        "notifications",
        ["user_id", "status", "created_at"],
    )

    op.create_table(
        "push_subscriptions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh_key", sa.Text(), nullable=False),
        sa.Column("auth_key", sa.Text(), nullable=False),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "endpoint", name="uq_push_subscriptions_user_endpoint"
        ),
    )
    op.create_index(
        "ix_push_subscriptions_user_active",
        "push_subscriptions",
        ["user_id", "is_active"],
    )


def downgrade() -> None:
    op.drop_index("ix_push_subscriptions_user_active", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")

    op.drop_index("ix_notifications_user_status_created", table_name="notifications")
    op.drop_table("notifications")

    op.drop_index("ix_events_user_starts_at", table_name="events")
    op.drop_table("events")

    op.drop_constraint(
        "ck_user_preferences_task_lead_hours", "user_preferences", type_="check"
    )
    op.drop_constraint(
        "ck_user_preferences_event_lead_minutes", "user_preferences", type_="check"
    )
    op.drop_constraint(
        "ck_user_preferences_bill_lead_days", "user_preferences", type_="check"
    )
    op.drop_column("user_preferences", "quiet_hours_end")
    op.drop_column("user_preferences", "quiet_hours_start")
    op.drop_column("user_preferences", "quiet_hours_enabled")
    op.drop_column("user_preferences", "task_lead_hours")
    op.drop_column("user_preferences", "event_lead_minutes")
    op.drop_column("user_preferences", "bill_lead_days")
    op.drop_column("user_preferences", "in_app_notifications_enabled")
