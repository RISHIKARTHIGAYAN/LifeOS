import time
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.security import JWTService
from app.core.storage import LocalFilesystemStorageClient, get_storage_client
from app.models.audit_log import AuditLog
from app.models.document import Document
from app.models.refresh_token import RefreshToken
from app.models.user import User
from tests.conftest import TEST_DATABASE_URL

SAMPLE_PDF = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF"
PHASE3_JWT_SECRET = "phase3-jwt-secret-key-at-least-32-bytes-long"
PHASE3_STORAGE_SECRET = "phase3-storage-signing-secret-32-bytes-long"


@pytest.fixture
def phase3_dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    vault = tmp_path / "vault"
    exports = tmp_path / "exports"
    vault.mkdir(parents=True, exist_ok=True)
    exports.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(vault))
    monkeypatch.setenv("LOCAL_EXPORT_DIR", str(exports))
    monkeypatch.setenv("LOCAL_SIGNED_URL_SECRET", PHASE3_STORAGE_SECRET)
    get_settings.cache_clear()
    return vault, exports


def _use_phase3_settings(
    client: AsyncClient,
    vault: Path,
    exports: Path,
    *,
    environment: str = "production",
) -> Settings:
    settings = Settings(
        environment=environment,
        database_url=TEST_DATABASE_URL,
        jwt_secret_key=PHASE3_JWT_SECRET,
        storage_backend="local",
        local_storage_dir=str(vault),
        local_export_dir=str(exports),
        local_signed_url_secret=PHASE3_STORAGE_SECRET,
    )
    app = client._transport.app  # type: ignore[attr-defined]
    app.dependency_overrides[get_settings] = lambda: settings
    return settings


@pytest.mark.asyncio
async def test_filesystem_storage_production_and_security(phase3_dirs: tuple[Path, Path]) -> None:
    vault, _ = phase3_dirs

    # Missing/short secret rejected
    with pytest.raises(AppError) as exc_info:
        LocalFilesystemStorageClient(
            Settings(
                environment="production",
                local_storage_dir=str(vault),
                local_signed_url_secret="too-short",
            )
        )
    assert exc_info.value.code == "STORAGE_NOT_CONFIGURED"

    prod_settings = Settings(
        environment="production",
        storage_backend="local",
        local_storage_dir=str(vault),
        local_signed_url_secret=PHASE3_STORAGE_SECRET,
    )
    storage = get_storage_client(prod_settings)
    assert isinstance(storage, LocalFilesystemStorageClient)

    # Path traversal rejected (cross-platform: POSIX, Windows, UNC, encoded)
    malicious_keys = (
        "../escape.pdf",
        "/abs/path.pdf",
        "a/../../b.pdf",
        "..\\win.pdf",
        "C:\\Users\\victim\\secret.pdf",
        "C:relative.pdf",
        "\\\\server\\share\\file.pdf",
        "a/..\\../b.pdf",
        "a/../../../b.pdf",
        "%2e%2e/escape.pdf",
        "a/%2e%2e/b.pdf",
        "a%5c..%5cwin.pdf",
    )
    for bad_key in malicious_keys:
        with pytest.raises(AppError) as trav_exc:
            await storage.upload_bytes(bad_key, SAMPLE_PDF, "application/pdf")
        assert trav_exc.value.code == "INVALID_STORAGE_KEY"

    # Owner-bound signature verification & expiry
    owner_a = uuid4()
    owner_b = uuid4()
    doc_id = uuid4()
    key = f"{owner_a}/{doc_id}.pdf"
    await storage.upload_bytes(key, SAMPLE_PDF, "application/pdf")

    now_ts = int(time.time())
    sig_a = storage.sign_token(doc_id, key, now_ts + 60, user_id=owner_a)
    assert storage.verify_token(doc_id, key, now_ts + 60, sig_a, user_id=owner_a) is True
    assert storage.verify_token(doc_id, key, now_ts + 60, sig_a, user_id=owner_b) is False
    assert storage.verify_token(doc_id, key, now_ts - 1, sig_a, user_id=owner_a) is False


