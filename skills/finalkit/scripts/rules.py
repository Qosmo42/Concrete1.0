"""Deterministic helpers for model-annotated evidence and study guides."""
import json
from decimal import Decimal, ROUND_HALF_UP, ROUND_FLOOR
from pathlib import Path

CONFIG = json.loads((Path(__file__).resolve().parents[1] /
                     "references/core/weights.json").read_text(encoding="utf8"))


def require(test, message):
    if not test:
        raise ValueError(message)


def label(value):
    return isinstance(value, str) and bool(value.strip())


def score(index):
    weights = CONFIG["weights"]
    cats = index["observable"]
    require(isinstance(cats, list) and len(set(cats)) == len(cats)
            and set(cats) <= weights.keys(), "Invalid or duplicate evidence categories")
    total = sum(weights[k] for k in cats)
    results = []
    seen = set()
    for point in index["points"]:
        key = point["id"]
        require(label(key) and key not in seen, "Missing or duplicate point ID")
        seen.add(key)
        row = dict(point)
        results.append(row)
        for flag in ("excluded", "required", "weak"):
            require(type(point.get(flag, False)) is bool, f"Invalid {flag} flag")
        if point.get("excluded"):
            row.update(score=None, raw=None, grade="excluded")
            continue
        evidence = point["evidence"]
        require(set(evidence) == set(cats), f"{key}: annotate every observable category")
        units = 0
        for category, item in evidence.items():
            v = item["value"]
            require(type(v) in (int, float) and v in (0, 0.5, 1)
                    and label(item["why"]), f"{key}: need 0, 0.5 or 1 and a reason")
            units += weights[category] * int(v * 2)
        if point.get("required"):
            require(evidence.get("teacher", {}).get("value") == 1,
                    f"{key}: mandatory needs explicit teacher evidence")
        if not units:
            row.update(score=None, raw=None, grade="unverified")
            continue
        raw = (units * 100 + total) // (2 * total)
        value = raw
        if point.get("required"):
            value = max(value, CONFIG["required_min"])
        elif point.get("weak") and evidence.get("teacher", {}).get("value", 0) < 1:
            value = min(value, CONFIG["weak_max"])
            row["limited"] = True
        grade = next(g for g, threshold in CONFIG["thresholds"].items() if value >= threshold)
        row.update(score=value, raw=raw, grade=grade)
    return results


def minimum(coursework, course_weight, exam_weight, target, floor=0, rounding="exact",
            maximum=100, kind="total", step=1):
    """Search the school's allowed mark grid with decimal arithmetic."""
    c, a, b, t, low, high, delta = (
        Decimal(str(x)) for x in (coursework, course_weight, exam_weight, target, floor, maximum, step))
    require(all(x.is_finite() for x in (c, a, b, t, low, high, delta)), "Use finite values")
    require(a >= 0 and b >= 0 and a + b == 100, "Weights must be nonnegative and sum to 100")
    require(0 <= c <= high and 0 <= low <= high and t >= 0 and 0 < delta <= high
            and high % delta == 0, "Check marks, maximum, threshold and step")
    require(kind in ("total", "exam") and rounding in ("exact", "half-up", "floor"),
            "Unknown target type or rounding")

    def meets(i):
        mark = i * delta
        value = (c * a + mark * b) / 100
        if kind == "exam":
            value = mark
        elif rounding != "exact":
            value = value.to_integral_value(rounding=ROUND_HALF_UP if rounding == "half-up" else ROUND_FLOOR)
        return mark >= low and value >= t

    left, right = 0, int(high / delta)
    if not meets(right):
        return {"status": "unreachable", "minimum": None}
    while left < right:
        mid = (left + right) // 2
        if meets(mid):
            right = mid
        else:
            left = mid + 1
    return {"status": "required" if left else "met", "minimum": float(left * delta)}


def validate(guide):
    require(label(guide["title"]) and isinstance(guide["sections"], list)
            and guide["sections"], "Guide needs a title and sections")
    qa = {"question": [], "answer": []}
    for section in guide["sections"]:
        require(label(section["heading"]) and label(section["feature"])
                and label(section["chapter"]), "Section needs heading, feature, chapter")
        require(isinstance(section["blocks"], list) and section["blocks"], "Empty section")
        for block in section["blocks"]:
            kind = block["type"]
            if kind == "table":
                rows = block["rows"]
                require(isinstance(rows, list) and len(rows) > 1
                        and all(isinstance(row, list) and len(row) == len(rows[0]) and row
                                and all(isinstance(s, str) for s in row) for row in rows),
                        "Table needs a header and rectangular text rows")
                continue
            require(kind in ("text", "formula", "question", "answer", "subhead")
                    and label(block["text"]), "Invalid block")
            if kind in qa:
                require(type(block["n"]) is int and label(block["point"]), "Need question number and point")
                qa[kind].append((block["n"], block["point"], section["chapter"]))
                if kind == "question":
                    require(block["origin"] in ("original", "adapted", "new"), "Unknown origin")
    require(qa["answer"] == qa["question"], "Answers must match questions in order, chapter and point")
    require([x[0] for x in qa["question"]] == list(range(1, 1 + len(qa["question"]))),
            "Use consecutive question numbers starting at 1")
    return len(qa["question"])
