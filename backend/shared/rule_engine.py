"""Declarative predicates. No expression interpreter or client-provided callbacks."""

import operator, re, math, time
from types import SimpleNamespace
from datetime import date
from .config import uid, require
from .scoring import score


def safe_pattern(p):
    require(type(p) == str and 0 < len(p) <= 128, "Pattern must be 1–128 characters")
    # No branching, backreferences or grouping. Only one variable-length atom.
    body = p.removeprefix("^").removesuffix("$")
    variable = 0
    width = 0
    atom = re.compile(
        r"(?:\\[dDsSwW.+?*(){}^$|\[\]\\-]|\[(?:\\[dDsSwW\]\\-]|[^\[\]\\]){1,64}\]|[^()|\\\[\]{}+*?^$])([+*?]|\{\d{1,3}(?:,\d{1,3})?\})?"
    )
    require(body, "Empty expression")
    while body:
        m = atom.match(body)
        require(m, "Use literals, classes and a single variable repetition")
        quant = m[1] or ""
        variable += int(quant in ("+", "*", "?") or "," in quant)
        width += int(quant[1:-1].split(",")[-1]) if quant.startswith("{") else 1
        require(variable <= 1 and width <= 256, "Repetition budget exceeded")
        body = body[m.end() :]
    try:
        re.compile(p)
    except re.error:
        raise ValueError("Invalid regular expression") from None


def finite(x):
    return type(x) in (int, float) and math.isfinite(x) and abs(x) < 1e100


def params(kind, p):
    require(type(p) == dict)
    keys = {
        "Model": [],
        "Limit": ["limit"],
        "Count": ["limit"],
        "Pattern": ["pattern"],
        "Values": ["values"],
        "Condition": ["equals"],
        "Comparison": ["op"],
        "Arithmetic": ["op", "tolerance"],
    }
    if kind == "Arithmetic":
        p = {"tolerance": 0, **p}
    require(set(p) == set(keys.get(kind, ["min", "max"])), "Check parameter names")
    x = SimpleNamespace(**p)
    if kind == "DateBounds":
        x.min = date.fromisoformat(x.min)
        x.max = date.fromisoformat(x.max)
        require(x.min <= x.max)
    if kind in ("Bounds", "Length"):
        require(finite(x.min) and finite(x.max) and x.min <= x.max, "Check bounds")
        if kind == "Length":
            require(type(x.min) == type(x.max) == int and x.min >= 0)
    if kind in ("Count", "Limit"):
        require(finite(x.limit) and x.limit >= 0 and (kind != "Count" or type(x.limit) == int))
    if kind == "Pattern":
        safe_pattern(x.pattern)
    if kind == "Values":
        require(
            type(x.values) == list
            and 0 < len(x.values) <= 200
            and all(type(a) == str and len(a) <= 256 for a in x.values)
        )
    if kind == "Arithmetic":
        require(x.op in ("+", "-", "*", "/") and finite(x.tolerance) and x.tolerance >= 0)
    if kind == "Comparison":
        require(x.op in ("==", "!=", "<", ">", "<=", ">="))
    if kind == "Condition":
        require(type(x.equals) == str and len(x.equals) <= 256)
    return x


def validate(rules):
    require(type(rules) == list and 1 <= len(rules) <= 48, "Choose 1–48 rules")
    out = []
    for r in rules:
        require(type(r) == dict)
        t = r.get("rule_type")
        cols = r.get("column_or_columns", [])
        p = r.get("parameters", {})
        require(t in REG, "Unknown rule")
        dim, n, kind, _ = REG[t]
        require(
            type(cols) == list
            and (len(cols) == n if n >= 0 else 2 <= len(cols) <= 16)
            and len(set(cols)) == len(cols)
            and all(type(k) == str and 1 <= len(k) <= 128 for k in cols),
            "Check rule columns",
        )
        params(kind, p)
        if t in ("null_percentage_max", "duplicate_row_percentage_max"):
            require(p["limit"] <= 100)
        threshold = r.get("failure_threshold", 0)
        severity = r.get("severity", "medium")
        enabled = r.get("enabled", True)
        name = r.get("rule_name") or t
        require(
            type(name) == str
            and len(name) <= 100
            and type(enabled) == bool
            and severity in ("low", "medium", "high", "critical")
            and finite(threshold)
            and 0 <= threshold <= 100
        )
        out.append(
            dict(
                rule_type=t,
                rule_name=name,
                rule_id=uid(),
                column_or_columns=cols,
                parameters=p,
                category=dim,
                enabled=enabled,
                failure_threshold=threshold,
                severity=severity,
            )
        )
    require(any(x["enabled"] for x in out), "Enable a rule")
    return out


