#!/usr/bin/env python
"""Skill 4 - validation-report.

Builds the PBIR report of the validation tool on top of an OFFICIAL scaffold (``powerbi-report-author scaffold``),
then writes pages/visuals from the declarative layout in templates/validation-report/layout.json and styles them with
the design tokens of that same file (``pbv/design.py``: palette, fonts, card surfaces, tables, report theme).

The visual JSON follows the structures observed in the reference report (see docs/architecture.md):

  * slicer over the field-parameter display column, strictSingleSelect, preselected through objects.general.filter
  * cardVisual / tableEx whose queryState carries ``fieldParameters`` (index/length) and a real initial projection
  * measure-driven tables (formula DAX, metric name)

Output: <out>/<base>.pbip + <base>.Report/ (the SemanticModel written by validation-model sits next to it) and
report-manifest.json with every semantic reference used (table/column/measure) for the tester.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common  # noqa: E402
from pbv.design import Design, boolean, num, string  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
LAYOUT = os.path.join(HERE, "..", "templates", "validation-report", "layout.json")
VC_SCHEMA = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/{v}/schema.json"
PAGE_SCHEMA = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.1.0/schema.json"


def lit(v: str) -> Dict[str, Any]:
    return {"expr": {"Literal": {"Value": v}}}


def q(s: str) -> str:
    """PBIR string literal"""
    return "'" + s.replace("'", "''") + "'"


def col_field(entity: str, prop: str) -> Dict[str, Any]:
    return {"Column": {"Expression": {"SourceRef": {"Entity": entity}}, "Property": prop}}


def meas_field(entity: str, prop: str) -> Dict[str, Any]:
    return {"Measure": {"Expression": {"SourceRef": {"Entity": entity}}, "Property": prop}}


def proj(field: Dict[str, Any], kind: str, entity: str, prop: str, bracket_name: bool = True,
         active: Optional[bool] = None, display: Optional[str] = None) -> Dict[str, Any]:
    native = f"{entity}[{prop}]" if (bracket_name and kind == "col") else prop
    p: Dict[str, Any] = {"field": field, "queryRef": f"{entity}.{prop}", "nativeQueryRef": native}
    if active is not None:
        p["active"] = active
    if display:
        p["displayName"] = display  # header text shown in the table (rename for this visual)
    return p


def base_visual(name: str, pos: Dict[str, Any], z: int, schema_v: str) -> Dict[str, Any]:
    return {"$schema": VC_SCHEMA.format(v=schema_v), "name": name,
            "position": {"x": pos["x"], "y": pos["y"], "z": z, "height": pos["h"], "width": pos["w"], "tabOrder": z}}


def slicer_filter(entity: str, hidden_col: str, display_col: str, nameof_value, label) -> Dict[str, Any]:
    """Saved selection of a slicer. ``nameof_value`` / ``label`` are one string each, or lists of them for a multi-value selection
    (Desktop stores ``Values`` as a list of one-element lists, one per selected value)."""
    nv = [nameof_value] if isinstance(nameof_value, str) else list(nameof_value)
    lb = [label] if isinstance(label, str) else list(label)
    assert len(nv) == len(lb) and nv, "one label per selected value"
    return {"filter": {"Version": 2, "From": [{"Name": "m", "Entity": entity, "Type": 0}], "Where": [{
        "Condition": {"In": {"Expressions": [{"Column": {"Expression": {"SourceRef": {"Source": "m"}}, "Property": hidden_col}}],
                             "Values": [[{"Literal": {"Value": q(v)}}] for v in nv]}},
        "Annotations": {"filterExpressionMetadata": {
            "expressions": [col_field(entity, display_col)],
            "decomposedIdentities": {"values": [[{"0": [{"Literal": {"Value": q(v)}}]}] for v in nv],
                                     "columns": [{"value": col_field(entity, hidden_col)}]},
            "valueMap": [{"0": x} for x in lb]}}}]}}


def build_slicer(ds: Design, name, pos, z, sv, entity, display_col, hidden_col, nameof_value, label, single, title) -> Dict[str, Any]:
    v = base_visual(name, pos, z, sv)
    objects = {
        "general": [{"properties": {"orientation": lit("0D"),
                                    "filter": slicer_filter(entity, hidden_col, display_col, nameof_value, label),
                                    "selfFilterEnabled": lit("true")}}],
        "selection": [{"properties": {"selectAllCheckboxEnabled": lit("false" if single else "true"),
                                      "strictSingleSelect": lit("true" if single else "false")}}],
        **ds.slicer()}
    v["visual"] = {
        "visualType": "slicer",
        "query": {"queryState": {"Values": {"projections": [
            {"field": col_field(entity, display_col), "queryRef": f"{entity}.{display_col}", "nativeQueryRef": display_col, "active": True}]}}},
        "objects": objects,
        "visualContainerObjects": ds.surface(title),
        "drillFilterOtherVisuals": True}
    return v


def build_card(ds: Design, name, pos, z, sv, field, entity, prop, params, title, kind) -> Dict[str, Any]:
    v = base_visual(name, pos, z, sv)
    state = {"Data": {"projections": [proj(field, "meas", entity, prop)]}}
    if params:
        state["Data"]["fieldParameters"] = params
    v["visual"] = {"visualType": "cardVisual", "query": {"queryState": state, "sortDefinition": {"isDefaultSort": True}},
                   "objects": ds.card(kind), "visualContainerObjects": ds.surface(title), "drillFilterOtherVisuals": True}
    return v


def build_table(ds: Design, name, pos, z, sv, projections, params, title, mono=False, columns=None, big=False) -> Dict[str, Any]:
    v = base_visual(name, pos, z, sv)
    state = {"Values": {"projections": projections}}
    if params:
        state["Values"]["fieldParameters"] = params
    v["visual"] = {"visualType": "tableEx", "query": {"queryState": state}, "objects": ds.table(mono=mono, columns=columns or ("grow" if mono else "fixed"), big=big),
                   "visualContainerObjects": ds.surface(title), "drillFilterOtherVisuals": True}
    return v


def build_shape(ds: Design, name, pos, z, sv, role, text, alt) -> Dict[str, Any]:
    v = base_visual(name, pos, z, sv)
    v["visual"] = {"visualType": "shape", "objects": ds.shape(role, text), "visualContainerObjects": ds.bare(text or alt or role),
                   "drillFilterOtherVisuals": True}
    return v


def reading_tab_order(z: int, n_visuals: int) -> int:
    """Keyboard order of a visual from its layer (``z``). The layout lists the visuals in reading order and ``z`` grows with that order, but the
    Power BI service walks ``tabOrder`` from the HIGHEST value down (seen by a person with ``tabOrder == z``: Tab started on the last visual and
    ended on the header), so the first visual gets the highest value. ``z`` itself stays untouched: it is the stacking order (the header band
    must stay behind its title)."""
    return (n_visuals + 3) * 1000 - z


def parse_page_size(text, base_w, base_h):
    """'1920x1080' -> (1920, 1080). Only sizes with the layout's aspect ratio are accepted: the layout is scaled, not reflowed."""
    if not text:
        return base_w, base_h
    try:
        w, h = (int(x) for x in text.lower().split("x"))
    except ValueError:
        raise SystemExit("--page-size must look like 1920x1080")
    if w < 640 or h < 360 or w > 3840 or abs(w * base_h - h * base_w) > 1:
        raise SystemExit(f"--page-size {text}: width 640-3840 px and the same aspect ratio as the layout ({base_w}x{base_h})")
    return w, h


