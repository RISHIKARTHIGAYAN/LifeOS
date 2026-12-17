from uuid import uuid4

import pytest

from app.core.exceptions import AppError
from app.core.file_validation import (
    MAX_UPLOAD_BYTES,
    build_storage_key,
    sanitize_filename,
    validate_upload_bytes,
)


def test_validate_valid_pdf_and_images() -> None:
    pdf = validate_upload_bytes(
        data=b"%PDF-1.4\n%sample",
        raw_filename="../../invoices/march_bill.pdf",
        declared_mime="application/pdf",
    )
    assert pdf.mime_type == "application/pdf"
    assert pdf.canonical_ext == "pdf"
    assert pdf.sanitized_filename == "march_bill.pdf"

    jpg = validate_upload_bytes(
        data=b"\xff\xd8\xff\xe0\x00\x10JFIF",
        raw_filename="receipt.jpg",
        declared_mime="image/jpeg",
    )
    assert jpg.mime_type == "image/jpeg"

    png = validate_upload_bytes(
        data=b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR",
        raw_filename="warranty.png",
        declared_mime="image/png",
    )
    assert png.mime_type == "image/png"

    webp = validate_upload_bytes(
        data=b"RIFF\x24\x00\x00\x00WEBP",
        raw_filename="scan.webp",
        declared_mime="image/webp",
    )
    assert webp.mime_type == "image/webp"


def test_reject_oversized_empty_and_mismatched_files() -> None:
    with pytest.raises(AppError) as empty_err:
        validate_upload_bytes(data=b"", raw_filename="a.pdf", declared_mime="application/pdf")
    assert empty_err.value.status_code == 422

    with pytest.raises(AppError) as big_err:
        validate_upload_bytes(
            data=b"%PDF-1.4" + b"0" * MAX_UPLOAD_BYTES,
            raw_filename="huge.pdf",
            declared_mime="application/pdf",
        )
    assert big_err.value.status_code == 413

    # HTML disguised as PDF
    with pytest.raises(AppError) as bad_magic:
        validate_upload_bytes(
            data=b"<html><script>alert(1)</script></html>",
            raw_filename="fake.pdf",
            declared_mime="application/pdf",
        )
    assert bad_magic.value.status_code == 415

    # Valid PNG bytes declared as PDF
    with pytest.raises(AppError) as mismatch:
        validate_upload_bytes(
            data=b"\x89PNG\r\n\x1a\n\x00\x00",
            raw_filename="image.png",
            declared_mime="application/pdf",
        )
    assert mismatch.value.status_code == 415


def test_sanitize_filename_and_storage_key_prevent_traversal() -> None:
    assert sanitize_filename("../../../etc/passwd") == "passwd"
    assert sanitize_filename("..\\..\\secret\\my bill (1).pdf") == "my_bill_1_.pdf"

    uid = uuid4()
    did = uuid4()
    assert build_storage_key(uid, did, "pdf") == f"{uid}/{did}/original.pdf"
