import logging
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.llm import LLMProvider, LLMUnavailableError, LLMValidationError
from app.core.ocr import OCRProvider, OCRUnavailableError, extract_document_text
from app.core.storage import StorageClient
from app.models.background_job import BackgroundJob
from app.models.document_extraction import DocumentExtraction
from app.repositories.document_repository import DocumentRepository
from app.repositories.job_repository import JobRepository
from app.repositories.user_repository import UserRepository

logger = logging.getLogger(__name__)


async def _persist_extracted_text_before_llm(doc_repo, doc, text, session):
    """Persist OCR-extracted text as a pending_review extraction record before LLM attempt."""
    existing = await doc_repo.get_latest_extraction(doc.user_id, doc.id)
    if existing is not None and existing.status in ("pending_review", "failed"):
        existing.raw_text_excerpt = text
        existing.status = "pending_review"
        await session.flush()
        return

    extraction = DocumentExtraction(
        document_id=doc.id,
        user_id=doc.user_id,
        provider="ocr_pipeline",
        model_name="native_ocr",
        raw_text_excerpt=text,
        extracted_json={},
        confidence_scores={},
        overall_confidence=None,
        status="pending_review",
        error_message=None,
    )
    await doc_repo.create_extraction(extraction)


async def process_extraction_job(
    *,
    session: AsyncSession,
    job: BackgroundJob,
    storage: StorageClient,
    ocr_provider: OCRProvider,
    llm_provider: LLMProvider,
) -> None:
    """Process a single claimed extract_document job safely without logging document PII."""
    doc_repo = DocumentRepository(session)
    job_repo = JobRepository(session)
    user_repo = UserRepository(session)

    raw_doc_id = job.payload.get("document_id")
    if not raw_doc_id:
        await job_repo.mark_failed_or_retry(job, error_message="Missing document_id in job")
        await session.commit()
        return

    doc_id = UUID(str(raw_doc_id))
    doc = await doc_repo.get_by_id_unscoped(doc_id)
    if doc is None or doc.deleted_at is not None:
        await job_repo.mark_completed(job)
        await session.commit()
        return

    user = await user_repo.get_by_id(doc.user_id)
    user_currency = user.preferences.currency_code if user else "INR"
    user_locale = user.preferences.locale if user else "en-IN"

    doc.extraction_status = "processing"
    await session.flush()

    try:
        file_bytes = await storage.download_bytes(doc.storage_key)
        text, _used_ocr = await extract_document_text(
            file_bytes=file_bytes,
            mime_type=doc.mime_type,
            ocr_provider=ocr_provider,
        )
        if not text.strip():
            raise ValueError("No readable text could be extracted from document")

        # Persist extracted text before attempting LLM
        await _persist_extracted_text_before_llm(doc_repo, doc, text, session)

        result = await llm_provider.extract_document_fields(
            text=text,
            user_currency=user_currency,
            user_locale=user_locale,
        )

        # Re-check deletion status in case document was trashed/deleted during LLM call
        await session.refresh(doc)
        if doc.deleted_at is not None:
            await job_repo.mark_completed(job)
            await session.commit()
            return

        # Update existing record with LLM results
        extraction = await doc_repo.get_latest_extraction(doc.user_id, doc.id)
        if extraction is not None:
            extraction.raw_text_excerpt = text
            extraction.provider = result.provider
            extraction.model_name = result.model_name
            extraction.extracted_json = result.extracted.model_dump(mode="json")
            extraction.confidence_scores = result.confidence_scores
            extraction.overall_confidence = result.overall_confidence
            extraction.status = "pending_review"
            extraction.error_message = None

        doc.extraction_status = "pending_review"
        await job_repo.mark_completed(job)
        await session.commit()
        logger.info("Completed extraction job %s for document %s", job.id, doc.id)

    except (OCRUnavailableError, LLMUnavailableError, LLMValidationError, ValueError) as exc:
        safe_err = f"{exc.__class__.__name__}: {str(exc)[:180]}"
        logger.warning("Extraction job %s failed (%s)", job.id, safe_err)

        # If we have an existing extraction record (text was persisted before LLM),
        # preserve it and set status to pending_review for manual review.
        existing = await doc_repo.get_latest_extraction(doc.user_id, doc.id)
        if existing is not None:
            # Text was already persisted before LLM attempt; keep it and mark pending_review
            existing.status = "pending_review"
            if not existing.error_message:
                existing.error_message = (
                    "Automated extraction unavailable or failed. "
                    "Text extracted natively. Please enter details manually or retry LLM."
                )
            await session.commit()
        else:
            # No prior record – create a failed record since text wasn't extracted
            failed_record = DocumentExtraction(
                document_id=doc.id,
                user_id=doc.user_id,
                provider="pipeline",
                model_name="none",
                raw_text_excerpt=None,
                extracted_json={},
                confidence_scores={},
                overall_confidence=None,
                status="failed",
                error_message=(
                    "Automated extraction unavailable or failed. "
                    "Please enter details manually."
                ),
            )
            await doc_repo.create_extraction(failed_record)

        if await job_repo.mark_failed_or_retry(job, error_message=safe_err):
            doc.extraction_status = "queued"
        else:
            doc.extraction_status = "pending_review"

        await session.commit()

    except Exception as exc:
        safe_err = f"UnexpectedError: {exc.__class__.__name__}"
        logger.exception("Unexpected error in extraction job %s", job.id)
        will_retry = await job_repo.mark_failed_or_retry(job, error_message=safe_err)
        doc.extraction_status = "queued" if will_retry else "failed"
        await session.commit()


async def run_extraction_batch(
    *,
    session: AsyncSession,
    storage: StorageClient,
    ocr_provider: OCRProvider,
    llm_provider: LLMProvider,
    batch_size: int = 5,
) -> int:
    """Claim and process up to `batch_size` queued extract_document jobs."""
    job_repo = JobRepository(session)
    jobs = await job_repo.claim_due_jobs(
        batch_size=batch_size, job_type="extract_document"
    )
    await session.commit()

    for job in jobs:
        await process_extraction_job(
            session=session,
            job=job,
            storage=storage,
            ocr_provider=ocr_provider,
            llm_provider=llm_provider,
        )
    return len(jobs)
