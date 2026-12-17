from pathlib import Path
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.models.user_preference import UserPreference
from tests.conftest import make_hs256_token


@pytest.mark.asyncio
async def test_signed_document_url_owner_isolation_and_security(
    client: AsyncClient,
    db_session: AsyncSession,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    storage_dir = tmp_path / "vault_signed_sec"
    storage_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("LOCAL_STORAGE_DIR", str(storage_dir))
    monkeypatch.setenv("LOCAL_SIGNED_URL_SECRET", "test-signed-url-secret-32-bytes-long")
    from app.core.config import get_settings

    get_settings.cache_clear()

    user_a = User(email=f"owner-{uuid4()}@example.com", role="user")
    user_b = User(email=f"attacker-{uuid4()}@example.com", role="user")
    db_session.add_all([user_a, user_b])
    await db_session.flush()
    db_session.add_all(
        [
            UserPreference(user_id=user_a.id, currency_code="INR", locale="en-IN"),
            UserPreference(user_id=user_b.id, currency_code="INR", locale="en-IN"),
        ]
    )
    await db_session.commit()

    tok_a = make_hs256_token(user_id=user_a.id, email=user_a.email)
    tok_b = make_hs256_token(user_id=user_b.id, email=user_b.email)
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # 1. User A uploads a document and gets a valid signed URL
    file_bytes = b"%PDF-1.4\n%fake-private-doc\n"
    up = await client.post(
        "/api/v1/documents",
        headers=headers_a,
        files={"file": ("secret.pdf", file_bytes, "application/pdf")},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    dl_meta = await client.get(
        f"/api/v1/documents/{doc_id}/download-url",
        headers=headers_a,
    )
    assert dl_meta.status_code == 200
    signed_url = dl_meta.json()["url"]

    # User A can download using their own signed URL + auth
    ok_resp = await client.get(signed_url, headers=headers_a)
    assert ok_resp.status_code == 200
    assert ok_resp.content == file_bytes

    # 2. User B cannot generate a signed URL for User A's document
    cross_meta = await client.get(
        f"/api/v1/documents/{doc_id}/download-url",
        headers=headers_b,
    )
    assert cross_meta.status_code == 404

    # 3. Signed URL works without Authorization header (e.g. browser <iframe>)
    unauth_resp = await client.get(signed_url)
    assert unauth_resp.status_code == 200
    assert unauth_resp.content == file_bytes

    # 4. Invalid signature rejected
    bad_sig_url = signed_url.rsplit("sig=", 1)[0] + "sig=" + ("0" * 64)
    bad_sig_resp = await client.get(bad_sig_url, headers=headers_a)
    assert bad_sig_resp.status_code in (403, 404)

    # 5. Expired URL rejected
    expired_url = (
        f"/api/v1/documents/{doc_id}/content?expires=1&sig=" + ("a" * 64)
    )
    expired_resp = await client.get(expired_url, headers=headers_a)
    assert expired_resp.status_code in (403, 404)

    # 6. User B cannot access document via ordinary authenticated endpoint
    doc_b_resp = await client.get(f"/api/v1/documents/{doc_id}", headers=headers_b)
    assert doc_b_resp.status_code == 404

    # 7. Deleted document cannot be downloaded
    del_resp = await client.delete(f"/api/v1/documents/{doc_id}", headers=headers_a)
    assert del_resp.status_code == 204
    after_del_resp = await client.get(signed_url, headers=headers_a)
    assert after_del_resp.status_code in (403, 404)
