from datetime import date
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_storage
from app.core.config import Settings, get_settings
from app.core.storage import StorageClient
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.document import (
    DocumentCategory,
    DocumentRead,
    DocumentUpdate,
    ExtractionRead,
    ExtractionStatus,
    ExtractionTriggerResponse,
    SignedDownloadUrlResponse,
)
from app.services.document_service import DocumentService
from app.services.extraction_service import ExtractionService

router = APIRouter(prefix="/documents", tags=["Documents"])


@router.get("", response_model=PaginatedResponse[DocumentRead])
async def list_documents(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
    document_type: DocumentCategory | None = None,
    extraction_status: ExtractionStatus | None = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[DocumentRead]:
    service = DocumentService(session, storage, settings)
    items, total = await service.list_documents(
        current_user,
        document_type=document_type,
        extraction_status=extraction_status,
        search=q,
        limit=limit,
        offset=offset,
    )
    return PaginatedResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("", response_model=DocumentRead, status_code=status.HTTP_201_CREATED)
async def upload_document(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
    file: Annotated[UploadFile, File()],
    title: Annotated[str | None, Form(max_length=200)] = None,
    document_type: Annotated[DocumentCategory, Form()] = "other",
    document_date: Annotated[date | None, Form()] = None,
    expiry_date: Annotated[date | None, Form()] = None,
    notes: Annotated[str | None, Form(max_length=5000)] = None,
    auto_extract: Annotated[bool | None, Form()] = None,
) -> DocumentRead:
    file_bytes = await file.read()
    service = DocumentService(session, storage, settings)
    return await service.upload_document(
        current_user,
        file_bytes=file_bytes,
        raw_filename=file.filename,
        declared_mime=file.content_type,
        title=title,
        document_type=document_type,
        document_date=document_date,
        expiry_date=expiry_date,
        notes=notes,
        auto_extract=auto_extract,
    )


@router.get("/trash")
async def list_trashed_documents(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, Any]:
    from datetime import UTC, datetime

    service = DocumentService(session, storage, settings)
    docs, total = await service.list_trash(current_user, limit=limit, offset=offset)
    now = datetime.now(UTC)
    items = []
    for d in docs:
        deleted_at = d.deleted_at
        days_remaining = 30
        if deleted_at is not None:
            elapsed = (now - deleted_at).days
            days_remaining = max(0, 30 - elapsed)
        items.append(
            {
                "id": str(d.id),
                "title": d.title,
                "document_type": d.document_type,
                "file_name": d.original_filename,
                "deleted_at": deleted_at.isoformat() if deleted_at else None,
                "days_remaining": days_remaining,
            }
        )
    return {"items": items, "total": total}


@router.delete("/trash")
async def empty_document_trash(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, int]:
    service = DocumentService(session, storage, settings)
    deleted_count = await service.empty_trash(current_user)
    return {"deleted_count": deleted_count}


@router.get("/{document_id}", response_model=DocumentRead)
async def get_document(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DocumentRead:
    service = DocumentService(session, storage, settings)
    return await service.get_document(current_user, document_id)


@router.patch("/{document_id}", response_model=DocumentRead)
async def update_document(
    document_id: UUID,
    payload: DocumentUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DocumentRead:
    service = DocumentService(session, storage, settings)
    return await service.update_document(current_user, document_id, payload)


@router.post("/{document_id}/restore", response_model=DocumentRead)
async def restore_document(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DocumentRead:
    service = DocumentService(session, storage, settings)
    doc = await service.restore_document(current_user, document_id)
    return DocumentRead.model_validate(doc)


@router.delete("/{document_id}/permanent", status_code=status.HTTP_204_NO_CONTENT)
async def permanently_delete_document(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> None:
    service = DocumentService(session, storage, settings)
    await service.permanently_delete_document(current_user, document_id)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    service = DocumentService(session, storage, settings)
    await service.delete_document(current_user, document_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{document_id}/download-url", response_model=SignedDownloadUrlResponse)
async def get_document_download_url(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> SignedDownloadUrlResponse:
    service = DocumentService(session, storage, settings)
    return await service.create_download_url(current_user, document_id)


@router.get("/{document_id}/content")
async def get_local_signed_content(
    document_id: UUID,
    expires: Annotated[int, Query()],
    sig: Annotated[str, Query(min_length=32, max_length=128)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    """Serves HMAC-signed time-limited files when LocalDevStorageClient is active."""
    service = DocumentService(session, storage, settings)
    content, mime_type, filename = await service.get_local_signed_content(
        document_id, expires=expires, sig=sig
    )
    return Response(
        content=content,
        media_type=mime_type,
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{document_id}/extraction", response_model=ExtractionRead)
async def get_document_extraction(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ExtractionRead:
    service = ExtractionService(session)
    return await service.get_latest_for_document(current_user, document_id)


@router.post(
    "/{document_id}/extract",
    response_model=ExtractionTriggerResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def trigger_document_extraction(
    document_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    storage: Annotated[StorageClient, Depends(get_storage)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ExtractionTriggerResponse:
    service = DocumentService(session, storage, settings)
    return await service.trigger_extraction(current_user, document_id)
