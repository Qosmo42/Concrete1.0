"""Render the wiring of every function in a MapForce .mfd file as SVG.

Reads component positions (<view>), ports (<sources>/<targets>/entry keys)
and connections (<edge from to>) straight from the file, so the drawing shows
the real layout and every connection as saved in MapForce.
"""
import html
import re
import sys
import textwrap
import xml.etree.ElementTree as ET
from pathlib import Path

TITLE = 19      # title bar height
ROW = 17        # row height for function ports
DOC_ROW = 16    # row height for tree entries
CHAR_W = 6.2    # approx. width of one character at 11px

PARAMS = {
    "equal": ["a", "b"], "not-equal": ["a", "b"], "less": ["a", "b"], "greater": ["a", "b"],
    "substring": ["string", "start", "length"], "substring-before": ["string", "substr"],
    "substring-after": ["string", "substr"], "concat": None, "sum": ["parent-context", "values"],
    "count": ["parent-context", "nodes/rows"], "string": ["value"], "number": ["value"],
    "tokenize": ["input", "delimiter"], "tokenize-regexp": ["input", "pattern", "flags"],
    "tokenize-by-length": ["input", "length"], "string-length": ["string"],
    "string-join": ["parent-context", "strings", "delimiter"], "replicate-item": ["node/row", "count"],
    "match-pattern": ["input", "pattern"], "subtract": ["value1", "value2"],
    "exists": ["node"], "if-else": ["bool", "value-true", "value-false"],
    "filter": ["node/row", "bool"], "sort": ["nodes/rows", "key"],
}
OUTS = {"filter": ["on-true", "on-false"], "if-else": ["result"], "sort": ["result"]}

C = {
    "fn_head": "#d6e9e8", "fn_border": "#0d5c63", "doc_head": "#dbe6f4", "doc_border": "#3b6ea5",
    "const": "#f6f4ee", "const_border": "#8a92a3", "udf_head": "#e9e1f5", "udf_border": "#6b4fa0",
    "param_head": "#fff1d6", "param_border": "#a36a00", "note": "#fffbe6", "note_border": "#d9c26a",
    "edge": "#1f6f8b", "text": "#141a26", "muted": "#5b6b75",
}


def esc(s):
    return html.escape(str(s), quote=True)


def view(c):
    v = c.find("view")
    if v is None:
        return None
    return [float(v.get(k, 0)) for k in ("ltx", "lty", "rbx", "rby")]


def text_w(s, size=11):
    return len(s) * CHAR_W * size / 11


class Canvas:
    def __init__(self):
        self.parts, self.ports, self.notes = [], {}, []
        self.minx = self.miny = 1e9
        self.maxx = self.maxy = -1e9

    def grow(self, x1, y1, x2, y2):
        self.minx, self.miny = min(self.minx, x1), min(self.miny, y1)
        self.maxx, self.maxy = max(self.maxx, x2), max(self.maxy, y2)

    def box(self, x, y, w, h, head, border, title, title_bold=True):
        self.grow(x, y, x + w, y + h)
        self.parts.append(
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="5" fill="#fff" stroke="{border}" stroke-width="1.2" filter="url(#sh)"/>'
            f'<path d="M{x} {y + TITLE} V{y + 5} a5 5 0 0 1 5 -5 H{x + w - 5} a5 5 0 0 1 5 5 V{y + TITLE} Z" fill="{head}" stroke="{border}" stroke-width="1.2"/>'
            f'<text x="{x + 7}" y="{y + 13.5}" font-size="11.5" font-weight="{600 if title_bold else 400}" fill="{C["text"]}">{esc(title)}</text>')

    def port(self, key, x, y, side, label=None, label_inside=True):
        self.parts.append(f'<circle cx="{x}" cy="{y}" r="3.2" fill="#fff" stroke="{C["edge"]}" stroke-width="1.3" class="pm"/>')
        if label:
            if side == "in":
                self.parts.append(f'<text x="{x + 7}" y="{y + 3.5}" font-size="10" fill="{C["muted"]}">{esc(label)}</text>')
            else:
                self.parts.append(f'<text x="{x - 7}" y="{y + 3.5}" font-size="10" fill="{C["muted"]}" text-anchor="end">{esc(label)}</text>')
        if key:
            self.ports[key] = (x, y, side)


