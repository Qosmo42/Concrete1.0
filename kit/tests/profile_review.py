"""Audit originals, including optional budget fitting. Supply an index and a fresh report path."""

from pathlib import Path
import sys, json

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "production"))
from budget import fit, compile_spec, PROFILES
from library_index import sources
from vault import location

idx = json.loads(Path(sys.argv[1]).read_bytes())
root = location(idx["root"])
rows = []
for path in sources(root):
    s = json.loads(path.read_bytes())
    for profile in PROFILES:
        spec, report = compile_spec(s, profile, idx)
        if any(l["kind"] == "particles" for l in s["layers"]):
            assert report["burstTotal"] > 0
        row = dict(
            title=path.parent.name,
            profile=profile,
            peak=report["peak"],
            bursts=report["burstTotal"],
            warnings=report["warnings"],
        )
        if row["warnings"]:
            draft, light, after, changes = fit(s, profile, idx, initial=(spec, report))
            assert draft["markers"] == s["markers"]
            assert after["burstTotal"] == report["burstTotal"]
            assert after["layers"] <= report["layers"]
            assert all(after["peak"].get(k, 0) <= v for k, v in report["peak"].items())
            row["fit"] = changes
        rows.append(row)
with Path(sys.argv[2]).open("x", encoding="utf8") as f:
    json.dump(rows, f, indent=1)
print(
    len(rows),
    "profiles,",
    sum(bool(x["warnings"]) for x in rows),
    "flagged before fit,",
    sum(bool(x.get("fit", {}).get("warnings")) for x in rows),
    "remaining",
)
