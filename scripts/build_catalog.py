#!/usr/bin/env python
"""Skill 2 - measure-catalog.

Input : model-manifest.json (+ the TMDL it points to, to compute dependencies) and an optional config JSON.
Output: measures-catalog.json  (catalog, selector config, field map, row-inspection classification)

Everything about dependencies is INFERRED from DAX text (heuristic scanner, not a DAX engine) and is labelled so.

Config (all optional):
{
  "includeHidden": true,   # default true: the reference tool lists hidden measures too
  "excludeNamesRegex": ["^Detalle "],
  "excludeFolders": ["Detalle Filtros"],
  "includeHiddenColumns": true,
  "fieldOverrides": {"Measure name": [["Table","Column"], ...]},   # manual curation, replaces inferred fields
  "tableNames": {"selector":"Métricas","metricFields":"Campos Métrica","modelFields":"Campos Modelo",
                 "dictionary":"Diccionario Campos","host":"Validación"}
}
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from typing import Any, Dict, List, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common, depgraph, tmdl  # noqa: E402

DEFAULT_TABLE_NAMES = {"selector": "Métricas", "metricFields": "Campos Métrica", "modelFields": "Campos Modelo",
                       "dictionary": "Diccionario Campos", "host": "Validación"}

# Row-inspection reliability rules. 'manual' = the measure cannot be reproduced by showing rows; a human must verify.
MANUAL_FUNCS = {"USERELATIONSHIP", "TREATAS", "CROSSFILTER", "SELECTEDMEASURE", "EARLIER", "EARLIEST", "LOOKUPVALUE"}
PARTIAL_FUNCS = {"CALCULATE", "CALCULATETABLE", "FILTER", "REMOVEFILTERS", "ALL", "ALLEXCEPT", "ALLSELECTED",
                 "KEEPFILTERS", "ALLNOBLANKROW", "VALUES", "SELECTEDVALUE", "HASONEVALUE", "ISFILTERED",
                 "ISINSCOPE", "ISCROSSFILTERED", "HASONEFILTER"}


def classify_rows(dir_info: Dict[str, Any], trans: Dict[str, Any], uses_calcgroup: bool) -> Dict[str, Any]:
    f = dir_info["functions"]
    reasons: List[str] = []
    manual = [x for x in f["context_modifiers"] if x in MANUAL_FUNCS]
    if manual:
        reasons.append("uses " + ", ".join(manual))
    if f["time_intelligence"]:
        reasons.append("time intelligence: " + ", ".join(f["time_intelligence"]))
    if f["info_functions"]:
        reasons.append("metadata (INFO.*) function")
    if uses_calcgroup:
        reasons.append("depends on a calculation group (format/measure switching)")
    if trans["cycle"]:
        reasons.append("circular measure reference")
    if dir_info["unresolved"] and not f["info_functions"]:
        reasons.append("unresolved references: " + ", ".join(dir_info["unresolved"][:5]))
    if reasons:
        return {"level": "manual", "reasons": reasons}
    partial = [x for x in f["context_modifiers"] if x in PARTIAL_FUNCS]
    if f["iterators"]:
        partial.append("iterators: " + ", ".join(f["iterators"][:4]))
    if partial:
        return {"level": "partial", "reasons": ["filter-context logic: " + ", ".join(sorted(set(partial)))]}
    return {"level": "direct", "reasons": ["aggregation over columns without filter-context modifiers"]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--config")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    manifest = common.read_json(args.manifest)
    cfg = common.read_json(args.config) if args.config else {}
    names = {**DEFAULT_TABLE_NAMES, **cfg.get("tableNames", {})}
    if manifest["compatibility"]["level"] == "blocked":
        blocking = [f["code"] for f in manifest["compatibility"]["findings"] if f["severity"] == "blocking"]
        # a name collision can be fixed through tableNames; check whether the config already did
        tn = set(names.values())
        existing = {t["name"] for t in manifest["tables"]}
        remaining = [c for c in blocking if not (c in ("NAME_COLLISION", "ALREADY_VALIDATION_MODEL") and not (tn & existing))]
        if remaining:
            print(common.json.dumps({"error": "manifest is blocked", "blocking": remaining}), file=sys.stderr)
            return 2

    sm = manifest["source"]["semanticModelDir"]
    model = tmdl.load_model(os.path.join(sm, "definition"))
    idx = depgraph.ModelIndex(model)
    direct = {n: depgraph.analyse_measure(idx, m) for n, m in idx.measures.items()}
    trans = depgraph.transitive(idx, direct)

    table_kind = {t["name"]: t["kind"] for t in manifest["tables"]}
    calcgroup_tables = {n for n, k in table_kind.items() if k == "calculationGroup"}
    own = set(names.values())

    # global field order (= order of the model dictionary 'Campos Modelo')
    field_order: Dict[Tuple[str, str], int] = {}
    fields_list: List[Tuple[str, str]] = []
    for t in manifest["tables"]:
        if t["kind"] in ("calculationGroup", "measureTable") or t["name"] in own:
            continue
        # A table that only hosts measures often keeps one hidden placeholder column ("Enter data"). It is not a useful field
        # and, being first in the model, it used to be the initially selected field of the record-inspection page (an empty table).
        if t["measures"] and t["columns"] and all(c["isHidden"] for c in t["columns"]):
            continue
        for c in t["columns"]:
            if c["isHidden"] and not cfg.get("includeHiddenColumns", True):
                continue
            field_order[(t["name"], c["name"])] = len(fields_list)
            fields_list.append((t["name"], c["name"]))

    exclude_re = [re.compile(x) for x in cfg.get("excludeNamesRegex", [])]
    exclude_fold = set(cfg.get("excludeFolders", []))
    include_hidden = bool(cfg.get("includeHidden", True))  # the reference selector includes hidden measures (verified)

    measures: List[Dict[str, Any]] = []
    for t in manifest["tables"]:
        for m in t["measures"]:
            reason = None
            if m["isHidden"] and not include_hidden:
                reason = "hidden measure (set includeHidden to include)"
            elif m["table"] in own:
                reason = "validation helper measure"
            elif any(r.search(m["name"]) for r in exclude_re):
                reason = "excluded by excludeNamesRegex"
            elif m["displayFolder"] and m["displayFolder"] in exclude_fold:
                reason = f"excluded folder '{m['displayFolder']}'"
            elif not (m["expression"] or "").strip():
                reason = "empty expression"
            d = direct[m["name"]]
            tr = trans[m["name"]]
            cols = [c for c in tr["all_columns"] if c[0] not in calcgroup_tables and c in field_order]
            usescg = any(c[0] in calcgroup_tables for c in tr["all_columns"]) or \
                any(tn in calcgroup_tables for tn in d["tables_referenced"])
            fo = cfg.get("fieldOverrides", {}).get(m["name"])
            fields_src = "curated" if fo else "inferred"
            if fo:
                cols = [tuple(x) for x in fo if tuple(x) in field_order]
            if not cols and not fo:
                # table-level reference only (e.g. COUNTROWS(Table)): fall back to the first column of the table
                tabs = list(d["tables_referenced"])
                for sub in tr["all_measures"]:
                    tabs += direct[sub]["tables_referenced"]
                for tn in tabs:
                    first = next((c for c in field_order if c[0] == tn), None)
                    if first:
                        cols, fields_src = [first], "table-fallback"
                        break
            cols = sorted(set(cols), key=lambda c: field_order[c])
            measures.append({
                "id": m["id"], "name": m["name"], "table": m["table"], "displayFolder": m["displayFolder"],
                "formatString": m["formatString"], "isHidden": m["isHidden"], "description": m["description"],
                "expression": m["expression"],
                "selectable": reason is None, "excludedReason": reason,
                "dependencies": {"evidence": "inferred",
                                 "measures": tr["all_measures"], "directMeasures": d["direct_measures"],
                                 "columns": [{"table": a, "column": b} for a, b in cols], "columnsSource": fields_src,
                                 "unresolved": d["unresolved"], "functions": d["functions"], "cycle": tr["cycle"]},
                "rowInspection": {"evidence": "inferred", **classify_rows(d, tr, usescg)},
            })

    # stable order: keep model order (tables then measure order in file); selector Orden = index
    sel_items = []
    for m in measures:
        if m["selectable"]:
            sel_items.append({"order": len(sel_items), "measureId": m["id"], "label": m["name"],
                              "nameof": f"'{m['table']}'[{m['name']}]"})
    labels = [s["label"] for s in sel_items]
    dup = {x for x in labels if labels.count(x) > 1}

    field_rows = []
    for m in measures:
        if not m["selectable"]:
            continue
        for c in m["dependencies"]["columns"]:
            field_rows.append({"measureId": m["id"], "metric": m["name"], "table": c["table"], "column": c["column"],
                               "order": field_order[(c["table"], c["column"])]})

    catalog = {
        "schemaVersion": "1.0",
        "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "measure-catalog"},
        "generatedAt": common.utc_now(),
        "sourceManifest": {"path": os.path.abspath(args.manifest), "sha256": common.sha256_file(args.manifest)},
        "config": {"tableNames": names, "includeHidden": include_hidden, "excludeNamesRegex": cfg.get("excludeNamesRegex", []),
                   "excludeFolders": sorted(exclude_fold), "includeHiddenColumns": cfg.get("includeHiddenColumns", True),
                   "fieldOverrides": sorted(cfg.get("fieldOverrides", {}).keys())},
        "measures": measures,
        "selector": {"tableName": names["selector"], "items": sel_items},
        "metricFields": {"tableName": names["metricFields"], "rows": field_rows},
        "modelFields": {"tableName": names["modelFields"],
                        "rows": [{"order": i, "table": t, "column": c, "label": f"[{t}] {c}"} for i, (t, c) in enumerate(fields_list)]},
        "summary": {
            "measures": len(measures), "selectable": len(sel_items),
            "excluded": len(measures) - len(sel_items),
            "rowInspection": {lv: sum(1 for m in measures if m["selectable"] and m["rowInspection"]["level"] == lv)
                              for lv in ("direct", "partial", "manual")},
            "selectableWithoutFields": [m["name"] for m in measures if m["selectable"] and not m["dependencies"]["columns"]],
            "duplicateLabels": sorted(dup),
        },
    }
    os.makedirs(args.out, exist_ok=True)
    out = os.path.join(args.out, "measures-catalog.json")
    common.write_json(out, catalog)
    print(common.json.dumps({"catalog": out, **catalog["summary"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
