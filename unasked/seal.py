"""Seal every new hypothesis supported by trials posted before today. Nothing posted on/after today can have shaped it."""
import datetime as dt, sys
from .analyze import load, build_rows
from .hypotheses import hypotheses, Q, MIN_TRIALS
from .ledger import append_batch, hypothesis_id, records

METHOD = "unasked-1"


def claim(agent, event, direction):
    verb = "lowers" if direction == "protective" else "raises"
    return f"In future placebo-controlled trials, {agent} {verb} the rate of {event.lower()} versus control."


def to_record(r, date):
    f = lambda x: None if x != x else round(float(x), 6)  # noqa: E731
    return {"id": hypothesis_id(r.key, r.concept, r.direction), "sealed_on": date, "method": METHOD,
            "agent_key": r.key, "agent": r.key_name, "event_concept": r.concept, "event": r.concept_name,
            "direction": r.direction, "claim": claim(r.key_name, r.concept_name, r.direction),
            "rule": {"q_below": Q, "min_trials": MIN_TRIALS, "off_indication": True, "novel": True},
            "evidence": {"trials": int(r.k), "drug_events": int(r.a), "drug_at_risk": int(r.n1),
                         "control_events": int(r.c), "control_at_risk": int(r.n0), "rr": f(r.rr), "ci95": [f(r.lo), f(r.hi)],
                         "p": f(r.p), "q": f(r.q), "trial_ids": r.trials.split(",")}}


def main(date=None):
    date = date or dt.date.today().isoformat()
    comps, cond, mesh = load()
    df = build_rows(comps, cond, mesh)
    df = df[(df.posted != "") & (df.posted < date)]
    hyp, _ = hypotheses(df, comps, cond, mesh)
    known = {r["id"] for r in records()}
    new = [to_record(r, date) for r in hyp.itertuples() if hypothesis_id(r.key, r.concept, r.direction) not in known]
    link = append_batch(new, date)
    print(f"sealed {len(new)} new hypotheses on {date}" if link else f"batch for {date} already sealed")
    return link


if __name__ == "__main__":
    main(*sys.argv[1:])
