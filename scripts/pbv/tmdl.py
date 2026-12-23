"""Minimal, tolerant TMDL reader (tables, columns, measures, partitions, relationships, expressions).

Scope: *reading* the TMDL folder of a PBIP semantic model (``<name>.SemanticModel/definition``).
It is NOT a full TMDL implementation. It was written against, and verified with, the files of a real PBIP
Unknown constructs are skipped, never raise.

Parsing rules used (verified on real TMDL produced by Power BI Desktop):
  * Indentation is TABs. Object headers: ``table``/``measure``/``column``/``partition``/... .
  * Properties of an object are at indent+1 (``key: value`` or a bare flag such as ``isHidden``).
  * The expression of a measure/column/calculation item is the text after ``=`` on the header line plus every
    following line indented >= indent+2, or a fenced block opened with three backticks.
  * ``key =`` properties (``source =`` of partitions, ``extendedProperty X =``) own the following lines that are
    indented deeper than the key line.
  * ``///`` lines right before an object are its description.
"""
from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Tuple

FENCE = "```"


# --------------------------------------------------------------------------------------------------
# names
# --------------------------------------------------------------------------------------------------
def parse_name(s: str, pos: int = 0) -> Tuple[str, int]:
    """Parse a TMDL object name at ``s[pos:]``. Returns (name, new_pos). Handles 'quoted ''names'''."""
    n = len(s)
    while pos < n and s[pos] in " \t":
        pos += 1
    if pos < n and s[pos] == "'":
        pos += 1
        out = []
        while pos < n:
            c = s[pos]
            if c == "'":
                if pos + 1 < n and s[pos + 1] == "'":
                    out.append("'")
                    pos += 2
                    continue
                pos += 1
                break
            out.append(c)
            pos += 1
        return "".join(out), pos
    start = pos
    while pos < n and s[pos] not in " \t=:.":
        pos += 1
    return s[start:pos], pos


def quote_name(name: str) -> str:
    """Return the TMDL form of a name (quoted when it has anything other than letters/digits/underscore)."""
    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
        return name
    return "'" + name.replace("'", "''") + "'"


def parse_column_ref(s: str) -> Tuple[str, str]:
    """Parse ``Table.Column`` / ``'A b'.'C d'`` as used by relationship fromColumn/toColumn."""
    table, pos = parse_name(s.strip(), 0)
    s = s.strip()
    if pos < len(s) and s[pos] == ".":
        pos += 1
    col, _ = parse_name(s, pos)
    return table, col


# --------------------------------------------------------------------------------------------------
# low level line handling
# --------------------------------------------------------------------------------------------------
def _indent(line: str) -> int:
    i = 0
    while i < len(line) and line[i] == "\t":
        i += 1
    return i


def _is_blank(line: str) -> bool:
    return line.strip() == ""


def _read_text(path: str) -> str:
    with open(path, "rb") as fh:
        raw = fh.read()
    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]
    return raw.decode("utf-8")


def _dedent_block(lines: List[str], base: int) -> str:
    out = []
    for ln in lines:
        if _is_blank(ln):
            out.append("")
        else:
            k = min(_indent(ln), base)
            out.append(ln[k:])
    # trim leading/trailing blank lines
    while out and out[0] == "":
        out.pop(0)
    while out and out[-1] == "":
        out.pop()
    return "\n".join(out)


class _Reader:
    def __init__(self, text: str):
        self.lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        self.i = 0

    def eof(self) -> bool:
        return self.i >= len(self.lines)

    def peek(self) -> str:
        return self.lines[self.i]

    def next(self) -> str:
        ln = self.lines[self.i]
        self.i += 1
        return ln


