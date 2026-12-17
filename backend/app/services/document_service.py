import contextlib
from datetime import date
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.dates import utc_now
from app.core.exceptions import AppError
from app.core.file_validation import build_storage_key, validate_upload_bytes
from app.core.storage import LocalFilesystemStorageClient, StorageClient
from app.models.document import Document
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.document_repository import DocumentRepository
from app.repositories.job_repository import JobRepository
from app.schemas.document import (
    DocumentExtractionSummary,
    DocumentRead,
    DocumentUpdate,
    ExtractionTriggerResponse,
    SignedDownloadUrlResponse,
)


def serialize_document(
    document: Document,
    latest_extraction=None,
) -> DocumentRead:
    summary = (
        DocumentExtractionSummary.model_validate(latest_extraction)
        if latest_extraction is not None
        else None
    )
    return DocumentRead(
        id=document.id,
        user_id=document.user_id,
        title=document.title,
        original_filename=document.original_filename,
        mime_type=document.mime_type,
        file_size_bytes=document.file_size_bytes,
        sha256_hash=document.sha256_hash,
        document_type=document.document_type,
        extraction_status=document.extraction_status,
        document_date=document.document_date,
        expiry_date=document.expiry_date,
        notes=document.notes,
        created_at=document.created_at,
        updated_at=document.updated_at,
        latest_extraction=summary,
    )


