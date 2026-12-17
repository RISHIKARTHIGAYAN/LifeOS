import hashlib
import os
import re
from dataclasses import dataclass
from uuid import UUID

from fastapi import status

from app.core.exceptions import AppError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

ALLOWED_MIME_TO_EXT: dict[str, tuple[str, ...]] = {
    "application/pdf": (".pdf",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/png": (".png",),
    "image/webp": (".webp",),
}

CANONICAL_EXT_FOR_MIME: dict[str, str] = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass(frozen=True, slots=True)
class ValidatedUpload:
    sanitized_filename: str
    mime_type: str
    file_size_bytes: int
    sha256_hash: str
    canonical_ext: str


def sanitize_filename(raw_filename: str | None) -> str:
    base = os.path.basename((raw_filename or "").replace("\\", "/")).strip()
    base = base.replace("\x00", "")
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        return "document"
    return cleaned[:200]


def detect_magic_mime(data: bytes) -> str | None:
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_upload_bytes(
    *,
    data: bytes,
    raw_filename: str | None,
    declared_mime: str | None,
    max_bytes: int = MAX_UPLOAD_BYTES,
) -> ValidatedUpload:
    size = len(data)
    if size == 0:
        raise AppError(
            code="EMPTY_FILE",
            message="Uploaded file is empty",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )
    if size > max_bytes:
        raise AppError(
            code="FILE_TOO_LARGE",
            message=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB",
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
        )

    detected_mime = detect_magic_mime(data)
    if detected_mime is None or detected_mime not in ALLOWED_MIME_TO_EXT:
        raise AppError(
            code="UNSUPPORTED_MEDIA_TYPE",
            message="Unsupported file format. Allowed formats: PDF, JPEG, PNG, WebP.",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )

    normalized_declared = (declared_mime or "").split(";")[0].strip().lower()
    if normalized_declared == "image/jpg":
        normalized_declared = "image/jpeg"
    if (
        normalized_declared
        and normalized_declared != "application/octet-stream"
        and normalized_declared != detected_mime
    ):
        raise AppError(
            code="MIME_SIGNATURE_MISMATCH",
            message="Declared file type does not match actual file signature",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )

    sanitized = sanitize_filename(raw_filename)
    _, ext = os.path.splitext(sanitized.lower())
    allowed_exts = ALLOWED_MIME_TO_EXT[detected_mime]
    if ext and ext not in allowed_exts:
        raise AppError(
            code="EXTENSION_SIGNATURE_MISMATCH",
            message="File extension does not match actual file content",
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        )

    digest = hashlib.sha256(data).hexdigest()
    return ValidatedUpload(
        sanitized_filename=sanitized,
        mime_type=detected_mime,
        file_size_bytes=size,
        sha256_hash=digest,
        canonical_ext=CANONICAL_EXT_FOR_MIME[detected_mime],
    )


def build_storage_key(user_id: UUID, document_id: UUID, canonical_ext: str) -> str:
    return f"{user_id}/{document_id}/original.{canonical_ext}"
