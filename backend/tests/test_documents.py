from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.audit_log import AuditLog
from app.models.background_job import BackgroundJob
from tests.conftest import TEST_DATABASE_URL, TEST_JWT_SECRET, make_hs256_token

SAMPLE_PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF"
SAMPLE_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde"
)


@pytest.fixture(autouse=True)
def isolated_local_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    storage_dir = tmp_path / "vault"
    storage_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("LOCAL_SIGNED_URL_SECRET", "test-signed-url-secret-32-bytes-long")
    from app.core.config import get_settings

    get_settings.cache_clear()
    return storage_dir


@pytest.mark.asyncio
async def test_document_upload_list_update_download_delete_and_isolation(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    tok_a = make_hs256_token(user_id=user_a, email="va@example.com")
    tok_b = make_hs256_token(user_id=user_b, email="vb@example.com")
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # Unauthenticated upload blocked
    unauth = await client.post(
        "/api/v1/documents",
        files={"file": ("bill.pdf", SAMPLE_PDF, "application/pdf")},
    )
    assert unauth.status_code == 401

    # Upload valid PDF with auto_extract=true
    up_resp = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("bescom_dec.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "BESCOM Dec Bill", "document_type": "bill", "auto_extract": "true"},
    )
    assert up_resp.status_code == 201
    doc = up_resp.json()
    assert doc["title"] == "BESCOM Dec Bill"
    assert doc["document_type"] == "bill"
    assert doc["extraction_status"] == "queued"

    # Background job + audit log created
    jobs = (
        await db_session.execute(
            select(BackgroundJob).where(BackgroundJob.user_id == user_a)
        )
    ).scalars().all()
    assert len(jobs) == 1
    assert jobs[0].job_type == "extract_document"

    # Upload PNG with auto_extract=false
    png_resp = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("warranty.png", SAMPLE_PNG, "image/png")},
        data={"title": "Laptop Warranty", "document_type": "warranty", "auto_extract": "false"},
    )
    assert png_resp.status_code == 201
    assert png_resp.json()["extraction_status"] == "not_requested"

    # Filter & search
    filtered = await client.get(
        "/api/v1/documents?document_type=bill&q=BESCOM", headers=headers_a
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["id"] == doc["id"]

    # Rename / update metadata
    patch_resp = await client.patch(
        f"/api/v1/documents/{doc['id']}",
        headers=headers_a,
        json={"title": "BESCOM December 2026", "notes": "Paid via UPI"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["title"] == "BESCOM December 2026"

    # Signed download URL
    dl_resp = await client.get(
        f"/api/v1/documents/{doc['id']}/download-url", headers=headers_a
    )
    assert dl_resp.status_code == 200
    signed_url = dl_resp.json()["url"]
    assert dl_resp.json()["expires_in"] == 120

    # Valid signed URL serves content; tampered signature rejected with 403
    content_resp = await client.get(signed_url, headers=headers_a)
    assert content_resp.status_code == 200
    assert content_resp.content == SAMPLE_PDF

    tampered = await client.get(f"{signed_url}0", headers=headers_a)
    assert tampered.status_code == 403

    # Cross-user isolation (IDOR checks)
    assert (
        await client.get(f"/api/v1/documents/{doc['id']}", headers=headers_b)
    ).status_code == 404
    assert (
        await client.patch(
            f"/api/v1/documents/{doc['id']}",
            headers=headers_b,
            json={"title": "Hacked"},
        )
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/documents/{doc['id']}/download-url", headers=headers_b)
    ).status_code == 404
    assert (
        await client.delete(f"/api/v1/documents/{doc['id']}", headers=headers_b)
    ).status_code == 404

    # Delete removes storage object and soft-deletes DB row
    del_resp = await client.delete(f"/api/v1/documents/{doc['id']}", headers=headers_a)
    assert del_resp.status_code == 204
    assert (
        await client.get(f"/api/v1/documents/{doc['id']}", headers=headers_a)
    ).status_code == 404

    audit_actions = (
        await db_session.execute(
            select(AuditLog.action).where(AuditLog.user_id == user_a)
        )
    ).scalars().all()
    assert "document.uploaded" in audit_actions
    assert "document.download_url_issued" in audit_actions
    assert "document.deleted" in audit_actions
    assert Settings(
        environment="test",
        database_url=TEST_DATABASE_URL,
        jwt_secret_key=TEST_JWT_SECRET,
    ).local_storage_dir == str(tmp_path / "vault")


@pytest.mark.asyncio
async def test_upload_cleans_up_storage_if_db_commit_fails(
    client: AsyncClient, tmp_path: Path
) -> None:
    token = make_hs256_token(user_id=uuid4(), email="orphan@example.com")
    storage_dir = tmp_path / "vault"

    with (
        patch(
            "app.repositories.document_repository.DocumentRepository.create",
            side_effect=RuntimeError("Simulated DB failure"),
        ),
        pytest.raises(RuntimeError, match="Simulated DB failure"),
    ):
        await client.post(
            "/api/v1/documents",
            headers={"Authorization": f"Bearer {token}"},
            files={"file": ("test.pdf", SAMPLE_PDF, "application/pdf")},
        )
    # Ensure no orphaned file remains in storage
    assert list(storage_dir.rglob("*.pdf")) == []


@pytest.mark.asyncio
async def test_document_trash_list_restore_permanent_delete_and_empty(
    client: AsyncClient,
) -> None:
    user_a = uuid4()
    user_b = uuid4()
    token_a = make_hs256_token(user_id=user_a, email="a-trash@example.com")
    token_b = make_hs256_token(user_id=user_b, email="b-trash@example.com")
    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Empty trash initially returns 200 (not 422 from /{document_id} route shadowing)
    empty_resp = await client.get("/api/v1/documents/trash", headers=headers_a)
    assert empty_resp.status_code == 200
    assert empty_resp.json() == {"items": [], "total": 0}

    # Upload two documents for user A
    up1 = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("doc1.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "Doc One", "document_type": "bill"},
    )
    assert up1.status_code == 201
    doc1_id = up1.json()["id"]

    up2 = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("doc2.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "Doc Two", "document_type": "receipt"},
    )
    assert up2.status_code == 201
    doc2_id = up2.json()["id"]

    # Soft delete both
    del1 = await client.delete(f"/api/v1/documents/{doc1_id}", headers=headers_a)
    assert del1.status_code == 204
    del2 = await client.delete(f"/api/v1/documents/{doc2_id}", headers=headers_a)
    assert del2.status_code == 204

    # List trash for user A returns both; user B sees empty
    trash_a = await client.get("/api/v1/documents/trash", headers=headers_a)
    assert trash_a.status_code == 200
    assert trash_a.json()["total"] == 2
    assert {item["title"] for item in trash_a.json()["items"]} == {"Doc One", "Doc Two"}

    trash_b = await client.get("/api/v1/documents/trash", headers=headers_b)
    assert trash_b.status_code == 200
    assert trash_b.json() == {"items": [], "total": 0}

    # Restore doc1
    restored = await client.post(f"/api/v1/documents/{doc1_id}/restore", headers=headers_a)
    assert restored.status_code == 200
    assert restored.json()["id"] == doc1_id

    # Signed URL after restore returns original PDF bytes without Authorization header
    dl_meta = await client.get(f"/api/v1/documents/{doc1_id}/download-url", headers=headers_a)
    assert dl_meta.status_code == 200
    preview_resp = await client.get(dl_meta.json()["url"])
    assert preview_resp.status_code == 200
    assert preview_resp.headers["content-type"] == "application/pdf"
    assert preview_resp.content == SAMPLE_PDF

    # Empty remaining trash (doc2)
    emptied = await client.delete("/api/v1/documents/trash", headers=headers_a)
    assert emptied.status_code == 200
    assert emptied.json() == {"deleted_count": 1}

    # Trash is now empty
    after_empty = await client.get("/api/v1/documents/trash", headers=headers_a)
    assert after_empty.status_code == 200
    assert after_empty.json() == {"items": [], "total": 0}
