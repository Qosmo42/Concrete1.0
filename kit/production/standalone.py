"""Local package checks that never discover a vault or contact Studio."""
from pathlib import Path
import ast
import json
import tempfile
from xml.etree import ElementTree as ET

import compiler
import design
import components


def verify():
    root = Path(__file__).resolve().parents[2]
    errors = []
    for name in ("SKILL.md", "README.md", "VERSION", "LICENSE", "requirements.txt",
                 "agents/openai.yaml", "knowledge/cinematics.md", "knowledge/vault.md",
                 "kit/cinema/xyzin/LICENSE", "kit/runtime/Cinema.luau",
                 "kit/runtime/VFXTimeline.luau", "kit/production/offline_sources.json"):
        if not (root / name).is_file():
            errors.append("Missing " + name)
    for name in ("VERSION", "SKILL.md", ".claude-plugin/plugin.json"):
        path = root / name
        if path.exists() and components.RELEASE not in path.read_text(encoding="utf-8-sig"):
            errors.append("Release mismatch in " + name)
    count = 0
    for p in (root / "kit").rglob("*.py"):
        try:
            ast.parse(p.read_text(encoding="utf-8-sig"), filename=str(p))
            count += 1
        except (SyntaxError, UnicodeError) as exc:
            errors.append(str(exc))
    for p in (root / "kit").rglob("*.json"):
        try:
            json.loads(p.read_bytes())
        except ValueError as exc:
            errors.append(str(p.relative_to(root)) + " " + str(exc))
    profiles = []
    try:
        source = design.make("ice")
        with tempfile.TemporaryDirectory() as temp:
            for profile in compiler.PROFILES:
                spec, _ = compiler.compile_spec(source, profile)
                folder = Path(temp) / profile
                folder.mkdir()
                compiler.package(spec, folder)
                model = ET.parse(folder / (spec["name"] + ".rbxmx"))
                if not model.findall(".//Item[@class='ModuleScript']"):
                    raise ValueError("No module scripts in " + profile)
                profiles.append(profile)
    except (OSError, ValueError, ET.ParseError) as exc:
        errors.append(str(exc))
    return dict(mode="standalone", version=components.RELEASE, pythonFiles=count,
                testBuilds=profiles, errors=errors)
