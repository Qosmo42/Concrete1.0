"""One command surface for humans, agents and unattended jobs."""

import json
import subprocess
import sys
from pathlib import Path
from zipfile import BadZipFile

import click
from pypdfium2 import PdfiumError
from yaml import YAMLError

from . import (
    Edit,
    Profile,
    audit,
    capabilities,
    compile_source,
    convert,
    demo,
    edit,
    extract,
    finalize,
    format_doc,
    inspect,
    patch,
    plan,
    reference,
    render_page,
    restructure,
)
from .routes import ROUTES

source = click.Path(exists=True, dir_okay=False, path_type=Path)
target = click.Path(path_type=Path)
policy = click.option("--profile", "-p", type=source, required=True, help="YAML or JSON policy")
dest = click.option("--out", "-o", type=target, required=True, help="New output path")


def emit(value, *, error=False):
    # Windows pipes can use a legacy code page even when the terminal supports Unicode.
    stream = sys.stderr if error else sys.stdout
    escape = (stream.encoding or "").lower() not in {"utf-8", "utf8"}
    click.echo(
        json.dumps(value, ensure_ascii=escape, default=str, indent=None if error else 2), err=error
    )


@click.group(context_settings={"help_option_names": ["-h", "--help"]})
@click.version_option(package_name="docxfoundry")
def cli():
    """Inspect, typeset and verify Word documents. Outputs are always new files."""


@cli.command("doctor")
def doctor_cmd():
    """List installed tools without starting a Word session."""
    from importlib.util import find_spec

    emit(
        dict(
            python=sys.version.split()[0],
            **capabilities(),
            com_bridge=bool(find_spec("win32com")),
            mcp=bool(find_spec("mcp")),
            desktop=bool(find_spec("tkinter")),
            native=bool(find_spec("pytauri_wheel")),
            studio=all(
                (Path(__file__).parent / "assets" / "studio" / item).is_file()
                for item in ("studio.js", "studio.css", "index.html")
            ),
        )
    )


@cli.command("demo")
@click.argument("folder", type=target)
def demo_cmd(folder):
    """Create a four-page synthetic sample and an editable YAML profile."""
    demo(folder)
    emit({"created": folder})


@cli.command("inspect")
@click.argument("document", type=source)
def inspect_cmd(document):
    """Inventory editable objects, sections, heading paths and rule candidates."""
    emit(inspect(document))


@cli.command("read")
@click.argument("document", type=source)
@click.option("--query", default="", help="Case-sensitive substring.")
@click.option(
    "--cursor", type=click.IntRange(min=0), help="Zero-based DOCX paragraph or one-based PDF page."
)
@click.option("--limit", type=click.IntRange(min=1))
@click.option("--section", help="Heading id returned by read --kind heading.")
@click.option("--kind", help="Filter by block kind such as heading, cell, table, equation or fence.")
def read_cmd(document, query, cursor, limit, section, kind):
    """Read Word or Markdown blocks, or a window of PDF pages."""
    from .manuscript import Session

    emit(Session().read(document, query=query, cursor=cursor, limit=limit, section=section, kind=kind))


@cli.command("compare")
@click.argument("document", type=source)
@click.option("--baseline", type=source, required=True)
@click.option("--cursor", type=click.IntRange(min=0), default=0)
@click.option("--limit", type=click.IntRange(min=1), default=20)
def compare_cmd(document, baseline, cursor, limit):
    """Compare text, paragraph styles and block order between two manuscript versions."""
    from .manuscript import changes

    emit(changes(document, baseline, cursor, limit))


@cli.command("revise")
@click.argument("document", type=source)
@click.option(
    "--operations",
    type=click.File("r", encoding="utf-8-sig"),
    required=True,
    help="JSON array, or - for stdin.",
)
@click.option("--expect", required=True)
@click.option("--write", is_flag=True, help="Write a new file. Default is preview.")
@dest
def revise_cmd(document, operations, expect, write, out):
    """Edit Markdown or Word blocks by id in one batch. Preview by default."""
    from .structure import CHANGES

    emit(
        restructure(
            document,
            out,
            CHANGES.validate_json(operations.read()),
            expect,
            preview=not write,
        )
    )


