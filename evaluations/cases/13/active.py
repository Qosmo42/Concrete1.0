def visible(rows):
    return [r for r in rows if r["age_days"] <= 30]


def count(rows):
    return len(visible(rows))
