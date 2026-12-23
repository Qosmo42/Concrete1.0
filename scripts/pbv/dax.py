"""Lightweight DAX reference scanner (heuristic, NOT a DAX parser).

Purpose: find which model columns / measures a measure expression depends on, and flag constructs that make
"show me the rows behind this number" unreliable. Everything produced here is *inferred* and is labelled as such
downstream.
"""
from __future__ import annotations

import re
from typing import Dict, List, Optional, Set, Tuple

# Functions after which row-level inspection of the base table does NOT reproduce the measure by itself.
CONTEXT_MODIFIERS = {
    "CALCULATE", "CALCULATETABLE", "USERELATIONSHIP", "TREATAS", "CROSSFILTER", "REMOVEFILTERS", "ALL", "ALLEXCEPT",
    "ALLSELECTED", "ALLNOBLANKROW", "KEEPFILTERS", "FILTER", "VALUES", "SELECTEDVALUE", "HASONEVALUE",
    "ISFILTERED", "ISCROSSFILTERED", "HASONEFILTER", "ISINSCOPE", "SELECTEDMEASURE", "EARLIER", "EARLIEST",
    "LOOKUPVALUE", "RELATED", "RELATEDTABLE",
}
ITERATORS = {
    "SUMX", "AVERAGEX", "MINX", "MAXX", "COUNTX", "COUNTAX", "PRODUCTX", "CONCATENATEX", "RANKX", "GEOMEANX",
    "MEDIANX", "STDEVX.S", "STDEVX.P", "VARX.S", "VARX.P", "PERCENTILEX.INC", "PERCENTILEX.EXC", "ADDCOLUMNS",
    "SELECTCOLUMNS", "GENERATE", "GENERATEALL", "SUMMARIZE", "SUMMARIZECOLUMNS", "TOPN",
}
TIME_INTELLIGENCE = {
    "TOTALYTD", "TOTALQTD", "TOTALMTD", "DATESYTD", "DATESQTD", "DATESMTD", "SAMEPERIODLASTYEAR", "DATEADD",
    "PARALLELPERIOD", "PREVIOUSDAY", "PREVIOUSMONTH", "PREVIOUSQUARTER", "PREVIOUSYEAR", "NEXTDAY", "NEXTMONTH",
    "NEXTQUARTER", "NEXTYEAR", "DATESBETWEEN", "DATESINPERIOD", "OPENINGBALANCEMONTH", "CLOSINGBALANCEMONTH",
    "STARTOFMONTH", "ENDOFMONTH", "FIRSTDATE", "LASTDATE",
}
INFO_FUNCS_RE = re.compile(r"\bINFO\.[A-Z.]+\s*\(", re.I)

_IDENT_START = re.compile(r"[A-Za-z_\u00C0-\uFFFF]")
_IDENT_CHAR = re.compile(r"[A-Za-z0-9_.\u00C0-\uFFFF]")


def strip_comments_and_strings(expr: str) -> str:
    """Replace comments and string literals by spaces, keeping 'quoted table names' and [brackets]."""
    out: List[str] = []
    i, n = 0, len(expr)
    while i < n:
        c = expr[i]
        nxt = expr[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            while i < n and expr[i] != "\n":
                i += 1
            continue
        if c == "-" and nxt == "-":
            while i < n and expr[i] != "\n":
                i += 1
            continue
        if c == "/" and nxt == "*":
            j = expr.find("*/", i + 2)
            i = n if j < 0 else j + 2
            out.append(" ")
            continue
        if c == '"':
            i += 1
            while i < n:
                if expr[i] == '"':
                    if i + 1 < n and expr[i + 1] == '"':
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            out.append('""')
            continue
        out.append(c)
        i += 1
    return "".join(out)


def string_literals(expr: str) -> Set[str]:
    """Lower-cased string literals of an expression (comments removed). Used to recognise columns that the measure
    defines itself, e.g. ADDCOLUMNS(t, "MinDays", ...) -> later referenced as [MinDays]."""
    out: Set[str] = set()
    s = re.sub(r"(?s)/\*.*?\*/", " ", expr or "")
    s = re.sub(r"(?m)(//|--).*$", "", s)
    for m in re.finditer(r'"((?:[^"]|"")*)"', s):
        out.add(m.group(1).replace('""', '"').strip().lower())
    return out


def _read_quoted_table(s: str, i: int) -> Tuple[str, int]:
    # s[i] == "'"
    i += 1
    buf = []
    n = len(s)
    while i < n:
        if s[i] == "'":
            if i + 1 < n and s[i + 1] == "'":
                buf.append("'")
                i += 2
                continue
            i += 1
            break
        buf.append(s[i])
        i += 1
    return "".join(buf), i


def _read_bracket(s: str, i: int) -> Tuple[str, int]:
    # s[i] == "["
    i += 1
    buf = []
    n = len(s)
    while i < n:
        if s[i] == "]":
            if i + 1 < n and s[i + 1] == "]":
                buf.append("]")
                i += 2
                continue
            i += 1
            break
        buf.append(s[i])
        i += 1
    return "".join(buf), i


def scan(expr: str) -> Dict[str, object]:
    """Return {'refs': [(table|None, name)], 'tables': [name], 'functions': [NAME]} for one DAX expression."""
    s = strip_comments_and_strings(expr or "")
    refs: List[Tuple[Optional[str], str]] = []
    tables: List[str] = []
    funcs: List[str] = []
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c == "'":
            name, j = _read_quoted_table(s, i)
            k = j
            while k < n and s[k] in " \t\r\n":
                k += 1
            if k < n and s[k] == "[":
                col, k2 = _read_bracket(s, k)
                refs.append((name, col))
                i = k2
            else:
                tables.append(name)
                i = j
            continue
        if c == "[":
            name, j = _read_bracket(s, i)
            refs.append((None, name))
            i = j
            continue
        if _IDENT_START.match(c):
            j = i
            while j < n and _IDENT_CHAR.match(s[j]):
                j += 1
            ident = s[i:j]
            k = j
            while k < n and s[k] in " \t\r\n":
                k += 1
            if k < n and s[k] == "[":
                col, k2 = _read_bracket(s, k)
                refs.append((ident, col))
                i = k2
                continue
            if k < n and s[k] == "(":
                funcs.append(ident.upper())
            else:
                tables.append(ident)  # candidate table / variable / keyword; filtered by the caller
            i = j
            continue
        i += 1
    return {"refs": refs, "tables": tables, "functions": funcs}


def classify_functions(funcs: List[str], expr: str) -> Dict[str, List[str]]:
    fs = sorted(set(funcs))
    return {
        "context_modifiers": [f for f in fs if f in CONTEXT_MODIFIERS],
        "iterators": [f for f in fs if f in ITERATORS],
        "time_intelligence": [f for f in fs if f in TIME_INTELLIGENCE],
        "info_functions": sorted(set(m.group(0).split("(")[0].strip().upper() for m in INFO_FUNCS_RE.finditer(expr or ""))),
    }
