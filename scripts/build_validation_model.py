#!/usr/bin/env python
"""Skill 3 - validation-model.

Creates a WORKING COPY of the source semantic model and adds the validation objects to the copy only:

  Métricas            field parameter (selector of measures)        <- verified pattern of the reference tool
  Campos Métrica      field parameter rows: metric -> participating columns, related to Métricas[Métricas]
  Campos Modelo       field parameter with every model field (dictionary used to explore rows)
  Diccionario Campos  calculated table over INFO.VIEW.COLUMNS() (maintenance aid, same as the reference)
  Validación          helper table hosting the dynamic measures:
                        'Nombre Métrica Seleccionada', 'DAX Métrica Seleccionada'

The SOURCE model is never written. A sha256 snapshot of its definition tree is taken before and after.
Reference-tool design fact (verified): the reference validation report embeds a full copy of the model and adds
these tables to the copy; it does not use a remote semantic model.
"""
from __future__ import annotations

import argparse
import os
import shutil
import sys
from typing import Any, Dict, List, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common  # noqa: E402
from pbv.tmdl import quote_name  # noqa: E402

T = "\t"


def dq(s: str) -> str:
    """DAX string literal."""
    return '"' + s.replace('"', '""') + '"'


CRLF, CR, LF, TAB = chr(13) + chr(10), chr(13), chr(10), chr(9)


def dq_multiline(text: str) -> str:
    """DAX expression that rebuilds ``text`` (lines joined with UNICHAR(10), tabs with UNICHAR(9)): the TMDL block that holds it
    re-indents its lines, so a literal line break or tab inside a string would be altered."""
    parts: List[str] = []
    lines = text.replace(CRLF, LF).replace(CR, LF).split(LF)
    for k, line in enumerate(lines):
        if k:
            parts.append("UNICHAR(10)")
        for j, seg in enumerate(line.split(TAB)):
            if j:
                parts.append("UNICHAR(9)")
            if seg:
                parts.append(dq(seg))
    return " & ".join(parts) if parts else '""'


STORED_COPY_NOTE = "// [copia guardada al generar el informe; el modelo puede haber cambiado desde entonces]"


def stored_formulas(catalog: Dict[str, Any]) -> List[Tuple[str, str]]:
    """(metric name, formula text) of every selectable metric, from the catalog (what the tool read from the model)."""
    by_id = {m["id"]: m for m in catalog["measures"]}
    out: List[Tuple[str, str]] = []
    seen = set()
    for i in catalog["selector"]["items"]:
        m = by_id.get(i["measureId"])
        if m is None or i["label"] in seen or not (m.get("expression") or "").strip():
            continue
        seen.add(i["label"])
        out.append((i["label"], m["expression"]))
    return out


def nameof_col(table: str, col: str) -> str:
    return "NAMEOF('" + table.replace("'", "''") + "'[" + col.replace("]", "]]") + "])"


def nameof_measure(table: str, name: str) -> str:
    return "NAMEOF('" + table.replace("'", "''") + "'[" + name.replace("]", "]]") + "])"


def json_dumps_sorted(d: Dict[str, str]) -> str:
    return chr(10).join(f"{k}:{d[k]}" for k in sorted(d))


def tree_hash(root: str) -> Dict[str, str]:
    out = {}
    for r, _d, fs in os.walk(root):
        for f in fs:
            p = os.path.join(r, f)
            out[os.path.relpath(p, root).replace("\\", "/")] = common.sha256_file(p)
    return out


