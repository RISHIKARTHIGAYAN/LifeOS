from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db_session
from app.models.user import User
from app.schemas.document import (
    ExtractionConfirmRequest,
    ExtractionConfirmResponse,
    ExtractionRead,
    ExtractionUpdateRequest,
)
from app.services.extraction_service import ExtractionService

router = APIRouter(prefix="/extractions", tags=["Extractions"])


@router.patch("/{extraction_id}", response_model=ExtractionRead)
async def update_extraction(
    extraction_id: UUID,
    payload: ExtractionUpdateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ExtractionRead:
    service = ExtractionService(session)
    return await service.update_extraction(current_user, extraction_id, payload)


@router.post("/{extraction_id}/confirm", response_model=ExtractionConfirmResponse)
async def confirm_extraction(
    extraction_id: UUID,
    payload: ExtractionConfirmRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ExtractionConfirmResponse:
    service = ExtractionService(session)
    return await service.confirm_extraction(current_user, extraction_id, payload)


@router.post("/{extraction_id}/reject", response_model=ExtractionRead)
async def reject_extraction(
    extraction_id: UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> ExtractionRead:
    service = ExtractionService(session)
    return await service.reject_extraction(current_user, extraction_id)
