import hashlib
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.llm import (
    ExtractionOutputSchema,
    ExtractionResult,
    LLMUnavailableError,
)
from app.core.ocr import extract_document_text
from app.core.storage import LocalDevStorageClient
from app.models.background_job import BackgroundJob
from app.models.document import Document
from app.models.document_extraction import DocumentExtraction
from app.models.user import User
from app.models.user_preference import UserPreference
from app.workers.document_pipeline import run_extraction_batch
from tests.conftest import TEST_DATABASE_URL, TEST_JWT_SECRET, make_hs256_token
from tests.test_extractions_and_worker import _make_native_text_pdf_bytes


class _UnexpectedOCRProvider:
    async def extract_text(self, image_bytes: bytes) -> str:
        raise AssertionError("OCR fallback should not be invoked for native text PDF")


async def _create_user_doc_and_job(
    db_session: AsyncSession,
    *,
    pdf_bytes: bytes = b"%PDF-1.4 fake bytes",
    max_attempts: int = 3,
) -> tuple[User, Document, BackgroundJob]:
    user = User(
        email=f"phase8-{uuid4()}@example.com",
        role="user",
    )
    db_session.add(user)
    await db_session.flush()

    prefs = UserPreference(
        user_id=user.id,
        currency_code="INR",
        locale="en-IN",
    )
    db_session.add(prefs)

    doc = Document(
        user_id=user.id,
        original_filename="test_invoice.pdf",
        title="Test Invoice.pdf",
        document_type="bill",
        mime_type="application/pdf",
        file_size_bytes=len(pdf_bytes),
        sha256_hash=hashlib.sha256(pdf_bytes).hexdigest(),
        storage_key=f"docs/{user.id}/{uuid4()}.pdf",
        extraction_status="queued",
    )
    db_session.add(doc)
    await db_session.flush()

    job = BackgroundJob(
        user_id=user.id,
        job_type="extract_document",
        payload={"document_id": str(doc.id)},
        status="queued",
        attempts=0,
        max_attempts=max_attempts,
    )
    db_session.add(job)
    await db_session.commit()
    return user, doc, job


def _make_local_storage(storage_dir: Path) -> LocalDevStorageClient:
    storage_dir.mkdir(parents=True, exist_ok=True)
    return LocalDevStorageClient(
        Settings(
            environment="test",
            database_url=TEST_DATABASE_URL,
            jwt_secret_key=TEST_JWT_SECRET,
            local_storage_dir=str(storage_dir),
            local_signed_url_secret="test-signed-url-secret-32-bytes-long",
        )
    )


@pytest.mark.asyncio
async def test_pipeline_persists_text_before_llm_failure_and_retries(
    db_session: AsyncSession,
    tmp_path: Path,
) -> None:
    extracted_text = "INVOICE #12345 Vendor: Acme Corp Pvt Ltd Total: INR 2500.00"
    pdf_bytes = _make_native_text_pdf_bytes(extracted_text)
    user, doc, job = await _create_user_doc_and_job(
        db_session, pdf_bytes=pdf_bytes, max_attempts=3
    )

    storage = _make_local_storage(tmp_path / "vault_retry")
    await storage.upload_bytes(
        storage_key=doc.storage_key,
        data=pdf_bytes,
        content_type="application/pdf",
    )

    # Confirm real storage read + native PDF extraction (used_ocr=False)
    stored_bytes = await storage.download_bytes(doc.storage_key)
    assert stored_bytes == pdf_bytes
    ocr_provider = _UnexpectedOCRProvider()
    parsed_text, used_ocr = await extract_document_text(
        file_bytes=stored_bytes,
        mime_type="application/pdf",
        ocr_provider=ocr_provider,
    )
    assert used_ocr is False
    assert extracted_text in parsed_text

    llm_provider = AsyncMock()
    llm_provider.extract_document_fields.side_effect = LLMUnavailableError("Groq down")

    # Attempt 1: claim and process via run_extraction_batch -> LLM fails, job queued for retry
    processed = await run_extraction_batch(
        session=db_session,
        storage=storage,
        ocr_provider=ocr_provider,
        llm_provider=llm_provider,
    )
    assert processed == 1

    await db_session.refresh(job)
    await db_session.refresh(doc)
    assert job.status == "queued"
    assert job.attempts == 1
    assert doc.extraction_status == "queued"

    rows = (
        await db_session.execute(
            select(DocumentExtraction).where(DocumentExtraction.document_id == doc.id)
        )
    ).scalars().all()
    assert len(rows) == 1
    assert extracted_text in (rows[0].raw_text_excerpt or "")
    assert rows[0].status == "pending_review"

    # Attempt 2: make due for claim_due_jobs -> still retrying, text preserved, no duplicate rows
    job.run_after = datetime.now(UTC) - timedelta(seconds=1)
    await db_session.commit()
    processed = await run_extraction_batch(
        session=db_session,
        storage=storage,
        ocr_provider=ocr_provider,
        llm_provider=llm_provider,
    )
    assert processed == 1
    await db_session.refresh(job)
    assert job.status == "queued"
    assert job.attempts == 2

    # Attempt 3: final failure -> job dead_letter, doc & extraction remain pending_review
    job.run_after = datetime.now(UTC) - timedelta(seconds=1)
    await db_session.commit()
    processed = await run_extraction_batch(
        session=db_session,
        storage=storage,
        ocr_provider=ocr_provider,
        llm_provider=llm_provider,
    )
    assert processed == 1

    await db_session.refresh(job)
    await db_session.refresh(doc)
    assert job.status == "dead_letter"
    assert job.attempts == 3
    assert doc.extraction_status == "pending_review"

    rows = (
        await db_session.execute(
            select(DocumentExtraction).where(DocumentExtraction.document_id == doc.id)
        )
    ).scalars().all()
    assert len(rows) == 1
    assert extracted_text in (rows[0].raw_text_excerpt or "")
    assert rows[0].status == "pending_review"
    assert rows[0].error_message is not None