def suggestions(prof):
    out = []
    for k, c in prof["columns"].items():
        for t in (
            ["not_null"]
            + (["unique"] if c["distinct"] == prof["rows"] else [])
            + (["email_format"] if "email" in k.lower() else [])
        ):
            out.append(dict(rule_type=t, column_or_columns=[k], parameters={}))
    return out[:48]


def catalog():
    return [dict(rule_type=k, category=d, arity=n, kind=t) for k, (d, n, t, _) in REG.items()]


OPS = dict(
    zip(
        ["<", "<=", "==", ">=", ">", "!=", "+", "-", "*", "/"],
        [
            operator.lt,
            operator.le,
            operator.eq,
            operator.ge,
            operator.gt,
            operator.ne,
            operator.add,
            operator.sub,
            operator.mul,
            operator.truediv,
        ],
    )
)
REG = {}


def group(dim, items):
    for k, entry in items.items():
        REG[k] = (dim, *entry)


def number(s):
    return pd.to_numeric(s, errors="coerce").astype(float)


def between(x, p):
    return p.min <= x <= p.max if pd.notna(x) else None


def dist(c, b):
    if not b or "mean" not in b or "mean" not in c:
        return None
    return abs(c["mean"] - b["mean"]) / max(b["std"], 1e-9)


def change(a, b):
    return abs(a - b) * 100 / b if b else None


def arithmetic(x, p):
    a, b, c = map(number, x)
    return (OPS[p.op](a, b) - c).abs().le(p.tolerance)


def compare(x, p):
    a, b = map(number, x)
    return OPS[p.op](a, b) & a.notna() & b.notna()


def match(x, pattern):
    regex = re.compile(pattern)
    return x[0].map(lambda v: bool(len(v or "") <= 1024 and regex.fullmatch(v or "")))


