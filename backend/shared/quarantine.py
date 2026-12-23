import csv, io


def safe(x):
    value = "" if x is None else str(x)
    return (
        "'" + value
        if value.lstrip(" \r\n\t\ufeff").startswith(("=", "+", "-", "@"))
        or value.startswith(("\t", "\r", "\n"))
        else value
    )


def split(df, rules, masks, clean, bad, offset=0):
    names = list(df.columns)
    reserved = "_dataguard_failure_reasons"
    fields = []
    used = {reserved}
    for name in names:
        name = safe(name)
        while name in used:
            name = "source_" + name
        fields.append(name)
        used.add(name)
    good = csv.writer(clean)
    reject = csv.writer(bad)
    good.writerow(fields)
    reject.writerow(fields + [reserved])
    labels = {
        r["rule_id"]: r["rule_type"] + " (" + ", ".join(r["column_or_columns"]) + ")" for r in rules
    }
    checks = [(labels[k], arr) for k, arr in masks.items()]
    n = 0
    for i, row in enumerate(df.itertuples(index=False, name=None), offset):
        reasons = [label for label, mask in checks if mask[i]]
        cells = list(map(safe, row))
        if reasons:
            reject.writerow(cells + [" | ".join(reasons)])
            n += 1
        else:
            good.writerow(cells)
    return len(df) - n, n


def exports(df, rules, masks, offset=0):
    clean, bad = io.StringIO(newline=""), io.StringIO(newline="")
    counts = split(df, rules, masks, clean, bad, offset)
    return clean.getvalue().encode(), bad.getvalue().encode(), counts
