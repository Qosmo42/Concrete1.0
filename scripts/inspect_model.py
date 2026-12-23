#!/usr/bin/env python
"""Skill 1 - model-inspector.

Reads (READ ONLY) a Power BI semantic model from a PBIP / .SemanticModel / TMDL ``definition`` folder, or from an
open Power BI Desktop instance, and writes ``model-manifest.json`` + a compatibility diagnosis.

Usage:
  python inspect_model.py --pbip "C:/path/Model.pbip" --out out/01-inspect
  python inspect_model.py --model-dir "C:/path/Model.SemanticModel" --out out/01-inspect
  python inspect_model.py --desktop [--pid 1234] --out out/01-inspect

Exit codes: 0 ok | 2 blocked (cannot continue) | 3 ambiguous Desktop instance (candidates listed) | 1 error
"""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common, tmdl  # noqa: E402

DEFAULT_TABLE_NAMES = {"selector": "Métricas", "metricFields": "Campos Métrica", "modelFields": "Campos Modelo", "dictionary": "Diccionario Campos", "host": "Validación"}


# ------------------------------------------------------------------------------------------------ resolve
def resolve_sources(args) -> Dict[str, Any]:
    """Resolve the three things we need: semantic model folder, optional report folder, optional Desktop instance."""
    info: Dict[str, Any] = {"kind": None, "pbip": None, "semanticModelDir": None, "reportDir": None,
                            "desktop": None, "findings": []}
    if args.desktop:
        d = common.desktop_instances()
        if not d["available"]:
            raise SystemExit(f"Desktop bridge unavailable: {d['error']}")
        insts = [i for i in d["instances"] if i.get("bridgeStatus") == "connected"]
        if args.pid:
            insts = [i for i in insts if i.get("pid") == args.pid]
        if not insts:
            raise SystemExit("No connected Power BI Desktop instance found.")
        # de-duplicate by (file) only when the user did not pin a pid: several PIDs may open the same file
        if len(insts) > 1 and not args.pid:
            print(common.json.dumps({"ambiguous": True, "candidates": [
                {"pid": i["pid"], "file": i.get("currentFilePath"), "server": i.get("serverName")} for i in insts]},
                ensure_ascii=False), file=sys.stdout)
            raise SystemExit(3)
        inst = insts[0]
        info["kind"] = "desktop"
        info["desktop"] = {"pid": inst["pid"], "server": inst.get("serverName"), "database": inst.get("databaseName"),
                           "file": inst.get("currentFilePath"), "hasUnsavedChanges": inst.get("hasUnsavedChanges")}
        if inst.get("hasUnsavedChanges"):
            info["findings"].append(("warning", "DESKTOP_UNSAVED", "Desktop has unsaved changes: files on disk may differ from the live model."))
        if inst.get("currentFilePath", "").lower().endswith(".pbip"):
            args.pbip = inst["currentFilePath"]
        else:
            info["findings"].append(("blocking", "DESKTOP_NOT_PBIP", "The open file is not a PBIP; TMDL is unavailable. Save as PBIP first."))
    if args.pbip:
        pbip = os.path.abspath(args.pbip)
        base = os.path.dirname(pbip)
        info["kind"] = info["kind"] or "pbip"
        info["pbip"] = pbip
        j = common.read_json(pbip)
        for art in j.get("artifacts", []):
            if "report" in art:
                info["reportDir"] = os.path.normpath(os.path.join(base, art["report"]["path"]))
            if "semanticModel" in art:
                info["semanticModelDir"] = os.path.normpath(os.path.join(base, art["semanticModel"]["path"]))
        if info["reportDir"] and not info["semanticModelDir"]:
            pbir = os.path.join(info["reportDir"], "definition.pbir")
            if os.path.exists(pbir):
                ref = common.read_json(pbir).get("datasetReference", {})
                if "byPath" in ref:
                    info["semanticModelDir"] = os.path.normpath(os.path.join(info["reportDir"], ref["byPath"]["path"]))
                elif "byConnection" in ref:
                    info["findings"].append(("blocking", "REMOTE_MODEL",
                        "The report is bound to a REMOTE semantic model (byConnection). Its TMDL is not in this PBIP. "
                        "Provide the PBIP of the model itself (e.g. the central model)."))
        if not info["semanticModelDir"]:
            cand = [os.path.join(base, d) for d in os.listdir(base) if d.endswith(".SemanticModel")]
            if len(cand) == 1:
                info["semanticModelDir"] = cand[0]
    if args.model_dir:
        p = os.path.abspath(args.model_dir)
        info["kind"] = info["kind"] or "model-dir"
        info["semanticModelDir"] = p if not p.endswith(os.sep + "definition") else os.path.dirname(p)
    if not info["kind"]:
        raise SystemExit("Provide --pbip, --model-dir or --desktop.")
    return info