def field_param_table(name: str, lt: str, cols: List[Dict[str, Any]], source_rows: List[str], pbi_id: str = "") -> str:
    """cols: list of dicts {name, hidden, fmt, sort, group, param(bool), summarize}"""
    L = [f"table {quote_name(name)}", f"{T}lineageTag: {lt}", ""]
    for c in cols:
        L.append(f"{T}column {quote_name(c['name'])}")
        if c.get("hidden"):
            L.append(f"{T}{T}isHidden")
        if c.get("fmt"):
            L.append(f"{T}{T}formatString: {c['fmt']}")
        L.append(f"{T}{T}lineageTag: {common.stable_uuid('col', name, c['name'])}")
        L.append(f"{T}{T}summarizeBy: {c.get('summarize', 'none')}")
        L.append(f"{T}{T}sourceColumn: [{c['src']}]")
        if c.get("sort"):
            L.append(f"{T}{T}sortByColumn: {quote_name(c['sort'])}")
        if c.get("group"):
            L += ["", f"{T}{T}relatedColumnDetails", f"{T}{T}{T}groupByColumn: {quote_name(c['group'])}"]
        if c.get("param"):
            L += ["", f"{T}{T}extendedProperty ParameterMetadata =", f"{T}{T}{T}{T}{{", f'{T}{T}{T}{T}  "version": 3,',
                  f'{T}{T}{T}{T}  "kind": 2', f"{T}{T}{T}{T}}}"]
        L += ["", f"{T}{T}annotation SummarizationSetBy = Automatic", ""]
    L.append(f"{T}partition {quote_name(name)} = calculated")
    L.append(f"{T}{T}mode: import")
    L.append(f"{T}{T}source =")
    L.append(f"{T}{T}{T}{T}{{")
    L += [f"{T}{T}{T}{T}    {r}" for r in source_rows]
    L.append(f"{T}{T}{T}{T}}}")
    L += ["", f"{T}annotation PBI_Id = {common.stable_hex(32, 'pbi', name)}", ""]
    return "\n".join(L)


def measure_block(name: str, expr_lines: List[str], folder: str, fmt: str = "") -> List[str]:
    L = [f"{T}measure {quote_name(name)} = ```"]
    L += [f"{T}{T}{T}{ln}" if ln else "" for ln in expr_lines]
    L.append(f"{T}{T}{T}```")
    if fmt:
        L.append(f"{T}{T}formatString: {fmt}")
    L.append(f"{T}{T}displayFolder: {folder}")
    L.append(f"{T}{T}lineageTag: {common.stable_uuid('measure', name)}")
    L.append("")
    return L


