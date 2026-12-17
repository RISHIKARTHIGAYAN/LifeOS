import hashlib
import hmac
import shutil
import time
from pathlib import Path
from typing import Protocol
from urllib.parse import urlencode
from uuid import UUID

from fastapi import status

from app.core.config import Settings
from app.core.exceptions import AppError


class StorageClient(Protocol):
    async def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> None: ...
    async def download_bytes(self, storage_key: str) -> bytes: ...
    async def create_signed_url(
        self,
        storage_key: str,
        *,
        document_id: UUID,
        user_id: UUID | None = None,
        expires_in: int = 120,
    ) -> str: ...
    async def delete_object(self, storage_key: str) -> None: ...
    async def delete_user_prefix(self, user_id: UUID) -> None: ...


class LocalFilesystemStorageClient:
    """Private local filesystem storage with HMAC-SHA256 signed time-limited URLs."""

    def __init__(self, settings: Settings) -> None:
        secret = settings.local_signed_url_secret.strip()
        if len(secret) < 32:
            raise AppError(
                code="STORAGE_NOT_CONFIGURED",
                message="LOCAL_SIGNED_URL_SECRET must be configured with at least 32 characters",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        self._root = Path(settings.local_storage_dir).resolve()
        self._root.mkdir(parents=True, exist_ok=True)
        self._secret = secret
        self._api_prefix = settings.api_v1_prefix

    def _safe_path(self, storage_key: str) -> Path:
        if not storage_key or "\x00" in storage_key:
            raise AppError(
                code="INVALID_STORAGE_KEY",
                message="Invalid storage path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        lowered = storage_key.lower()
        if (
            "\\" in storage_key
            or storage_key.startswith("/")
            or "%2e%2e" in lowered
            or "%2f" in lowered
            or "%5c" in lowered
            or (len(storage_key) >= 2 and storage_key[1] == ":" and storage_key[0].isalpha())
        ):
            raise AppError(
                code="INVALID_STORAGE_KEY",
                message="Invalid storage path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        parts = storage_key.split("/")
        if any(part in {"", ".", ".."} for part in parts):
            raise AppError(
                code="INVALID_STORAGE_KEY",
                message="Invalid storage path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        candidate = (self._root.joinpath(*parts)).resolve()
        if candidate == self._root or not candidate.is_relative_to(self._root):
            raise AppError(
                code="INVALID_STORAGE_KEY",
                message="Invalid storage path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return candidate

    def sign_token(
        self,
        document_id: UUID,
        storage_key: str,
        expires_ts: int,
        *,
        user_id: UUID | None = None,
    ) -> str:
        owner_part = f"{user_id}:" if user_id is not None else ""
        msg = f"{owner_part}{document_id}:{storage_key}:{expires_ts}".encode()
        return hmac.new(self._secret.encode(), msg, hashlib.sha256).hexdigest()

    def verify_token(
        self,
        document_id: UUID,
        storage_key: str,
        expires_ts: int,
        signature: str,
        *,
        user_id: UUID | None = None,
    ) -> bool:
        if expires_ts < int(time.time()):
            return False
        expected = self.sign_token(
            document_id,
            storage_key,
            expires_ts,
            user_id=user_id,
        )
        return hmac.compare_digest(expected, signature)

    async def upload_bytes(self, storage_key: str, data: bytes, content_type: str) -> None:
        del content_type
        path = self._safe_path(storage_key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    async def download_bytes(self, storage_key: str) -> bytes:
        path = self._safe_path(storage_key)
        if not path.exists():
            raise AppError(
                code="STORAGE_OBJECT_NOT_FOUND",
                message="Document file not found in storage",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        return path.read_bytes()

    async def create_signed_url(
        self,
        storage_key: str,
        *,
        document_id: UUID,
        user_id: UUID | None = None,
        expires_in: int = 120,
    ) -> str:
        expires_ts = int(time.time()) + expires_in
        sig = self.sign_token(
            document_id,
            storage_key,
            expires_ts,
            user_id=user_id,
        )
        query = urlencode({"expires": expires_ts, "sig": sig})
        return f"{self._api_prefix}/documents/{document_id}/content?{query}"

    async def delete_object(self, storage_key: str) -> None:
        path = self._safe_path(storage_key)
        if path.exists():
            path.unlink()

    async def delete_user_prefix(self, user_id: UUID) -> None:
        user_dir = (self._root / str(user_id)).resolve()
        if not user_dir.is_relative_to(self._root):
            raise AppError(
                code="INVALID_STORAGE_KEY",
                message="Invalid user storage path",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if user_dir.exists():
            shutil.rmtree(user_dir)


# Backward-compatible alias for existing tests and imports
LocalDevStorageClient = LocalFilesystemStorageClient


def get_storage_client(settings: Settings) -> StorageClient:
    if settings.storage_backend == "local":
        return LocalFilesystemStorageClient(settings)
    raise AppError(
        code="STORAGE_NOT_CONFIGURED",
        message="Configured storage backend is not yet available",
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
    )
