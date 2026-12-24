import re
from collections import Counter

REF = re.compile(r"\b[A-Z]{1,3}[0-9]+\b")


def summarize_drc(report: dict) -> dict:
    viol = report.get("violations", []) or []
    sev = Counter(v.get("severity") for v in viol)
    active = [v for v in viol if v.get("severity") != "ignore"]
    types = Counter(v["type"] for v in active)
    refs = Counter(m for v in active for it in v.get("items", []) for m in REF.findall(it.get("description", "")))
    unc = len(report.get("unconnected_items", []) or [])
    par = len(report.get("schematic_parity", []) or [])
    return {
        "errors": sev["error"], "warnings": sev["warning"], "ignored": sev["ignore"],
        "unconnected": unc, "parity": par,
        "by_type": [[t, n] for t, n in sorted(types.items(), key=lambda x: (-x[1], x[0]))],
        "top_refs": [[r, n] for r, n in sorted(refs.items(), key=lambda x: (-x[1], x[0]))[:3]],
        "exit_code": 1 if (sev["error"] or unc or par) else 0,
    }
