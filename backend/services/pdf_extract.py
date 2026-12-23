"""PDF text extraction with PyMuPDF.

Scanned PDFs (images only) yield little or no text. We detect that and report it
instead of indexing empty pages; OCR is a separate, explicit step.
"""
from dataclasses import dataclass

import pymupdf as fitz

MIN_CHARS_PER_PAGE = 40


@dataclass
class PageText:
    number: int  # 1-based
    text: str


@dataclass
class ExtractionResult:
    pages: list[PageText]
    page_count: int

    @property
    def text_pages(self) -> list[PageText]:
        return [p for p in self.pages if len(p.text.strip()) >= MIN_CHARS_PER_PAGE]

    @property
    def looks_scanned(self) -> bool:
        return self.page_count > 0 and not self.text_pages


class ExtractionError(Exception):
    pass


def extract_pdf(path: str) -> ExtractionResult:
    try:
        with fitz.open(path) as doc:
            if doc.is_encrypted:
                raise ExtractionError("Le PDF est protégé par mot de passe.")
            pages = [PageText(i + 1, page.get_text("text", sort=True)) for i, page in enumerate(doc)]
            return ExtractionResult(pages=pages, page_count=len(pages))
    except ExtractionError:
        raise
    except Exception as exc:  # fitz raises several types for corrupt files
        raise ExtractionError(f"Lecture du PDF impossible : {exc}") from exc
