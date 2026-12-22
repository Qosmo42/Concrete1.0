"""Workspace-scoped bindings to the document engine."""

from pathlib import Path
from typing import Literal

from . import (
    Change,
    Edit,
    Profile,
    Session,
    audit,
    convert,
    edit,
    extract,
    format_doc,
    inspect,
    patch,
    plan,
    render_page,
    restructure,
)
from .artifacts import RevisionConflict
from .artifacts import output as artifact
from .document import revision as file_revision
from .gateway import Gateway
from .manuscript import changes
from .pages import summary
from .routes import CATALOG, capabilities


def workspace(root: Path, allow_conversion: tuple[str, ...] = ()) -> Gateway:
    root = root.resolve(strict=True)
    session = Session()
    api = Gateway(root)

    def local(name: str, extensions=(".docx",)):
        raw = Path(name)
        if not name.strip() or raw.anchor or ":" in name or ".." in raw.parts:
            raise PermissionError("Use a relative workspace path")
        path = (root / raw).resolve()
        if not path.is_relative_to(root) or path.suffix.lower() not in extensions:
            raise PermissionError("Use a matching file under the selected workspace")
        if path.exists() and not path.is_file() and extensions != ("",):
            raise PermissionError("Choose a regular document file")
        return path

    def rules(name):
        return Profile.load(local(name, (".json", ".yaml", ".yml")))

    @api.action("Inspect")
    def inspect_docx(document: str) -> dict[str, object]:
        """Inspect headings, sections, editable object counts and the current revision."""
        return inspect(local(document))

    @api.action("Template")
    def extract_profile(document: str) -> dict[str, object]:
        """Return observed settings, without treating them as verified instructions."""
        return extract(local(document)).model_dump(mode="json", exclude_none=True)

    @api.action("Format")
    def plan_format(document: str, profile: str) -> dict[str, object]:
        """Preview layout changes. Keep revision and profile_revision for apply_format."""
        return plan(local(document), rules(profile))

    @api.action("Format")
    def apply_format(
        document: str, profile: str, output: str, revision: str, profile_revision: str
    ) -> dict[str, object]:
        """Apply a reviewed profile to a new DOCX if the source is unchanged."""
        current = rules(profile)
        if not revision or current.revision != profile_revision:
            raise RevisionConflict("Document or policy changed. Plan again.")
        dest = local(output)
        report = format_doc(local(document), current, dest, revision)
        report.update(document=output, source_revision=revision, revision=file_revision(dest))
        return report

    @api.action("Review")
    def track_edit(
        document: str, output: str, revision: str, old: str, new: str, author: str
    ) -> dict[str, object]:
        """Suggest a native tracked change to one unique phrase in a new DOCX."""
        if not revision or not author.strip():
            raise ValueError("Provide a revision and author")
        result = edit(local(document), local(output), old, new, author, revision)
        result["document"] = output
        return result

    @api.action("Proof")
    def audit_pdf(document: str, profile: str, baseline: str | None = None) -> dict[str, object]:
        """Return measured page exceptions without images or the full document."""
        earlier = local(baseline, (".pdf",)) if baseline else None
        return summary(audit(local(document, (".pdf",)), rules(profile), baseline=earlier))

    @api.action("Inspect")
    def read(
        document: str,
        query: str = "",
        cursor: int | None = None,
        limit: int | None = None,
        section: str | None = None,
        kind: str | None = None,
    ) -> dict:
        """Search DOCX or Markdown blocks (cursor 0, kind=heading, section=id) or PDF pages (cursor 1)."""
        return session.read(
            local(document, (".docx", ".md", ".pdf")),
            query=query,
            cursor=cursor,
            limit=limit,
            section=section,
            kind=kind,
        )

    @api.action("Author")
    def create_markdown(output: str, text: str) -> dict:
        """Create a UTF-8 Markdown manuscript. Returns its path and revision for the next action."""
        dest = local(output, (".md",))
        with artifact(dest, ".md") as tmp:
            tmp.write_bytes(text.encode())
        return dict(document=output, revision=file_revision(dest))

    @api.action("Review")
    def compare(document: str, baseline: str, cursor: int = 0, limit: int = 20) -> dict:
        """Compare two DOCX or two Markdown files by block id. Report inserted, removed, edited and moved blocks."""
        path = local(document, (".docx", ".md"))
        return changes(path, local(baseline, (path.suffix.lower(),)), cursor, limit)

    @api.action("Author")
    def revise_blocks(
        document: str, output: str, revision: str, operations: list[Change], preview: bool = True
    ) -> dict[str, object]:
        """Structural edits by target id. For move_after, value is the destination id. Word split uses a string offset. Writes a copy without tracked changes."""
        path = local(document, (".md", ".docx"))
        result = restructure(
            path, local(output, (path.suffix.lower(),)), operations, revision, preview=preview
        )
        if not preview:
            result["document"] = output
        return result

    @api.action("Proof")
    def preview_page(
        document: str,
        page: int = 1,
        dpi: int = 144,
        box_mm: list[float] | None = None,
    ) -> bytes:
        """Return a PNG for one page or crop to box_mm [left,top,right,bottom] in mm from top left."""
        box = None
        if box_mm is not None:
            left, top, right, bottom = box_mm
            box = (left, top, right, bottom)
        return render_page(local(document, (".pdf",)), page, dpi, box)

    @api.action("Review")
    def patch_docx(
        document: str, output: str, revision: str, edits: list[Edit], author: str, preview: bool = True
    ) -> dict[str, object]:
        """Prepare native revisions and comments. Use preview=false to save. All offsets refer to the original paragraph."""
        if not author.strip():
            raise ValueError("Specify the reviewer")
        result = patch(local(document), local(output), edits, revision, author, preview=preview)
        if not preview:
            result["document"] = output
        return result

    allowed = {k for k, route in CATALOG.items() if not route.requires} | set(allow_conversion)

    @api.action("Convert")
    def conversion_modes() -> dict:
        """Check authorized conversions and missing local dependencies."""
        available = capabilities()
        return {
            k: {key: value for key, value in r.items() if key != "labels"}
            for k, r in available["routes"].items()
            if k in allowed
        }

    @api.action("Convert")
    def convert_document(
        document: str,
        output: str,
        mode: str,
        revision: str | None = None,
        dpi: int = 200,
        language: str = "eng",
        font: str | None = None,
        toc: bool = False,
        tex: str = "xelatex",
        from_section: int = 1,
        embed_source: bool = False,
    ) -> dict[str, object]:
        """Convert to a new file. Check conversion_modes first. Facsimile pages are images, text mode extracts editable lines."""
        if mode not in allowed:
            raise PermissionError("Engine disabled. See conversion_modes.")
        dest = local(output, (CATALOG[mode].target,))
        result = convert(
            local(document, (".pdf", ".docx", ".md", ".tex")),
            dest,
            mode,
            expected=revision,
            dpi=dpi,
            language=language,
            font=font,
            toc=toc,
            tex=tex,
            from_section=from_section,
            embed_source=embed_source,
        )
        result.update(document=output, revision=file_revision(dest))
        return result

    @api.action("Publish")
    def release_manuscript(
        document: str,
        profile: str,
        folder: str,
        revision: str,
        renderer: str = "word",
        baseline: str | None = None,
        screen: bool = False,
    ) -> dict[str, object]:
        """Format, render, audit and return a release receipt. Renderer must be enabled, plus compose for Markdown."""
        from .publication import publish_manuscript

        src = local(document, (".md", ".docx"))
        if renderer not in allowed or (src.suffix.lower() == ".md" and "compose" not in allowed):
            raise PermissionError("Enable the selected renderer and any required compose conversion")
        if not revision:
            raise ValueError("Pass the current revision")
        result = publish_manuscript(
            src,
            rules(profile),
            local(folder, ("",)),
            renderer=renderer,
            baseline=local(baseline, (".pdf",)) if baseline else None,
            expected=revision,
            screen=screen,
        )
        result.update(folder=folder)
        return result

    @api.action("Template")
    def create_template(output: str) -> dict:
        """Create a synthetic starter Word template with tagged text controls."""
        from .templates import sample

        path = local(output)
        sample(path)
        return dict(document=output, revision=file_revision(path))

    @api.action("Template")
    def template_fields(document: str) -> dict:
        """List tagged plain-text Word controls without returning their values."""
        from .templates import inventory

        return inventory(local(document))

    @api.action("Template")
    def fill_template(
        document: str, output: str, values: dict[str, str], revision: str, preview: bool = True
    ) -> dict:
        """Fill every occurrence of each named Word control. Preview counts before writing."""
        from .templates import fill

        result = fill(local(document), local(output), values, revision, preview=preview)
        if not preview:
            result["document"] = output
        return result

    @api.action("Template")
    def merge_template(
        document: str,
        folder: str,
        records: dict[str, dict[str, str]] | str,
        revision: str,
        preview: bool = True,
    ) -> dict:
        """Make personalized copies using inline records or a workspace-relative JSON/CSV data file."""
        from .templates import merge, read_records

        if isinstance(records, str):
            path = local(records, (".json", ".csv"))
            records = read_records(path.read_text(encoding="utf-8-sig"), path.suffix.lower())

        result = merge(local(document), local(folder, ("",)), records, revision, preview=preview)
        if not preview:
            result["folder"] = folder
        return result

    @api.action("Review")
    def sharing_inventory(document: str) -> dict:
        """Inventory metadata, hidden runs, links and review objects. Values are omitted."""
        from .word_review import sharing_inventory as inspect_sharing

        return inspect_sharing(local(document))

    @api.action("Review")
    def compare_word(document: str, baseline: str, output: str, author: str) -> dict:
        """Make a new tracked Word comparison document. Requires desktop Word."""
        from .word_review import compare_word as blackline

        if "word" not in allowed:
            raise PermissionError("Enable the Word engine for native review")
        result = blackline(local(document), local(baseline), local(output), author)
        result["document"] = output
        return result

    @api.action("Review")
    def resolve_word(
        document: str,
        output: str,
        revision: str,
        decision: Literal["accept", "reject", "keep"] = "keep",
        remove_comments: bool = False,
        preview: bool = True,
    ) -> dict:
        """Accept or reject revisions and optionally delete comments in a new Word copy."""
        from .word_review import resolve_word as resolve

        if not preview and "word" not in allowed:
            raise PermissionError("Enable the Word engine for native review")
        result = resolve(
            local(document), local(output), revision, decision, remove_comments, preview=preview
        )
        if not preview:
            result["document"] = output
        return result

    return api