def tree_rows(entry, depth, rows, parent_expanded=True):
    """Flatten an <entry> tree into (depth, name, inpkey, outkey) rows."""
    rows.append((depth, entry.get("name", ""), entry.get("inpkey"), entry.get("outkey")))
    for child in entry.findall("entry"):
        tree_rows(child, depth + 1, rows)


def draw_component(cv, c, udf_params):
    v = view(c)
    if v is None:
        return
    x, y, x2, y2 = v
    w, h = x2 - x, y2 - y
    name, kind, lib = c.get("name"), c.get("kind"), c.get("library")

    if kind == "35":  # comment (not drawn)
        return
    if False:
        txt = (c.findtext("data/comment/text") or "").replace("\r", "")
        # join soft line breaks: a new paragraph starts after a blank line or after a line ending in . or :
        paras, cur = [], []
        for line in txt.split("\n"):
            t = line.strip()
            if not t:
                if cur: paras.append(" ".join(cur)); cur = []
                continue
            cur.append(t)
            if t.endswith((".", ":")):
                paras.append(" ".join(cur)); cur = []
        if cur: paras.append(" ".join(cur))
        for size in (10, 9.5, 9, 8.5, 8, 7.5):
            cw, lh = size * 0.53, size * 1.22
            width_chars = max(20, int((w - 12) / cw))
            lines = []
            for para in paras:
                lines.extend(textwrap.wrap(para, width_chars) or [""])
            if 8 + len(lines) * lh <= h:
                break
        h = max(h, 8 + len(lines) * lh)
        cv.grow(x, y, x + w, y + h)
        body = "".join(f'<tspan x="{x + 6}" dy="{lh if i else size + 3}">{esc(l)}</tspan>' for i, l in enumerate(lines))
        cv.notes.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{C["note"]}" stroke="{C["note_border"]}"/>'
                        f'<text font-size="{size}" fill="#5d4a00" y="{y}">{body}</text>')
        return

    if kind == "2":  # constant
        k = c.find("data/constant")
        val = (k.get("value") or "") if k is not None else ""
        label = f'"{val}"'
        w = max(w, text_w(label) + 22)
        h = max(h, 18)
        cv.grow(x, y, x + w, y + h)
        cv.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="{C["const"]}" stroke="{C["const_border"]}"/>'
                        f'<text x="{x + 6}" y="{y + 12.5}" font-size="11" fill="{C["text"]}">{esc(label)}</text>')
        dp = c.find("targets/datapoint")
        cv.port(dp.get("key") if dp is not None else None, x + w, y + h / 2, "out")
        return

    if lib == "xml" or kind == "14":  # document / parameter tree
        rows = []
        for root in c.findall("data/root"):
            for e in root.findall("entry"):
                tree_rows(e, 0, rows)
        param = c.find("data/parameter")
        title = name
        schema = c.find("data/document")
        xsd = Path(schema.get("schema", "")).name if schema is not None else ""
        if param is not None and param.get("usageKind") == "variable":
            title = f"var: Entry  ({xsd})  compute-when"
        elif param is not None:
            title = f'{param.get("name")} ({"input" if param.get("usageKind") == "input" else "output"})'
        elif schema is not None:
            title = f"{name}  ({xsd})"
        # number cloned entries like MapForce: Entry, Entry (2), Entry (3) ...
        seen = {}
        for i, r in enumerate(rows):
            key = (r[0], r[1]); seen[key] = seen.get(key, 0) + 1
            if seen[key] > 1:
                rows[i] = (r[0], f"{r[1]} ({seen[key]})", r[2], r[3])
        longest = max([text_w(r[1]) + 14 * r[0] for r in rows] + [text_w(title)]) + 40
        w = max(w, longest)
        h = max(h, TITLE + len(rows) * DOC_ROW + 4)
        cv.box(x, y, w, h, C["doc_head"], C["doc_border"], title)
        for i, (d, nm, ik, ok) in enumerate(rows):
            ry = y + TITLE + DOC_ROW * i + DOC_ROW / 2 + 1
            cv.parts.append(f'<text x="{x + 12 + 14 * d}" y="{ry + 3.5}" font-size="10.5" fill="{C["text"]}">{esc(nm)}</text>')
            if ik:
                cv.port(ik, x, ry, "in")
            if ok:
                cv.port(ok, x + w, ry, "out")
        return

    if kind == "19":  # call of a user-defined function
        roots = c.findall("data/root")
        ins, outs = [], []
        for idx, root in enumerate(roots):
            rows = []
            for e in root.findall("entry"):
                tree_rows(e, 0, rows)
            for d, nm, ik, ok in rows:
                if ik:
                    ins.append((nm, ik))
                if ok:
                    outs.append((nm, ok))
        n = max(len(ins), len(outs), 1)
        labw = max([text_w(a) for a, _ in ins] + [0]) + max([text_w(a) for a, _ in outs] + [0]) + 30
        w = max(w, text_w(name) + 30, labw)
        h = max(h, TITLE + n * ROW)
        cv.box(x, y, w, h, C["udf_head"], C["udf_border"], name)
        for i, (nm, k) in enumerate(ins):
            cv.port(k, x, y + TITLE + ROW * i + ROW / 2, "in", nm)
        for i, (nm, k) in enumerate(outs):
            cv.port(k, x + w, y + TITLE + ROW * i + ROW / 2, "out", nm)
        return

    if kind in ("6", "7"):  # input parameter / result of a UDF
        p = c.find("data/parameter")
        dtype = (c.find("data/input") if kind == "6" else c.find("data/output"))
        title = f'{p.get("name")}' + (f' : {dtype.get("datatype")}' if dtype is not None and dtype.get("datatype") else "")
        w = max(w, text_w(title) + 20)
        h = max(h, TITLE + ROW)
        cv.box(x, y, w, h, C["param_head"], C["param_border"], title)
        if kind == "6":
            dp = c.find("targets/datapoint")
            cv.port(dp.get("key") if dp is not None else None, x + w, y + TITLE + ROW / 2, "out")
        else:
            dp = c.find("sources/datapoint")
            cv.port(dp.get("key") if dp is not None else None, x, y + TITLE + ROW / 2, "in")
        return

    # core functions, filter (3), if-else (4), sort (30)
    fname = "filter" if kind == "3" else name
    srcs = c.findall("sources/datapoint")
    tgts = c.findall("targets/datapoint")
    pnames = PARAMS.get(fname)
    if fname == "concat" or pnames is None:
        base = c.get("growablebasename") or "value"
        pnames = [f"{base}{i + 1}" for i in range(len(srcs))]
    onames = OUTS.get(fname, ["result"])
    n = max(len(srcs), len(tgts), 1)
    title = fname
    note = c.findtext("data/comment/text")
    if kind == "30":
        k = c.find("data/sort/key")
        if k is not None:
            title = f'sort ({k.get("direction", "ascending")})'
    labw = max([text_w(p, 10) for p in pnames] + [0]) + max([text_w(o, 10) for o in onames] + [0]) + 34
    w = max(w, text_w(title) + 20, labw)
    h = max(h, TITLE + n * ROW)
    cv.box(x, y, w, h, C["fn_head"], C["fn_border"], title)
    for i, dp in enumerate(srcs):
        cv.port(dp.get("key"), x, y + TITLE + ROW * i + ROW / 2, "in", pnames[i] if i < len(pnames) else f"in{i + 1}")
    for i, dp in enumerate(tgts):
        lab = onames[i] if i < len(onames) else ("result" if i == 0 else f"out{i + 1}")
        cv.port(dp.get("key"), x + w, y + TITLE + ROW * i + ROW / 2, "out", lab)
    if note:
        cv.parts.append(f'<text x="{x + w / 2}" y="{y + h + 12}" font-size="10" fill="{C["muted"]}" text-anchor="middle" font-style="italic">{esc(note)}</text>')
        cv.grow(x, y, x + w, y + h + 14)