@pytest.mark.asyncio
async def test_deleted_document_signed_url_rejected_in_production(
    client: AsyncClient,
    db_session: AsyncSession,
    phase3_dirs: tuple[Path, Path],
) -> None:
    vault, exports = phase3_dirs
    settings = _use_phase3_settings(client, vault, exports, environment="production")

    await client.post(
        "/api/v1/auth/register",
        json={"email": "docowner@example.com", "password": "DocPassword1!"},
    )
    user = (
        await db_session.execute(select(User).where(User.email == "docowner@example.com"))
    ).scalar_one()
    user.email_verified = True
    await db_session.commit()

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "docowner@example.com", "password": "DocPassword1!"},
    )
    assert login_resp.status_code == 200
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    up_resp = await client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": ("lease.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "Lease", "document_type": "other", "auto_extract": "false"},
    )
    assert up_resp.status_code == 201
    doc_id = up_resp.json()["id"]

    dl_resp = await client.get(f"/api/v1/documents/{doc_id}/download-url", headers=headers)
    assert dl_resp.status_code == 200
    assert dl_resp.json()["storage_backend"] == "local"
    signed_url = dl_resp.json()["url"]

    assert (await client.get(signed_url, headers=headers)).status_code == 200

    # Delete document -> previously issued signed URL must be rejected
    del_resp = await client.delete(f"/api/v1/documents/{doc_id}", headers=headers)
    assert del_resp.status_code == 204
    assert (await client.get(signed_url, headers=headers)).status_code == 403
    assert settings.storage_backend == "local"


@pytest.mark.asyncio
async def test_account_deletion_password_confirmation_recent_auth_and_retry(
    client: AsyncClient,
    db_session: AsyncSession,
    phase3_dirs: tuple[Path, Path],
) -> None:
    vault, exports = phase3_dirs
    settings = _use_phase3_settings(client, vault, exports, environment="test")

    await client.post(
        "/api/v1/auth/register",
        json={"email": "purge@example.com", "password": "PurgePassword1!"},
    )
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "purge@example.com", "password": "PurgePassword1!"},
    )
    assert login_resp.status_code == 200
    access_token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    user = (
        await db_session.execute(select(User).where(User.email == "purge@example.com"))
    ).scalar_one()

    # Upload document & create export so both vault and export directories exist
    up_resp = await client.post(
        "/api/v1/documents",
        headers=headers,
        files={"file": ("id.pdf", SAMPLE_PDF, "application/pdf")},
        data={"title": "ID Card", "document_type": "id_reference", "auto_extract": "false"},
    )
    assert up_resp.status_code == 201
    assert (
        await client.post("/api/v1/settings/export", headers=headers, json={"format": "json"})
    ).status_code == 200

    # Missing current password rejected
    no_pw = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers,
        json={"confirmation": "DELETE MY ACCOUNT"},
    )
    assert no_pw.status_code == 401

    # Wrong current password rejected
    bad_pw = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers,
        json={"confirmation": "DELETE MY ACCOUNT", "current_password": "WrongPassword1!"},
    )
    assert bad_pw.status_code == 401

    # Bad confirmation rejected
    bad_conf = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers,
        json={"confirmation": "delete", "current_password": "PurgePassword1!"},
    )
    assert bad_conf.status_code == 422

    # Stale auth rejected even with right password
    stale_jwt, _ = JWTService(settings).create_access_token(
        user_id=user.id,
        email=user.email,
        auth_method="password",
        expires_delta=timedelta(minutes=30),
    )
    with patch("app.services.settings_service.time.time", return_value=time.time() + 3600):
        stale_resp = await client.request(
            "DELETE",
            "/api/v1/settings/account",
            headers={"Authorization": f"Bearer {stale_jwt}"},
            json={"confirmation": "DELETE MY ACCOUNT", "current_password": "PurgePassword1!"},
        )
        assert stale_resp.status_code == 403
        assert stale_resp.json()["error"]["code"] == "REAUTHENTICATION_REQUIRED"

    # Simulated storage failure aborts deletion cleanly, then retry succeeds
    with patch(
        "app.core.storage.LocalFilesystemStorageClient.delete_user_prefix",
        side_effect=RuntimeError("Transient IO error"),
    ), pytest.raises(RuntimeError, match="Transient IO error"):
        await client.request(
            "DELETE",
            "/api/v1/settings/account",
            headers=headers,
            json={"confirmation": "DELETE MY ACCOUNT", "current_password": "PurgePassword1!"},
        )

    assert (await db_session.execute(select(User).where(User.id == user.id))).scalar_one_or_none()

    # Retry succeeds and purges DB + storage + exports + refresh tokens
    retry_resp = await client.request(
        "DELETE",
        "/api/v1/settings/account",
        headers=headers,
        json={"confirmation": "DELETE MY ACCOUNT", "current_password": "PurgePassword1!"},
    )
    assert retry_resp.status_code == 204
    assert (
        await db_session.execute(select(User).where(User.id == user.id))
    ).scalar_one_or_none() is None
    assert (
        await db_session.execute(select(Document).where(Document.user_id == user.id))
    ).scalars().all() == []
    assert (
        await db_session.execute(select(RefreshToken).where(RefreshToken.user_id == user.id))
    ).scalars().all() == []
    assert not (vault / str(user.id)).exists()
    assert not (exports / str(user.id)).exists()

    anon_logs = (
        await db_session.execute(select(AuditLog).where(AuditLog.action == "account.deleted"))
    ).scalars().all()
    assert len(anon_logs) == 1
    assert anon_logs[0].user_id is None
