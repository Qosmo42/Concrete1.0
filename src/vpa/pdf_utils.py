"""Validate PDF uploads before passing them to Gemini."""

from dataclasses import dataclass
from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from vpa.config import PDF_MAX_BYTES, PDF_MAX_PAGES, PDF_WARN_PAGES


class PDFValidationError(ValueError):
    """An invalid or unsupported PDF upload."""


@dataclass(frozen=True)
class PDFDocument:
    name: str
    data: bytes
    page_count: int
    warning: str | None = None


def validate_pdf(data: bytes, filename: str, mime_type: str | None = None) -> PDFDocument:
    """Validate filename, content type, size, and readable PDF pages."""
    if not filename.lower().endswith(".pdf"):
        raise PDFValidationError("Please select a .pdf file.")
    if mime_type and mime_type.lower() not in {"application/pdf", "application/octet-stream"}:
        raise PDFValidationError("The selected file is not a PDF.")
    if len(data) > PDF_MAX_BYTES:
        raise PDFValidationError("PDF exceeds the 10 MB upload limit.")
    if not data.startswith(b"%PDF-"):
        raise PDFValidationError("The file does not contain a valid PDF header.")

    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise PDFValidationError("Password-protected PDFs are not supported.")
        page_count = len(reader.pages)
    except PDFValidationError:
        raise
    except (PdfReadError, ValueError, TypeError, OSError, KeyError, RecursionError) as exc:
        raise PDFValidationError("This PDF could not be read. Try another file.") from exc

    if page_count == 0:
        raise PDFValidationError("The PDF contains no pages.")
    if page_count > PDF_MAX_PAGES:
        raise PDFValidationError(f"PDF exceeds the {PDF_MAX_PAGES}-page limit.")
    warning = None
    if page_count > PDF_WARN_PAGES:
        warning = f"This PDF has {page_count} pages. Responses may be slower and cost more."
    return PDFDocument(filename, data, page_count, warning)
