"""Opt-in source attachments for exact recovery of the manuscript that made a PDF."""

from pathlib import Path

import pypdfium2 as pdfium

from .pages import PDF_LOCK
from .wordml import load_doc


def _name(suffix):
    return "DocxFoundry-source" + suffix


def attach(pdf: Path, source: Path):
    if source.suffix.lower() == ".docx":
        load_doc(source)
    target = pdf.with_name("attached.pdf")
    with PDF_LOCK, pdfium.PdfDocument(pdf) as document:
        document.new_attachment(_name(source.suffix.lower())).set_data(source.read_bytes())
        document.save(target)
    target.replace(pdf)


def recover(pdf: Path, dest: Path):
    with PDF_LOCK, pdfium.PdfDocument(pdf) as document:
        for i in range(document.count_attachments()):
            entry = document.get_attachment(i)
            if entry.get_name() == _name(dest.suffix.lower()):
                dest.write_bytes(bytes(entry.get_data()))
                if dest.suffix.lower() == ".docx":
                    load_doc(dest)
                else:
                    dest.read_text("utf-8-sig")
                return
    raise ValueError("No matching embedded DocxFoundry source. Choose a reconstruction mode.")