def build_nav(ds: Design, name, pos, z, sv, alt, pages, show_hidden=False) -> Dict[str, Any]:
    v = base_visual(name, pos, z, sv)
    v["visual"] = {"visualType": "pageNavigator", "objects": ds.navigator(pages, show_hidden), "visualContainerObjects": ds.bare(alt or "Navegación"),
                   "drillFilterOtherVisuals": True}
    return v


def initial_record_fields(rows: List[Dict[str, Any]], how_many: int = 3) -> List[Dict[str, Any]]:
    """Fields preselected on the record-inspection page: the first field of the model plus the next ones OF THE SAME TABLE, so the
    page opens showing several related columns side by side instead of a single one."""
    if not rows:
        return []
    first = rows[0]
    same = [r for r in rows if r["table"] == first["table"]]
    return same[:max(1, how_many)]


def fparam(entity: str, prop: str, index: int, length: int) -> Dict[str, Any]:
    return {"parameterExpr": col_field(entity, prop), "index": index, "length": length}


def field_param_slots(fields_table: str, selector_table: str, n_fields: int) -> List[Dict[str, Any]]:
    """fieldParameters of the breakdown table: [the fields of the metric] + [the metric itself].

    ``index`` is the position of the BLOCK (parameter slot), not of the first projection: a Desktop-authored report with
    8 fields + 1 metric (9 projections) stores ``Campo index 0 length 8`` and ``Métricas index 1 length 1``. Using the number
    of fields as index (3 for 3 fields) makes Desktop fail on load ("Cannot read properties of undefined (reading 'queryRef')").
    """
    return [fparam(fields_table, "Campo", 0, n_fields), fparam(selector_table, selector_table, 1, 1)]


