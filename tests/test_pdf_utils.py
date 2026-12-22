import io

import pytest
from pypdf import PdfWriter

from vpa.config import PDF_MAX_BYTES, PDF_WARN_PAGES
from vpa.pdf_utils import PDFValidationError, validate_pdf


def make_pdf(pages=1, encrypted=False):
    output = io.BytesIO()
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=100, height=100)
    if encrypted:
        writer.encrypt("password")
    writer.write(output)
    return output.getvalue()


def test_valid_pdf():
    data = make_pdf()
    result = validate_pdf(data, "FAQ.PDF", "application/pdf")
    assert result.data == data
    assert result.page_count == 1
    assert result.warning is None


def test_large_pdf_warning():
    result = validate_pdf(make_pdf(PDF_WARN_PAGES + 1), "faq.pdf")
    assert result.warning is not None


@pytest.mark.parametrize("filename,mime_type", [
    ("faq.txt", None), ("faq.pdf", "image/png"),
])
def test_wrong_file_type(filename, mime_type):
    with pytest.raises(PDFValidationError):
        validate_pdf(make_pdf(), filename, mime_type)


@pytest.mark.parametrize("data", [b"", b"not a pdf", b"%PDF-1.7\nbroken"])
def test_corrupt_pdf(data):
    with pytest.raises(PDFValidationError):
        validate_pdf(data, "faq.pdf")


def test_too_large():
    with pytest.raises(PDFValidationError, match="10 MB"):
        validate_pdf(b"%PDF-" + b"x" * PDF_MAX_BYTES, "faq.pdf")


def test_no_pages():
    with pytest.raises(PDFValidationError, match="no pages"):
        validate_pdf(make_pdf(0), "faq.pdf")


def test_encrypted_pdf():
    with pytest.raises(PDFValidationError, match="Password"):
        validate_pdf(make_pdf(encrypted=True), "faq.pdf")