# True means a compliant record or aggregate. Missing measurements return None.
group(
    "completeness",
    {
        "not_null": (1, "Model", lambda x, p, z: x[0].notna()),
        "required_column": (1, "Model", lambda x, p, z: True),
        "null_percentage_max": (
            1,
            "Limit",
            lambda x, p, z: x[0].isna().mean() * 100 <= p.limit,
        ),
    },
)
group(
    "uniqueness",
    {
        "unique": (1, "Model", lambda x, p, z: ~x[0].duplicated()),
        "unique_combination": (
            -1,
            "Model",
            lambda x, p, z: ~pd.concat(x, axis=1).duplicated(),
        ),
        "duplicate_row_percentage_max": (
            0,
            "Limit",
            lambda x, p, z: z["duplicates"].mean() * 100 <= p.limit,
        ),
    },
)
group(
    "validity",
    {
        "numeric_range": (
            1,
            "Bounds",
            lambda x, p, z: number(x[0]).between(p.min, p.max),
        ),
        "allowed_values": (1, "Values", lambda x, p, z: x[0].isin(p.values)),
        "regex_match": (1, "Pattern", lambda x, p, z: match(x, p.pattern)),
        "email_format": (
            1,
            "Model",
            lambda x, p, z: match(x, r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+"),
        ),
        "date_range": (
            1,
            "DateBounds",
            lambda x, p, z: dates(x[0]).dt.date.between(p.min, p.max),
        ),
        "string_length_range": (
            1,
            "Length",
            lambda x, p, z: x[0].str.len().between(p.min, p.max),
        ),
    },
)
group(
    "consistency",
    {
        "column_comparison": (2, "Comparison", lambda x, p, z: compare(x, p)),
        "date_order": (2, "Model", lambda x, p, z: dates(x[0]) <= dates(x[1])),
        "arithmetic_consistency": (3, "Arithmetic", lambda x, p, z: arithmetic(x, p)),
        "conditional_required": (
            2,
            "Condition",
            lambda x, p, z: ~x[0].eq(p.equals) | x[1].notna(),
        ),
        "column_count_expected": (
            0,
            "Count",
            lambda x, p, z: z["column_count"] == p.limit,
        ),
        "schema_fingerprint_match": (
            0,
            "Model",
            lambda x, p, z: z["fingerprint"] == z["expected"] if z["expected"] else None,
        ),
    },
)
group(
    "statistical",
    {
        "min_max_threshold": (
            1,
            "Bounds",
            lambda x, p, z: (
                between(z["c"]["min"], p) and between(z["c"]["max"], p) if "mean" in z["c"] else None
            ),
        ),
        "mean_range": (1, "Bounds", lambda x, p, z: between(z["c"].get("mean"), p)),
        "standard_deviation_threshold": (
            1,
            "Limit",
            lambda x, p, z: (z["c"]["std"] <= p.limit if "std" in z["c"] and x[0].count() > 1 else None),
        ),
        "distribution_change": (
            1,
            "Limit",
            lambda x, p, z: d <= p.limit if (d := dist(z["c"], z["prior"])) is not None else None,
        ),
        "row_count_min": (0, "Count", lambda x, p, z: z["rows"] >= p.limit),
        "row_count_max": (0, "Count", lambda x, p, z: z["rows"] <= p.limit),
        "row_count_change_percentage": (
            0,
            "Limit",
            lambda x, p, z: change(z["rows"], z["before"]) <= p.limit if z["before"] else None,
        ),
    },
)


def evaluate(df, prof, rules, prior=None, expected=None):
    global pd, dates
    import pandas as pd
    from .schema_engine import dates

    result = []
    masks = {}
    union = pd.Series(False, index=df.index)
    duplicates = df.duplicated()
    for rule in rules:
        r = SimpleNamespace(**rule)
        if not r.enabled:
            continue
        start = time.perf_counter()
        keys = r.column_or_columns
        dim, _, cls, check = REG[r.rule_type]
        k = keys[0] if keys else ""
        z = dict(
            **prof,
            expected=expected,
            duplicates=duplicates,
            before=(prior or {}).get("rows"),
            c=prof["columns"].get(k),
            prior=(prior or {}).get("columns", {}).get(k),
        )
        missing = bool(set(keys) - set(df.columns))
        ok = False if missing else check([df[a] for a in keys], params(cls, r.parameters), z)
        refs = []
        if isinstance(ok, pd.Series):
            bad = ~ok.fillna(False).astype(bool)
            union |= bad
            if bad.any():
                masks[r.rule_id] = bad.to_numpy(dtype=bool)
            refs = (bad[bad].index[:8] + 1).tolist()
            checked, failed = len(df), int(bad.sum())
        else:
            checked, failed = int(ok is not None), int(ok is not None and not ok)
        pct = 100 * failed / checked if checked else None
        status = "NA" if not checked else "FAIL" if missing or pct > r.failure_threshold else "PASS"
        result.append(
            dict(
                rule_id=r.rule_id,
                rule_name=r.rule_name,
                rule_type=r.rule_type,
                category=dim,
                severity=r.severity,
                status=status,
                records_checked=checked,
                records_failed=failed,
                failure_percentage=pct,
                message="Missing column"
                if missing
                else "No comparable measurement"
                if not checked
                else f"{failed} of {checked} checks failed",
                affected_column=", ".join(keys),
                sample_failures_reference=refs,
            )
        )

    return dict(
        rules=result,
        **score(result),
        failed_records=int(union.sum()),
        duplicate_count=int(duplicates.sum()),
    ), masks
