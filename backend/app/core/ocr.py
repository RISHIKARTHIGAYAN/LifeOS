import asyncio
import io
import shutil
from typing import Protocol

import pdfplumber

from app.core.config import Settings

MAX_EXTRACTION_CHARS = 12_000
MAX_PDF_PAGES = 5
MIN_PDF_TEXT_CHARS = 50


class OCRUnavailableError(RuntimeError):
    """Raised when local OCR is required but no OCR binary/engine is available."""


class OCRProvider(Protocol):
    async def extract_text(self, image_bytes: bytes) -> str: ...


class TesseractOCRProvider:
    """Local Tesseract CLI OCR provider via stdin/stdout (no temporary files left on disk)."""

    def __init__(self, binary_path: str | None = None) -> None:
        self._binary = binary_path or shutil.which("tesseract")

    async def extract_text(self, image_bytes: bytes) -> str:
        if not self._binary:
            raise OCRUnavailableError("Local Tesseract OCR binary is not installed")

        proc = await asyncio.create_subprocess_exec(
            self._binary,
            "stdin",
            "stdout",
            "--psm",
            "6",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(image_bytes), timeout=20.0)
        if proc.returncode != 0:
            err_msg = stderr.decode("utf-8", errors="ignore").strip()[:200]
            raise RuntimeError(f"OCR process failed: {err_msg}")
        return stdout.decode("utf-8", errors="ignore").strip()


class DisabledOCRProvider:
    async def extract_text(self, image_bytes: bytes) -> str:
        del image_bytes
        raise OCRUnavailableError("OCR provider is disabled")


def get_ocr_provider(settings: Settings) -> OCRProvider:
    if settings.ocr_provider == "none":
        return DisabledOCRProvider()
    return TesseractOCRProvider()


async def extract_document_text(
    *,
    file_bytes: bytes,
    mime_type: str,
    ocr_provider: OCRProvider,
) -> tuple[str, bool]:
    """
    Extract text from PDF (pdfplumber + OCR fallback for scanned pages) or image (OCR).
    Returns (text, used_ocr).
    """
    if mime_type == "application/pdf":
        text_parts: list[str] = []
        used_ocr = False

        with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
            pages = pdf.pages[:MAX_PDF_PAGES]
            for page in pages:
                page_text = (page.extract_text() or "").strip()
                if len(page_text) >= MIN_PDF_TEXT_CHARS:
                    text_parts.append(page_text)
                else:
                    # Scanned/image-only PDF page -> render and run OCR
                    rendered = page.to_image(resolution=150).original
                    buf = io.BytesIO()
                    rendered.save(buf, format="PNG")
                    ocr_text = await ocr_provider.extract_text(buf.getvalue())
                    used_ocr = True
                    if ocr_text:
                        text_parts.append(ocr_text)

        combined = "\n\n".join(text_parts).strip()
        return combined[:MAX_EXTRACTION_CHARS], used_ocr

    ocr_text = await ocr_provider.extract_text(file_bytes)
    return ocr_text[:MAX_EXTRACTION_CHARS], True
