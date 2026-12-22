"""Generator script to scaffold new SKILL.md modules with consistent metadata and read-only rules."""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
MAX_FRONTMATTER_CHARS = 260

TEMPLATE = """{frontmatter}
# {title}

## Scope & Safety Boundaries
- Strictly read-only defensive analysis. Never execute untrusted artifacts, never modify live hosts, and defang all extracted indicators.

## Workflow
1. Collect local read-only evidence (logs, headers, configs) supplied by the analyst.
2. Run bundled 'defenderskills' CLI or MCP tools ('extract_iocs', 'summarize_log', 'triage_eml', 'build_timeline') before drawing conclusions.
3. Classify findings under at most 2-3 high-level defensive tactics (such as Initial Access, Persistence, or Credential Access) with an explicit confidence rating.
4. Produce a concise containment and remediation checklist requiring explicit human approval.
"""


def _validate(name: str, category: str, description: str) -> tuple[str, str]:
    name = name.strip()
    category = category.strip()
    desc = description.strip()
    if not NAME_RE.match(name):
        raise ValueError("name must be kebab-case (lowercase letters, digits, and single hyphens)")
    if not NAME_RE.match(category):
        raise ValueError("category must be kebab-case (for example soc-triage or threat-hunting)")
    if not desc:
        raise ValueError("description must not be empty")
    if "\n" in desc or "\r" in desc:
        raise ValueError("description must be a single line")
    if len(desc) > 260:
        raise ValueError("description must be 260 characters or fewer")
    frontmatter = f"---\nname: {name}\ndescription: {desc}\ncategory: {category}\n---\n"
    if len(frontmatter) > MAX_FRONTMATTER_CHARS:
        raise ValueError(
            f"frontmatter would be {len(frontmatter)} characters; limit is {MAX_FRONTMATTER_CHARS}"
        )
    return desc, frontmatter


def main() -> int:
    p = argparse.ArgumentParser(description="Scaffold a new defensive SKILL.md under skills/<name>/")
    p.add_argument("name", help="Kebab-case skill name (e.g. cloud-audit-review)")
    p.add_argument("--category", default="soc-triage")
    p.add_argument("--description", required=True)
    p.add_argument("--root", default=".")
    p.add_argument("--force", action="store_true", help="Overwrite an existing SKILL.md")
    args = p.parse_args()
    try:
        desc, frontmatter = _validate(args.name, args.category, args.description)
        root = Path(args.root).resolve()
        out_dir = (root / "skills" / args.name.strip()).resolve()
        out_dir.relative_to(root)
    except ValueError as exc:
        sys.stderr.write(f"Error: {exc}\n")
        return 1
    skill_file = out_dir / "SKILL.md"
    if skill_file.exists() and not args.force:
        sys.stderr.write(f"Error: {skill_file} already exists (use --force to overwrite)\n")
        return 1
    out_dir.mkdir(parents=True, exist_ok=True)
    content = TEMPLATE.format(
        frontmatter=frontmatter,
        title=args.name.strip().replace("-", " ").title(),
    )
    skill_file.write_text(content, encoding="utf-8", newline="\n")
    print(f"Created {skill_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