# ------------------------------------------------------------------------------------------------ build
def table_kind(t: Dict[str, Any]) -> str:
    if t["isCalculationGroup"]:
        return "calculationGroup"
    ptypes = {p["sourceType"] for p in t["partitions"]}
    if any(c["hasParameterMetadata"] for c in t["columns"]):
        return "fieldParameter"
    if "calculated" in ptypes:
        return "calculated"
    if not t["columns"] and t["measures"]:
        return "measureTable"
    return "regular"


def build_manifest(info: Dict[str, Any], args) -> Tuple[Dict[str, Any], int]:
    cfg = common.read_json(args.config) if getattr(args, 'config', None) else {}
    VALIDATION_TABLE_NAMES = list({**DEFAULT_TABLE_NAMES, **cfg.get('tableNames', {})}.values())
    findings: List[Tuple[str, str, str]] = list(info["findings"])
    sm = info["semanticModelDir"]
    model: Optional[Dict[str, Any]] = None
    if sm:
        ddir = os.path.join(sm, "definition")
        if os.path.isdir(ddir):
            model = tmdl.load_model(ddir)
        elif os.path.exists(os.path.join(sm, "model.bim")):
            findings.append(("blocking", "TMSL_ONLY", "The model uses model.bim (TMSL). Only TMDL is supported; convert it to TMDL in Desktop."))
        else:
            findings.append(("blocking", "NO_DEFINITION", f"No 'definition' folder under {sm}."))
    else:
        findings.append(("blocking", "NO_MODEL_DIR", "Could not locate a SemanticModel folder."))

    tables_out: List[Dict[str, Any]] = []
    rels_out: List[Dict[str, Any]] = []
    meta: Dict[str, Any] = {}
    storage: Dict[str, int] = {}
    n_meas = 0
    if model:
        for w in model["warnings"]:
            findings.append(("warning", "PARSE_WARNING", w))
        names = [t["name"] for t in model["tables"]]
        seen_meas: Dict[str, str] = {}
        for t in model["tables"]:
            kind = table_kind(t)
            modes = sorted({p["mode"] or "import" for p in t["partitions"]})
            for p in t["partitions"]:
                storage[p["mode"] or "import"] = storage.get(p["mode"] or "import", 0) + 1
            tables_out.append({
                "name": t["name"], "kind": kind, "isHidden": t["isHidden"], "storageModes": modes,
                "partitionSourceTypes": sorted({p["sourceType"] for p in t["partitions"]}),
                "columns": [{"name": c["name"], "dataType": c["dataType"], "isHidden": c["isHidden"],
                             "isCalculated": c["isCalculated"], "formatString": c["formatString"],
                             "sortByColumn": c["sortByColumn"], "displayFolder": c["displayFolder"]}
                            for c in t["columns"]],
                "measures": [{"id": common.measure_id(t["name"], m["name"]), "name": m["name"], "table": t["name"],
                              "displayFolder": m["displayFolder"], "formatString": m["formatString"],
                              "isHidden": m["isHidden"], "description": m["description"],
                              "expression": m["expression"]} for m in t["measures"]],
                "calculationItems": [ci["name"] for ci in t["calculationItems"]],
            })
            for m in t["measures"]:
                n_meas += 1
                if m["name"] in seen_meas:
                    findings.append(("blocking", "DUPLICATE_MEASURE", f"Measure '{m['name']}' defined in '{seen_meas[m['name']]}' and '{t['name']}'."))
                seen_meas[m["name"]] = t["name"]
                if "]" in m["name"]:
                    findings.append(("warning", "MEASURE_NAME_BRACKET", f"Measure '{m['name']}' contains ']'; NAMEOF escaping is untested."))
        rels_out = model["relationships"]
        meta = {"name": model["model"].get("name"), "culture": model["model"].get("props", {}).get("culture"),
                "compatibilityLevel": model["database"].get("props", {}).get("compatibilityLevel") if model.get("database") else None,
                "tmdlFiles": len(model["files"])}
        # compatibility rules ------------------------------------------------------------------
        if n_meas == 0:
            findings.append(("blocking", "NO_MEASURES", "The model has no measures: nothing to validate."))
        clash = [vt for vt in VALIDATION_TABLE_NAMES if vt in names]
        if len(clash) >= 3:
            findings.append(("blocking", "ALREADY_VALIDATION_MODEL", f"This model already contains validation objects ({', '.join(clash)}): it looks like a validation report's own model. Use it as REFERENCE, or point to the source model instead."))
        else:
            for vt in clash:
                findings.append(("blocking", "NAME_COLLISION", f"A table named '{vt}' already exists; the validation objects would collide. Rename via config 'tableNames'."))
        if storage.get("directQuery"):
            findings.append(("info", "DIRECTQUERY", f"{storage['directQuery']} DirectQuery partition(s): measure values need the source to be reachable; tests that execute DAX may be slow or fail without credentials."))
        if any(t["kind"] == "calculationGroup" for t in tables_out):
            findings.append(("info", "CALC_GROUP", "Calculation groups present: measures using SELECTEDMEASURE or time-format items may change results; row inspection is unreliable for them."))
        inactive = [r for r in rels_out if not r["isActive"]]
        if inactive:
            findings.append(("info", "INACTIVE_RELS", f"{len(inactive)} inactive relationship(s): measures using USERELATIONSHIP cannot be reproduced by simple row inspection."))
        if any(r["crossFilteringBehavior"] == "both" for r in rels_out):
            findings.append(("info", "BIDIRECTIONAL", "Bidirectional relationships present."))
        sources = [e for e in model["expressions"]]
        if sources:
            findings.append(("info", "PARAMETERS", f"{len(sources)} model expression/parameter(s) (values NOT copied to the manifest)."))

    # query capability ---------------------------------------------------------------------------
    capability = {"tmdlRead": bool(model), "daxExecution": {"available": False, "reason": "not attempted (no live instance)"}}
    d = info.get("desktop")
    if d and d.get("server"):
        q = os.path.join(tempfile.gettempdir(), "pbv_probe.dax")
        common.write_text(q, 'EVALUATE ROW("ok", 1)\n')
        r = common.run_dax_file(d["server"], d["database"], q, 1)
        capability["daxExecution"] = {"available": bool(r["ok"]), "reason": None if r["ok"] else r["error"],
                                      "server": d["server"], "database": d["database"], "pid": d["pid"]}
        if not r["ok"]:
            findings.append(("warning", "NO_DAX", f"DAX execution failed: {r['error']}"))
        else:
            # does INFO.VIEW.MEASURES() work here? (the selector's DAX formula depends on it)
            common.write_text(q, 'EVALUATE ROW("n", COUNTROWS(INFO.VIEW.MEASURES()))\n')
            r2 = common.run_dax_file(d["server"], d["database"], q, 1)
            capability["infoViewMeasures"] = {"available": bool(r2["ok"]),
                                              "count": r2["rows"][0][0] if r2["ok"] and r2["rows"] else None,
                                              "error": None if r2["ok"] else r2["error"]}
            if r2["ok"] and r2["rows"] and n_meas and r2["rows"][0][0] != n_meas:
                findings.append(("warning", "INFO_VIEW_COUNT_MISMATCH",
                                 f"INFO.VIEW.MEASURES() returns {r2['rows'][0][0]} measures but TMDL has {n_meas} (hidden measures / permissions / unsaved changes?)."))
    else:
        findings.append(("info", "NO_LIVE_INSTANCE", "No live Desktop instance: DAX values cannot be verified; only static checks will run."))

    blocking = [f for f in findings if f[0] == "blocking"]
    level = "blocked" if blocking else ("partial" if any(f[0] == "warning" for f in findings) or not capability["daxExecution"]["available"] else "full")
    manifest = {
        "schemaVersion": "1.0",
        "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "model-inspector"},
        "generatedAt": common.utc_now(),
        "evidence": {"tables/measures/relationships": "verified-from-TMDL", "dependencies": "n/a (see measures-catalog)"},
        "source": {"kind": info["kind"], "pbip": info["pbip"], "semanticModelDir": sm, "reportDir": info["reportDir"],
                   "desktop": info.get("desktop")},
        "model": {**meta, "tableCount": len(tables_out), "measureCount": n_meas, "relationshipCount": len(rels_out),
                  "storageModeCounts": storage},
        "tables": tables_out,
        "relationships": rels_out,
        "capabilities": capability,
        "compatibility": {"level": level, "findings": [{"severity": s, "code": c, "message": m} for s, c, m in findings]},
    }
    return manifest, (2 if blocking else 0)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pbip")
    ap.add_argument("--model-dir")
    ap.add_argument("--desktop", action="store_true")
    ap.add_argument("--pid", type=int)
    ap.add_argument("--config", help="catalog config JSON (its tableNames are used for the collision check)")
    ap.add_argument("--out", required=True, help="folder for model-manifest.json")
    args = ap.parse_args()
    info = resolve_sources(args)
    manifest, code = build_manifest(info, args)
    out = os.path.abspath(args.out)
    # read-only guarantee: never write into the source model
    protected = [info.get("semanticModelDir"), info.get("reportDir")]
    if info.get("pbip"):
        protected.append(os.path.dirname(info["pbip"]))  # the whole PBIP project folder is read-only for us
    common.assert_not_inside(out, protected)
    os.makedirs(out, exist_ok=True)
    common.write_json(os.path.join(out, "model-manifest.json"), manifest)
    comp = manifest["compatibility"]
    print(common.json.dumps({"manifest": os.path.join(out, "model-manifest.json"), "level": comp["level"],
                             "tables": manifest["model"]["tableCount"], "measures": manifest["model"]["measureCount"],
                             "blocking": [f["code"] for f in comp["findings"] if f["severity"] == "blocking"]},
                            ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())