def register_theme(report_dir: str, ds: Design) -> str:
    """Write the custom report theme and register it in report.json (themeCollection + RegisteredResources), idempotently."""
    name = ds.theme_file_name()
    res_dir = os.path.join(report_dir, "StaticResources", "RegisteredResources")
    common.write_json(os.path.join(res_dir, name), ds.theme())
    rj_path = os.path.join(report_dir, "definition", "report.json")
    rj = common.read_json(rj_path)
    tc = rj.setdefault("themeCollection", {})
    versions = tc.get("baseTheme", {}).get("reportVersionAtImport", {"visual": "2.11.0", "report": "3.4.0", "page": "2.3.1"})
    tc["customTheme"] = {"name": name, "reportVersionAtImport": versions, "type": "RegisteredResources"}
    packages = rj.setdefault("resourcePackages", [])
    reg = next((p for p in packages if p.get("name") == "RegisteredResources"), None)
    if reg is None:
        reg = {"name": "RegisteredResources", "type": "RegisteredResources", "items": []}
        packages.append(reg)
    reg["items"] = [i for i in reg.get("items", []) if i.get("type") != "CustomTheme"] + [{"name": name, "path": name, "type": "CustomTheme"}]
    rj.setdefault("objects", {}).update(ds.report_objects())
    common.write_json(rj_path, rj)
    return name


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--model-manifest", required=True, help="validation-model-manifest.json written by skill 3")
    ap.add_argument("--layout", default=LAYOUT)
    ap.add_argument("--initial-metric", help="name of the metric selected when the report opens")
    ap.add_argument("--page-size", help="page size in px as WxH (default: the layout's own size, 1280x720). Must keep the layout's aspect ratio: positions, fonts and margins are scaled together, e.g. 1920x1080 = 1.5x")
    args = ap.parse_args()

    cat = common.read_json(args.catalog)
    vm = common.read_json(args.model_manifest)
    layout = common.read_json(args.layout)
    base_w, base_h = layout["page"]["width"], layout["page"]["height"]
    page_w, page_h = parse_page_size(args.page_size, base_w, base_h)
    k = page_w / base_w
    ds = Design(layout["design"], k)

    def scale_px(v):  # layout coordinates are written for the base page; a larger page scales them with the design
        return int(round(v * k))
    root = vm["project"]["root"]
    base = vm["project"]["baseName"]
    names = cat["config"]["tableNames"]
    SEL, MF, FM, HOST = names["selector"], names["metricFields"], names["modelFields"], names["host"]
    sv = layout["visualContainerSchemaVersion"]

    # --- initial state -------------------------------------------------------------------------------------
    items = cat["selector"]["items"]
    if not items:
        raise SystemExit("catalog has no selectable measures")
    by_name = {m["name"]: m for m in cat["measures"]}
    pick = None
    if args.initial_metric:
        pick = next((i for i in items if i["label"] == args.initial_metric), None)
        if not pick:
            raise SystemExit(f"initial metric '{args.initial_metric}' is not selectable")
    if not pick:
        pick = next((i for i in items if by_name[i["label"]]["dependencies"]["columns"]
                     and by_name[i["label"]]["rowInspection"]["level"] == "direct"), items[0])
    init = by_name[pick["label"]]
    init_fields = [(c["table"], c["column"]) for c in init["dependencies"]["columns"]]
    first_model = cat["modelFields"]["rows"][0] if cat["modelFields"]["rows"] else None
    record_fields = initial_record_fields(cat["modelFields"]["rows"], layout.get("recordFieldsInitial", 3))

    # --- scaffold (official) ------------------------------------------------------------------------------
    exe = common.find_npm_cli("powerbi-report-author")
    if not exe:
        raise SystemExit("powerbi-report-author CLI not found (npm i -g @microsoft/powerbi-report-authoring-cli)")
    r = common.run_cli([exe, "scaffold", root, "--name", base, "--model-path", f"../{base}.SemanticModel",
                        "--page-name", layout["pages"][0]["displayName"], "--offline", "--force"])
    if r["code"] != 0:
        raise SystemExit(f"scaffold failed: {r['stderr'][:300] or r['stdout'][:300]}")
    sc = json.loads(r["stdout"])["data"]
    report_dir = os.path.join(root, f"{base}.Report")
    rep = os.path.join(report_dir, "definition")
    pages_dir = os.path.join(rep, "pages")
    # remove scaffold's blank page; rewrite pages from layout
    shutil.rmtree(os.path.join(pages_dir, sc["pageId"]))
    theme_name = register_theme(report_dir, ds)
    refs: List[Dict[str, str]] = []

    def ref(kind: str, entity: str, prop: str, where: str) -> None:
        refs.append({"kind": kind, "entity": entity, "property": prop, "where": where})

    page_ids: List[str] = []
    for pg in layout["pages"]:
        pid = common.stable_hex(20, "page", base, pg["id"])
        page_ids.append(pid)
        pdir = os.path.join(pages_dir, pid)
        common.write_json(os.path.join(pdir, "page.json"), {
            "$schema": PAGE_SCHEMA, "name": pid, "displayName": pg["displayName"], "displayOption": "FitToPage",
            "height": page_h, "width": page_w, "objects": ds.page(),
            **({"visibility": "HiddenInViewMode"} if pg.get("hiddenInViewMode") else {})})
        z = 1000
        for spec in pg["visuals"]:
            z += 1000
            vid = common.stable_hex(20, "visual", base, pg["id"], spec["id"])
            pos = {kk: scale_px(vv) for kk, vv in spec["pos"].items()}
            t = spec["type"]
            where = f"{pg['id']}/{spec['id']}"
            if t in ("band", "heading", "subheading", "note"):
                v = build_shape(ds, vid, pos, z, sv, t, spec.get("text"), spec.get("name"))
            elif t == "pageNav":
                v = build_nav(ds, vid, pos, z, sv, spec.get("name"), len(layout["pages"]),
                             any(p_.get("hiddenInViewMode") for p_ in layout["pages"]))
            elif t == "metricSlicer":
                v = build_slicer(ds, vid, pos, z, sv, SEL, SEL, f"{SEL} Campos", pick["nameof"], pick["label"], True, spec["title"])
                ref("column", SEL, SEL, where); ref("column", SEL, f"{SEL} Campos", where)
            elif t == "fieldSlicer":
                if not first_model:
                    continue
                nameofs = [f"'{r['table']}'[{r['column']}]" for r in record_fields]
                v = build_slicer(ds, vid, pos, z, sv, FM, "Campo", "Nombre Campo", nameofs, [r["label"] for r in record_fields], False, spec["title"])
                ref("column", FM, "Campo", where); ref("column", FM, "Nombre Campo", where)
            elif t == "metricValueCard":
                v = build_card(ds, vid, pos, z, sv, meas_field(init["table"], init["name"]), init["table"], init["name"],
                               [fparam(SEL, SEL, 0, 1)], spec["title"], "value")
                ref("measure", init["table"], init["name"], where); ref("column", SEL, SEL, where)
            elif t == "metricNameCard":
                v = build_card(ds, vid, pos, z, sv, meas_field(HOST, "Nombre Métrica Seleccionada"), HOST, "Nombre Métrica Seleccionada",
                               None, spec["title"], "text")
                ref("measure", HOST, "Nombre Métrica Seleccionada", where)
            elif t == "metricNameTable":
                # a one-column table instead of a card: table cells wrap long text, the card cuts it with "..."
                v = build_table(ds, vid, pos, z, sv, [proj(meas_field(HOST, "Nombre Métrica Seleccionada"), "meas", HOST,
                                                           "Nombre Métrica Seleccionada", display=spec["title"])], None, None, columns="grow", big=True)
                ref("measure", HOST, "Nombre Métrica Seleccionada", where)
            elif t == "daxTable":
                v = build_table(ds, vid, pos, z, sv, [proj(meas_field(HOST, "DAX Métrica Seleccionada"), "meas", HOST,
                                                           "DAX Métrica Seleccionada", display="Fórmula DAX")], None, spec["title"], mono=True)
                ref("measure", HOST, "DAX Métrica Seleccionada", where)
            elif t == "metricFieldsTable":
                ps = [proj(col_field(a, b), "col", a, b) for a, b in init_fields]
                ps.append(proj(meas_field(init["table"], init["name"]), "meas", init["table"], init["name"]))
                v = build_table(ds, vid, pos, z, sv, ps, field_param_slots(MF, SEL, len(init_fields)), spec["title"])
                for a, b in init_fields:
                    ref("column", a, b, where)
                ref("measure", init["table"], init["name"], where)
                ref("column", MF, "Campo", where); ref("column", SEL, SEL, where)
            elif t == "rowsTable":
                if not first_model:
                    continue
                v = build_table(ds, vid, pos, z, sv, [proj(col_field(r["table"], r["column"]), "col", r["table"], r["column"]) for r in record_fields],
                                [fparam(FM, "Campo", 0, len(record_fields))], spec["title"])
                for r in record_fields:
                    ref("column", r["table"], r["column"], where)
                ref("column", FM, "Campo", where)
            else:
                raise SystemExit(f"unknown visual type in layout: {t}")
            v["position"]["tabOrder"] = reading_tab_order(z, len(pg["visuals"]))
            common.write_json(os.path.join(pdir, "visuals", vid, "visual.json"), v)

    common.write_json(os.path.join(pages_dir, "pages.json"), {
        "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json",
        "pageOrder": page_ids, "activePageName": page_ids[0]})
    # deterministic logicalId for idempotent re-runs
    plat = os.path.join(report_dir, ".platform")
    pj = common.read_json(plat)
    pj["config"]["logicalId"] = common.stable_uuid("logical", "report", base)
    common.write_json(plat, pj)

    uniq = {(r["kind"], r["entity"], r["property"]) for r in refs}
    out = {
        "schemaVersion": "1.0",
        "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "validation-report"},
        "generatedAt": common.utc_now(),
        "template": {"name": layout["name"], "version": layout["version"], "visualContainerSchema": sv},
        "design": {"name": layout["design"].get("name"), "theme": theme_name, "pageSize": [page_w, page_h],
                   "hiddenPages": [pg["id"] for pg in layout["pages"] if pg.get("hiddenInViewMode")]},
        "scaffold": {"cli": "powerbi-report-author scaffold --offline", "reportSchema": "as pinned by the installed CLI"},
        "project": {"pbip": os.path.join(root, f"{base}.pbip"), "reportDir": report_dir},
        "pages": [{"id": pid, "displayName": pg["displayName"], "visuals": len(pg["visuals"])} for pid, pg in zip(page_ids, layout["pages"])],
        "initialState": {"metric": init["name"], "metricId": init["id"], "fields": [f"{a}[{b}]" for a, b in init_fields],
                         "firstModelField": first_model["label"] if first_model else None,
                         "recordFields": [r["label"] for r in record_fields]},
        "semanticReferences": [{"kind": k, "entity": e, "property": p} for k, e, p in sorted(uniq)],
        "evidence": {"jsonStructure": "derived from reference report + validated with powerbi-report-author validate (see validation-report.md)",
                     "rendering": "NOT verified by this skill; the tester reports whether Desktop rendering was checked"},
    }
    common.write_json(os.path.join(root, "report-manifest.json"), out)
    print(json.dumps({"pbip": out["project"]["pbip"], "pages": len(page_ids), "references": len(uniq), "initialMetric": init["name"],
                      "theme": theme_name}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