def build_tables(catalog: Dict[str, Any], manifest: Dict[str, Any]) -> Dict[str, str]:
    names = catalog["config"]["tableNames"]
    sel, mf, fm, dic, host = (names[k] for k in ("selector", "metricFields", "modelFields", "dictionary", "host"))
    q_sel = "'" + sel.replace("'", "''") + "'"
    files: Dict[str, str] = {}

    # --- selector -----------------------------------------------------------------------------------------
    rows = [f"({dq(i['label'])}, {nameof_measure(*_split(i['nameof']))}, {i['order']})" + ("," if k < len(catalog['selector']['items']) - 1 else "")
            for k, i in enumerate(catalog["selector"]["items"])]
    files[sel] = field_param_table(sel, common.stable_uuid("table", sel), [
        {"name": sel, "src": "Value1", "sort": f"{sel} Orden", "group": f"{sel} Campos"},
        {"name": f"{sel} Campos", "src": "Value2", "sort": f"{sel} Orden", "param": True},
        {"name": f"{sel} Orden", "src": "Value3", "hidden": True, "fmt": "0"},
    ], rows)

    # --- metric -> fields -----------------------------------------------------------------------------------
    id2name = {m["id"]: m["name"] for m in catalog["measures"]}
    frows = catalog["metricFields"]["rows"]
    out = []
    for k, r in enumerate(frows):
        out.append(f"({dq(r['table'] + '[' + r['column'] + ']')}, {nameof_col(r['table'], r['column'])}, {r['order']}, "
                   f"{dq(id2name[r['measureId']])})" + ("," if k < len(frows) - 1 else ""))
    if not out:
        out = [f'({dq("(sin campos)")}, {nameof_col("x", "x")}, 0, {dq("")})']  # never happens in practice; keeps TMDL valid
    files[mf] = field_param_table(mf, common.stable_uuid("table", mf), [
        {"name": "Campo", "src": "Value1", "sort": "Orden", "group": "Campo Modelo"},
        {"name": "Campo Modelo", "src": "Value2", "hidden": True, "sort": "Orden", "param": True},
        {"name": "Orden", "src": "Value3", "hidden": True, "fmt": "0", "summarize": "sum"},
        {"name": "Métrica", "src": "Value4", "hidden": True},
    ], out)

    # --- all fields ----------------------------------------------------------------------------------------
    mrows = catalog["modelFields"]["rows"]
    out = [f"({dq(r['label'])}, {nameof_col(r['table'], r['column'])}, 0)" + ("," if k < len(mrows) - 1 else "")
           for k, r in enumerate(mrows)]
    files[fm] = field_param_table(fm, common.stable_uuid("table", fm), [
        {"name": "Campo", "src": "Value1", "sort": "Tabla Orden", "group": "Nombre Campo"},
        {"name": "Nombre Campo", "src": "Value2", "hidden": True, "sort": "Tabla Orden", "param": True},
        {"name": "Tabla Orden", "src": "Value3", "hidden": True, "fmt": "0", "summarize": "sum"},
    ], out)

    # --- dictionary (INFO.VIEW.COLUMNS) -------------------------------------------------------------------
    skip = sorted({t["name"] for t in manifest["tables"] if t["kind"] in ("measureTable", "calculationGroup")} | set(names.values()))
    skip_dax = ",\n".join(f"                {dq(s)}" for s in skip)
    L = [f"table {quote_name(dic)}", f"{T}lineageTag: {common.stable_uuid('table', dic)}", ""]
    for c in ("Tabla", "Campo", "Campo Completo", "Campo Selector"):
        L += [f"{T}column {quote_name(c)}", f"{T}{T}lineageTag: {common.stable_uuid('col', dic, c)}", f"{T}{T}summarizeBy: none",
              f"{T}{T}isNameInferred", f"{T}{T}sourceColumn: [{c}]", "", f"{T}{T}annotation SummarizationSetBy = Automatic", ""]
    L += [f"{T}column 'Linea Campo Modelo' =", f"{T}{T}{T}", f'{T}{T}{T}"(" &', f"{T}{T}{T}UNICHAR(34) &", f"{T}{T}{T}[Campo Selector] &",
          f"{T}{T}{T}UNICHAR(34) &", f"{T}{T}{T}\", NAMEOF('\" &", f"{T}{T}{T}[Tabla] &", f"{T}{T}{T}\"'[\" &", f"{T}{T}{T}[Campo] &",
          f'{T}{T}{T}"]), 0)"', f"{T}{T}lineageTag: {common.stable_uuid('col', dic, 'Linea')}", f"{T}{T}summarizeBy: none", "",
          f"{T}{T}annotation SummarizationSetBy = Automatic", "",
          f"{T}partition {quote_name(dic)} = calculated", f"{T}{T}mode: import", f"{T}{T}source =", f"{T}{T}{T}{T}SELECTCOLUMNS(",
          f"{T}{T}{T}{T}    FILTER(", f"{T}{T}{T}{T}        INFO.VIEW.COLUMNS(),", f"{T}{T}{T}{T}        NOT( [Table] IN {{",
          *[f"{T}{T}{T}{T}{x}" for x in skip_dax.split("\n")], f"{T}{T}{T}{T}        }} )",
          f"{T}{T}{T}{T}        && NOT CONTAINSSTRING( [Name], \"RowNumber\" )", f"{T}{T}{T}{T}    ),",
          f'{T}{T}{T}{T}    "Tabla", [Table],', f'{T}{T}{T}{T}    "Campo", [Name],', f'{T}{T}{T}{T}    "Campo Completo", [Table] & "[" & [Name] & "]",',
          f'{T}{T}{T}{T}    "Campo Selector", "[" & [Table] & "] " & [Name]', f"{T}{T}{T}{T})", "",
          f"{T}annotation PBI_Id = {common.stable_hex(32, 'pbi', dic)}", ""]
    files[dic] = "\n".join(L)

    # --- host table + dynamic measures --------------------------------------------------------------------
    name_expr = [
        f"VAR _Campo = FORMAT( SELECTEDVALUE( {q_sel}[{sel} Campos] ), \"\" )",
        "VAR _Pos = FIND( \"'[\", _Campo, 1, 0 )",
        "RETURN",
        "    IF( _Pos > 0, MID( _Campo, _Pos + 2, LEN( _Campo ) - _Pos - 2 ), BLANK() )",
    ]
    # The live formula comes from INFO.VIEW.MEASURES(), which only returns [Expression] with write permission on the model: in the Power BI
    # service it came back blank (verified with the model's owner), so the formula text read at generation time is kept as a fallback.
    stored = stored_formulas(catalog)
    dax_expr = [
        "VAR _Nombre = [Nombre Métrica Seleccionada]",
        "VAR _Vivo =",
        "    IF(",
        "        NOT ISBLANK( _Nombre ),",
        "        MAXX( FILTER( INFO.VIEW.MEASURES(), [Name] = _Nombre ), [Expression] )",
        "    )",
        "VAR _Guardado =",
        "    IF(",
        "        NOT ISBLANK( _Nombre ),",
        "        SWITCH(",
        "            _Nombre,",
        *[f"            {dq(n)}, {dq(STORED_COPY_NOTE)} & UNICHAR(10) & {dq_multiline(f)}," for n, f in stored],
        "            BLANK()",
        "        )",
        "    )",
        "RETURN",
        '    IF( NOT ISBLANK( _Vivo ) && _Vivo <> "", _Vivo, _Guardado )',
    ]
    L = [f"table {quote_name(host)}", f"{T}lineageTag: {common.stable_uuid('table', host)}", ""]
    L += measure_block("Nombre Métrica Seleccionada", name_expr, "Validación")
    L += measure_block("DAX Métrica Seleccionada", dax_expr, "Validación")
    L += [f"{T}column Valor", f"{T}{T}isHidden", f"{T}{T}lineageTag: {common.stable_uuid('col', host, 'Valor')}", f"{T}{T}summarizeBy: none",
          f"{T}{T}isNameInferred", f"{T}{T}sourceColumn: [Valor]", "", f"{T}{T}annotation SummarizationSetBy = Automatic", "",
          f"{T}partition {quote_name(host)} = calculated", f"{T}{T}mode: import", f"{T}{T}source =", f"{T}{T}{T}{T}DATATABLE(",
          f'{T}{T}{T}{T}    "Valor", STRING,', f"{T}{T}{T}{T}    {{", f'{T}{T}{T}{T}        {{ "" }}', f"{T}{T}{T}{T}    }}", f"{T}{T}{T}{T})", "",
          f"{T}annotation PBI_Id = {common.stable_hex(32, 'pbi', host)}", ""]
    files[host] = "\n".join(L)
    return files