class DocumentService:
    def __init__(
        self,
        session: AsyncSession,
        storage: StorageClient,
        settings: Settings,
    ) -> None:
        self._session = session
        self._storage = storage
        self._settings = settings
        self._repo = DocumentRepository(session)
        self._jobs = JobRepository(session)
        self._audit = AuditRepository(session)

    async def list_documents(
        self,
        user: User,
        *,
        document_type: str | None = None,
        extraction_status: str | None = None,
        search: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[DocumentRead], int]:
        docs, total = await self._repo.list_documents(
            user.id,
            document_type=document_type,
            extraction_status=extraction_status,
            search=search,
            limit=limit,
            offset=offset,
        )
        results: list[DocumentRead] = []
        for doc in docs:
            latest = await self._repo.get_latest_extraction(user.id, doc.id)
            results.append(serialize_document(doc, latest))
        return results, total

    async def get_document(self, user: User, document_id: UUID) -> DocumentRead:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        latest = await self._repo.get_latest_extraction(user.id, doc.id)
        return serialize_document(doc, latest)

    async def upload_document(
        self,
        user: User,
        *,
        file_bytes: bytes,
        raw_filename: str | None,
        declared_mime: str | None,
        title: str | None = None,
        document_type: str = "other",
        document_date: date | None = None,
        expiry_date: date | None = None,
        notes: str | None = None,
        auto_extract: bool | None = None,
    ) -> DocumentRead:
        validated = validate_upload_bytes(
            data=file_bytes,
            raw_filename=raw_filename,
            declared_mime=declared_mime,
            max_bytes=self._settings.max_upload_size_bytes,
        )

        doc_id = uuid4()
        storage_key = build_storage_key(user.id, doc_id, validated.canonical_ext)
        display_title = (title or "").strip() or validated.sanitized_filename[:200]

        should_extract = (
            auto_extract
            if auto_extract is not None
            else user.preferences.ai_auto_extract_enabled
        )
        initial_status = "queued" if should_extract else "not_requested"

        await self._storage.upload_bytes(storage_key, file_bytes, validated.mime_type)

        try:
            doc = Document(
                id=doc_id,
                user_id=user.id,
                title=display_title,
                original_filename=validated.sanitized_filename,
                mime_type=validated.mime_type,
                file_size_bytes=validated.file_size_bytes,
                storage_key=storage_key,
                sha256_hash=validated.sha256_hash,
                document_type=document_type,
                extraction_status=initial_status,
                document_date=document_date,
                expiry_date=expiry_date,
                notes=notes.strip() if notes else None,
            )
            await self._repo.create(doc)

            if should_extract:
                await self._jobs.enqueue(
                    user_id=user.id,
                    job_type="extract_document",
                    payload={"document_id": str(doc.id)},
                )

            await self._audit.record(
                user_id=user.id,
                action="document.uploaded",
                resource_type="document",
                resource_id=doc.id,
                metadata={
                    "mime_type": validated.mime_type,
                    "file_size_bytes": validated.file_size_bytes,
                    "document_type": document_type,
                },
            )
            await self._session.commit()
            await self._session.refresh(doc)
        except Exception:
            await self._session.rollback()
            with contextlib.suppress(Exception):
                await self._storage.delete_object(storage_key)
            raise

        return serialize_document(doc)

    async def update_document(
        self, user: User, document_id: UUID, payload: DocumentUpdate
    ) -> DocumentRead:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        fields_set = payload.model_fields_set
        if "title" in fields_set and payload.title is not None:
            doc.title = payload.title
        if "document_type" in fields_set and payload.document_type is not None:
            doc.document_type = payload.document_type
        if "document_date" in fields_set:
            doc.document_date = payload.document_date
        if "expiry_date" in fields_set:
            doc.expiry_date = payload.expiry_date
        if "notes" in fields_set:
            doc.notes = payload.notes.strip() if payload.notes else None

        await self._session.commit()
        await self._session.refresh(doc)
        latest = await self._repo.get_latest_extraction(user.id, doc.id)
        return serialize_document(doc, latest)

    async def create_download_url(
        self, user: User, document_id: UUID
    ) -> SignedDownloadUrlResponse:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        ttl = self._settings.signed_url_ttl_seconds
        url = await self._storage.create_signed_url(
            doc.storage_key,
            document_id=doc.id,
            user_id=user.id,
            expires_in=ttl,
        )
        await self._audit.record(
            user_id=user.id,
            action="document.download_url_issued",
            resource_type="document",
            resource_id=doc.id,
        )
        await self._session.commit()

        backend = (
            "local"
            if isinstance(self._storage, LocalFilesystemStorageClient)
            else "s3"
        )
        return SignedDownloadUrlResponse(url=url, expires_in=ttl, storage_backend=backend)

    async def get_local_signed_content(
        self,
        document_id: UUID,
        *,
        expires: int,
        sig: str,
        current_user: User | None = None,
    ) -> tuple[bytes, str, str]:
        if not isinstance(self._storage, LocalFilesystemStorageClient):
            raise AppError(
                code="NOT_FOUND",
                message="Local content endpoint is unavailable",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        doc = await self._repo.get_by_id_unscoped(document_id)
        if (
            doc is None
            or doc.deleted_at is not None
            or (current_user is not None and doc.user_id != current_user.id)
            or not self._storage.verify_token(
                document_id,
                doc.storage_key,
                expires,
                sig,
                user_id=doc.user_id,
            )
        ):
            raise AppError(
                code="FORBIDDEN",
                message="Invalid or expired signed document token",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        content = await self._storage.download_bytes(doc.storage_key)
        return content, doc.mime_type, doc.original_filename

    async def delete_document(self, user: User, document_id: UUID) -> None:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        doc.deleted_at = utc_now()
        await self._audit.record(
            user_id=user.id,
            action="document.deleted",
            resource_type="document",
            resource_id=doc.id,
        )
        await self._session.commit()

    async def list_trash(
        self, user: User, *, limit: int = 50, offset: int = 0
    ) -> tuple[list[Document], int]:
        return await self._repo.list_trashed(user.id, limit=limit, offset=offset)

    async def restore_document(self, user: User, document_id: UUID) -> Document:
        doc = await self._repo.get_trashed_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Trashed document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        doc.deleted_at = None
        await self._audit.record(
            user_id=user.id,
            action="document.restored",
            resource_type="document",
            resource_id=doc.id,
        )
        await self._session.commit()
        refreshed = await self._repo.get_by_id(user.id, document_id)
        return refreshed or doc

    async def permanently_delete_document(self, user: User, document_id: UUID) -> None:
        doc = await self._repo.get_trashed_by_id(user.id, document_id)
        if doc is None:
            active = await self._repo.get_by_id(user.id, document_id)
            if active is not None:
                raise AppError(
                    code="BAD_REQUEST",
                    message="Document must be moved to Trash before permanent deletion",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            existing_any = await self._repo.get_by_id_unscoped(document_id)
            if existing_any is not None and existing_any.user_id != user.id:
                raise AppError(
                    code="NOT_FOUND",
                    message="Trashed document not found",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            # Idempotent: already permanently deleted
            return

        await self._hard_delete_document(doc, actor_user_id=user.id)
        await self._session.commit()

    async def empty_trash(self, user: User) -> int:
        trashed, _ = await self._repo.list_trashed(user.id, limit=500, offset=0)
        count = 0
        for doc in trashed:
            await self._hard_delete_document(doc, actor_user_id=user.id)
            count += 1
        await self._session.commit()
        return count

    async def purge_expired_trash(self, *, retention_days: int = 30) -> int:
        from datetime import timedelta

        cutoff = utc_now() - timedelta(days=retention_days)
        expired = await self._repo.list_expired_trashed(cutoff, limit=200)
        count = 0
        for doc in expired:
            await self._hard_delete_document(doc, actor_user_id=doc.user_id)
            count += 1
        if count > 0:
            await self._session.commit()
        return count

    async def _hard_delete_document(self, doc: Document, *, actor_user_id: UUID) -> None:
        try:
            await self._storage.delete_object(doc.storage_key)
        except Exception:
            await self._jobs.enqueue(
                user_id=actor_user_id,
                job_type="delete_storage_object",
                payload={"storage_key": doc.storage_key, "document_id": str(doc.id)},
            )
        await self._audit.record(
            user_id=actor_user_id,
            action="document.permanently_deleted",
            resource_type="document",
            resource_id=doc.id,
        )
        await self._session.delete(doc)

    async def trigger_extraction(
        self, user: User, document_id: UUID
    ) -> ExtractionTriggerResponse:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if await self._jobs.has_active_document_job(doc.id):
            raise AppError(
                code="EXTRACTION_ALREADY_ACTIVE",
                message="An extraction job is already queued or processing for this document",
                status_code=status.HTTP_409_CONFLICT,
            )

        doc.extraction_status = "queued"
        job = await self._jobs.enqueue(
            user_id=user.id,
            job_type="extract_document",
            payload={"document_id": str(doc.id)},
        )
        await self._session.commit()
        return ExtractionTriggerResponse(
            document_id=doc.id,
            extraction_status=doc.extraction_status,
            job_id=job.id,
        )