@cli.command("render")
@click.argument("document", type=source)
@click.option("--page", type=click.IntRange(min=1), default=1)
@click.option("--dpi", type=click.IntRange(min=1), default=144)
@dest
@click.option("--box-mm", nargs=4, type=float, help="Crop to left, top, right, bottom in millimetres.")
def render_cmd(document, page, dpi, out, box_mm):
    """Render a physical PDF page to PNG."""
    from .artifacts import output

    with output(out, ".png") as tmp:
        tmp.write_bytes(render_page(document, page, dpi, box_mm))
    emit({"page": page, "image": out})


@cli.command("patch")
@click.argument("document", type=source)
@click.option(
    "--edits",
    type=click.File("r", encoding="utf-8-sig"),
    required=True,
    help="JSON array, or - for stdin.",
)
@click.option("--expect", required=True, help="Source revision from read.")
@click.option("--author", help="Record native revisions and comments.")
@click.option("--preview", is_flag=True, help="Prepare changes without writing.")
@dest
def patch_cmd(document, edits, expect, author, preview, out):
    """Apply one revision-bound batch. Positions refer to the original text."""
    from pydantic import TypeAdapter

    changes = TypeAdapter(list[Edit]).validate_json(edits.read())
    emit(patch(document, out, changes, expect, author, preview=preview))


@cli.command("convert")
@click.argument("document", type=source)
@click.option(
    "--mode",
    type=click.Choice(list(ROUTES)),
    required=True,
    help="Run doctor to list source and target formats.",
)
@click.option("--dpi", type=click.IntRange(min=1), default=200, show_default=True)
@click.option("--language", default="eng", help="OCR languages, e.g. chi_sim+eng.")
@click.option("--font", help="CJK font family for LaTeX.")
@click.option("--tex", type=click.Choice(["xelatex", "tectonic"]), default="xelatex", show_default=True)
@click.option(
    "--from-section",
    type=click.IntRange(min=1),
    default=1,
    help="Begin LaTeX output at this Word section.",
)
@click.option("--toc", is_flag=True, help="Generate a LaTeX table of contents.")
@click.option("--expect", help="Require a specific input revision.")
@dest
@click.option(
    "--embed-source",
    is_flag=True,
    help="Include the entire private source as a recoverable PDF attachment.",
)
def convert_cmd(document, mode, dpi, language, font, tex, toc, from_section, expect, out, embed_source):
    """Convert between DOCX, PDF and Markdown with an explicit engine."""
    emit(
        convert(
            document,
            out,
            mode,
            dpi=dpi,
            language=language,
            font=font,
            tex=tex,
            toc=toc,
            from_section=from_section,
            expected=expect,
            embed_source=embed_source,
        )
    )


@cli.command("extract")
@click.argument("document", type=source)
@dest
def extract_cmd(document, out):
    """Extract observed properties. Confirm against the written specification."""
    extract(document).dump(out)
    emit({"profile": out, "review_required": True})


@cli.command("schema")
def schema():
    """Emit the versioned profile JSON schema."""
    emit(Profile.model_json_schema())


@cli.command("plan")
@click.argument("document", type=source)
@policy
def plan_cmd(document, profile):
    """Preview the exact scopes and properties proposed for change."""
    emit(plan(document, Profile.load(profile)))


@cli.command("apply")
@click.argument("document", type=source)
@policy
@dest
@click.option("--expect", help="Require the revision returned by plan.")
def apply_cmd(document, profile, out, expect):
    """Apply confirmed layout rules without rewriting the body."""
    emit(format_doc(document, Profile.load(profile), out, expect))


@cli.command("edit")
@click.argument("document", type=source)
@click.option("--old", required=True, help="A unique phrase, including across adjacent text runs.")
@click.option("--new", required=True)
@click.option("--author", help="Record a native tracked change with this author.")
@click.option("--expect", help="Require a specific revision.")
@dest
def edit_cmd(document, old, new, author, expect, out):
    """Replace one unambiguous body phrase, optionally as a Word revision."""
    emit(edit(document, out, old, new, author, expect))


@cli.command("reference")
@policy
@click.option("--template", type=source)
@dest
def reference_cmd(profile, template, out):
    """Create a DOCX reference file for Pandoc or Quarto."""
    reference(Profile.load(profile), out, template)
    emit({"reference": out})


@cli.command("compile")
@click.argument("file", type=source)
@click.option("--reference-doc", type=source)
@dest
def compile_cmd(file, reference_doc, out):
    """Compile trusted Markdown or Quarto with an optional reference DOCX."""
    compile_source(file, out, reference_doc)
    emit({"document": out})


