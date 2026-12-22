# /// script
# requires-python = ">=3.9"
# dependencies = ["PyYAML>=6,<7"]
# ///
"""Validate the public skill catalog and relative Markdown links offline."""
import re
from pathlib import Path

import yaml

root = Path(__file__).resolve().parents[1]
readme = (root / "README.md").read_text()
packages = [root / "skills" / name for name in ("macos", "macos-displaylink")]
if set((root / "skills").rglob("SKILL.md")) != {p / "SKILL.md" for p in packages}:
    raise ValueError("Unexpected or missing skill entry point")
for folder in packages:
    entry = folder / "SKILL.md"
    metadata, instructions = entry.read_text().split("---\n", 2)[1:]
    fields = yaml.safe_load(metadata)
    desc = fields["description"]
    if fields["name"] != folder.name or not isinstance(desc, str) or not 1 <= len(desc.strip()) <= 1024:
        raise ValueError(f"Invalid skill metadata in {entry}")
    if not instructions.strip() or f"({entry.relative_to(root)})" not in readme:
        raise ValueError(f"Missing body or README link for {entry}")
package = packages[0]
body = (package / "SKILL.md").read_text()
guides = {p.name for p in (package / "references").glob("*.md")}
required = set("appearance apps power preferences windows displays input notifications accessibility network audio storage".split())
if not {f"{name}.md" for name in required} <= guides:
    raise ValueError("Missing capability guide")
for name in guides:
    if not (package / "references" / name).read_text().strip():
        raise ValueError(f"Empty guide {name}")
    if f"(references/{name})" not in body or f"(skills/macos/references/{name})" not in readme:
        raise ValueError(f"Missing index link for {name}")
for doc in root.rglob("*.md"):
    if any(part.startswith(".") for part in doc.relative_to(root).parts):
        continue
    for target in re.findall(r"\]\(([^ )#]+)", doc.read_text()):
        if ":" in target:
            continue
        dest = (doc.parent / target).resolve()
        scope = next((p for p in packages if doc.is_relative_to(p)), root)
        if not dest.is_relative_to(scope) or not dest.exists():
            raise ValueError(f"{doc}: broken or external local dependency {target}")
print(f"Verified {len(packages)} skills, {len(guides)} guides, catalog and local links.")