@pytest.mark.asyncio
async def test_pipeline_successful_llm_extraction_after_text_persistence(
    db_session: AsyncSession,
    tmp_path: Path,
) -> None:
    extracted_text = (
        "RECEIPT #98765 Merchant: Coffee House Indiranagar Total Amount: 350.00 INR"
    )
    pdf_bytes = _make_native_text_pdf_bytes(extracted_text)
    user, doc, job = await _create_user_doc_and_job(
        db_session, pdf_bytes=pdf_bytes, max_attempts=3
    )

    storage = _make_local_storage(tmp_path / "vault_success")
    await storage.upload_bytes(
        storage_key=doc.storage_key,
        data=pdf_bytes,
        content_type="application/pdf",
    )

    ocr_provider = _UnexpectedOCRProvider()
    llm_provider = AsyncMock()
    llm_provider.extract_document_fields.return_value = ExtractionResult(
        provider="groq",
        model_name="llama-test",
        extracted=ExtractionOutputSchema(
            document_type="receipt",
            vendor_name="Coffee House",
            document_date=date(2026, 12, 1),
            total_amount=Decimal("350.00"),
            currency="INR",
        ),
        confidence_scores={"vendor_name": 0.95, "total_amount": 0.98},
        overall_confidence=Decimal("0.965"),
    )

    processed = await run_extraction_batch(
        session=db_session,
        storage=storage,
        ocr_provider=ocr_provider,
        llm_provider=llm_provider,
    )
    assert processed == 1

    await db_session.refresh(job)
    await db_session.refresh(doc)
    assert job.status == "completed"
    assert job.attempts == 1
    assert doc.extraction_status == "pending_review"

    extraction = (
        await db_session.execute(
            select(DocumentExtraction).where(DocumentExtraction.document_id == doc.id)
        )
    ).scalar_one()
    assert extracted_text in (extraction.raw_text_excerpt or "")
    assert extraction.provider == "groq"
    assert extraction.status == "pending_review"
    assert extraction.extracted_json["vendor_name"] == "Coffee House"


@pytest.mark.asyncio
async def test_other_user_cannot_access_extracted_text_and_list_hides_text(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    user_a, doc_a, _ = await _create_user_doc_and_job(db_session)
    user_b = User(
        email=f"other-{uuid4()}@example.com",
        role="user",
    )
    db_session.add(user_b)
    await db_session.flush()
    db_session.add(
        UserPreference(user_id=user_b.id, currency_code="INR", locale="en-IN")
    )

    secret_text = "CONFIDENTIAL SALARY SLIP INR 150000"
    extraction = DocumentExtraction(
        document_id=doc_a.id,
        user_id=user_a.id,
        provider="ocr_pipeline",
        model_name="native_ocr",
        raw_text_excerpt=secret_text,
        extracted_json={},
        confidence_scores={},
        status="pending_review",
    )
    db_session.add(extraction)
    await db_session.commit()

    token_a = make_hs256_token(user_id=user_a.id, email=user_a.email)
    token_b = make_hs256_token(user_id=user_b.id, email=user_b.email)

    # Document list for user A must not expose raw_text_excerpt
    list_resp = await client.get(
        "/api/v1/documents",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert list_resp.status_code == 200
    assert secret_text not in list_resp.text

    # User A can access extraction text
    ext_resp_a = await client.get(
        f"/api/v1/documents/{doc_a.id}/extraction",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert ext_resp_a.status_code == 200
    assert secret_text in ext_resp_a.text

    # User B cannot access User A's extracted text via document extraction route
    ext_resp_b = await client.get(
        f"/api/v1/documents/{doc_a.id}/extraction",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert ext_resp_b.status_code in (403, 404)

    # User B cannot access/modify User A's extraction via /extractions/{id}
    patch_resp_b = await client.patch(
        f"/api/v1/extractions/{extraction.id}",
        headers={"Authorization": f"Bearer {token_b}"},
        json={"extracted_json": {}},
    )
    assert patch_resp_b.status_code in (403, 404)