def check_pdf(pdf, profile, html, summary, baseline=None):
    report = audit(pdf, profile, images=bool(html), baseline=baseline)
    if html:
        from .review import save

        save(report, html)
        for page in report["pages"]:
            page.pop("thumbnail", None)
            page.get("baseline", {}).pop("thumbnail", None)
    if summary:
        from .pages import summary as summarize

        report = summarize(report)
    emit(report)
    if report["status"] != "pass":
        raise click.exceptions.Exit(2)


@cli.command("audit")
@click.argument("pdf", type=source)
@policy
@click.option("--html", type=target, help="Self-contained report including page images.")
@click.option("--summary", is_flag=True, help="Only return exceptions and totals.")
@click.option("--baseline", type=source, help="Match body content to an earlier PDF.")
def audit_cmd(pdf, profile, html, summary, baseline):
    """Measure actual PDF coordinates, headers and visible folios. Issues exit 2."""
    check_pdf(pdf, Profile.load(profile), html, summary, baseline)


@cli.command("publish")
@click.argument("document", type=source)
@click.option("--insert", type=source, help="Trusted document to insert at a bookmark.")
@click.option("--bookmark")
@click.option("--profile", "-p", type=source, help="Audit after Word export. Does not auto-apply.")
@dest
def publish_cmd(document, insert, bookmark, profile, out):
    """Refresh fields, save, reopen and export via desktop Word (trusted input)."""
    rules = Profile.load(profile) if profile else None
    pdf = finalize(document, out, insert=insert, bookmark=bookmark)
    if rules:
        check_pdf(pdf, rules, out / "review.html", True)
    else:
        emit({"document": out / "document.docx", "pdf": pdf})


@cli.group("template")
def template_cmd():
    """Inspect, fill or batch-generate documents from tagged Word controls."""


@template_cmd.command("sample")
@dest
def template_sample_cmd(out):
    """Create a synthetic Word template to try filling and mail merge."""
    from .templates import sample

    sample(out)
    emit({"document": out})


@template_cmd.command("fields")
@click.argument("document", type=source)
def fields_cmd(document):
    """List tags and report whether each control can be filled."""
    from .templates import inventory

    emit(inventory(document))


data_file = click.option(
    "--data",
    type=click.File("r", encoding="utf-8-sig"),
    required=True,
    help="Data file, or - for stdin.",
)
expected_revision = click.option("--expect", required=True, help="Template revision from fields.")
write_copy = click.option(
    "--write", "apply", is_flag=True, help="Publish new files. Default is preview."
)


@template_cmd.command("fill")
@click.argument("document", type=source)
@data_file
@expected_revision
@dest
@write_copy
def fill_cmd(document, data, expect, out, apply):
    """Fill one Word document from a tag-to-text JSON object."""
    from .templates import FillValues, fill

    values = FillValues.validate_json(data.read())
    emit(fill(document, out, values, expect, preview=not apply))


@template_cmd.command("merge")
@click.argument("document", type=source)
@data_file
@expected_revision
@dest
@write_copy
@click.option(
    "--csv", "as_csv", is_flag=True, help="Read CSV from stdin or a file without a .csv suffix."
)
def merge_cmd(document, data, expect, out, apply, as_csv):
    """Generate one DOCX per record, in a new output folder."""
    from .templates import merge, read_records

    ext = ".csv" if as_csv else Path(data.name).suffix.lower()
    records = read_records(data.read(), ext)
    emit(merge(document, out, records, expect, preview=not apply))


@cli.group("review")
def review_cmd():
    """Inspect sharing metadata and prepare Word review copies."""


@review_cmd.command("sharing")
@click.argument("document", type=source)
def sharing_cmd(document):
    """List privacy indicators and review objects without displaying metadata values."""
    from .word_review import sharing_inventory

    emit(sharing_inventory(document))


@review_cmd.command("blackline")
@click.argument("document", type=source)
@click.option("--baseline", type=source, required=True)
@click.option("--author", required=True)
@dest
def blackline_cmd(document, baseline, author, out):
    """Use desktop Word to create a native tracked comparison."""
    from .word_review import compare_word

    emit(compare_word(document, baseline, out, author))


