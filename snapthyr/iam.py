"""A small IAM / bucket-policy evaluation engine.

The very same JSON documents that are applied to real AWS by ``provision.py`` are
evaluated by the simulated S3, so the security tests (ST1-ST9) exercise the real
policy text rather than a Python re-implementation of it.

Semantics follow AWS: explicit Deny wins, otherwise an identity Allow is needed.
Supported condition operators: Bool, BoolIfExists, StringEquals, StringNotEquals,
StringEqualsIfExists, StringNotEqualsIfExists, Null.
"""

from __future__ import annotations

from collections.abc import Iterable
from fnmatch import fnmatchcase


def _as_list(x) -> list:
    return x if isinstance(x, list) else [x]


def _match(patterns, value: str) -> bool:
    return any(fnmatchcase(value, p) for p in _as_list(patterns))


def _cond_ok(cond: dict | None, ctx: dict) -> bool:
    if not cond:
        return True
    for op, items in cond.items():
        base = op.replace("IfExists", "")
        if_exists = op.endswith("IfExists")
        for key, expected in items.items():
            present = key in ctx
            val = ctx.get(key)
            exp = [str(e).lower() if base == "Bool" else str(e) for e in _as_list(expected)]
            if base == "NumericLessThan":
                ok = present and float(val) < float(exp[0])
            elif base == "StringLike":
                ok = present and _match(exp, str(val))
            elif base == "Null":
                ok = (not present) == (exp[0].lower() == "true")
            elif not present:
                ok = True if if_exists else base in ("StringNotEquals",)
            else:
                v = str(val).lower() if base == "Bool" else str(val)
                if base in ("StringEquals", "Bool"):
                    ok = v in exp
                elif base == "StringNotEquals":
                    ok = v not in exp
                else:  # pragma: no cover
                    raise ValueError(f"unsupported operator {op}")
            if not ok:
                return False
    return True


def _stmt_applies(st: dict, action: str, resource: str, ctx: dict) -> bool:
    if "Action" in st and not _match(st["Action"], action):
        return False
    if "NotAction" in st and _match(st["NotAction"], action):
        return False
    if not _match(st.get("Resource", "*"), resource):
        return False
    return _cond_ok(st.get("Condition"), ctx)


def evaluate(
    identity_policies: Iterable[dict],
    resource_policies: Iterable[dict],
    action: str,
    resource: str,
    ctx: dict,
) -> tuple[bool, str]:
    """Return (allowed, reason)."""
    allowed = False
    for doc in resource_policies:
        for st in _as_list(doc.get("Statement", [])):
            if st.get("Effect") == "Deny" and _stmt_applies(st, action, resource, ctx):
                return False, f"explicit deny in bucket policy ({st.get('Sid', 'unnamed')})"
    for doc in identity_policies:
        for st in _as_list(doc.get("Statement", [])):
            if _stmt_applies(st, action, resource, ctx):
                if st.get("Effect") == "Deny":
                    return False, f"explicit deny in identity policy ({st.get('Sid', 'unnamed')})"
                allowed = True
    return (True, "allowed") if allowed else (False, "implicit deny (no matching Allow)")