def render(fn, title):
    cv = Canvas()
    children = fn.findall("structure/children/component")
    consts = [c for c in children if c.get("kind") == "2"]
    for c in children:
        if c.get("kind") != "2":
            draw_component(cv, c, None)
    # constants: if a constant only feeds one input that lies to its left or under it
    # (MapForce stacks small constants on top of the function), draw it as a tag
    # directly left of that input so the line runs forward.
    out_edges = {}
    for e in fn.findall("connections/edge"):
        out_edges.setdefault(e.get("from"), []).append(e.get("to"))
    for c in consts:
        dp = c.find("targets/datapoint")
        key = dp.get("key") if dp is not None else None
        tos = [cv.ports.get(t) for t in out_edges.get(key, []) if cv.ports.get(t)]
        v = view(c)
        k = c.find("data/constant")
        label = '"' + ((k.get("value") or "") if k is not None else "") + '"'
        w = max(v[2] - v[0], text_w(label) + 22)
        if len(tos) == 1 and tos[0][0] < v[0] + w + 30:
            tx, ty, _ = tos[0]
            nx, ny = tx - w - 34, ty - 9
            c.find("view").set("ltx", str(nx)); c.find("view").set("lty", str(ny))
            c.find("view").set("rbx", str(nx + w)); c.find("view").set("rby", str(ny + 18))
        draw_component(cv, c, None)
    edges = []
    missing = 0
    for e in fn.findall("connections/edge"):
        a, b = cv.ports.get(e.get("from")), cv.ports.get(e.get("to"))
        if not a or not b:
            missing += 1
            continue
        (x1, y1, _), (x2, y2, _) = a, b
        dx = max(40, abs(x2 - x1) * 0.45)
        edges.append(f'<path d="M{x1} {y1} C{x1 + dx} {y1} {x2 - dx} {y2} {x2} {y2}" fill="none" stroke="{C["edge"]}" stroke-width="1.4" stroke-opacity="0.85"/>')
    pad = 20
    x0, y0 = cv.minx - pad, cv.miny - pad - 26
    W, H = cv.maxx - cv.minx + 2 * pad, cv.maxy - cv.miny + 2 * pad + 26
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {W} {H}" width="{W}" height="{H}" '
            f'font-family="Segoe UI, Helvetica, Arial, sans-serif">'
            f'<defs><filter id="sh" x="-5%" y="-5%" width="110%" height="120%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-color="#0d2b33" flood-opacity="0.12"/></filter></defs>'
            f'<rect x="{x0}" y="{y0}" width="{W}" height="{H}" fill="#ffffff"/>'
            f'<text x="{x0 + pad}" y="{y0 + 22}" font-size="15" font-weight="600" fill="{C["text"]}">{esc(title)}</text>')
    # edges under boxes? MapForce draws lines over; draw boxes first, then edges, then ports again on top
    port_marks = [p for p in cv.parts if 'class="pm"' in p]
    return head + "".join(cv.notes) + "".join(cv.parts) + "".join(edges) + "".join(port_marks) + "</svg>", len(edges), missing


def main(mfd, outdir):
    root = ET.parse(mfd).getroot()
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    report = []
    for fn in root.findall("component"):
        name = fn.get("name")
        title = "Main mapping" if name == "defaultmap" else f"User-defined function: {name}"
        svg, n_edges, missing = render(fn, title)
        fname = "main-mapping" if name == "defaultmap" else name
        (out / f"{fname}.svg").write_text(svg, encoding="utf-8")
        total = len(fn.findall("connections/edge"))
        report.append((fname, n_edges, total, missing))
    for r in report:
        print(f"{r[0]:32} drawn {r[1]:3} of {r[2]:3} connections  missing {r[3]}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