def _read_expression(rd: _Reader, header_rest: str, obj_indent: int, body_min_indent: int) -> str:
    """Read an expression that starts on a header line (``header_rest`` is the text after '=')."""
    rest = header_rest.strip()
    body: List[str] = []
    if rest.startswith(FENCE):
        first = rest[len(FENCE):].strip()
        if first:
            body.append("\t" * 99 + first)
        while not rd.eof():
            ln = rd.next()
            if ln.strip() == FENCE:
                break
            body.append(ln)
        # dedent by the smallest indent of non blank lines
        ind = [_indent(l) for l in body if not _is_blank(l)]
        base = min(ind) if ind else 0
        txt = _dedent_block([l if not l.startswith("\t" * 99) else l[99:] for l in body], base)
        return txt
    if rest:
        body.append("\t" * 99 + rest)
    # continuation lines
    while not rd.eof():
        ln = rd.peek()
        if _is_blank(ln):
            # blank line belongs to the body only if a deeper line follows
            j = rd.i + 1
            while j < len(rd.lines) and _is_blank(rd.lines[j]):
                j += 1
            if j < len(rd.lines) and _indent(rd.lines[j]) >= body_min_indent:
                body.append(rd.next())
                continue
            break
        if _indent(ln) >= body_min_indent:
            body.append(rd.next())
        else:
            break
    ind = [_indent(l) for l in body if not _is_blank(l) and not l.startswith("\t" * 99)]
    base = min(ind) if ind else 0
    cleaned = [l[99:] if l.startswith("\t" * 99) else l for l in body]
    return _dedent_block(cleaned, base)


def _split_kv(line: str) -> Tuple[str, Optional[str], bool]:
    """Split an indented property line. Returns (key, value, has_equals)."""
    s = line.strip()
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$", s)
    if m:
        return m.group(1), m.group(2).strip(), False
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.+?))?\s*=\s*(.*)$", s)
    if m:
        return m.group(1), (m.group(2) or "") + "=" + m.group(3), True
    m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)\s*$", s)
    if m:
        return m.group(1), None, False
    return s, None, False


def _read_object(rd: _Reader, kind: str, header: str, indent: int, descr: Optional[str]) -> Dict[str, Any]:
    """Parse the object whose header line was just consumed."""
    after_kind = header.strip()[len(kind):].strip()
    name, pos = parse_name(after_kind, 0)
    rest = after_kind[pos:].strip()
    obj: Dict[str, Any] = {"kind": kind, "name": name, "props": {}, "flags": [], "annotations": {}, "children": []}
    if descr:
        obj["description"] = descr
    expr: Optional[str] = None
    if rest.startswith("="):
        expr = _read_expression(rd, rest[1:], indent, indent + 2)
    elif rest.startswith(":"):
        obj["value"] = rest[1:].strip()
    # properties & children
    descr_buf: List[str] = []
    while not rd.eof():
        ln = rd.peek()
        if _is_blank(ln):
            rd.next()
            continue
        ind = _indent(ln)
        if ind <= indent:
            break
        s = ln.strip()
        if s.startswith("///"):
            descr_buf.append(s[3:].strip())
            rd.next()
            continue
        d = "\n".join(descr_buf) if descr_buf else None
        descr_buf = []
        word = s.split(None, 1)[0]
        if ind == indent + 1 and word in _CHILD_KINDS:
            rd.next()
            obj["children"].append(_read_object(rd, word, ln, ind, d))
            continue
        if ind == indent + 1 and word == "annotation":
            rd.next()
            m = re.match(r"annotation\s+(.+?)\s*=\s*(.*)$", s)
            if m:
                aname, _ = parse_name(m.group(1), 0)
                aval = m.group(2)
                if aval.startswith(FENCE):
                    aval = _read_expression(rd, aval, ind, ind + 1)
                obj["annotations"][aname] = aval
            continue
        if ind == indent + 1:
            key, val, has_eq = _split_kv(ln)
            rd.next()
            if has_eq:
                head, _, tail = (val or "").partition("=")
                body = _read_expression(rd, tail, ind, ind + 1)
                if key == "source" or key == "expression":
                    obj["props"][key] = body
                else:
                    obj["props"][f"{key} {head}".strip()] = body
            elif val is None:
                obj["flags"].append(key)
                # a bare keyword that owns nested lines (e.g. relatedColumnDetails)
                nested = []
                while not rd.eof() and (_is_blank(rd.peek()) or _indent(rd.peek()) > ind):
                    nested.append(rd.next())
                if any(not _is_blank(x) for x in nested):
                    obj["props"].setdefault("_nested_" + key, "\n".join(x.strip() for x in nested if x.strip()))
            else:
                obj["props"][key] = val
            continue
        # deeper unknown line: consume
        rd.next()
    if expr is not None:
        obj["expression"] = expr
    return obj


