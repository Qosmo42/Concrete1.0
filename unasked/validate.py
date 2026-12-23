"""Backtest: hypotheses from trials posted before a cutoff, graded only by trials posted on/after it."""
import json, os, sys
import numpy as np
import pandas as pd
from .analyze import load, build_rows, pool
from .common import DATA
from .hypotheses import hypotheses

CUTOFFS = ("2016-01-01", "2019-01-01", "2021-01-01")
MAIN_CUTOFF = "2019-01-01"
COLS = ["key", "key_name", "concept", "concept_name", "direction", "k", "a", "c", "n1", "n0", "rr", "lo", "hi", "p",
        "q", "k_v", "a_v", "c_v", "n1_v", "n0_v", "rr_v", "lo_v", "hi_v", "p_v"]


def grade(hyp, later):
    sub = later[~later.on_ind].merge(hyp[["key", "concept"]], on=["key", "concept"])
    g = pool(sub) if len(sub) else pd.DataFrame(columns=["key", "concept", "k", "a", "c", "n1", "n0", "rr", "lo",
                                                         "hi", "z", "p"])
    return hyp.merge(g[["key", "concept", "k", "a", "c", "n1", "n0", "rr", "lo", "hi", "z", "p"]],
                     on=["key", "concept"], how="left", suffixes=("", "_v"))


def rates(gr, direction):
    t = gr[gr.k_v.fillna(0) > 0]
    same = (t.z_v < 0) if direction == "protective" else (t.z_v > 0)
    opp = (t.z_v > 0) if direction == "protective" else (t.z_v < 0)
    rep = same & (t.p_v < 0.05)
    return {"hypotheses": int(len(gr)), "testable": int(len(t)),
            "direction_rate": round(float(same.mean()), 4) if len(t) else None,
            "replicated": int(rep.sum()), "replication_rate": round(float(rep.mean()), 4) if len(t) else None,
            "contradicted": int((opp & (t.p_v < 0.05)).sum())}


def backtest(df, comps, cond, mesh, cutoff):
    early, late = df[df.posted < cutoff], df[df.posted >= cutoff]
    late = late[~late.nct.isin(set(early.nct))]
    hyp, sig = hypotheses(early, comps, cond, mesh)
    out = {"cutoff": cutoff, "discovery_trials": int(early.nct.nunique()), "later_trials": int(late.nct.nunique()),
           "pairs_tested": int(len(sig))}
    graded = {}
    for d in ("protective", "harmful"):
        graded[d] = grade(hyp[hyp.direction == d], late)
        out[d] = rates(graded[d], d)
    # chance reference: pairs passing every rule except significance (p > 0.5), graded identically
    pool_null = sig[sig.novel & (sig.k >= 2) & (sig.p > 0.5)]
    null = pool_null.sample(n=min(5000, len(pool_null)), random_state=0)
    tn = grade(null, late)
    tn = tn[tn.k_v.fillna(0) > 0]
    out["chance"] = {"pairs": int(len(tn)),
                     "protective_rate": round(float(((tn.z_v < 0) & (tn.p_v < 0.05)).mean()), 4),
                     "harmful_rate": round(float(((tn.z_v > 0) & (tn.p_v < 0.05)).mean()), 4)}
    for d, key in (("protective", "protective_rate"), ("harmful", "harmful_rate")):
        r = out[d]["replication_rate"]
        out[d]["lift_vs_chance"] = round(r / out["chance"][key], 2) if r and out["chance"][key] else None
    return out, graded


def main(*cutoffs):
    comps, cond, mesh = load()
    df = build_rows(comps, cond, mesh)
    os.makedirs(os.path.join(DATA, "backtest"), exist_ok=True)
    results = []
    for cutoff in cutoffs or CUTOFFS:
        out, graded = backtest(df, comps, cond, mesh, cutoff)
        results.append(out)
        for d, g in graded.items():
            g.sort_values("p")[COLS].to_csv(os.path.join(DATA, "backtest", f"{cutoff}_{d}.csv"), index=False)
        print(json.dumps(out), flush=True)
    with open(os.path.join(DATA, "backtest", "summary.json"), "w") as f:
        json.dump(results, f, indent=2)
    return results


if __name__ == "__main__":
    main(*sys.argv[1:])
