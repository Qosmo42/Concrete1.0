"""Validate control metadata, catalog coverage and relative Markdown file links."""
from datetime import date
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
FIELDS = {"id", "module", "priority", "applicability", "version", "status"}

REQUIRED_SECTIONS = (
    "Why it matters", "Example", "Where it applies", "Requirements",
    "Implementation notes", "Review evidence", "Acceptance checks",
    "Exceptions and limits", "Related reading", "Maintenance",
)


def validate_content(body, status):
    # Only prose headings establish sections. A heading inside a code sample
    # must not accidentally satisfy a missing part of the control.
    prose = []
    fence = None
    for line in body:
        marker = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = None
        elif marker:
            fence = marker[1]
        else:
            prose.append(line)
    if fence:
        raise ValueError("unclosed code fence")

    sections = {}
    current = None
    for line in prose:
        if line.startswith("## "):
            current = line[3:].strip()
            if current in sections:
                raise ValueError(f"duplicate section: {current}")
            sections[current] = []
        elif current:
            sections[current].append(line)

    for heading in REQUIRED_SECTIONS:
        if not any(line.strip() for line in sections.get(heading, [])):
            raise ValueError(f"missing or empty section: {heading}")
    if not any(re.search(r"\b(MUST|SHOULD)\b", line) for line in sections["Requirements"]):
        raise ValueError("Requirements must contain a MUST or SHOULD statement")
    if not any(re.match(r"^[-*] \[[ xX]\] \S", line) for line in sections["Acceptance checks"]):
        raise ValueError("Acceptance checks must include a concrete checklist item")

    if status == "reviewed":
        maintenance = "\n".join(sections["Maintenance"])
        for label in ("Reviewer", "Reviewed on", "Review record"):
            match = re.search(rf"^{label}: ([^\n]+)$", maintenance, re.MULTILINE)
            if not match or match[1].strip().lower() in {"", "pending", "tbd", "n/a"}:
                raise ValueError(f"reviewed controls require {label} in Maintenance")
            if label == "Reviewed on":
                reviewed = match[1].strip()
                try:
                    parsed = date.fromisoformat(reviewed)
                except ValueError as exc:
                    raise ValueError("Reviewed on must be a valid YYYY-MM-DD date") from exc
                if parsed.isoformat() != reviewed:
                    raise ValueError("Reviewed on must use YYYY-MM-DD")


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key {key}")
        result[key] = value
    return result


def metadata(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    if not lines or lines[0] != "---":
        raise ValueError("missing front matter")
    end = lines.index("---", 1)
    fields = json.loads("\n".join(lines[1:end]), object_pairs_hook=unique_keys)
    if not isinstance(fields, dict) or any(
        not isinstance(fields.get(key), str) or not fields[key].strip() for key in FIELDS
    ):
        raise ValueError("required metadata missing or empty")
    if fields["priority"] not in {"essential", "recommended", "context-dependent"}:
        raise ValueError("invalid priority")
    if fields["status"] not in {"draft", "reviewed", "retired"}:
        raise ValueError("invalid status")
    if not re.fullmatch(r"[A-Z]+-[0-9]{3,}", fields["id"]):
        raise ValueError("invalid ID")
    if fields["id"] != path.stem or fields["module"] != path.parent.name:
        raise ValueError("ID or module differs from file location")
    validate_content(lines[end + 1:], fields["status"])
    return fields["id"]


def validate():
    errors = []
    expected = {}
    for path in sorted((ROOT / "controls").rglob("*.md")):
        if path.name == "README.md":
            continue
        try:
            control = metadata(path)
            if control in expected:
                raise ValueError(f"duplicate ID {control}")
            expected[control] = path.relative_to(ROOT).as_posix()
            if not (path.parent / "README.md").is_file():
                raise ValueError("module overview missing")
        except ValueError as exc:
            errors.append(f"{path.relative_to(ROOT)}: {exc}")
    try:
        catalog = json.loads((ROOT / "catalog.yaml").read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
        if catalog != expected or not expected:
            errors.append("catalog.yaml must map every control ID to its current path")
    except (OSError, ValueError) as exc:
        errors.append(f"catalog.yaml: {exc}")

    for path in ROOT.rglob("*.md"):
        if any(part.startswith(".") for part in path.relative_to(ROOT).parts):
            continue
        for target in re.findall(r"\]\(([^)\s]+)\)", path.read_text(encoding="utf-8")):
            url = urlsplit(target)
            if url.scheme or url.netloc or not url.path:
                continue
            dest = (path.parent / unquote(url.path)).resolve()
            if ROOT not in dest.parents or not dest.is_file():
                errors.append(f"{path.relative_to(ROOT)}: missing local file {target}")
    return errors, len(expected)


if __name__ == "__main__":
    errors, count = validate()
    if errors:
        sys.exit("\n".join(errors))
    print(f"Validated {count} controls, required sections, review metadata, catalog paths and local Markdown file links.")
