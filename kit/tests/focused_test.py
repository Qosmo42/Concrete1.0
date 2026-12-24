"""Run from the toolkit with the paired vault. No Studio changes."""

import json, sys, tempfile
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "production"))
import focused, components, vault, compiler, library_index

root = vault.location(sys.argv[1] if len(sys.argv) > 1 else None)
assert components.check(root)["status"] == "paired"
assert not library_index.issues(root)
assert components.find(root, "demon hand focused beam", 1)[0]["title"] == "Hellwake"
assert components.find(root, "engulf portal", 1)[0]["title"] == "Varco"
with tempfile.TemporaryDirectory() as tmp:
    for mode in ("hand", "summon"):
        p = Path(tmp) / mode
        focused.draft(
            SimpleNamespace(
                caster=mode, accent="66ccff", name="Check", spread=3, vault=root, out=p
            )
        )
        s = json.loads((p / "source.json").read_bytes())
        assert ("Pact" in s["anchorKeys"]) == (mode == "summon")
        for profile in compiler.PROFILES:
            spec, report = compiler.compile_spec(s, profile)
            assert not report["warnings"], report["warnings"]
            assert any(l["id"] == "Gauntlet" for l in spec["layers"]) == (
                mode == "summon"
            )
            assert all(
                l["spread"] == [3, 3]
                for l in spec["layers"]
                if l["id"].startswith("Jet")
            )
        compiler.package(spec, p)
        assert (
            len(
                ET.parse(p / "Check.rbxmx").findall(
                    ".//Item[@class='ModuleScript']/Properties/string[.='Cast']"
                )
            )
            == 1
        )
        next(l for l in s["layers"] if l["id"] == "Jet0")["spread"] = [120, 120]
        assert any(
            "launch particles" in x for x in compiler.compile_spec(s)[1]["warnings"]
        )
    old = json.loads(
        (
            root / "Roblox Files/KyronixStudiosVFX Originals/Hellwake/source.json"
        ).read_bytes()
    )
    assert focused.style(old) == "summon"
print("Both casts, 10 profile variants, packaging, search and spread regression passed")
