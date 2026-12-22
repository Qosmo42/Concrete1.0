"""Write the golden values for the browser-side range backtests.

Reads the published ``risk_dashboard.json``, rebuilds each breach series for a set of
date ranges exactly as ``frontend/src/lib/backtest.ts`` does (days with a published VaR
and a return; breach = a published breach date), and runs the Python tests from
``risk_engine.backtesting.tests`` on it. The frontend test suite checks that the
TypeScript port reproduces these values.

    cd backend && python scripts/backtest_golden.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
from risk_engine.backtesting import tests  # noqa: E402

REPO = BACKEND.parent
SRC = REPO / "frontend" / "public" / "data" / "risk_dashboard.json"
OUT = REPO / "frontend" / "src" / "test" / "golden_backtests.json"


def ranges(d: dict) -> list[dict]:
    s, e = d["margin"]["oos_start"], d["margin"]["oos_end"]
    end = pd.Timestamp(e)
    out = [
        {"label": "full out-of-sample", "start": s, "end": e},
        {"label": "calendar 2021", "start": "2021-01-01", "end": "2021-12-31"},
        {"label": "2022 to mid-2023", "start": "2022-01-01", "end": "2023-06-30"},
        {"label": "Adani / Hindenburg window", "start": "2023-01-16", "end": "2023-02-28"},
        {"label": "last 12 months", "start": (end - pd.DateOffset(years=1)).strftime("%Y-%m-%d"), "end": e},
        {"label": "straddles out-of-sample start", "start": "2020-06-01", "end": "2021-03-31"},
        {"label": "five days", "start": "2022-03-01", "end": "2022-03-07"},
    ]
    return out


def series(inst: dict, model: str, level: float, r: dict) -> list[bool]:
    s = inst["series"]
    v = s["var99_pct" if level == 0.99 else "var95_pct"][model]
    hits = set(s["breach_dates_99" if level == 0.99 else "breach_dates_95"][model])
    return [d in hits for d, var, ret in zip(s["dates"], v, s["ret_pct"])
            if r["start"] <= d <= r["end"] and var is not None and ret is not None]


def main() -> int:
    d = json.loads(SRC.read_text())
    cases = []
    for inst in d["margin"]["instruments"]:
        for model in ("garch_t", "ewma", "hist21", "hs500"):
            for level in (0.99, 0.95):
                for r in ranges(d):
                    b = series(inst, model, level, r)
                    if len(b) < 2:
                        continue
                    bs = pd.Series(b)
                    p = 1 - level
                    k, c, cc = tests.kupiec(bs, p), tests.christoffersen_independence(bs), tests.conditional_coverage(bs, p)
                    cases.append({"instrument": inst["name"], "model": model, "level": level, "range": r,
                                  "days": len(b), "breaches": int(sum(b)),
                                  "kupiec": [k.statistic, k.p_value], "christoffersen": [c.statistic, c.p_value],
                                  "conditional_coverage": [cc.statistic, cc.p_value]})
    OUT.write_text(json.dumps({"source": "frontend/public/data/risk_dashboard.json",
                               "generated_at_utc": d["metadata"]["generated_at_utc"], "cases": cases}, indent=1))
    print(f"wrote {OUT} ({len(cases)} cases)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
