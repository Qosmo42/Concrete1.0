"""Read local text layers only. Never follow embedded links or extract attachments."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile


def office_check(path):
    with ZipFile(path) as z:
        if len(z.filelist) > 10000 or sum(e.file_size for e in z.filelist) > 256 * 1024**2:
            raise ValueError("Large Office package. Split it locally or use host reading.")


def unit(location, text="", marks=None, review=False):
    text = text.strip()
    return dict(location=location, text=text, emphasis=marks or [],
                status=("review-visual" if review else "text") if text else "needs-vision")


def paragraph_text(paragraphs):
    lines, marks = [], []
    for p in paragraphs:
        lines.append(p.text)
        for run in p.runs:
            if run.text.strip() and run.font.bold:
                marks.append({"bold": run.text})
            color = run.font.color
            if color.type is not None and str(color.type).startswith("RGB"):
                marks.append({"rgb": str(color.rgb), "text": run.text})
    return "\n".join(lines), marks


def slides(shapes):
    for shape in shapes:
        if hasattr(shape, "shapes"):
            yield from slides(shape.shapes)
        elif shape.has_text_frame:
            yield from shape.text_frame.paragraphs
        elif shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    yield from cell.text_frame.paragraphs


def read(path):
    suffix = path.suffix.lower()
    if suffix in (".md", ".txt"):
        for i, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
            if line.strip():
                yield unit(f"line {i}", line)
    elif suffix == ".pdf":
        from pypdf import PdfReader
        pdf = PdfReader(path)
        if pdf.is_encrypted:
            raise ValueError("Provide a readable copy of the PDF")
        for i, page in enumerate(pdf.pages, 1):
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            yield unit(f"page {i}", text, review=True)
    elif suffix == ".docx":
        from docx import Document
        from docx.table import Table
        office_check(path)
        for i, block in enumerate(Document(path).iter_inner_content(), 1):
            if isinstance(block, Table):
                paras = [p for row in block.rows for c in row.cells for p in c.paragraphs]
            else:
                paras = [block]
            yield unit(f"block {i}", *paragraph_text(paras), review=True)
    elif suffix == ".pptx":
        from pptx import Presentation
        office_check(path)
        for i, slide in enumerate(Presentation(path).slides, 1):
            yield unit(f"slide {i}", *paragraph_text(slides(slide.shapes)), review=True)
            if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
                notes = slide.notes_slide.notes_text_frame.text
                if notes.strip():
                    yield unit(f"slide {i} notes", notes)
    else:
        raise ValueError("Use host vision/reading or convert locally to PDF, DOCX, PPTX or UTF-8 text")


def extract(paths):
    groups, output = {}, []
    for i, name in enumerate(paths, 1):
        path = Path(name)
        record = dict(id=f"M{i}", name=path.name, type=path.suffix.lower(), units=[])
        output.append(record)
        try:
            if not path.is_file() or path.stat().st_size > 128 * 1024**2:
                raise ValueError("Supply a regular file up to 128 MiB or split it")
            with path.open("rb") as f:
                digest = sha256()
                for chunk in iter(lambda: f.read(65536), b""):
                    digest.update(chunk)
            key = digest.hexdigest()
            if key in groups:
                record.update(status="duplicate", same_as=groups[key])
                continue
            for item in read(path):
                record["units"].append(item)
            units = record["units"]
            status = "needs-vision"
            if any(u["text"] for u in units):
                status = "partial" if any(not u["text"] for u in units) else "text-layer"
                groups[key] = record["id"]
            record.update(status=status)
        except ImportError as e:
            record.update(status="missing-dependency", detail=f"{e.name} unavailable. Use host reading.")
        except (ValueError, UnicodeError) as e:
            record.update(status="unreadable", detail=str(e))
        except Exception as e:
            record.update(status="unreadable", detail=f"{type(e).__name__}. Check file or export screenshots.")
    return output
