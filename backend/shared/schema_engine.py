import hashlib, json
import pandas as pd


def dates(s):
    return pd.to_datetime(s, format="ISO8601", errors="coerce", utc=True)


def profile(df, options):
    cols = {}
    for k, s in df.items():
        v = s.dropna()
        c = cols[k] = dict(
            type="unknown",
            physical=str(s.dtype),
            nulls=int(s.isna().sum()),
            nullable=bool(s.isna().any()),
            null_pct=float(100 * s.isna().mean()),
            distinct=int(v.nunique()),
            example="•" * min(8, len(str(v.iloc[0]))) if len(v) else None,
        )
        if not len(v):
            continue
        if v.str.len().max() > 512:
            c.update(type="string", min_length=int(v.str.len().min()), max_length=int(v.str.len().max()))
            continue
        x = pd.to_numeric(v, errors="coerce").astype(float)
        if x.notna().all() and x.abs().max() < 1e100:
            c.update(
                type="integer" if v.str.fullmatch(r"[+-]?\d+").all() else "number",
                mean=float(x.mean()),
                std=float(x.std(ddof=0)),
            )
            c.update(
                zip(
                    ["min", "q1", "median", "q3", "max"],
                    map(float, x.quantile([0, 0.25, 0.5, 0.75, 1])),
                )
            )
        elif v.str.match(r"^\d{4}-\d\d-\d\d").all() and (d := dates(v)).notna().all():
            c.update(type="date", min=d.min().isoformat(), max=d.max().isoformat())
        else:
            length = v.str.len()
            c.update(
                type="boolean"
                if v.str.lower().isin(["true", "false"]).all()
                else "mixed"
                if x.notna().any()
                else "string",
                min_length=int(length.min()),
                max_length=int(length.max()),
                mean_length=float(length.mean()),
            )
            if c["distinct"] <= 100:
                c["categories"] = {
                    hashlib.sha256(str(a).encode()).hexdigest(): int(b)
                    for a, b in v.value_counts().items()
                }
    identity = [(k, c["type"], c["nullable"]) for k, c in cols.items()]
    return dict(
        columns=cols,
        rows=len(df),
        column_count=len(cols),
        options=options,
        fingerprint=hashlib.sha256(json.dumps([identity, options], sort_keys=True).encode()).hexdigest(),
    )


def compare(old, new, policy):
    a, b = (old or {}).get("columns", {}), new["columns"]
    changes = []

    def add(kind, k, detail="", safe=False):
        changes.append(dict(kind=kind, column=k, detail=detail, safe=safe))

    for k, v in b.items():
        if k not in a:
            add("Added", k, v["type"], v["nullable"])
        else:
            if a[k]["type"] != v["type"]:
                add(
                    "Type",
                    k,
                    a[k]["type"] + " → " + v["type"],
                    a[k]["type"] == "integer" and v["type"] == "number",
                )
            if a[k]["nullable"] != v["nullable"]:
                add(
                    "Nullability",
                    k,
                    "Nullable" if v["nullable"] else "Required",
                    not v["nullable"],
                )
    for k in a.keys() - b.keys():
        add("Removed", k)
        for j in b.keys() - a.keys():
            if a[k]["type"] == b[j]["type"]:
                add("Possible rename", k, j)
    if [x for x in a if x in b] != [x for x in b if x in a]:
        add("Order", "All", "Reordered", True)
    if old and old["options"] != new["options"]:
        add("Parser", "All", "Settings changed")
    ok = bool(old) and (
        policy == "FLEXIBLE" or all(policy == "COMPATIBLE" and c["safe"] for c in changes)
    )
    return dict(compatible=ok, changes=changes, policy=policy)
