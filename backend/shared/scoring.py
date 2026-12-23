WEIGHTS = dict(completeness=25, validity=25, uniqueness=20, consistency=15, statistical=15)


def score(results):
    dims = {}
    for name in WEIGHTS:
        values = [
            100 - x["failure_percentage"]
            for x in results
            if x["category"] == name and x["status"] != "NA"
        ]
        dims[name] = sum(values) / len(values) if values else None
    w = {k: v for k, v in WEIGHTS.items() if dims[k] != None}
    value = round(sum(dims[k] * v for k, v in w.items()) / sum(w.values()), 4) if w else None
    band = (
        ["Poor", "Needs Attention", "Good", "Excellent"][sum(value >= t for t in (70, 80, 90))]
        if w
        else "Unavailable"
    )
    return dict(
        dimensions=dims,
        quality_score=value,
        band=band,
        rules_passed=sum(x["status"] == "PASS" for x in results),
        rules_failed=sum(x["status"] == "FAIL" for x in results),
    )