@review_cmd.command("resolve")
@click.argument("document", type=source)
@click.option("--decision", type=click.Choice(["accept", "reject", "keep"]), default="keep")
@click.option("--remove-comments", is_flag=True)
@expected_revision
@dest
@write_copy
def resolve_cmd(document, decision, remove_comments, expect, out, apply):
    """Preview a review decision or save the resolved Word document."""
    from .word_review import resolve_word

    emit(resolve_word(document, out, expect, decision, remove_comments, preview=not apply))


@cli.command("studio")
@click.option("--no-browser", is_flag=True, help="Print the private session URL without opening it.")
@click.option("--native", is_flag=True, help="Launch the Windows Tauri window with the desktop extra.")
def studio_cmd(no_browser, native):
    """Open the local writing and review workspace. Stop with Ctrl+C."""
    from .studio import launch

    launch(not no_browser, native)


@cli.command("release")
@click.argument("document", type=source)
@policy
@dest
@click.option("--renderer", type=click.Choice(["word", "office"]), default="word")
@click.option("--baseline", type=source)
@click.option("--expect")
@click.option(
    "--screen", is_flag=True, help="Also export a centered screen PDF with identical text-column width."
)
def release_cmd(document, profile, out, renderer, baseline, expect, screen):
    """Format Markdown or Word, render, audit and publish a new folder."""
    from .publication import publish_manuscript

    result = publish_manuscript(
        document,
        Profile.load(profile),
        out,
        renderer=renderer,
        baseline=baseline,
        expected=expect,
        screen=screen,
    )
    emit(result)
    if result["status"] != "pass":
        raise click.exceptions.Exit(2)


@cli.command("desktop")
@click.option("--lang", type=click.Choice(["en", "zh"]), help="Override the system language.")
def desktop_cmd(lang):
    """Open the local desktop workbench."""
    from .desktop import launch

    launch(lang)


def workspace_flags(fn):
    fn = click.option(
        "--root", type=click.Path(file_okay=False, exists=True, path_type=Path), required=True
    )(fn)
    return click.option(
        "--allow-conversion",
        multiple=True,
        type=click.Choice(list(ROUTES)),
        help="Enable a trusted external route. Repeat for multiple routes.",
    )(fn)


@cli.command("call")
@workspace_flags
@click.argument("request", type=click.File("r", encoding="utf-8-sig"), default="-")
def call_cmd(root, allow_conversion, request):
    """Run the MCP request JSON from a file or stdin without a server."""
    from .operations import workspace

    try:
        payload = json.load(request)
    except (json.JSONDecodeError, UnicodeError) as exc:
        emit(dict(error=dict(code="invalid_json", message=str(exc))))
        raise click.exceptions.Exit(1) from exc
    result = workspace(root, allow_conversion).execute(payload)
    emit(result)
    if "error" in result:
        raise click.exceptions.Exit(1)


@cli.command("mcp-config")
@workspace_flags
@click.option(
    "--format",
    "format_",
    type=click.Choice(["json", "vscode", "codex"]),
    default="json",
    show_default=True,
)
def config_cmd(root, allow_conversion, format_):
    """Print a client configuration with an absolute interpreter and workspace."""
    from .agent import configuration

    config = configuration(root, allow_conversion)
    server = config["mcpServers"]["docxfoundry"]
    if format_ == "codex":
        click.echo("[mcp_servers.docxfoundry]")
        for k, v in server.items():
            click.echo(f"{k} = {json.dumps(v, ensure_ascii=False)}")
    elif format_ == "vscode":
        emit({"servers": {"docxfoundry": {"type": "stdio", **server}}})
    else:
        emit(config)


@cli.command("mcp")
@workspace_flags
def mcp_cmd(root, allow_conversion):
    """Run a workspace-scoped MCP server over stdio. Install the agent extra."""
    from .agent import serve

    serve(root, allow_conversion)


def main():
    try:
        code = cli(standalone_mode=False)
        if isinstance(code, int):
            sys.exit(code)
    except click.ClickException as exc:
        exc.show()
        sys.exit(exc.exit_code)
    except (
        OSError,
        ValueError,
        RuntimeError,
        BadZipFile,
        KeyError,
        YAMLError,
        SyntaxError,
        ImportError,
        subprocess.SubprocessError,
        PdfiumError,
    ) as exc:
        emit({"error": type(exc).__name__, "detail": str(exc)}, error=True)
        sys.exit(1)
