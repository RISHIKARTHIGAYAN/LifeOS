from uuid import UUID

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dates import utc_now
from app.core.exceptions import AppError
from app.core.llm import ExtractionOutputSchema
from app.models.user import User
from app.repositories.audit_repository import AuditRepository
from app.repositories.document_repository import DocumentRepository
from app.schemas.document import (
    ExtractionConfirmRequest,
    ExtractionConfirmResponse,
    ExtractionRead,
    ExtractionUpdateRequest,
)
from app.services.bill_service import BillService
from app.services.reminder_service import ReminderService
from app.services.task_service import TaskService


class ExtractionService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = DocumentRepository(session)
        self._audit = AuditRepository(session)

    async def get_latest_for_document(
        self, user: User, document_id: UUID
    ) -> ExtractionRead:
        doc = await self._repo.get_by_id(user.id, document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        extraction = await self._repo.get_latest_extraction(user.id, doc.id)
        if extraction is None:
            raise AppError(
                code="NOT_FOUND",
                message="No extraction result found for this document",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return ExtractionRead.model_validate(extraction)

    async def update_extraction(
        self, user: User, extraction_id: UUID, payload: ExtractionUpdateRequest
    ) -> ExtractionRead:
        extraction = await self._repo.get_extraction_by_id(
            user.id, extraction_id, for_update=True
        )
        if extraction is None:
            raise AppError(
                code="NOT_FOUND",
                message="Extraction not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if extraction.status != "pending_review":
            raise AppError(
                code="INVALID_STATE",
                message=f"Cannot edit extraction with status '{extraction.status}'",
                status_code=status.HTTP_409_CONFLICT,
            )

        validated = ExtractionOutputSchema.model_validate(payload.extracted_json)
        extraction.extracted_json = validated.model_dump(mode="json")
        await self._session.commit()
        await self._session.refresh(extraction)
        return ExtractionRead.model_validate(extraction)

    async def reject_extraction(self, user: User, extraction_id: UUID) -> ExtractionRead:
        extraction = await self._repo.get_extraction_by_id(
            user.id, extraction_id, for_update=True
        )
        if extraction is None:
            raise AppError(
                code="NOT_FOUND",
                message="Extraction not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if extraction.status == "confirmed":
            raise AppError(
                code="INVALID_STATE",
                message="Cannot reject an already confirmed extraction",
                status_code=status.HTTP_409_CONFLICT,
            )

        doc = await self._repo.get_by_id(user.id, extraction.document_id)
        now = utc_now()
        extraction.status = "rejected"
        extraction.reviewed_at = now
        if doc is not None:
            doc.extraction_status = "rejected"

        await self._audit.record(
            user_id=user.id,
            action="extraction.rejected",
            resource_type="document_extraction",
            resource_id=extraction.id,
            metadata={"document_id": str(extraction.document_id)},
        )
        await self._session.commit()
        await self._session.refresh(extraction)
        return ExtractionRead.model_validate(extraction)

    async def confirm_extraction(
        self, user: User, extraction_id: UUID, payload: ExtractionConfirmRequest
    ) -> ExtractionConfirmResponse:
        extraction = await self._repo.get_extraction_by_id(
            user.id, extraction_id, for_update=True
        )
        if extraction is None:
            raise AppError(
                code="NOT_FOUND",
                message="Extraction not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if extraction.status == "confirmed":
            raise AppError(
                code="ALREADY_CONFIRMED",
                message="This extraction has already been confirmed",
                status_code=status.HTTP_409_CONFLICT,
            )
        if extraction.status == "failed":
            raise AppError(
                code="INVALID_STATE",
                message="Cannot confirm a failed extraction",
                status_code=status.HTTP_409_CONFLICT,
            )

        doc = await self._repo.get_by_id(user.id, extraction.document_id)
        if doc is None:
            raise AppError(
                code="NOT_FOUND",
                message="Parent document not found",
                status_code=status.HTTP_404_NOT_FOUND,
            )

        if payload.extracted_json is not None:
            validated = ExtractionOutputSchema.model_validate(payload.extracted_json)
            extraction.extracted_json = validated.model_dump(mode="json")

        if payload.update_document is not None:
            patch = payload.update_document
            if patch.title is not None:
                doc.title = patch.title
            if patch.document_type is not None:
                doc.document_type = patch.document_type
            if "document_date" in patch.model_fields_set:
                doc.document_date = patch.document_date
            if "expiry_date" in patch.model_fields_set:
                doc.expiry_date = patch.expiry_date

        created_bill_id: UUID | None = None
        created_task_id: UUID | None = None
        created_reminder_id: UUID | None = None

        if payload.create_bill is not None:
            bill_payload = payload.create_bill.model_copy(
                update={"document_id": doc.id}
            )
            bill = await BillService(self._session).create_bill(user, bill_payload)
            created_bill_id = bill.id

        if payload.create_task is not None:
            task_payload = payload.create_task.model_copy(
                update={
                    "document_id": doc.id,
                    "bill_id": payload.create_task.bill_id or created_bill_id,
                }
            )
            task = await TaskService(self._session).create_task(user, task_payload)
            created_task_id = task.id

        if payload.create_reminder is not None:
            rem_payload = payload.create_reminder
            if rem_payload.entity_id is None:
                if created_bill_id is not None:
                    rem_payload = rem_payload.model_copy(
                        update={"entity_type": "bill", "entity_id": created_bill_id}
                    )
                elif created_task_id is not None:
                    rem_payload = rem_payload.model_copy(
                        update={"entity_type": "task", "entity_id": created_task_id}
                    )
                else:
                    rem_payload = rem_payload.model_copy(
                        update={"entity_type": "document", "entity_id": doc.id}
                    )
            reminder = await ReminderService(self._session).create_reminder(
                user, rem_payload
            )
            created_reminder_id = reminder.id

        now = utc_now()
        extraction.status = "confirmed"
        extraction.reviewed_at = now
        doc.extraction_status = "confirmed"

        await self._audit.record(
            user_id=user.id,
            action="extraction.confirmed",
            resource_type="document_extraction",
            resource_id=extraction.id,
            metadata={
                "document_id": str(doc.id),
                "created_bill_id": str(created_bill_id) if created_bill_id else None,
                "created_task_id": str(created_task_id) if created_task_id else None,
                "created_reminder_id": (
                    str(created_reminder_id) if created_reminder_id else None
                ),
            },
        )
        await self._session.commit()

        return ExtractionConfirmResponse(
            extraction_id=extraction.id,
            document_id=doc.id,
            status="confirmed",
            created_bill_id=created_bill_id,
            created_task_id=created_task_id,
            created_reminder_id=created_reminder_id,
        )
