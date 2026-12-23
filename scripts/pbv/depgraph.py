"""Dependency resolution between measures and columns (inferred from DAX text)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Set, Tuple

from . import dax


class ModelIndex:
    def __init__(self, model: Dict[str, Any]):
        self.model = model
        self.tables: Dict[str, Dict[str, Any]] = {t["name"]: t for t in model["tables"]}
        self.cols: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self.measures: Dict[str, Dict[str, Any]] = {}  # measure names are unique model-wide
        self.measure_dupes: List[str] = []
        for t in model["tables"]:
            for c in t["columns"]:
                self.cols[(t["name"], c["name"])] = c
            for m in t["measures"]:
                if m["name"] in self.measures:
                    self.measure_dupes.append(m["name"])
                self.measures[m["name"]] = m
        self._lower_tables = {k.lower(): k for k in self.tables}
        self._lower_cols = {(a.lower(), b.lower()): (a, b) for (a, b) in self.cols}
        self._lower_measures = {k.lower(): k for k in self.measures}

    def resolve(self, table: Optional[str], name: str) -> Tuple[str, Optional[Tuple[str, str]]]:
        """Return (kind, key) with kind in {'measure','column','unresolved'}."""
        if table is None:
            mk = self._lower_measures.get(name.lower())
            if mk:
                return "measure", (self.measures[mk]["table"], mk)
            return "unresolved", None
        tk = self._lower_tables.get(table.lower())
        if tk:
            ck = self._lower_cols.get((tk.lower(), name.lower()))
            if ck:
                return "column", ck
            mk = self._lower_measures.get(name.lower())
            if mk and self.measures[mk]["table"] == tk:
                return "measure", (tk, mk)
        # qualified but unknown table / name: maybe a measure referenced with a wrong table prefix
        mk = self._lower_measures.get(name.lower())
        if mk and tk is None:
            return "measure", (self.measures[mk]["table"], mk)
        return "unresolved", None


def analyse_measure(idx: ModelIndex, measure: Dict[str, Any]) -> Dict[str, Any]:
    """Direct references + function classification for one measure."""
    sc = dax.scan(measure.get("expression", ""))
    direct_cols: List[Tuple[str, str]] = []
    direct_measures: List[str] = []
    unresolved: List[str] = []
    local_aliases: List[str] = []
    literals = dax.string_literals(measure.get("expression", ""))
    for tbl, nm in sc["refs"]:
        kind, key = idx.resolve(tbl, nm)
        if kind == "column":
            if key not in direct_cols:
                direct_cols.append(key)
        elif kind == "measure":
            if key[1] not in direct_measures:
                direct_measures.append(key[1])
        elif tbl is None and nm.strip().lower() in literals:
            if nm not in local_aliases:
                local_aliases.append(nm)  # column defined by the measure itself (ADDCOLUMNS/SELECTCOLUMNS/SUMMARIZE alias)
        else:
            lab = f"{tbl}[{nm}]" if tbl else f"[{nm}]"
            if lab not in unresolved:
                unresolved.append(lab)
    tables_used = []
    for tname in sc["tables"]:
        tk = idx._lower_tables.get(tname.lower())
        if tk and tk not in tables_used:
            tables_used.append(tk)
    return {
        "direct_columns": direct_cols,
        "direct_measures": direct_measures,
        "unresolved": unresolved,
        "localAliases": local_aliases,
        "tables_referenced": tables_used,
        "functions": dax.classify_functions(sc["functions"], measure.get("expression", "")),
    }


def transitive(idx: ModelIndex, direct: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Expand measure->measure references. Returns per measure: all_columns, all_measures, cycle(bool)."""
    out: Dict[str, Dict[str, Any]] = {}

    def visit(name: str, stack: List[str]) -> Tuple[List[Tuple[str, str]], List[str], bool]:
        if name in out:
            o = out[name]
            return o["all_columns"], o["all_measures"], o["cycle"]
        d = direct.get(name)
        if d is None:
            return [], [], False
        if name in stack:
            return [], [], True
        cols = list(d["direct_columns"])
        ms: List[str] = []
        cyc = False
        for sub in d["direct_measures"]:
            if sub not in ms:
                ms.append(sub)
            c2, m2, cy = visit(sub, stack + [name])
            cyc = cyc or cy
            for c in c2:
                if c not in cols:
                    cols.append(c)
            for m in m2:
                if m not in ms and m != name:
                    ms.append(m)
        out[name] = {"all_columns": cols, "all_measures": ms, "cycle": cyc}
        return cols, ms, cyc

    for nm in direct:
        visit(nm, [])
    return out