_CHILD_KINDS = {"measure", "column", "partition", "hierarchy", "calculationGroup", "calculationItem", "level", "role",
                "tablePermission", "perspective", "culture"}


# --------------------------------------------------------------------------------------------------
# public API
# --------------------------------------------------------------------------------------------------
def parse_file(text: str) -> List[Dict[str, Any]]:
    """Parse a TMDL file into a list of top-level objects (table, relationship, expression, model ...)."""
    rd = _Reader(text)
    out: List[Dict[str, Any]] = []
    descr_buf: List[str] = []
    while not rd.eof():
        ln = rd.peek()
        if _is_blank(ln):
            rd.next()
            continue
        if _indent(ln) != 0:
            rd.next()
            continue
        s = ln.strip()
        if s.startswith("///"):
            descr_buf.append(s[3:].strip())
            rd.next()
            continue
        word = s.split(None, 1)[0]
        d = "\n".join(descr_buf) if descr_buf else None
        descr_buf = []
        rd.next()
        if word == "ref":
            out.append({"kind": "ref", "name": s, "props": {}, "flags": [], "annotations": {}, "children": []})
            continue
        if word == "annotation":
            m = re.match(r"annotation\s+(.+?)\s*=\s*(.*)$", s)
            if m:
                out.append({"kind": "annotation", "name": parse_name(m.group(1))[0], "value": m.group(2),
                            "props": {}, "flags": [], "annotations": {}, "children": []})
            continue
        if word in ("createOrReplace", "create"):
            continue
        out.append(_read_object(rd, word, ln, 0, d))
    return out


def _first_prop(obj: Dict[str, Any], key: str, default=None):
    return obj["props"].get(key, default)


def _is_true_flag(obj: Dict[str, Any], key: str) -> bool:
    if key in obj["flags"]:
        return True
    return str(obj["props"].get(key, "")).lower() == "true"


def load_model(definition_dir: str) -> Dict[str, Any]:
    """Load a semantic model from a TMDL ``definition`` directory.

    Returns a dict with: model, tables, relationships, expressions, roles, cultures, files, warnings.
    Sensitive values (partition sources, expression bodies of data sources) are NOT dropped here; the caller
    (model-inspector) decides what goes into the manifest.
    """
    if not os.path.isdir(definition_dir):
        raise FileNotFoundError(f"definition directory not found: {definition_dir}")
    res: Dict[str, Any] = {"model": {}, "tables": [], "relationships": [], "expressions": [], "roles": [],
                           "cultures": [], "files": [], "warnings": [], "database": {}}
    files: List[str] = []
    for root, _dirs, fs in os.walk(definition_dir):
        for f in sorted(fs):
            if f.lower().endswith(".tmdl"):
                files.append(os.path.join(root, f))
    files.sort()
    for path in files:
        rel = os.path.relpath(path, definition_dir).replace("\\", "/")
        res["files"].append(rel)
        try:
            objs = parse_file(_read_text(path))
        except Exception as exc:  # pragma: no cover - defensive
            res["warnings"].append(f"parse error in {rel}: {exc}")
            continue
        for o in objs:
            k = o["kind"]
            if k == "table":
                res["tables"].append(_shape_table(o, rel))
            elif k == "relationship":
                res["relationships"].append(_shape_relationship(o))
            elif k == "expression":
                res["expressions"].append(_shape_expression(o))
            elif k == "model":
                res["model"] = {"name": o["name"], "props": o["props"], "flags": o["flags"],
                                "annotations": o["annotations"]}
            elif k == "database":
                res["database"] = {"name": o["name"], "props": o["props"]}
            elif k == "role":
                res["roles"].append({"name": o["name"], "props": o["props"]})
            elif k == "cultureInfo" or k == "culture":
                res["cultures"].append(o["name"])
            elif k == "ref":
                res.setdefault("refs", []).append(o["name"])
    # model.tmdl exposes 'ref table X' lines
    return res


