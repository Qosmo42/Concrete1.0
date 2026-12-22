"""DocxFoundry public API."""

from .conversion import convert
from .document import extract, inspect, plan
from .editing import Edit, edit, patch
from .engine import compile_source, demo, finalize, format_doc, reference
from .manuscript import Session, read_blocks
from .pages import audit
from .pdf_import import read_pdf, render_page
from .profile import Profile
from .publication import publish_manuscript
from .routes import capabilities
from .structure import Change, restructure

__all__ = [
    "Profile",
    "publish_manuscript",
    "Change",
    "restructure",
    "Session",
    "convert",
    "capabilities",
    "read_pdf",
    "render_page",
    "Edit",
    "patch",
    "read_blocks",
    "audit",
    "compile_source",
    "demo",
    "edit",
    "extract",
    "finalize",
    "format_doc",
    "inspect",
    "plan",
    "reference",
]
