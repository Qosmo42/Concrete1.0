"""Format, render and inspect the same artifact under one profile."""

import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

from docx.oxml.ns import qn
from docx.shared import Mm

from .artifacts import RevisionConflict, write
from .conversion import convert
from .document import revision
from .engine import compile_source, finalize, format_doc
from .headers import office_print_copy
from .pages import audit, summary
from .profile import Profile
from .review import save
from .wordml import load_doc


def publish_manuscript(
    source: Path,
    profile: Profile,
    folder: Path,
    *,
    renderer: str = "word",
    baseline: Path | None = None,
    expected: str | None = None,
    screen: bool = False,
):
    if folder.exists():
        raise FileExistsError(folder)
    version = revision(source)
    if expected and version != expected:
        raise RevisionConflict("Source changed. Read again.")
    folder.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder.parent) as temp:
        work = Path(temp)
        manuscript = source
        if source.suffix.lower() == ".md":
            manuscript = work / "compiled.docx"
            compile_source(source, manuscript)
        if manuscript.suffix.lower() != ".docx":
            raise ValueError("Choose DOCX or Markdown")
        ready = work / "formatted.docx"
        plan = format_doc(manuscript, profile, ready)
        release = work / "release"
        release.mkdir()
        ready_doc = release / "document.docx"
        if renderer == "word":
            generated = finalize(ready, work / "word")
            shutil.move(generated, release / "document.pdf")
            shutil.move(generated.with_suffix(".docx"), ready_doc)
        elif renderer == "office":
            ready.rename(ready_doc)
            _render(ready_doc, release / "document.pdf", profile, renderer, work)
        else:
            raise ValueError("Profile-based publishing needs word or office")
        editions = [("print", release / "document.pdf", profile, baseline)]
        if screen:
            centered = profile.centered()
            reading = work / "centered.docx"
            _screen_copy(ready_doc, reading, centered)
            screen_pdf = release / "screen.pdf"
            _render(reading, screen_pdf, centered, renderer, work)
            editions.append(("screen", screen_pdf, centered, None))

        reviews: dict[str, dict] = {}
        for name, pdf, rules, prior in editions:
            report = audit(pdf, rules, images=True, baseline=prior)
            html = release / ("review.html" if name == "print" else "screen-review.html")
            save(report, html)
            reviews[name] = {"pdf": pdf.name, "review": html.name, "audit": summary(report)}
        status = max(
            (v["audit"]["status"] for v in reviews.values()), key=("pass", "incomplete", "issues").index
        )
        receipt = dict(
            source_revision=version,
            profile_revision=profile.revision,
            renderer=renderer,
            changes=plan["changes"],
            audit=reviews["print"]["audit"],
            editions=reviews,
            status=status,
        )
        write(release / "receipt.json", json.dumps(receipt, ensure_ascii=False, indent=2))
        if revision(source) != version:
            raise RevisionConflict("Source changed during publishing")
        if folder.exists():
            raise FileExistsError(folder)
        release.rename(folder)
        return receipt


def _render(source: Path, pdf: Path, profile: Profile, renderer: str, work: Path):
    printable = (
        office_print_copy(source, work / f"{pdf.stem}-render.docx", profile)
        if renderer == "office"
        else source
    )
    convert(printable, pdf, renderer)


def _screen_copy(source: Path, dest: Path, profile: Profile):
    doc = load_doc(source)
    settings = doc.settings.element
    mirror = settings.find(qn("w:mirrorMargins"))
    if mirror is not None:
        settings.remove(mirror)
    for i, section in enumerate(doc.sections, 1):
        layout = profile.layout(i)
        section.left_margin = Mm(layout.left)
        section.right_margin = Mm(layout.right)
        section.gutter = Mm(layout.gutter)
    doc.save(dest)
