"""Grade every sealed hypothesis using only trials whose results were first posted on/after its seal date."""
import json, os
from .analyze import load, build_rows
from .common import DATA
from .ledger import records
from .stats import mh

ALPHA = 0.05


def status(direction, res):
    if not res["k"]:
        return "awaiting"
    same = res["z"] < 0 if direction == "protective" else res["z"] > 0
    if res["p"] < ALPHA:
        return "confirmed" if same else "refuted"
    return "accruing"


def score(recs, df):
    off = df[~df.on_ind & (df.posted != "")]
    by_pair = {k: g for k, g in off.groupby(["key", "concept"])}
    out = []
    for r in recs:
        g = by_pair.get((r["agent_key"], r["event_concept"]))
        if g is not None:
            g = g[(g.posted >= r["sealed_on"]) & ~g.nct.isin(set(r["evidence"]["trial_ids"]))]
        rows = [] if g is None else list(zip(g.a, g.n1, g.c, g.n0))
        res = mh(rows)
        out.append({"id": r["id"], "status": status(r["direction"], res), "later_trials": res["k"],
                    "later": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in res.items()},
                    "later_trial_ids": sorted(set(g.nct)) if g is not None else []})
    return out


def main():
    comps, cond, mesh = load()
    df = build_rows(comps, cond, mesh)
    sc = score(records(), df)
    with open(os.path.join(DATA, "scores.json"), "w") as f:
        json.dump(sc, f)
    tally = {}
    for s in sc:
        tally[s["status"]] = tally.get(s["status"], 0) + 1
    print("scores", tally)
    return sc


if __name__ == "__main__":
    main()
