"""Grade one answer for one item. Deterministic: same text -> same result."""
import re

from lqg import sandbox
from lqg.checks import capped_score, score_checks
from lqg.extract import extract_code, extract_json, strip_reasoning

JSON_FOOTER = ("\n\nAnswer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands "
               "separators) for numeric fields, true/false for booleans, and null where null is required.")


def prompt_text(item) -> str:
    """The exact text sent to the model."""
    if item["kind"] == "json" and not item.get("require_strict"):
        return item["prompt"] + JSON_FOOTER
    return item["prompt"]


def _ensure_exports(code: str, names: list[str]) -> str:
    missing = []
    for n in names:
        if not re.fullmatch(r"[A-Za-z_$][\w$]*", n):
            continue
        if re.search(rf"export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+{re.escape(n)}\b", code):
            continue
        if re.search(rf"export\s*\{{[^}}]*\b{re.escape(n)}\b", code):
            continue
        missing.append(n)
    return code + ("\nexport { " + ", ".join(missing) + " };\n" if missing else "")


def grade_item(item, text: str | None) -> dict:
    """Score 0-1. Items flagged exact (the ultra tier) are all-or-nothing: anything short of
    fully correct scores 0, and the fraction that was right is kept in "partial"."""
    r = _grade(item, text)
    if item.get("exact"):
        r["partial"] = r["score"]
        r["score"] = 1.0 if r["score"] > 1 - 1e-9 else 0.0
    return r


def _grade(item, text: str | None) -> dict:
    text = text or ""
    kind = item["kind"]
    if kind == "json":
        obj, how = extract_json(text)
        earned, possible, res = score_checks(obj, item["checks"])
        if item.get("require_strict"):
            ok = how == "strict"
            res.insert(0, {"check": "reply is a bare JSON object (no fences/prose)", "ok": ok, "got": how, "w": 1.0})
            possible += 1
            earned += 1 if ok else 0
        return {"score": capped_score(earned, possible, res), "earned": earned, "possible": possible,
                "extraction": how, "checks": res}
    if kind == "text":
        clean = strip_reasoning(text)
        obj = {"text": clean} if clean else None
        earned, possible, res = score_checks(obj, item["checks"])
        return {"score": capped_score(earned, possible, res), "earned": earned, "possible": possible,
                "extraction": "text" if clean else "none", "checks": res}
    if kind == "code":
        code = extract_code(text, item["lang"], item["must_contain"])
        if code is None:
            return {"score": 0.0, "earned": 0, "possible": None, "extraction": "none",
                    "tests": {"stage": "extract", "detail": f"no {item['lang']} code block containing {item['must_contain']}"}}
        if item["lang"] in ("ts", "js"):
            code = _ensure_exports(code, item["must_contain"])
        r = sandbox.run_tests(item["lang"], code, item["test"])
        total = r.get("total") or 0
        return {"score": (r["passed"] / total) if total else 0.0, "earned": r["passed"], "possible": total or None,
                "extraction": "code", "tests": r}
    raise ValueError(kind)
