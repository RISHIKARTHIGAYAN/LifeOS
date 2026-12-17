from datetime import datetime
from uuid import UUID

from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document
from app.models.document_extraction import DocumentExtraction


class DocumentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID, document_id: UUID) -> Document | None:
        stmt = select(Document).where(
            Document.id == document_id,
            Document.user_id == user_id,
            Document.deleted_at.is_(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_unscoped(self, document_id: UUID) -> Document | None:
        """Used only by the background worker after claiming a user-scoped job."""
        stmt = select(Document).where(
            Document.id == document_id,
            Document.deleted_at.is_(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_documents(
        self,
        user_id: UUID,
        *,
        document_type: str | None = None,
        extraction_status: str | None = None,
        search: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Document], int]:
        filters = [Document.user_id == user_id, Document.deleted_at.is_(None)]
        if document_type:
            filters.append(Document.document_type == document_type)
        if extraction_status:
            filters.append(Document.extraction_status == extraction_status)
        if search:
            pattern = f"%{search.strip()}%"
            filters.append(
                or_(
                    Document.title.ilike(pattern),
                    Document.original_filename.ilike(pattern),
                    Document.notes.ilike(pattern),
                )
            )

        count_stmt = select(func.count(Document.id)).where(*filters)
        total = int((await self._session.execute(count_stmt)).scalar_one())

        stmt = (
            select(Document)
            .where(*filters)
            .order_by(desc(Document.created_at))
            .limit(limit)
            .offset(offset)
        )
        items = list((await self._session.execute(stmt)).scalars().all())
        return items, total

    async def create(self, document: Document) -> Document:
        self._session.add(document)
        await self._session.flush()
        return document

    async def get_latest_extraction(
        self, user_id: UUID, document_id: UUID
    ) -> DocumentExtraction | None:
        stmt = (
            select(DocumentExtraction)
            .where(
                DocumentExtraction.document_id == document_id,
                DocumentExtraction.user_id == user_id,
            )
            .order_by(desc(DocumentExtraction.created_at))
            .limit(1)
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_extraction_by_id(
        self, user_id: UUID, extraction_id: UUID, *, for_update: bool = False
    ) -> DocumentExtraction | None:
        stmt = select(DocumentExtraction).where(
            DocumentExtraction.id == extraction_id,
            DocumentExtraction.user_id == user_id,
        )
        if for_update:
            stmt = stmt.with_for_update()
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def count_pending_extractions(self, user_id: UUID) -> int:
        stmt = (
            select(func.count(DocumentExtraction.id))
            .join(Document, DocumentExtraction.document_id == Document.id)
            .where(
                DocumentExtraction.user_id == user_id,
                DocumentExtraction.status == "pending_review",
                Document.deleted_at.is_(None),
            )
        )
        return int((await self._session.execute(stmt)).scalar_one())

    async def get_trashed_by_id(
        self, user_id: UUID, document_id: UUID
    ) -> Document | None:
        stmt = select(Document).where(
            Document.id == document_id,
            Document.user_id == user_id,
            Document.deleted_at.is_not(None),
        )
        result = await self._session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_trashed(
        self, user_id: UUID, *, limit: int = 50, offset: int = 0
    ) -> tuple[list[Document], int]:
        base = select(Document).where(
            Document.user_id == user_id,
            Document.deleted_at.is_not(None),
        )
        total = int(
            (
                await self._session.execute(
                    select(func.count()).select_from(base.subquery())
                )
            ).scalar_one()
        )
        rows = (
            await self._session.execute(
                base.order_by(Document.deleted_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).scalars().all()
        return list(rows), total

    async def list_expired_trashed(
        self, cutoff: datetime, *, limit: int = 100
    ) -> list[Document]:
        stmt = (
            select(Document)
            .where(
                Document.deleted_at.is_not(None),
                Document.deleted_at <= cutoff,
            )
            .order_by(Document.deleted_at.asc())
            .limit(limit)
        )
        return list((await self._session.execute(stmt)).scalars().all())

    async def create_extraction(
        self, extraction: DocumentExtraction
    ) -> DocumentExtraction:
        self._session.add(extraction)
        await self._session.flush()
        return extraction
