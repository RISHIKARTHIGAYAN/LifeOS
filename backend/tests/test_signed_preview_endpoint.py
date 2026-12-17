from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.deps import get_current_user, get_storage
from app.core.config import Settings, get_settings
from app.core.storage import LocalFilesystemStorageClient
from app.db.session import get_db_session
from app.main import app


@pytest.mark.asyncio
async def test_signed_preview_endpoint_security_without_auth_header(
    tmp_path: Path,
) -> None:
    storage_dir = tmp_path / "vault_preview"
    storage_dir.mkdir(parents=True, exist_ok=True)
    settings = Settings(
        local_storage_dir=str(storage_dir),
        local_signed_url_secret="test-signed-url-secret-32-bytes-long",
        signed_url_ttl_seconds=120,
    )
    storage = LocalFilesystemStorageClient(settings)

    owner_id = uuid4()
    other_user_id = uuid4()
    doc_id = uuid4()
    tampered_doc_id = uuid4()
    file_bytes = b"%PDF-1.4\n%private-resume-preview\n"
    storage_key = f"{owner_id}/{doc_id}.pdf"
    await storage.upload_bytes(storage_key, file_bytes, "application/pdf")

    doc_record = SimpleNamespace(
        id=doc_id,
        user_id=owner_id,
        storage_key=storage_key,
        mime_type="application/pdf",
        original_filename="resume.pdf",
        deleted_at=None,
    )

    class FakeResult:
        def __init__(self, value):
            self._value = value

        def scalar_one_or_none(self):
            return self._value

    class FakeSession:
        def __init__(self):
            self.added = []

        def add(self, obj):
            self.added.append(obj)

        async def flush(self):
            return None

        async def get(self, model, id_val):
            return doc_record if str(id_val) == str(doc_id) else None

        async def commit(self):
            return None

        async def execute(self, stmt):
            sql = str(stmt)
            param_strs = [str(v) for v in stmt.compile().params.values()]
            if "documents.user_id" in sql:
                if str(owner_id) in param_strs:
                    return FakeResult(doc_record)
                return FakeResult(None)
            if str(doc_id) in param_strs:
                return FakeResult(doc_record)
            return FakeResult(None)

    fake_session = FakeSession()
    active_user = SimpleNamespace(id=owner_id, email="owner@example.com", role="user")

    async def override_db():
        yield fake_session

    from app.repositories.document_repository import DocumentRepository

    async def fake_get_by_id(self, user_id, did):
        if str(user_id) == str(owner_id) and str(did) == str(doc_id):
            return doc_record
        return None

    async def fake_get_by_id_unscoped(self, did):
        if str(did) == str(doc_id):
            return doc_record
        return None

    app.dependency_overrides[get_db_session] = override_db
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_current_user] = lambda: active_user
    orig_get_by_id = DocumentRepository.get_by_id
    orig_get_by_id_unscoped = DocumentRepository.get_by_id_unscoped
    DocumentRepository.get_by_id = fake_get_by_id  # type: ignore[method-assign]
    DocumentRepository.get_by_id_unscoped = fake_get_by_id_unscoped  # type: ignore[method-assign]

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://testserver",
        ) as client:
            # 6. Normal authenticated /download-url request works
            dl_resp = await client.get(f"/api/v1/documents/{doc_id}/download-url")
            assert dl_resp.status_code == 200
            signed_url = dl_resp.json()["url"]

            # 1. Valid signed URL works WITHOUT an Authorization header
            preview_resp = await client.get(signed_url)
            assert preview_resp.status_code == 200
            assert preview_resp.content == file_bytes

            # 2. Invalid signature is rejected
            bad_sig_url = signed_url.rsplit("sig=", 1)[0] + "sig=" + ("0" * 64)
            bad_sig_resp = await client.get(bad_sig_url)
            assert bad_sig_resp.status_code == 403

            # 3. Expired signed URL is rejected
            expired_url = (
                f"/api/v1/documents/{doc_id}/content?expires=1&sig=" + ("a" * 64)
            )
            expired_resp = await client.get(expired_url)
            assert expired_resp.status_code == 403

            # 4. Tampered document ID is rejected
            tampered_url = signed_url.replace(str(doc_id), str(tampered_doc_id))
            tampered_resp = await client.get(tampered_url)
            assert tampered_resp.status_code == 403

            # 5. Unauthorized user cannot generate a signed URL for another user's document
            active_user.id = other_user_id
            other_dl_resp = await client.get(
                f"/api/v1/documents/{doc_id}/download-url"
            )
            assert other_dl_resp.status_code == 404

            # 6b. Authenticated endpoint still requires auth when override is removed
            del app.dependency_overrides[get_current_user]
            unauth_dl_resp = await client.get(
                f"/api/v1/documents/{doc_id}/download-url"
            )
            assert unauth_dl_resp.status_code == 401
    finally:
        DocumentRepository.get_by_id = orig_get_by_id  # type: ignore[method-assign]
        DocumentRepository.get_by_id_unscoped = orig_get_by_id_unscoped  # type: ignore[method-assign]
        app.dependency_overrides.clear()
