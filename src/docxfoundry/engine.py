"""The Python interface, shared by the CLI, desktop and agent adapters."""

import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor

from .artifacts import RevisionConflict, output
from .document import apply_layout, content_signature, plan, revision
from .profile import Profile
from .tables import fit_inline_tables
from .tools import pandoc, require
from .wordml import load_doc, xml


def format_doc(path: Path, profile: Profile, dest: Path, expected: str | None = None):
    report = plan(path, profile)
    if expected and report["revision"] != expected:
        raise RevisionConflict("Source changed since review. Plan again.")
    with output(dest, ".docx") as temp:
        if report["changes"]:
            doc = load_doc(path)
            before = content_signature(doc)
            apply_layout(doc, profile)
            doc.save(str(temp))
            if content_signature(load_doc(temp)) != before:
                raise ValueError("Body text or object inventory changed")
        else:
            shutil.copyfile(path, temp)
        if revision(path) != report["revision"]:
            raise RevisionConflict("Document changed during formatting")
    return report


def reference(profile: Profile, dest: Path, template: Path | None = None):
    doc = load_doc(template) if template else Document()
    if not template:
        sections = max([1, *profile.section_mm, profile.headers.from_section if profile.headers else 1])
        for _ in range(1, sections):
            doc.add_section()
        for name in profile.styles:
            if name not in doc.styles:
                doc.styles.add_style(name, 1)
    apply_layout(doc, profile)
    with output(dest, ".docx") as tmp:
        doc.save(str(tmp))


def _flow(doc):
    """Keep generated headings and rows together. Leave supplied Word templates alone."""
    normal = doc.styles["Normal"]
    normal.paragraph_format.widow_control = True
    normal.paragraph_format.line_spacing = 1.18
    for style in doc.styles:
        if style.name.startswith("Heading ") and style.name[8:].isdigit():
            style.paragraph_format.keep_with_next = True
            style.paragraph_format.keep_together = True
            style.font.color.rgb = RGBColor.from_string("19324A")
            style.paragraph_format.space_after = Pt(6)
        elif style.style_id == "Compact":
            style.paragraph_format.space_before = Pt(4)
            style.paragraph_format.space_after = Pt(4)
    for p in doc.paragraphs:
        if p._p.xpath("./m:oMathPara"):
            p.paragraph_format.keep_together = True
    fit_inline_tables(doc, apply=True)
    for table in doc.tables:
        prop = table._tbl.tblPr
        if prop.find(qn("w:tblBorders")) is None:
            borders = xml("tblBorders")
            for edge in ("top", "bottom"):
                borders.append(xml(edge, val="single", sz=8, color="19324A"))
            prop.insert_element_before(borders, "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook")
        for row in table.rows:
            tr = row._tr.get_or_add_trPr()
            if tr.find(qn("w:cantSplit")) is None:
                tr.insert(0, xml("cantSplit"))
            if tr.find(qn("w:tblHeader")) is not None:
                for p in row._tr.xpath("./w:tc/w:p"):
                    p.get_or_add_pPr().get_or_add_keepNext()


def compile_source(source: Path, dest: Path, ref: Path | None = None):
    """For trusted sources. Quarto may execute code specified in the project."""
    with output(dest, ".docx") as tmp:
        if source.suffix.lower() == ".qmd":
            args = [
                require("quarto"),
                "render",
                str(source.resolve()),
                "--to",
                "docx",
                "--output",
                "docxfoundry-output.docx",
            ]
            if ref:
                args.extend(["--reference-doc", str(ref.resolve())])
            candidate = source.resolve().parent / "docxfoundry-output.docx"
            if candidate.exists():
                raise FileExistsError(candidate)
            subprocess.run(args, cwd=source.resolve().parent, stdout=subprocess.DEVNULL, check=True)
            shutil.move(candidate, tmp)
        else:
            args = pandoc()
            if ref:
                args += ["--reference-doc", str(ref.resolve())]
            subprocess.run(
                [*args, str(source.resolve()), "-o", str(tmp)],
                cwd=source.resolve().parent,
                stdout=subprocess.DEVNULL,
                check=True,
            )
        doc = load_doc(tmp)
        if not ref and source.suffix.lower() in (".md", ".tex"):
            _flow(doc)
            doc.save(str(tmp))


def finalize(source: Path, folder: Path, *, insert: Path | None = None, bookmark: str | None = None):
    """Dedicated desktop Word instance. Never attach to an existing editing session."""
    if sys.platform != "win32":
        raise RuntimeError("Native export requires Windows desktop Word")
    if bool(insert) != bool(bookmark):
        raise ValueError("Provide insert and bookmark together")
    load_doc(source)
    if insert:
        load_doc(insert)
    folder = folder.resolve()
    if folder.exists():
        raise FileExistsError(folder)
    folder.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder.parent) as work:
        root = Path(work)
        target = root / "release"
        target.mkdir()
        docx = target / "document.docx"
        pdf = target / "document.pdf"
        shutil.copyfile(source, docx)
        from .native import publish

        publish(docx, pdf, insert, bookmark)
        load_doc(docx)
        if not pdf.is_file() or not pdf.stat().st_size:
            raise RuntimeError("Word did not render the document")
        if folder.exists():
            raise FileExistsError(folder)
        target.rename(folder)
    return folder / "document.pdf"


def demo(folder: Path):
    """Generate an original synthetic document. No school or user material required."""
    from .profile import Layout, RunningHead, Typography

    folder.mkdir(parents=True, exist_ok=False)
    head = RunningHead(odd="Field notes", even="Materials laboratory")
    profile = Profile(
        name="Field notes",
        page_mm=Layout(left=25, right=25, top=30, gutter=10),
        headers=head,
        anchor="first",
        fit_tables=True,
        styles={"Normal": Typography(latin="Times New Roman", size_pt=12, line_pt=20)},
        evidence={"page_mm": "Printing guide, page 1: a fixed left binding strip on every sheet."},
    )
    profile.dump(folder / "policy.yaml")
    doc = Document()
    sec = doc.sections[0]
    doc.settings.odd_and_even_pages_header_footer = True
    sec.header.paragraphs[0].text = head.odd
    sec.even_page_header.paragraphs[0].text = head.even
    doc.styles["Normal"].font.size = Pt(11)
    for i, name in enumerate(["Observation", "Conditions", "Measurements", "Interpretation"], 1):
        doc.add_heading(f"{i}. {name}", 1).paragraph_format.page_break_before = i > 1
        doc.add_paragraph(
            "This synthetic sheet records a controlled observation. The binding strip belongs on the left on every page."
        )
        table = doc.add_table(rows=1, cols=2)
        table.style = "Table Grid"
        for cell, t in zip(table.rows[0].cells, ["Specimen", "Reading (mm)"], strict=True):
            cell.text = t
        for j in range(1, 5):
            row = table.add_row()
            row.cells[0].text = f"Batch {i}.{j}"
            row.cells[1].text = f"{i + j / 10:.1f}"
    doc.save(str(folder / "input.docx"))
