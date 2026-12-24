#!/usr/bin/env python3
"""Narrative validator: python validate_narrative.py [Narrative_dir]
Checks JSON/CSV validity, duplicate IDs, empty lines, broken node links and missing localization strings."""
import csv, json, sys, pathlib
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "Narrative")
errs, node_ids, links, text_refs, loc = [], {}, [], [], {}
for f in sorted(root.rglob("*")):
    if f.suffix == ".json":
        try: data = json.loads(f.read_text(encoding="utf-8"))
        except Exception as e: errs.append(f"{f}: invalid JSON: {e}"); continue
        for n in data.get("nodes", []):
            i = n.get("id")
            if not i: errs.append(f"{f}: node without id"); continue
            if i in node_ids: errs.append(f"{f}: duplicate id '{i}' (also in {node_ids[i]})")
            node_ids[i] = f
            if n.get("text_id"): text_refs.append((f, i, n["text_id"]))
            nxt = n.get("next"); nxt = [nxt] if isinstance(nxt, str) else (nxt or [])
            nxt += [c.get("next") for c in n.get("choices", []) if c.get("next")]
            links += [(f, i, t) for t in nxt]
    elif f.suffix == ".csv":
        try:
            for r in csv.DictReader(f.open(encoding="utf-8")):
                if r["id"] in loc: errs.append(f"{f}: duplicate localization row '{r['id']}'")
                loc[r["id"]] = r
                for k, v in r.items():
                    if k != "id" and not (v or "").strip(): errs.append(f"{f}: empty line {r['id']}[{k}]")
        except Exception as e: errs.append(f"{f}: invalid CSV: {e}")
for f, i, t in links:
    if t not in node_ids: errs.append(f"{f}: node '{i}' links to missing node '{t}'")
for f, i, t in text_refs:
    if t not in loc: errs.append(f"{f}: node '{i}' references missing localization string '{t}'")
print("\n".join(errs) if errs else "VALIDATION OK")
sys.exit(1 if errs else 0)
