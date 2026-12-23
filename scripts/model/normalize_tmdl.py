"""Normalize TMDL indentation to tabs (TMDL's default indentation rule).

The .tmdl files in powerbi/ are hand-written with four-space indentation; this
rewrites each leading group of four spaces as one tab, and fails on any line
whose leading spaces are not a multiple of four (an indentation mistake).

    python -I scripts/model/normalize_tmdl.py powerbi/MineralProduction.SemanticModel/definition
"""
import pathlib
import sys

root = pathlib.Path(sys.argv[1])
bad = []
for path in sorted(root.rglob("*.tmdl")):
    out = []
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        stripped = line.lstrip(" \t")
        lead = line[: len(line) - len(stripped)]
        if "\t" in lead and " " in lead:
            bad.append(f"{path.name}:{n}: mixed tabs and spaces")
        spaces = lead.count(" ")
        if spaces % 4:
            bad.append(f"{path.name}:{n}: {spaces} leading spaces")
        tabs = lead.count("\t") + spaces // 4
        out.append("\t" * tabs + stripped if stripped else "")
    path.write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
    print(f"normalized {path.relative_to(root)}")
if bad:
    raise SystemExit("indentation problems:\n" + "\n".join(bad))
