"""Files a student attaches to ONE chat question (image or PDF).

They are never added to the curriculum database and never shown to other students.
They are stored briefly on disk (so the browser only sends an id with the question)
and deleted after ATTACHMENT_TTL_SECONDS.

Reading strategy, best first:
1. PDF with a text layer  -> PyMuPDF text (exact, fast, works with any model).
2. Image or scanned PDF   -> sent as images to a FREE vision model, when one exists.
3. Otherwise              -> OCR with Tesseract if it is installed on the server.
If none of these is possible we say so instead of pretending to have read the file.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from dataclasses import asdict, dataclass, field

import pymupdf

ATTACHMENT_TTL_SECONDS = 2 * 3600
MAX_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 15
MAX_TEXT_CHARS = 12000
MAX_IMAGES = 4
MAX_IMAGE_SIDE = 1400
_ID = re.compile(r"^[a-f0-9]{32}$")


class AttachmentError(Exception):
    pass


@dataclass
class Attachment:
    id: str
    filename: str
    kind: str                          # "pdf" | "image"
    pages: int = 0
    text: str = ""
    images: list[str] = field(default_factory=list)   # data: URLs (JPEG)
    method: str = ""                   # "pdf_text" | "vision" | "ocr" | "vision+ocr"
    ocr_text: str = ""
    created: float = field(default_factory=time.time)

    def public(self) -> dict:
        """What the browser gets back: no full image payloads."""
        return {
            "id": self.id, "filename": self.filename, "kind": self.kind, "pages": self.pages,
            "text_chars": len(self.text or self.ocr_text), "image_count": len(self.images),
            "method": self.method, "preview": self.images[0] if self.kind == "image" and self.images else None,
        }


def sniff(head: bytes) -> str | None:
    if head.startswith(b"%PDF-"):
        return "pdf"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


def _jpeg_data_url(pix: pymupdf.Pixmap) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(pix.tobytes("jpeg", jpg_quality=82)).decode()


def _render_page(page) -> pymupdf.Pixmap:
    longest = max(page.rect.width, page.rect.height) or 1
    zoom = min(2.0, MAX_IMAGE_SIDE / longest)
    return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)


def tesseract_available() -> bool:
    return shutil.which("tesseract") is not None


def _ocr(data_urls: list[str]) -> str:
    if not tesseract_available():
        return ""
    langs = subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True, timeout=10).stdout
    lang = "+".join(l for l in ("fra", "ara", "eng") if re.search(rf"^{l}$", langs, re.M)) or "eng"
    out = []
    for url in data_urls:
        with tempfile.NamedTemporaryFile(suffix=".jpg") as tmp:
            tmp.write(base64.b64decode(url.split(",", 1)[1]))
            tmp.flush()
            try:
                r = subprocess.run(["tesseract", tmp.name, "stdout", "-l", lang],
                                   capture_output=True, text=True, timeout=60)
                out.append(r.stdout.strip())
            except subprocess.TimeoutExpired:
                continue
    return "\n\n".join(t for t in out if t)[:MAX_TEXT_CHARS]


def process(data: bytes, filename: str) -> Attachment:
    if len(data) > MAX_BYTES:
        raise AttachmentError("Fichier trop volumineux (10 Mo maximum).")
    kind = sniff(data[:16])
    if kind is None:
        raise AttachmentError("Format non pris en charge. Utilisez une image JPG, PNG, WEBP ou un PDF.")
    att = Attachment(id=uuid.uuid4().hex, filename=os.path.basename(filename)[:120] or "document",
                     kind="pdf" if kind == "pdf" else "image")
    try:
        if kind == "pdf":
            _process_pdf(att, data)
        else:
            _process_image(att, data, kind)
    except AttachmentError:
        raise
    except Exception as exc:
        raise AttachmentError(f"Lecture du fichier impossible : {exc.__class__.__name__}.") from exc
    if att.images:
        att.ocr_text = _ocr(att.images)
    att.method = "pdf_text" if att.text else ("vision+ocr" if att.ocr_text else "vision")
    return att


def _process_pdf(att: Attachment, data: bytes) -> None:
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.is_encrypted:
            raise AttachmentError("Le PDF est protégé par mot de passe.")
        att.pages = len(doc)
        texts = [doc[i].get_text("text", sort=True).strip() for i in range(min(len(doc), MAX_PDF_PAGES))]
        text = "\n\n".join(f"[page {i + 1}]\n{t}" for i, t in enumerate(texts) if t)
        if sum(len(t) for t in texts) >= 80 * max(1, len(texts)) // 2:
            att.text = text[:MAX_TEXT_CHARS]
        else:
            # Little or no text layer: scanned pages. Send page images instead.
            att.images = [_jpeg_data_url(_render_page(doc[i])) for i in range(min(len(doc), MAX_IMAGES))]


def _process_image(att: Attachment, data: bytes, kind: str) -> None:
    att.pages = 1
    try:
        # Re-encoding through MuPDF normalises the format, downsizes, and strips metadata (EXIF/GPS).
        with pymupdf.open(stream=data, filetype=kind) as doc:
            att.images = [_jpeg_data_url(_render_page(doc[0]))]
    except Exception:
        mime = {"png": "image/png", "jpeg": "image/jpeg", "webp": "image/webp"}[kind]
        att.images = [f"data:{mime};base64," + base64.b64encode(data).decode()]


# ---- short-lived storage ------------------------------------------------------
def _dir(upload_dir: str) -> str:
    path = os.path.join(upload_dir, "chat")
    os.makedirs(path, exist_ok=True)
    return path


def save(att: Attachment, upload_dir: str) -> None:
    cleanup(upload_dir)
    with open(os.path.join(_dir(upload_dir), f"{att.id}.json"), "w", encoding="utf-8") as fh:
        json.dump(asdict(att), fh, ensure_ascii=False)


def load(att_id: str, upload_dir: str) -> Attachment | None:
    if not isinstance(att_id, str) or not _ID.match(att_id):
        return None
    path = os.path.join(_dir(upload_dir), f"{att_id}.json")
    try:
        with open(path, encoding="utf-8") as fh:
            att = Attachment(**json.load(fh))
    except (OSError, ValueError, TypeError):
        return None
    return None if time.time() - att.created > ATTACHMENT_TTL_SECONDS else att


def cleanup(upload_dir: str) -> None:
    now = time.time()
    for name in os.listdir(_dir(upload_dir)):
        path = os.path.join(_dir(upload_dir), name)
        try:
            if now - os.path.getmtime(path) > ATTACHMENT_TTL_SECONDS:
                os.remove(path)
        except OSError:
            pass