def _shape_expression(o: Dict[str, Any]) -> Dict[str, Any]:
    return {"name": o["name"], "expression": o.get("expression", ""), "props": o["props"],
            "annotations": o["annotations"], "flags": o["flags"]}


def _shape_relationship(o: Dict[str, Any]) -> Dict[str, Any]:
    p = o["props"]
    ft, fc = parse_column_ref(p.get("fromColumn", "")) if p.get("fromColumn") else ("", "")
    tt, tc = parse_column_ref(p.get("toColumn", "")) if p.get("toColumn") else ("", "")
    return {
        "id": o["name"],
        "from": {"table": ft, "column": fc},
        "to": {"table": tt, "column": tc},
        "isActive": not (str(p.get("isActive", "true")).lower() == "false"),
        "crossFilteringBehavior": p.get("crossFilteringBehavior", "oneDirection"),
        "fromCardinality": p.get("fromCardinality", "many"),
        "toCardinality": p.get("toCardinality", "one"),
        "relyOnReferentialIntegrity": "relyOnReferentialIntegrity" in o["flags"],
        "securityFilteringBehavior": p.get("securityFilteringBehavior"),
    }


def _shape_table(o: Dict[str, Any], rel_file: str) -> Dict[str, Any]:
    t: Dict[str, Any] = {
        "name": o["name"], "file": rel_file, "description": o.get("description"),
        "isHidden": _is_true_flag(o, "isHidden"), "dataCategory": o["props"].get("dataCategory"),
        "columns": [], "measures": [], "partitions": [], "hierarchies": [], "calculationItems": [],
        "isCalculationGroup": False, "annotations": o["annotations"], "lineageTag": o["props"].get("lineageTag"),
    }
    for c in o["children"]:
        k = c["kind"]
        if k == "column":
            t["columns"].append({
                "name": c["name"], "dataType": c["props"].get("dataType"),
                "isHidden": _is_true_flag(c, "isHidden"),
                "formatString": c["props"].get("formatString"),
                "displayFolder": c["props"].get("displayFolder"),
                "sourceColumn": c["props"].get("sourceColumn"),
                "sortByColumn": c["props"].get("sortByColumn"),
                "summarizeBy": c["props"].get("summarizeBy"),
                "dataCategory": c["props"].get("dataCategory"),
                "expression": c.get("expression"),
                "isCalculated": c.get("expression") is not None,
                "description": c.get("description"),
                "isKey": _is_true_flag(c, "isKey"),
                "hasParameterMetadata": any(k2.startswith("extendedProperty") for k2 in c["props"]),
            })
        elif k == "measure":
            t["measures"].append({
                "name": c["name"], "expression": c.get("expression", ""),
                "formatString": c["props"].get("formatString"),
                "displayFolder": c["props"].get("displayFolder"),
                "isHidden": _is_true_flag(c, "isHidden"),
                "description": c.get("description"),
                "dataType": c["props"].get("dataType"),
                "hasFormatStringDefinition": any(x.startswith("formatStringDefinition") for x in c["props"]),
                "table": o["name"],
            })
        elif k == "partition":
            src = c["props"].get("source", "")
            t["partitions"].append({
                "name": c["name"], "sourceType": (c.get("expression") or "").strip(),
                "mode": c["props"].get("mode"),
                "source": src,
            })
        elif k == "hierarchy":
            t["hierarchies"].append({"name": c["name"]})
        elif k == "calculationGroup":
            t["isCalculationGroup"] = True
            for ci in c["children"]:
                if ci["kind"] == "calculationItem":
                    t["calculationItems"].append({"name": ci["name"], "expression": ci.get("expression", "")})
    # calculation items can also be direct children of the table in some TMDL dialects
    return t
