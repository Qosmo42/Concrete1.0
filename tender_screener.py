#!/usr/bin/env python3
"""
Tender screener and ranker for a subcontract-delivery (arbitrage) business.

Pipeline:
  1. Load tenders (CSV or JSON).
  2. Optional local-LLM pass (Ollama) reads the free-text description and fills
     in what the structured data lacks (subcontracting allowed? uncapped
     liability? penalties? red flags?). Falls back to keyword rules if the LLM
     is off or unreachable.
  3. Hard knockouts (a bid that fails any of these is never worth writing).
  4. Economics: expected price, margin, win probability, financing cost,
     bid effort -> risk-adjusted expected value (EV).
  5. Composite 0-100 score, ranking, and a greedy pick of the best set of bids
     that fits your available bid-writing hours.

No third-party dependencies (standard library only).

Usage:
  python tender_screener.py sample_tenders.csv
  python tender_screener.py tenders.json --no-llm --hours 40 --out ranked.csv
"""

import argparse
import csv
import json
import math
import re
import sys
import urllib.request
from datetime import date, datetime
from pathlib import Path


# ----------------------------------------------------------------------------
# Loading
# ----------------------------------------------------------------------------

def load_config(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def to_bool(v):
    """Return True / False / None (unknown)."""
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    s = str(v).strip().lower()
    if s in ("1", "true", "yes", "y", "ja", "j"):
        return True
    if s in ("0", "false", "no", "n", "nee"):
        return False
    return None


def to_float(v, default=None):
    try:
        if v is None or str(v).strip() == "":
            return default
        return float(str(v).replace(",", "."))
    except ValueError:
        return default


def load_tenders(path):
    p = Path(path)
    if p.suffix.lower() == ".json":
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else data.get("tenders", [])
    with open(p, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def normalize(raw):
    """Coerce a raw row into typed fields. Unknown stays None."""
    certs = raw.get("required_certifications") or ""
    if isinstance(certs, list):
        cert_list = certs
    else:
        cert_list = [c.strip() for c in re.split(r"[;,]", certs) if c.strip()]

    dl = None
    if raw.get("deadline"):
        try:
            dl = datetime.strptime(str(raw["deadline"])[:10], "%Y-%m-%d").date()
        except ValueError:
            dl = None

    return {
        "id": str(raw.get("id", "")).strip(),
        "title": raw.get("title", ""),
        "buyer": raw.get("buyer", ""),
        "cpv": str(raw.get("cpv", "")).strip(),
        "value": to_float(raw.get("estimated_value"), 0.0),
        "deadline": dl,
        "quality_weight": to_float(raw.get("quality_weight_pct"), 40.0),
        "subcontracting_allowed": to_bool(raw.get("subcontracting_allowed")),
        "turnover_multiple": to_float(raw.get("required_turnover_multiple"), 0.0),
        "certs": cert_list,
        "payment_days": to_float(raw.get("payment_terms_days"), 30.0),
        "duration_months": to_float(raw.get("duration_months"), 12.0),
        "framework": bool(to_bool(raw.get("framework"))),
        "expected_bidders": to_float(raw.get("expected_bidders")),
        "sub_cost_pct": to_float(raw.get("est_sub_cost_pct")),
        "liability_uncapped": to_bool(raw.get("liability_uncapped")),
        "penalty_severity": (raw.get("penalty_severity") or "").strip().lower() or None,
        "description": raw.get("description", "") or "",
        "url": raw.get("url", ""),
        "red_flags": [],
        "niche_fit": None,
        "llm_summary": "",
        "notes": [],
    }


# ----------------------------------------------------------------------------
# Text understanding: local LLM with keyword fallback
# ----------------------------------------------------------------------------

LLM_PROMPT = """You are screening a Dutch/EU public tender for a company that wins
contracts and delivers them through subcontractors. Read the tender text and
answer ONLY with one JSON object, no prose, with exactly these keys:

  "subcontracting_allowed": true | false | null   (null if the text does not say)
  "liability_uncapped": true | false | null
  "penalty_severity": "low" | "medium" | "high" | null
  "required_certifications": [list of strings]
  "red_flags": [short strings, e.g. "incumbent supplier", "unrealistic deadline",
                "must be on site 5 days a week", "vague scope", "personal delivery required"]
  "niche_fit": integer 0-10  (10 = commodity service that is easy to subcontract)
  "summary": one sentence

Tender title: {title}
Tender text:
{text}
"""


def llm_extract(t, cfg):
    llm = cfg["llm"]
    payload = json.dumps({
        "model": llm["model"],
        "prompt": LLM_PROMPT.format(title=t["title"], text=t["description"][:6000]),
        "stream": False,
        "format": "json",
        "options": {"temperature": 0},
    }).encode()
    req = urllib.request.Request(llm["endpoint"], data=payload,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=llm.get("timeout_seconds", 120)) as r:
        body = json.loads(r.read().decode())
    return json.loads(body["response"])


KEYWORD_RULES = [
    # (regex, flag text)
    (r"geen onderaanneming|onderaanneming (is )?niet toegestaan|subcontracting (is )?(not|prohibited)",
     "subcontracting prohibited"),
    (r"onbeperkte aansprakelijkheid|unlimited liability|uncapped liability", "uncapped liability"),
    (r"persoonlijk(e)? uitvoering|personally perform|own staff only|eigen personeel", "personal delivery"),
    (r"incumbent|huidige leverancier|current supplier", "incumbent supplier"),
    (r"dagelijks aanwezig|on[- ]?site (daily|5 days)|vijf dagen per week", "heavy on-site presence"),
    (r"boete(s)? (van|per)|penalt(y|ies) (of|per)", "penalty clause"),
]


def keyword_extract(t):
    txt = (t["title"] + " " + t["description"]).lower()
    out = {"red_flags": [], "subcontracting_allowed": None,
           "liability_uncapped": None, "penalty_severity": None}
    for pattern, flag in KEYWORD_RULES:
        if re.search(pattern, txt):
            out["red_flags"].append(flag)
    if "subcontracting prohibited" in out["red_flags"]:
        out["subcontracting_allowed"] = False
    elif re.search(r"onderaanneming|onderaannemer|subcontract", txt):
        out["subcontracting_allowed"] = True
    if "uncapped liability" in out["red_flags"]:
        out["liability_uncapped"] = True
    if "penalty clause" in out["red_flags"]:
        out["penalty_severity"] = "medium"
    return out


def enrich(t, cfg, use_llm):
    """Fill unknown fields from text. Structured data always wins over text."""
    data, source = None, "keywords"
    if use_llm and t["description"]:
        try:
            data = llm_extract(t, cfg)
            source = "llm"
        except Exception as e:  # LLM down, bad JSON, timeout...
            t["notes"].append(f"LLM unavailable ({type(e).__name__}); used keyword rules")
    if data is None:
        data = keyword_extract(t)

    if t["subcontracting_allowed"] is None:
        t["subcontracting_allowed"] = to_bool(data.get("subcontracting_allowed"))
    if t["liability_uncapped"] is None:
        t["liability_uncapped"] = to_bool(data.get("liability_uncapped"))
    if not t["penalty_severity"]:
        sev = data.get("penalty_severity")
        t["penalty_severity"] = sev if sev in ("low", "medium", "high") else None
    for c in data.get("required_certifications") or []:
        if c not in t["certs"]:
            t["certs"].append(c)
    t["red_flags"] = list(data.get("red_flags") or [])
    nf = to_float(data.get("niche_fit"))
    t["niche_fit"] = nf if nf is not None else None
    t["llm_summary"] = data.get("summary", "") if source == "llm" else ""
    t["enrich_source"] = source


# ----------------------------------------------------------------------------
# Knockouts
# ----------------------------------------------------------------------------

def knockouts(t, cfg, today):
    """Return list of reasons this tender is rejected (empty = passes)."""
    co, ko = cfg["company"], cfg["knockouts"]
    why = []

    if t["deadline"] is None:
        why.append("no deadline given")
    else:
        days = (t["deadline"] - today).days
        if days < ko["min_days_to_deadline"]:
            why.append(f"deadline too close ({days} days)")

    if not (co["min_contract_value"] <= t["value"] <= co["max_contract_value"]):
        why.append(f"value EUR {t['value']:,.0f} outside {co['min_contract_value']:,}-{co['max_contract_value']:,}")

    if t["cpv"] and co["niche_cpv_prefixes"] and not any(t["cpv"].startswith(p) for p in co["niche_cpv_prefixes"]):
        why.append(f"CPV {t['cpv']} outside niche")

    if ko["require_subcontracting_allowed"] and t["subcontracting_allowed"] is False:
        why.append("subcontracting not allowed")

    if t["turnover_multiple"] and t["turnover_multiple"] * t["value"] > co["annual_turnover"] * ko["max_turnover_multiple_of_company"]:
        why.append("required turnover exceeds your annual turnover")

    missing = [c for c in t["certs"] if c.lower() not in [x.lower() for x in co["certifications"]]]
    if missing and t["subcontracting_allowed"] is not True:
        why.append(f"missing certifications {missing} and no subcontractor route")
    elif missing:
        t["notes"].append(f"needs subcontractor to cover: {', '.join(missing)}")

    if t["payment_days"] and t["payment_days"] > ko["max_payment_terms_days"]:
        why.append(f"payment terms {t['payment_days']:.0f} days")

    if ko["reject_uncapped_liability"] and t["liability_uncapped"] is True:
        why.append("uncapped liability")

    return why


# ----------------------------------------------------------------------------
# Economics
# ----------------------------------------------------------------------------

def expected_bidders(t, cfg):
    if t["expected_bidders"]:
        return t["expected_bidders"]
    wp = cfg["win_probability"]
    tiers = sorted((float(k), v) for k, v in wp["bidders_by_value"].items())
    for threshold, n in tiers:
        if t["value"] <= threshold:
            return n
    return tiers[-1][1] if tiers else wp["default_expected_bidders"]


def economics(t, cfg):
    e, wp, rk, ef = cfg["economics"], cfg["win_probability"], cfg["risk"], cfg["bid_effort_hours"]
    co = cfg["company"]

    price_w = 100.0 - t["quality_weight"]
    # We shave the price in proportion to how much price counts in the award.
    discount = e["max_price_discount_pct"] / 100.0 * (price_w / 100.0)
    bid_price = t["value"] * (1 - discount)

    sub_pct = (t["sub_cost_pct"] if t["sub_cost_pct"] else e["default_sub_cost_pct"]) / 100.0
    sub_cost = t["value"] * sub_pct
    overhead = bid_price * e["overhead_pct"] / 100.0

    penalty_pct = rk["penalty_severity_cost_pct"].get(t["penalty_severity"] or "low", 0.0) / 100.0
    expected_penalty = bid_price * penalty_pct

    # Financing: we pay subs before buyer pays us.
    gap_days = max(0.0, t["payment_days"] - e["subcontractor_payment_days"])
    financing = bid_price * (e["cost_of_capital_pct"] / 100.0) * gap_days / 365.0

    profit = bid_price - sub_cost - overhead - expected_penalty - financing
    margin_pct = profit / bid_price * 100.0 if bid_price else 0.0

    # Win probability: base 1/N, boosted when quality counts (our bid-writing edge).
    n = expected_bidders(t, cfg)
    base = 1.0 / (n + 0.0)
    p = base * (1 + wp["quality_edge"] * t["quality_weight"] / 100.0)
    p = min(wp["max_p"], max(wp["min_p"], p))

    # Risk haircut
    haircut = len(t["red_flags"]) * rk["per_red_flag_penalty"]
    if t["subcontracting_allowed"] is None:
        haircut += rk["unknown_subcontracting_penalty"]
    haircut = min(rk["max_risk_haircut"], haircut)

    # Frameworks: more value over the term than the first call-off alone.
    repeat = e["framework_repeat_multiplier"] if t["framework"] else 1.0

    hours = (ef["base"] + ef["per_quality_weight_point"] * t["quality_weight"]
             + ef["per_required_certification"] * len(t["certs"])
             + (ef["framework_extra"] if t["framework"] else 0))
    bid_cost = hours * co["bid_hourly_rate"]

    ev = p * profit * repeat * (1 - haircut) - bid_cost
    t.update(dict(bid_price=bid_price, profit=profit, margin_pct=margin_pct, p_win=p,
                  haircut=haircut, bid_hours=hours, bid_cost=bid_cost, ev=ev,
                  ev_per_hour=ev / hours if hours else 0.0, financing=financing,
                  n_bidders=n))


# ----------------------------------------------------------------------------
# Composite score
# ----------------------------------------------------------------------------

def clamp01(x):
    return max(0.0, min(1.0, x))


def composite(tenders, cfg):
    """Min-max style scaling for EV/hour across the candidate set; fixed scales elsewhere."""
    w = cfg["composite_weights"]
    ko = cfg["knockouts"]
    evh = [t["ev_per_hour"] for t in tenders]
    lo, hi = (min(evh), max(evh)) if evh else (0, 1)

    for t in tenders:
        s_ev = clamp01((t["ev_per_hour"] - lo) / (hi - lo)) if hi > lo else 0.5
        s_margin = clamp01((t["margin_pct"] - ko["min_gross_margin_pct"]) / 18.0)  # 12% -> 0, 30% -> 1
        s_p = clamp01(t["p_win"] / cfg["win_probability"]["max_p"])
        s_cash = clamp01(1 - (t["payment_days"] - 15) / 45.0)
        s_strat = 0.0
        if t["framework"]:
            s_strat += 0.6
        s_strat += clamp01((t["duration_months"] or 0) / 36.0) * 0.4
        s_fit = (t["niche_fit"] / 10.0) if t["niche_fit"] is not None else 0.5

        t["score"] = 100 * (w["risk_adjusted_ev_per_hour"] * s_ev + w["gross_margin"] * s_margin
                            + w["win_probability"] * s_p + w["cash_flow"] * s_cash
                            + w["strategic_value"] * s_strat + w["niche_fit"] * s_fit)


# ----------------------------------------------------------------------------
# Selection under an hours budget
# ----------------------------------------------------------------------------

def pick_within_budget(ranked, hours):
    chosen, used = [], 0.0
    for t in sorted(ranked, key=lambda x: x["ev_per_hour"], reverse=True):
        if t["ev"] <= 0:
            continue
        if used + t["bid_hours"] <= hours:
            chosen.append(t)
            used += t["bid_hours"]
    return chosen, used


# ----------------------------------------------------------------------------
# Output
# ----------------------------------------------------------------------------

def fmt_eur(x):
    return f"EUR {x:,.0f}"


def print_report(passed, rejected, chosen, used, hours):
    print("\n=== RANKED BIDS (passed all knockouts) ===")
    if not passed:
        print("None passed.")
    for i, t in enumerate(passed, 1):
        mark = "*" if t in chosen else " "
        print(f"{mark}{i:>2}. [{t['id']}] {t['title'][:55]}")
        print(f"      score {t['score']:.0f}/100 | EV {fmt_eur(t['ev'])} | EV/hr {fmt_eur(t['ev_per_hour'])} | "
              f"P(win) {t['p_win']*100:.0f}% | margin {t['margin_pct']:.1f}% | "
              f"profit if won {fmt_eur(t['profit'])} | effort {t['bid_hours']:.0f}h")
        extras = t["red_flags"] + t["notes"]
        if extras:
            print(f"      watch: {'; '.join(extras)}")
        if t["llm_summary"]:
            print(f"      llm: {t['llm_summary']}")

    print(f"\n* = recommended within {hours:.0f} bid hours (uses {used:.0f}h, "
          f"combined EV {fmt_eur(sum(t['ev'] for t in chosen))})")

    print("\n=== REJECTED ===")
    for t in rejected:
        print(f"  [{t['id']}] {t['title'][:50]}: {'; '.join(t['reject_reasons'])}")


def write_csv(path, passed, rejected):
    cols = ["id", "title", "buyer", "status", "score", "ev", "ev_per_hour", "p_win", "margin_pct",
            "profit", "bid_price", "bid_hours", "red_flags", "reject_reasons", "url"]
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for t in passed:
            w.writerow({**{c: t.get(c, "") for c in cols}, "status": "bid candidate",
                        "red_flags": "; ".join(t["red_flags"]), "reject_reasons": ""})
        for t in rejected:
            w.writerow({**{c: t.get(c, "") for c in cols}, "status": "rejected",
                        "red_flags": "; ".join(t["red_flags"]),
                        "reject_reasons": "; ".join(t["reject_reasons"])})


# ----------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tenders", help="CSV or JSON file of tenders")
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--no-llm", action="store_true", help="skip the local LLM, use keyword rules")
    ap.add_argument("--hours", type=float, help="bid-writing hours available (overrides config)")
    ap.add_argument("--today", help="override today's date (YYYY-MM-DD), useful for testing")
    ap.add_argument("--out", help="write full results to this CSV")
    args = ap.parse_args()

    cfg = load_config(args.config)
    today = datetime.strptime(args.today, "%Y-%m-%d").date() if args.today else date.today()
    hours = args.hours or cfg["company"]["hours_available_per_period"]
    use_llm = cfg["llm"]["enabled"] and not args.no_llm

    tenders = [normalize(r) for r in load_tenders(args.tenders)]
    passed, rejected = [], []
    for t in tenders:
        enrich(t, cfg, use_llm)
        why = knockouts(t, cfg, today)
        economics(t, cfg)
        if t["margin_pct"] < cfg["knockouts"]["min_gross_margin_pct"]:
            why.append(f"margin {t['margin_pct']:.1f}% below floor")
        if why:
            t["reject_reasons"] = why
            rejected.append(t)
        else:
            passed.append(t)

    composite(passed, cfg)
    passed.sort(key=lambda x: x["score"], reverse=True)
    chosen, used = pick_within_budget(passed, hours)

    print_report(passed, rejected, chosen, used, hours)
    if args.out:
        write_csv(args.out, passed, rejected)
        print(f"\nFull results written to {args.out}")


if __name__ == "__main__":
    sys.exit(main())
