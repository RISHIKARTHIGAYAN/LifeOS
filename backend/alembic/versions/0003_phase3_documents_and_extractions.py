"""Phase 3: documents, document_extractions, and FK links from Phase 2 tables

Revision ID: 0003_phase3_documents
Revises: 0002_phase2_core_ops
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_phase3_documents"
down_revision: str | Sequence[str] | None = "0002_phase2_core_ops"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "documents",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=100), nullable=False),
        sa.Column("file_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("sha256_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "document_type", sa.String(length=32), server_default="other", nullable=False
        ),
        sa.Column(
            "extraction_status",
            sa.String(length=24),
            server_default="not_requested",
            nullable=False,
        ),
        sa.Column("document_date", sa.Date(), nullable=True),
        sa.Column("expiry_date", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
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
            "file_size_bytes > 0 AND file_size_bytes <= 10485760",
            name="ck_documents_file_size",
        ),
        sa.CheckConstraint(
            "document_type IN ('bill', 'receipt', 'warranty', 'insurance', "
            "'id_reference', 'vehicle', 'education', 'medical', 'other')",
            name="ck_documents_document_type",
        ),
        sa.CheckConstraint(
            "extraction_status IN ('not_requested', 'queued', 'processing', "
            "'pending_review', 'confirmed', 'rejected', 'failed')",
            name="ck_documents_extraction_status",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index(
        "ix_documents_user_created_at",
        "documents",
        ["user_id", "created_at"],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "ix_documents_user_expiry_date",
        "documents",
        ["user_id", "expiry_date"],
        postgresql_where=sa.text("deleted_at IS NULL AND expiry_date IS NOT NULL"),
    )

    op.create_table(
        "document_extractions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("model_name", sa.String(length=100), nullable=False),
        sa.Column("raw_text_excerpt", sa.Text(), nullable=True),
        sa.Column(
            "extracted_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        sa.Column(
            "confidence_scores",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="{}",
            nullable=False,
        ),
        sa.Column("overall_confidence", sa.Numeric(precision=4, scale=3), nullable=True),
        sa.Column(
            "status", sa.String(length=24), server_default="pending_review", nullable=False
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(
            "status IN ('pending_review', 'confirmed', 'rejected', 'failed')",
            name="ck_document_extractions_status",
        ),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_document_extractions_doc_created",
        "document_extractions",
        ["document_id", "created_at"],
    )
    op.create_index(
        "ix_document_extractions_user_pending",
        "document_extractions",
        ["user_id", "status"],
        postgresql_where=sa.text("status = 'pending_review'"),
    )

    op.create_foreign_key(
        "fk_bills_document_id",
        "bills",
        "documents",
        ["document_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_bill_payments_document_id",
        "bill_payments",
        "documents",
        ["document_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_tasks_document_id",
        "tasks",
        "documents",
        ["document_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_tasks_document_id", "tasks", type_="foreignkey")
    op.drop_constraint("fk_bill_payments_document_id", "bill_payments", type_="foreignkey")
    op.drop_constraint("fk_bills_document_id", "bills", type_="foreignkey")

    op.drop_index("ix_document_extractions_user_pending", table_name="document_extractions")
    op.drop_index("ix_document_extractions_doc_created", table_name="document_extractions")
    op.drop_table("document_extractions")

    op.drop_index("ix_documents_user_expiry_date", table_name="documents")
    op.drop_index("ix_documents_user_created_at", table_name="documents")
    op.drop_table("documents")
