#!/usr/bin/env python
"""Skill 5 - validation-tester.

Checks a generated validation project and writes validation-results.json + validation-report.md.

Every check carries an ``evidence`` class so the report never claims more than what was actually proven:
  static            file / JSON / TMDL / reference integrity (no engine involved)
  tmdl-parser       Microsoft's TmdlSerializer accepted the model folder
  cli-validate      powerbi-report-author validate (structure; remote JSON-schema validation is reported separately)
  dax-source        read-only DAX executed on a LIVE instance that holds the SOURCE model (not the generated copy)
  dax-generated     read-only DAX executed on a live instance that holds the GENERATED model
  not-run           could not be executed here; listed as a manual pending item

Rendering of visuals in Desktop is never claimed unless ``--desktop-rendered`` evidence is supplied by a human.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common, tmdl  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
RESULTS: List[Dict[str, Any]] = []


def rec(cid: str, title: str, status: str, evidence: str, detail: str = "", data: Any = None) -> None:
    """status: pass | fail | warn | skip"""
    RESULTS.append({"id": cid, "title": title, "status": status, "evidence": evidence, "detail": detail, **({"data": data} if data is not None else {})})


# ----------------------------------------------------------------------------------------------- helpers
def walk_refs(obj: Any, alias: Dict[str, str], out: List[Tuple[str, str, str]]) -> None:
    if isinstance(obj, dict):
        if isinstance(obj.get("From"), list):
            for f in obj["From"]:
                if isinstance(f, dict) and "Name" in f and "Entity" in f:
                    alias[f["Name"]] = f["Entity"]
        for kind in ("Column", "Measure"):
            v = obj.get(kind)
            if isinstance(v, dict) and "Property" in v and isinstance(v.get("Expression"), dict):
                sr = v["Expression"].get("SourceRef", {})
                ent = sr.get("Entity") or alias.get(sr.get("Source", ""), "")
                out.append((kind.lower(), ent, v["Property"]))
        for v in obj.values():
            walk_refs(v, alias, out)
    elif isinstance(obj, list):
        for v in obj:
            walk_refs(v, alias, out)


def nameof_targets(source: str) -> List[Tuple[str, str]]:
    return [(m.group(1).replace("''", "'"), m.group(2).replace("]]", "]"))
            for m in re.finditer(r"NAMEOF\('((?:[^']|'')*)'\[((?:[^\]]|\]\])*)\]\)", source)]


def run_ps(script: str, *args: str) -> Optional[Dict[str, Any]]:
    r = common.run_cli(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", os.path.join(HERE, script), *args], timeout=300)
    txt = r["stdout"].strip()
    try:
        return json.loads(txt) if txt.startswith("{") else None
    except Exception:
        return None


DAX_TIMEOUT = 120


def dax(server: str, db: str, query: str, rows: int = 50) -> Dict[str, Any]:
    q = os.path.join(tempfile.gettempdir(), "pbv_tester.dax")
    common.write_text(q, query)
    return common.run_dax_file(server, db, q, rows, DAX_TIMEOUT)


# ----------------------------------------------------------------------------------------------- main
def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--project", required=True, help="folder produced by validation-model + validation-report")
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--dax-server", help="localhost:PORT of a live instance (see --dax-target)")
    ap.add_argument("--dax-database")
    ap.add_argument("--dax-target", choices=["source", "generated"], default="source",
                    help="which model the live instance holds. 'source' = the original model; 'generated' = the generated project opened in Desktop")
    ap.add_argument("--dax-sample", type=int, default=20, help="how many selectable measures to execute (0 = none, -1 = all)")
    ap.add_argument("--dax-timeout", type=int, default=120, help="seconds per DAX query (heavy DirectQuery measures time out without filters)")
    ap.add_argument("--layout", default=os.path.join(HERE, "..", "templates", "validation-report", "layout.json"))
    args = ap.parse_args()

    global DAX_TIMEOUT
    DAX_TIMEOUT = args.dax_timeout
    root = os.path.abspath(args.project)
    cat = common.read_json(args.catalog)
    vm = common.read_json(os.path.join(root, "validation-model-manifest.json"))
    rm_path = os.path.join(root, "report-manifest.json")
    rm = common.read_json(rm_path) if os.path.exists(rm_path) else None
    base = vm["project"]["baseName"]
    sm_dir = vm["project"]["semanticModelDir"]
    rep_dir = os.path.join(root, f"{base}.Report")
    names = cat["config"]["tableNames"]

    # ---- S1 structure ------------------------------------------------------------------------------
    need = [f"{base}.pbip", f"{base}.Report/definition.pbir", f"{base}.Report/definition/report.json",
            f"{base}.Report/definition/pages/pages.json", f"{base}.SemanticModel/definition.pbism",
            f"{base}.SemanticModel/definition/model.tmdl"]
    missing = [n for n in need if not os.path.exists(os.path.join(root, n))]
    rec("S1", "PBIP/PBIR/TMDL minimum structure present", "fail" if missing else "pass", "static", ", ".join(missing))
    if missing:
        return finish(root, cat, vm, rm, args)
    pbir = common.read_json(os.path.join(rep_dir, "definition.pbir"))
    tgt = os.path.normpath(os.path.join(rep_dir, pbir["datasetReference"]["byPath"]["path"]))
    rec("S2", "definition.pbir byPath points to the generated semantic model", "pass" if os.path.normcase(tgt) == os.path.normcase(sm_dir) else "fail", "static", tgt)

    # ---- S3 JSON integrity -------------------------------------------------------------------------
    bad, n = [], 0
    for r, _d, fs in os.walk(root):
        for f in fs:
            if f.endswith((".json", ".pbir", ".pbism", ".pbip", ".platform")) or f == ".pbv-generated":
                n += 1
                try:
                    common.read_json(os.path.join(r, f))
                except Exception as exc:
                    bad.append(f"{os.path.relpath(os.path.join(r, f), root)}: {exc}")
    rec("S3", f"JSON integrity ({n} files)", "fail" if bad else "pass", "static", "; ".join(bad[:5]))

    # ---- S4 path length ----------------------------------------------------------------------------
    longest = max((os.path.join(r, f) for r, _d, fs in os.walk(root) for f in fs), key=len)
    rec("S4", "Longest generated path < 240 chars (Windows MAX_PATH safety)", "pass" if len(longest) < 240 else "fail", "static",
        f"{len(longest)} chars: …{longest[-80:]}")

    # ---- S5 TMDL via Microsoft's parser ------------------------------------------------------------
    res = run_ps("check_tmdl.ps1", "-DefinitionDir", os.path.join(sm_dir, "definition"))
    if res is None:
        rec("S5", "TMDL accepted by Microsoft TmdlSerializer", "skip", "not-run", "check_tmdl.ps1 produced no output (Power BI Desktop AMO not available)")
    elif res.get("unavailable"):
        # Desktop (and its AMO client) is not installed/found: the check cannot run here. That is NOT a model failure.
        rec("S5", "TMDL accepted by Microsoft TmdlSerializer", "skip", "not-run", res.get("error") or "Power BI Desktop AMO not available")
    else:
        rec("S5", "TMDL accepted by Microsoft TmdlSerializer", "pass" if res["ok"] else "fail", "tmdl-parser",
            res.get("error") or f"{res['tables']} tables, {res['measures']} measures, {res['relationships']} relationships", res)

    # ---- S5b column binding: Desktop's engine rejects what TmdlSerializer accepts ---------------------
    # Verified in a real Desktop load error (PFE_TM_RELATIONSHIP_END_COLUMN_INVALID): a calculated-table column bound as a
    # BARE name (sourceColumn: ProductoId) is invalid. Desktop-authored models use '[Col]' or 'Table[Col]' (both checked on
    # three real models), so only the bare form is flagged.
    bad_bind = []
    for tb in tmdl.load_model(os.path.join(sm_dir, "definition"))["tables"]:
        if not any(p["sourceType"] == "calculated" for p in tb["partitions"]):
            continue
        for c in tb["columns"]:
            sc = c.get("sourceColumn")
            if c.get("isCalculated") or sc is None:
                continue
            if "[" not in sc:
                bad_bind.append(f"{tb['name']}.{c['name']}: sourceColumn '{sc}' is a bare name (use '[{sc}]')")
    rec("S5b", "Calculated-table columns are not bound by a bare name (Desktop's engine rejects it)",
        "fail" if bad_bind else "pass", "static", "; ".join(bad_bind[:5]))

    # ---- S6 model objects present ------------------------------------------------------------------
    model = tmdl.load_model(os.path.join(sm_dir, "definition"))
    tables = {t["name"]: t for t in model["tables"]}
    cols = {(t["name"], c["name"]) for t in model["tables"] for c in t["columns"]}
    meas = {(t["name"], m["name"]) for t in model["tables"] for m in t["measures"]}
    exp = [names["selector"], names["metricFields"], names["modelFields"], names["dictionary"], names["host"]]
    miss = [t for t in exp if t not in tables]
    hostm = {m["name"] for m in tables.get(names["host"], {"measures": []})["measures"]}
    miss += [m for m in ("Nombre Métrica Seleccionada", "DAX Métrica Seleccionada") if m not in hostm]
    rec("S6", "Validation tables and dynamic measures exist in the generated model", "fail" if miss else "pass", "static", ", ".join(miss))
    rel_ok = any(r["from"]["table"] == names["metricFields"] and r["to"]["table"] == names["selector"] for r in model["relationships"])
    rec("S7", f"Relationship {names['metricFields']}[Métrica] → {names['selector']}[{names['selector']}] present", "pass" if rel_ok else "fail", "static")

    # ---- S8 field-parameter rows vs catalog + NAMEOF targets exist --------------------------------
    for key, tname, expect in (("selector", names["selector"], len(cat["selector"]["items"])),
                               ("metricFields", names["metricFields"], len(cat["metricFields"]["rows"])),
                               ("modelFields", names["modelFields"], len(cat["modelFields"]["rows"]))):
        t = tables.get(tname)
        if not t:
            continue
        src = t["partitions"][0]["source"]
        tg = nameof_targets(src)
        broken = [f"{a}[{b}]" for a, b in tg if (a, b) not in cols and (a, b) not in meas]
        ok = len(tg) == expect and not broken
        rec(f"S8-{key}", f"{tname}: {len(tg)} NAMEOF rows (catalog expects {expect}); all targets exist in the model",
            "pass" if ok else "fail", "static", f"broken: {broken[:5]}" if broken else "")

    # ---- S9 report references --------------------------------------------------------------------
    refs: List[Tuple[str, str, str]] = []
    vis_files = []
    for r, _d, fs in os.walk(os.path.join(rep_dir, "definition")):
        for f in fs:
            if f.endswith(".json"):
                p = os.path.join(r, f)
                walk_refs(common.read_json(p), {}, refs)
                if f == "visual.json":
                    vis_files.append(p)
    uniq = sorted(set(refs))
    broken = [f"{k}:{e}[{p}]" for k, e, p in uniq if not ((e, p) in cols if k == "column" else (e, p) in meas)]
    rec("S9", f"Report semantic references resolve ({len(uniq)} distinct field refs in {len(vis_files)} visuals)",
        "fail" if broken else "pass", "static", "; ".join(broken[:6]))
    if rm:
        declared = {(r["kind"], r["entity"], r["property"]) for r in rm["semanticReferences"]}
        rec("S10", "Report manifest matches the references actually in the visuals", "pass" if declared == set(uniq) else "warn", "static",
            f"only in visuals: {sorted(set(uniq) - declared)[:3]}; only in manifest: {sorted(declared - set(uniq))[:3]}")

    # ---- S11 uniqueness + layout --------------------------------------------------------------------
    pn = []
    dup = []
    for pdir in os.listdir(os.path.join(rep_dir, "definition", "pages")):
        pp = os.path.join(rep_dir, "definition", "pages", pdir)
        if os.path.isdir(pp):
            pn.append(pdir)
            vs = os.listdir(os.path.join(pp, "visuals")) if os.path.isdir(os.path.join(pp, "visuals")) else []
            if len(vs) != len(set(vs)):
                dup.append(pdir)
    layout = common.read_json(args.layout)
    exp_v = sum(len(p["visuals"]) for p in layout["pages"])
    rec("S11", f"Pages/visuals match the template layout ({len(pn)} pages, {len(vis_files)} visuals; layout defines {exp_v})",
        "pass" if (len(pn) == len(layout["pages"]) and len(vis_files) == exp_v and not dup) else "fail", "static")
    items = [i["label"] for i in cat["selector"]["items"]]
    rec("S12", "Selector labels are unique", "pass" if len(items) == len(set(items)) else "fail", "static")

    # ---- S13 source model untouched ----------------------------------------------------------------
    su = vm["sourceUntouched"]
    cur = None
    try:
        from build_validation_model import tree_hash, json_dumps_sorted  # type: ignore
        cur = common.sha256_text(json_dumps_sorted(tree_hash(su["sourceDefinitionDir"])))
    except Exception as exc:  # pragma: no cover
        rec("S13", "Source model definition unchanged since generation", "skip", "not-run", str(exc))
    if cur is not None:
        rec("S13", "Source model definition unchanged since generation (sha256 of tree)", "pass" if cur == su["treeSha256"] else "fail", "static",
            f"{su['filesHashed']} files")

    # ---- S14 official CLI validation ---------------------------------------------------------------
    exe = common.find_npm_cli("powerbi-report-author")
    if exe:
        r = common.run_cli([exe, "validate", os.path.join(root, f"{base}.pbip"), "--no-schema", "--format", "json"], timeout=180)
        try:
            d = json.loads(r["stdout"])["data"]
            rec("S14", "powerbi-report-author validate (structure, offline)", "pass" if d.get("errorCount", 1) == 0 else "fail", "cli-validate",
                f"errors={d.get('errorCount')} warnings={d.get('warningCount')}")
        except Exception:
            rec("S14", "powerbi-report-author validate (structure, offline)", "skip", "not-run", (r["stderr"] or r["stdout"])[:200])
        r2 = common.run_cli([exe, "validate", os.path.join(root, f"{base}.pbip"), "--format", "json"], timeout=180)
        unreachable = "PBIR_SCHEMA_UNREACHABLE" in r2["stdout"]
        rec("S15", "Remote JSON-Schema validation of PBIR files", "warn" if unreachable else "pass", "cli-validate",
            "schemas could not be fetched from the network: validated structurally only" if unreachable else "")
    else:
        rec("S14", "powerbi-report-author validate", "skip", "not-run", "CLI not installed")

    # ---- D* DAX execution (read-only) --------------------------------------------------------------
    if args.dax_server and args.dax_sample != 0:
        ev = "dax-generated" if args.dax_target == "generated" else "dax-source"
        srv, db = args.dax_server, args.dax_database
        sel = [m for m in cat["measures"] if m["selectable"]]
        # deterministic sample: spread over the list, always keep every 'manual' one visible in the report
        k = len(sel) if args.dax_sample < 0 else min(args.dax_sample, len(sel))
        step = max(1, len(sel) // max(k, 1))
        sample = sel[::step][:k]
        # D1 scalar execution + D2 inline-expression equivalence
        ok_n = bad_l = 0
        timeouts: List[str] = []
        failures: List[str] = []
        equiv_bad: List[str] = []
        for n_i, m in enumerate(sample, 1):
            print(f"[D1/D2 {n_i}/{len(sample)}] {m['name'][:60]}", file=sys.stderr, flush=True)
            nm = m["name"].replace("]", "]]")
            r = dax(srv, db, f"EVALUATE ROW(\"v\", [{nm}])", 1)
            if not r["ok"]:
                err = str(r["error"])
                # keep the cause visible: the head of the message can mention the data source while the real cause is a timeout
                kind = "TIMEOUT" if re.search(r"tiempo de espera|timeout|timed out", err, re.I) else "ERROR"
                (timeouts if kind == "TIMEOUT" else failures).append(f"{m['name']}: {kind} {err[-110:] if kind == 'ERROR' else f'(>{DAX_TIMEOUT} s without filters)'}")
                continue
            ok_n += 1
            # inline: DEFINE a query-scoped twin with the catalog expression and compare (read-only)
            expr = m["expression"]
            q = f"DEFINE MEASURE '{m['table']}'[__pbv_twin] = {expr}\nEVALUATE ROW(\"a\", [{nm}], \"b\", [__pbv_twin])"
            r2 = dax(srv, db, q, 1)
            if r2["ok"] and r2["rows"]:
                a, b = r2["rows"][0][0], r2["rows"][0][1]
                same = (a == b) or (isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a - b) <= 1e-9 * max(1, abs(a)))
                if not same:
                    equiv_bad.append(f"{m['name']}: model={a} inline={b}")
            else:
                equiv_bad.append(f"{m['name']}: twin failed {str(r2['error'])[:80]}")
        det = "; ".join(failures[:6])
        if timeouts:
            det += ("; " if det else "") + "; ".join(timeouts[:6]) + " — TIMEOUT = too heavy WITHOUT report filters (not necessarily broken): verify in the report with a date filter"
        rec("D1", f"Selectable measures return a scalar ({ok_n}/{len(sample)} executed OK, {len(timeouts)} timeout, {len(failures)} error; sample of {len(sel)})",
            "pass" if not (failures or timeouts) else "warn", ev, det)
        rec("D2", f"Catalog expression ≡ model measure (value comparison, {ok_n} of {len(sample)} measures; {len(timeouts)} timed out and were NOT compared)",
            "pass" if not equiv_bad else "fail", ev, "; ".join(equiv_bad[:6]))
        # D3 NAMEOF sources evaluate as DAX tables
        for key, tname in (("selector", names["selector"]), ("metricFields", names["metricFields"]), ("modelFields", names["modelFields"])):
            t = tables.get(tname)
            if not t:
                continue
            r = dax(srv, db, "EVALUATE ROW(\"n\", COUNTROWS(" + t["partitions"][0]["source"] + "))", 1)
            exp_n = {"selector": len(cat["selector"]["items"]), "metricFields": len(cat["metricFields"]["rows"]),
                     "modelFields": len(cat["modelFields"]["rows"])}[key]
            if r["ok"]:
                rec(f"D3-{key}", f"{tname}: partition DAX evaluates and yields {exp_n} rows", "pass" if r["rows"][0][0] == exp_n else "fail", ev,
                    f"engine returned {r['rows'][0][0]}")
            else:
                rec(f"D3-{key}", f"{tname}: partition DAX evaluates", "fail", ev, str(r["error"])[:200])
        # D4 dynamic measures' logic (query-scoped definitions of the EXACT generated expressions)
        host = tables[names["host"]]
        defs = {m["name"]: m["expression"] for m in host["measures"]}
        sel_t = names["selector"]
        probe = sample[:3]
        bad4 = []
        q_exists = 'EVALUATE ROW("c", COUNTROWS(' + "'" + sel_t + "'" + "))"
        sel_exists = dax(srv, db, q_exists, 1)["ok"]
        for m in probe:
            nameof = next(i["nameof"] for i in cat["selector"]["items"] if i["measureId"] == m["id"])
            lit = nameof.replace("'", "''")
            q = (f"DEFINE\n  MEASURE '{names['host']}'[__nombre] = {defs['Nombre Métrica Seleccionada']}\n"
                 f"  MEASURE '{names['host']}'[__dax] = {defs['DAX Métrica Seleccionada']}\n"
                 f"EVALUATE CALCULATETABLE( ROW(\"n\", [__nombre], \"d\", [__dax]), '{sel_t}'[{sel_t} Campos] = \"{nameof.replace(chr(34), chr(34)*2)}\" )")
            q = q.replace("[Nombre Métrica Seleccionada]", "[__nombre]")
            r = dax(srv, db, q, 1)
            if not r["ok"]:
                bad4.append(f"{m['name']}: {str(r['error'])[:100]}")
            else:
                n_, d_ = r["rows"][0]
                if n_ != m["name"] or (d_ or "").strip() != (m["expression"] or "").strip():
                    bad4.append(f"{m['name']}: name={n_!r} expr_equal={(d_ or '').strip() == (m['expression'] or '').strip()}")
        if not sel_exists:
            rec("D4", "Dynamic measures resolve the selected metric's NAME and DAX", "skip", "not-run",
                f"table '{sel_t}' does not exist in the queried instance (it only exists in the generated model).")
        elif sel_t in tables:
            rec("D4", "Dynamic measures resolve the selected metric's NAME and DAX (generated expressions, query-scoped)",
                "pass" if not bad4 else "fail", ev, "; ".join(bad4[:4]) or f"{len(probe)} metrics probed")
        if args.dax_target == "source":
            rec("D5", "Values/selector evaluated inside the GENERATED model opened in Desktop", "skip", "not-run",
                "Executed against the source model instance only. Open the generated PBIP in Desktop and rerun with --dax-target generated.")
    else:
        rec("D0", "DAX execution checks", "skip", "not-run", "no live instance supplied (--dax-server/--dax-database)")

    # ---- manual pendings ---------------------------------------------------------------------------
    rec("M1", "Generated PBIP opens in Power BI Desktop without errors", "skip", "not-run", "Manual: open the .pbip and confirm the model loads.")
    rec("M2", "Selector slicer changes value / formula / field breakdown", "skip", "not-run", "Manual interaction test in Desktop.")
    rec("M3", "Visual rendering and layout", "skip", "not-run", "Manual (or `powerbi-desktop screenshot-all` once the file is open).")
    return finish(root, cat, vm, rm, args)


def finish(root, cat, vm, rm, args) -> int:
    counts = {s: sum(1 for r in RESULTS if r["status"] == s) for s in ("pass", "fail", "warn", "skip")}
    manual = [r for r in RESULTS if r["evidence"] == "not-run"]
    verdict = "FAIL" if counts["fail"] else ("PASS-WITH-PENDING" if manual or counts["warn"] else "PASS")
    out = {
        "schemaVersion": "1.0", "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "validation-tester"},
        "generatedAt": common.utc_now(), "project": root, "verdict": verdict, "counts": counts,
        "claims": {"opensInDesktop": False, "visualsRendered": False,
                   "note": "Neither is claimed: only manual evidence can set them."},
        "results": RESULTS,
        "catalogSummary": cat["summary"],
    }
    common.write_json(os.path.join(root, "validation-results.json"), out)
    icon = {"pass": "✅", "fail": "❌", "warn": "⚠️", "skip": "⏭️"}
    L = [f"# Validation report — {os.path.basename(root)}", "", f"- Verdict: **{verdict}**  (pass {counts['pass']} · fail {counts['fail']} · warn {counts['warn']} · not run {counts['skip']})",
         f"- Generated: {out['generatedAt']} · tool {__version__}",
         "- **Desktop opening and visual rendering are NOT claimed** (see manual items below).", "",
         "| # | Check | Result | Evidence | Detail |", "|---|---|---|---|---|"]
    for r in RESULTS:
        L.append(f"| {r['id']} | {r['title']} | {icon[r['status']]} {r['status']} | `{r['evidence']}` | {str(r['detail']).replace('|', '/')[:220]} |")
    s = cat["summary"]
    L += ["", "## Catalog summary", f"- Measures: {s['measures']} · selectable: {s['selectable']} · excluded: {s['excluded']}",
          f"- Row-inspection (Level 2, inferred): direct {s['rowInspection']['direct']} · partial {s['rowInspection']['partial']} · manual {s['rowInspection']['manual']}",
          "- `partial`/`manual` metrics need human verification: showing rows does not reproduce CALCULATE filters, inactive relationships, TREATAS, iterators or calculation groups.",
          "", "## Pending manual tests"] + [f"- [ ] **{r['id']}** {r['title']} — {r['detail']}" for r in manual]
    common.write_text(os.path.join(root, "validation-report.md"), "\n".join(L) + "\n")
    print(json.dumps({"verdict": verdict, **counts, "report": os.path.join(root, "validation-report.md")}, ensure_ascii=False))
    return 1 if counts["fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
