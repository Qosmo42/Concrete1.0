"""Deterministic field checks for JSON answers.

A check is a dict: {"path": "...", "op": "...", ...}. Every check is worth 1
point unless it carries "w". Item score = earned / possible.

Path syntax:  a.b[0].c   and list selection by key:  parts[part=SMBJ30A].margin_v
(the selector matches case-insensitively after trimming).

Ops:
  num    value, tol (abs, default 0.01), rel (default 0)   — number or numeric string
  int    value                                           — exact integer
  bool   value                                           — true/false (also "true"/"false")
  enum   value                                           — string, trim + case-insensitive
  exact  value                                           — string, exact after trim
  null   —                                               — null/None or key missing-as-null
  set    value (list of strings)                         — same members, case-insensitive
  list   value (list of strings)                         — same members, same order
  nums   value (list of numbers), tol, rel               — element-wise numeric list
  len    value                                           — list length
  keys   value (list of keys)                            — object has exactly these keys
  fn     fn(obj) -> bool                                 — custom predicate on the whole answer
"""
import math
import re

_TOKEN = re.compile(r"([^.\[\]]+)|\[(\d+)\]|\[([^=\]]+)=([^\]]*)\]")
_NUM = re.compile(r"^[\s$]*([-+]?(?:\d[\d,]*\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)")


class Missing:
    def __repr__(self):
        return "<missing>"


MISSING = Missing()


def resolve(obj, path: str):
    cur = obj
    for m in _TOKEN.finditer(path):
        key, idx, skey, sval = m.groups()
        if cur is MISSING:
            return MISSING
        if key is not None:
            cur = cur.get(key, MISSING) if isinstance(cur, dict) else MISSING
        elif idx is not None:
            i = int(idx)
            cur = cur[i] if isinstance(cur, list) and i < len(cur) else MISSING
        else:
            if not isinstance(cur, list):
                return MISSING
            want = sval.strip().casefold()
            hits = [e for e in cur if isinstance(e, dict)
                    and str(e.get(skey, "")).strip().casefold() == want]
            cur = hits[0] if len(hits) == 1 else MISSING
    return cur


def to_num(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v) if math.isfinite(v) else None
    if isinstance(v, str):
        m = _NUM.match(v)
        if m:
            try:
                return float(m.group(1).replace(",", ""))
            except ValueError:
                return None
    return None


def num_close(got, want, tol=0.01, rel=0.0):
    g = to_num(got)
    if g is None:
        return False
    return abs(g - want) <= max(tol, rel * abs(want)) + 1e-12


def to_bool(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, str) and v.strip().lower() in ("true", "false"):
        return v.strip().lower() == "true"
    return None


def _norm(s):
    return str(s).strip().casefold()


def run_check(obj, c) -> tuple[bool, str]:
    """Return (passed, got_repr)."""
    op = c["op"]
    if obj is None:  # no answer at all (e.g. the model ran out of tokens before writing one)
        return False, "no answer found (empty, or no JSON in it)"
    if op == "fn":
        try:
            return bool(c["fn"](obj)), "fn"
        except Exception as e:  # a malformed answer must never crash grading
            return False, f"fn raised {type(e).__name__}"
    got = resolve(obj, c["path"]) if obj is not None else MISSING
    rep = repr(got)[:120]
    want = c.get("value")
    if op == "num":
        return num_close(got, want, c.get("tol", 0.01), c.get("rel", 0.0)), rep
    if op == "int":
        g = to_num(got)
        return g is not None and g == want, rep
    if op == "bool":
        return to_bool(got) is want, rep
    if op == "enum":
        return isinstance(got, (str, int, float)) and not isinstance(got, bool) and _norm(got) == _norm(want), rep
    if op == "exact":
        return isinstance(got, str) and got.strip() == want, rep
    if op == "null":
        return got is None or (isinstance(got, str) and got.strip().upper() in ("", "NULL", "NONE")), rep
    if op == "set":
        if not isinstance(got, list) or not all(isinstance(x, (str, int)) for x in got):
            return False, rep
        g = [_norm(x) for x in got]
        return len(g) == len(set(g)) and set(g) == {_norm(x) for x in want}, rep
    if op == "list":
        return isinstance(got, list) and [_norm(x) for x in got] == [_norm(x) for x in want], rep
    if op == "nums":
        return (isinstance(got, list) and len(got) == len(want)
                and all(num_close(g, w, c.get("tol", 0.01), c.get("rel", 0.0)) for g, w in zip(got, want))), rep
    if op == "len":
        return isinstance(got, list) and len(got) == want, rep
    if op == "keys":
        return isinstance(got, dict) and set(got) == set(want), rep
    raise ValueError(f"unknown op {op}")


def describe(c) -> str:
    if c["op"] == "fn":
        return c.get("name", "custom")
    v = c.get("value")
    tol = ""
    if c["op"] in ("num", "nums"):
        tol = f" ±{c.get('tol', 0.01)}" + (f" or ±{c['rel'] * 100:g}%" if c.get("rel") else "")
    return f"{c['path']} {c['op']} {v!r}{tol}"


def score_checks(obj, checks):
    """Checks flagged neg=True ("must NOT contain ...") only earn credit when at least half
    of the positive checks pass, so an empty or evasive answer cannot score on them."""
    raw = [(c, *run_check(obj, c)) for c in checks]
    pos = [ok for c, ok, _ in raw if not c.get("neg")]
    gate = bool(pos) and sum(pos) >= len(pos) / 2
    results = []
    earned = possible = 0.0
    for c, ok, got in raw:
        w = c.get("w", 1.0)
        if c.get("neg") and not gate:
            ok, got = False, "gated: too few positive checks passed"
        possible += w
        earned += w if ok else 0
        r = {"check": c.get("name") or describe(c), "ok": ok, "got": got, "w": w}
        if "cap" in c:
            r["cap"] = c["cap"]
        results.append(r)
    return earned, possible, results


def capped_score(earned, possible, results):
    """earned/possible, limited by the cap of any failed check that carries one
    (e.g. an invented answer where abstention was required caps the item at 0.5)."""
    s = earned / possible if possible else 0.0
    for r in results:
        if not r["ok"] and "cap" in r:
            s = min(s, r["cap"])
    return s


# ---- helpers used by suite modules to build checks compactly -------------
def N(path, value, tol=0.01, rel=0.0, w=1.0, name=None):
    d = {"path": path, "op": "num", "value": value, "tol": tol, "rel": rel, "w": w}
    if name:
        d["name"] = name
    return d


def E(path, value, w=1.0):
    return {"path": path, "op": "enum", "value": value, "w": w}


def B(path, value, w=1.0):
    return {"path": path, "op": "bool", "value": value, "w": w}


def I(path, value, w=1.0):
    return {"path": path, "op": "int", "value": value, "w": w}


def S(path, value, w=1.0):
    return {"path": path, "op": "set", "value": list(value), "w": w}


def L(path, value, w=1.0):
    return {"path": path, "op": "list", "value": list(value), "w": w}


def NULL(path, w=1.0, cap=None):
    d = {"path": path, "op": "null", "w": w}
    if cap is not None:
        d["cap"] = cap
    return d


def LEN(path, value, w=1.0):
    return {"path": path, "op": "len", "value": value, "w": w}


def F(name, fn, w=1.0, neg=False):
    return {"op": "fn", "fn": fn, "name": name, "w": w, "neg": neg}