def _split(nameof: str):
    # "'Table'[Name]" -> (Table, Name)
    i = nameof.index("'[")
    return nameof[1:i].replace("''", "'"), nameof[i + 2:-1]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--out", required=True, help="output project folder (new, separate; kept short on Windows)")
    ap.add_argument("--name", help="project base name (default: <model> - Validación)")
    args = ap.parse_args()

    manifest = common.read_json(args.manifest)
    catalog = common.read_json(args.catalog)
    src_sm = manifest["source"]["semanticModelDir"]
    protected = [src_sm, manifest["source"].get("reportDir"), os.path.dirname(manifest["source"]["pbip"] or "") or None]
    out = os.path.abspath(args.out)
    common.assert_not_inside(out, protected)
    base = args.name or (os.path.basename(src_sm)[: -len(".SemanticModel")] if src_sm.endswith(".SemanticModel") else os.path.basename(src_sm))
    base = (base + " - Validación") if not args.name else base
    sm_dir = os.path.join(out, f"{base}.SemanticModel")

    before = tree_hash(os.path.join(src_sm, "definition"))
    common.prepare_output_dir(out)
    shutil.copytree(os.path.join(src_sm, "definition"), os.path.join(sm_dir, "definition"))
    shutil.copy2(os.path.join(src_sm, "definition.pbism"), os.path.join(sm_dir, "definition.pbism"))
    common.write_json(os.path.join(sm_dir, ".platform"), {
        "$schema": "https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json",
        "metadata": {"type": "SemanticModel", "displayName": base},
        "config": {"version": "2.0", "logicalId": common.stable_uuid("logical", "model", base)}})

    files = build_tables(catalog, manifest)
    ddir = os.path.join(sm_dir, "definition")
    created = []
    for tname, text in files.items():
        rel = f"tables/{tname}.tmdl"
        common.write_text(os.path.join(ddir, rel), text)
        created.append(rel)

    # model.tmdl: add 'ref table' lines (after the last existing ref table, else append)
    mp = os.path.join(ddir, "model.tmdl")
    lines = open(mp, "rb").read().decode("utf-8-sig").replace("\r\n", "\n").split("\n")
    last = max([i for i, l in enumerate(lines) if l.startswith("ref table ")], default=-1)
    new_refs = [f"ref table {quote_name(n)}" for n in files]
    if last >= 0:
        lines[last + 1:last + 1] = new_refs
    else:
        lines += [""] + new_refs
    common.write_text(mp, "\n".join(lines))

    # relationship Campos Métrica[Métrica] -> Métricas[Métricas]
    names = catalog["config"]["tableNames"]
    rp = os.path.join(ddir, "relationships.tmdl")
    rel = (f"relationship {common.stable_uuid('rel', names['metricFields'], names['selector'])}\n"
           f"{T}fromColumn: {quote_name(names['metricFields'])}.{quote_name('Métrica')}\n"
           f"{T}toColumn: {quote_name(names['selector'])}.{quote_name(names['selector'])}\n")
    old = open(rp, "rb").read().decode("utf-8-sig") if os.path.exists(rp) else ""
    common.write_text(rp, (old.rstrip("\n") + "\n\n" if old.strip() else "") + rel)

    after = tree_hash(os.path.join(src_sm, "definition"))
    changed_src = [k for k in set(before) | set(after) if before.get(k) != after.get(k)]
    if changed_src:
        raise SystemExit(f"CRITICAL: source model changed during the run: {changed_src[:5]}")

    out_manifest = {
        "schemaVersion": "1.0",
        "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "validation-model"},
        "generatedAt": common.utc_now(),
        "project": {"baseName": base, "root": out, "semanticModelDir": sm_dir},
        "sourceUntouched": {"verified": True, "filesHashed": len(before), "method": "sha256 of source definition tree before/after",
                            "sourceDefinitionDir": os.path.join(src_sm, "definition"),
                            "treeSha256": common.sha256_text(json_dumps_sorted(before))},
        "created": created,
        "modified": ["definition/model.tmdl (ref table lines added)", "definition/relationships.tmdl (1 relationship appended)"],
        "objects": {"selectorTable": names["selector"], "metricFieldsTable": names["metricFields"],
                    "modelFieldsTable": names["modelFields"], "dictionaryTable": names["dictionary"], "hostTable": names["host"],
                    "measures": ["Nombre Métrica Seleccionada", "DAX Métrica Seleccionada"]},
        "counts": {"selectorItems": len(catalog["selector"]["items"]), "metricFieldRows": len(catalog["metricFields"]["rows"]),
                   "modelFields": len(catalog["modelFields"]["rows"])},
        "notes": ["The copy keeps the source partitions/parameters (including server names). Do NOT publish it.",
                  "INFO.VIEW.MEASURES() availability and visibility of hidden measures depend on the host/permissions."],
    }
    common.write_json(os.path.join(out, "validation-model-manifest.json"), out_manifest)
    print(common.json.dumps({"semanticModel": sm_dir, "created": len(created), "sourceUntouched": True}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
