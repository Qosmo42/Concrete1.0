"""Build the validated dashboard JSON.

    cd backend && python -m risk_engine.build [--out PATH]

Runs Module A (margin risk) and Module B (peer risk), validates the result against
``schemas.dashboard.RiskDashboard`` and writes ``frontend/public/data/risk_dashboard.json``.

Data vintage: the ``current`` snapshot (``backend/data/current``, written by
``scripts/fetch_current.py``) when it exists, otherwise the frozen ``reference``
snapshot. ``--vintage`` forces one.
"""
from __future__ import annotations

import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from . import config, margin_pipeline, peer_pipeline
from .clustering import tiers as tiers_mod
from .clustering import watchlist as wl_mod
from .clustering.features import FEATURES, window_prices, window_returns
from .data import snapshot
from .reference import sectors as sector_ref
from .reporting import observations
from .schemas.dashboard import SCHEMA_VERSION, RiskDashboard
from .stress import windows as sw

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
DEFAULT_OUT = REPO / "frontend" / "public" / "data" / "risk_dashboard.json"
REPRO = BACKEND / "data" / "reference" / "reproduction_results.json"

DISCLAIMER = ("This project is an illustrative research prototype using historical equity data. It is not a "
              "production clearing-house margin methodology, regulatory model or investment recommendation.")

SOURCES = [
    {"name": "GARCH-Volatility-Estimation", "url": "https://github.com/upspal/GARCH-Volatility-Estimation",
     "commit": "2b937865d9054cab9338775f936a0d3457307efb",
     "role": "GARCH(1,1)-t, EWMA and historical-volatility forecasting; 99%/95% VaR backtesting",
     "licence": "No licence file; referenced, not redistributed"},
    {"name": "K-Means-on-Stocks", "url": "https://github.com/upspal/K-Means-on-Stocks",
     "commit": "8d5d79c59aab0944c8ed1bee70c6191fe84c5197",
     "role": "Yearly K-means (k=4) clustering of NIFTY 50 stocks on return/risk features",
     "licence": "No licence file; referenced, not redistributed"},
]

REPRO_DESCRIPTIONS = {
    "garch_t_99_avg_breach_rate_pct": "GARCH(1,1)-t 99% VaR average breach rate (%)",
    "ewma_99_avg_breach_rate_pct": "EWMA-normal 99% VaR average breach rate (%)",
    "garch_t_99_pass_both": "GARCH-t: Kupiec and Christoffersen both pass (of 4)",
    "ewma_99_pass_both": "EWMA-normal: Kupiec and Christoffersen both pass (of 4)",
    "qlike_gain_vs_hist21_avg_pct": "QLIKE forecast-loss reduction vs 21-day historical vol (%)",
    "kmeans_k4_2024_cluster_sharpe": "K-means k=4, window 2024: highest cluster-average Sharpe",
}

def limitations(margin: dict, peer: dict, vintage: str) -> list[str]:
    days = margin["instruments"][0]["backtests"][0]["days"]
    s, e = pd.Timestamp(margin["oos_start"]), pd.Timestamp(margin["oos_end"])
    out = [
        "The margin proxy is 1-day 99% VaR scaled by sqrt(2) for an assumed 2-day margin period of risk. It is "
        "illustrative only. It omits liquidity and concentration add-ons, portfolio offsets, stress add-ons, "
        "anti-procyclicality tools and the governance of a real CCP initial-margin model.",
        f"Module A covers four large-cap NSE stocks (TCS, Infosys, Asian Paints, Bajaj Finance) and a {days}-day "
        f"out-of-sample period ({s:%B %Y} to {e:%B %Y}). Results may not generalise to other instruments "
        "or periods.",
        "The COVID-19 window predates the out-of-sample period. For it, out-of-sample VaR, breaches and margin "
        "proxy are unavailable, and only in-sample or benchmark volatility is shown.",
        "The Christoffersen test used is the independence test (1 df), as in the original research. The joint "
        "conditional-coverage test is reported separately for reference.",
        "EWMA variances before the out-of-sample start are seeded with the variance of the first 500 returns and "
        "therefore contain look-ahead. They are shown for context only and never backtested.",
        "Peer-risk features use dividend-adjusted closes and restore Tata Motors from its post-demerger ticker "
        "(owner decision A). The published K-means figure 3.07 reproduces as 3.0628.",
        "Each yearly K-means model is estimated independently. Cluster ids are arbitrary, tiers rank risk only "
        "within a window, and display colours are aligned across years for readability only.",
        "Sector labels are a manually transcribed reference table and are not part of the original research.",
        "Price data comes from Yahoo Finance (snapshot dated in the provenance section) and may contain vendor "
        "errors or later revisions.",
    ]
    if vintage == "current":
        excl = sorted({x["ticker"] for w in peer["windows"] for x in w["excluded"]})
        partial = [w["name"] for w in peer["windows"] if w["partial"]]
        out.append("Results beyond the published research period (Module A from 2025, peer windows named 2025 and later) "
                   "extend the original method to newer data and have no published counterpart. The "
                   "universe is the original fixed 50-stock list, not the current index membership.")
        if partial:
            out.append(f"Peer window {', '.join(partial)} is year to date: its features cover a part year and are "
                       "not directly comparable with full-year windows.")
        if excl:
            out.append(f"{', '.join(excl)} is excluded from peer windows that contain an unadjusted corporate "
                       "action in the Yahoo series (see provenance); no adjustment factor is estimated.")
    return out




# --------------------------------------------------------------------------- helpers
def num(x, nd: int = 6):
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, nd)


def series_list(s: pd.Series, index: pd.DatetimeIndex, nd: int = 4) -> list:
    s = s.reindex(index)
    return [num(v, nd) for v in s.to_numpy()]


def iso(d) -> str:
    return pd.Timestamp(d).strftime("%Y-%m-%d")


def interpret(b: dict) -> str:
    exp = 100 * (1 - b["level"])
    k, c = b["kupiec"], b["christoffersen"]
    cov = ("coverage consistent with the VaR level" if k["passed"] else
           ("too many breaches: coverage rejected" if b["breach_rate_pct"] > exp else
            "too few breaches: VaR conservative, coverage rejected"))
    ind = ("no evidence of breach clustering" if c["passed"] else "breaches cluster: independence rejected")
    return (f"Breach rate {b['breach_rate_pct']:.2f}% vs {exp:.0f}% expected; {cov} (Kupiec p = {k['p_value']:.3f}); "
            f"{ind} (Christoffersen p = {c['p_value']:.3f}).")


# --------------------------------------------------------------------------- module A
def stress_for_instrument(res: margin_pipeline.InstrumentResult, w: sw.StressWindow) -> dict:
    r = sw.extract(res.returns, w)
    oos = sw.extract(res.oos, w)
    have_oos = len(oos) > 0
    cum = num(100 * (math.exp(r.sum() / 100) - 1), 4) if len(r) else None
    vol = {
        "garch_t": num(np.sqrt(oos["garch_var"]).max() * math.sqrt(config.TRADING_DAYS), 4) if have_oos else None,
        "garch_insample": num(sw.extract(res.full_fit.conditional_vol_pct, w).max() * math.sqrt(config.TRADING_DAYS), 4)
        if len(r) else None,
        "ewma": num(np.sqrt(sw.extract(res.ewma_var_full, w)).max() * math.sqrt(config.TRADING_DAYS), 4) if len(r) else None,
        "hist21": num(np.sqrt(sw.extract(res.hist_var_full, w)).max() * math.sqrt(config.TRADING_DAYS), 4)
        if len(r) else None,
    }
    breaches, mchange = {}, {}
    for m in margin_pipeline.MODELS:
        if not have_oos:
            breaches[m], mchange[m] = None, None
            continue
        b = res.breach[(m, 0.99)]
        breaches[m] = int(sw.extract(b, w).sum())
        mg = res.margin[m].dropna()
        before = mg.loc[:pd.Timestamp(w.start) - pd.Timedelta(days=1)]
        inside = sw.extract(mg, w)
        mchange[m] = (num(100 * (inside.max() / before.iloc[-1] - 1), 4)
                      if len(before) and len(inside) else None)
    if have_oos:
        note = ("Window inside the out-of-sample period: all model outputs available. Margin change = peak "
                "margin proxy inside the window vs the last value before it.")
    else:
        note = ("Window precedes the out-of-sample period (starts "
                f"{iso(res.oos.index[0])}): out-of-sample VaR, breaches and margin proxy are unavailable (null). "
                "garch_insample uses full-sample parameters (look-ahead) and is context only.")
    worst = r.idxmin() if len(r) else None
    return {"window": w.key, **sw.coverage(res.returns.index, w), "oos_observations": int(len(oos)),
            "cumulative_return_pct": cum, "worst_day": iso(worst) if worst is not None else None,
            "worst_return_pct": num(r.min(), 4) if len(r) else None, "peak_vol_ann_pct": vol,
            "breaches_99": breaches, "margin_change_pct": mchange, "note": note}


def instrument_json(res: margin_pipeline.InstrumentResult) -> dict:
    idx = res.returns.index
    ann = math.sqrt(config.TRADING_DAYS)
    f = res.full_fit
    vol = {
        "garch_t": series_list(np.sqrt(res.oos["garch_var"]) * ann, idx),
        "garch_insample": series_list(f.conditional_vol_pct * ann, idx),
        "ewma": series_list(np.sqrt(res.ewma_var_full) * ann, idx),
        "hist21": series_list(np.sqrt(res.hist_var_full) * ann, idx),
    }
    var99 = {m: series_list(res.var[(m, 0.99)], idx) for m in margin_pipeline.MODELS}
    var95 = {m: series_list(res.var[(m, 0.95)], idx) for m in margin_pipeline.MODELS}
    margin = {m: series_list(res.margin[m], idx) for m in margin_pipeline.MODELS}
    bd99 = {m: [iso(d) for d, x in res.breach[(m, 0.99)].items() if x] for m in margin_pipeline.MODELS}
    bd95 = {m: [iso(d) for d, x in res.breach[(m, 0.95)].items() if x] for m in margin_pipeline.MODELS}

    material = []
    for m in ("garch_t", "ewma"):
        b = res.breach[(m, 0.99)]
        for d in b.index[b.to_numpy()]:
            ret, var = float(res.oos.loc[d, "ret"]), float(res.var[(m, 0.99)].loc[d])
            material.append({"date": iso(d), "model": m, "level": 0.99, "return_pct": num(ret, 4),
                             "var_pct": num(var, 4), "excess_loss_pct": num(-ret - var, 4)})
    material.sort(key=lambda x: -x["excess_loss_pct"])

    backtests = []
    for b in res.backtests:
        bb = {**b, "expected_breaches": num(b["expected_breaches"], 4), "breach_rate_pct": num(b["breach_rate_pct"], 6)}
        for t in ("kupiec", "christoffersen", "conditional_coverage"):
            bb[t] = {**b[t], "statistic": num(b[t]["statistic"], 6), "p_value": num(b[t]["p_value"], 6)}
        bb["interpretation"] = interpret(bb)
        backtests.append(bb)

    def mm(d):
        return {k: (num(v, 6) if isinstance(v, float) else v) for k, v in d.items()}

    events = {m: [{"start": iso(e["start"]), "peak_date": iso(e["peak_date"]),
                   "max_5d_increase": num(e["max_5d_increase"]), "margin_at_peak_pct": num(e["margin_at_peak_pct"], 4),
                   "days": int(e["days"])} for _, e in res.margin_events[m].iterrows()]
              for m in margin_pipeline.MODELS}
    acc = res.accuracy
    return {
        "name": res.name, "ticker": res.ticker,
        "full_sample": {"omega": num(f.omega), "alpha": num(f.alpha), "beta": num(f.beta), "mu": num(f.mu),
                        "nu": num(f.nu), "p_alpha": num(f.p_alpha), "p_beta": num(f.p_beta),
                        "persistence": num(f.persistence), "half_life_days": num(f.half_life_days, 4),
                        "long_run_vol_ann_pct": num(f.long_run_vol_ann_pct, 4), "converged": bool(f.converged)},
        "jumps": [{"date": iso(d), "return_pct": num(row["return_pct"], 4), "price_ratio": num(row["price_ratio"], 4)}
                  for d, row in res.jumps.iterrows()],
        "series": {"dates": [iso(d) for d in idx], "ret_pct": series_list(res.returns, idx), "vol_ann_pct": vol,
                   "var99_pct": var99, "var95_pct": var95, "margin_pct": margin,
                   "breach_dates_99": bd99, "breach_dates_95": bd95},
        "backtests": backtests,
        "accuracy": {"mse": {k: num(v) for k, v in acc["mse"].items()},
                     "qlike": {k: num(v) for k, v in acc["qlike"].items()},
                     **{k: {kk: (num(vv) if isinstance(vv, float) else vv) for kk, vv in acc[k].items()}
                        for k in ("vs_ewma", "vs_hist21")}},
        "margin_metrics": {m: mm(v) for m, v in res.margin_metrics.items()},
        "margin_events": events,
        "material_breaches": material,
        "stress": [stress_for_instrument(res, w) for w in sw.STRESS_WINDOWS],
    }


def stress_peer_observations(vintage: str = "reference") -> list[dict]:
    """Realised behaviour of the Adani group stocks present in the K-means universe."""
    panel = snapshot.kmeans_close_panel("accepted", vintage)
    out = []
    w = next(x for x in sw.STRESS_WINDOWS if x.key == "adani_hindenburg")
    for t in ("ADANIENT.NS", "ADANIPORTS.NS"):
        if t not in panel:
            continue
        p = panel[t].dropna()
        before = p.loc[:pd.Timestamp(w.start) - pd.Timedelta(days=1)]
        inside = sw.extract(p, w)
        if inside.empty or before.empty:
            continue
        path = pd.concat([before.iloc[-1:], inside])
        r = path.pct_change().dropna()
        dd = (path / path.cummax() - 1).min()
        out.append({"window": w.key, "ticker": t, "sector": sector_ref.sector_of(t), "observations": int(len(inside)),
                    "cumulative_return_pct": num(100 * (path.iloc[-1] / path.iloc[0] - 1), 4),
                    "worst_day": iso(r.idxmin()), "worst_return_pct": num(100 * r.min(), 4),
                    "max_drawdown_pct": num(100 * dd, 4)})
    return out


def margin_module(results: dict[str, margin_pipeline.InstrumentResult], vintage: str = "reference") -> dict:
    instruments = [instrument_json(r) for r in results.values()]
    summary = []
    for m in margin_pipeline.MODELS:
        for level in config.VAR_LEVELS:
            bs = [b for i in instruments for b in i["backtests"] if b["model"] == m and b["level"] == level]
            summary.append({"model": m, "level": level,
                            "avg_breach_rate_pct": num(np.mean([b["breach_rate_pct"] for b in bs])),
                            "pass_both": sum(b["pass_both"] for b in bs),
                            "pass_kupiec": sum(b["kupiec"]["passed"] for b in bs),
                            "pass_christoffersen": sum(b["christoffersen"]["passed"] for b in bs),
                            "instruments": len(bs)})
    first = next(iter(results.values()))
    return {
        "oos_start": iso(first.oos.index[0]), "oos_end": iso(first.oos.index[-1]),
        "instruments": instruments, "model_summary": summary,
        "avg_qlike_gain_vs_hist21_pct": num(np.mean([i["accuracy"]["vs_hist21"]["qlike_gain_pct"] for i in instruments])),
        "avg_qlike_gain_vs_ewma_pct": num(np.mean([i["accuracy"]["vs_ewma"]["qlike_gain_pct"] for i in instruments])),
        "stress_windows": [{"key": w.key, "name": w.name, "start": w.start, "end": w.end,
                            "description": w.description} for w in sw.STRESS_WINDOWS],
        "stress_peer_observations": stress_peer_observations(vintage),
        "margin_proxy_definition": (f"Illustrative VaR-derived margin proxy = 1-day 99% VaR x sqrt({config.MPOR_DAYS}) "
                                    f"(assumed {config.MPOR_DAYS}-day margin period of risk, square-root-of-time), "
                                    "in % of position value. Not a CCP initial-margin requirement."),
    }


# --------------------------------------------------------------------------- module B
def matrix(m: dict) -> dict:
    mat = m["matrix"]
    return {"from_window": m["from"], "to_window": m["to"], "states": [int(x) for x in mat.index],
            "counts": mat.to_numpy().astype(int).tolist()}


def window_label(w) -> str:
    return f"{w.name} (data {w.data_first} to {w.data_last}{', year to date' if w.partial else ''})"


def peer_module(pr: peer_pipeline.PeerResult) -> dict:
    windows = []
    for w, st, tt, mp, mem in zip(pr.windows, pr.stats, pr.tiers, pr.display_maps, pr.members):
        clusters = []
        for c in sorted(tt.index, key=lambda c: int(tt.loc[c, "tier"])):
            s, t = st.loc[c], tt.loc[c]
            clusters.append({
                "cluster": int(c), "display_cluster": int(mp[int(c)]), "tier": int(t["tier"]),
                "tier_label": t["tier_label"], "risk_score": num(t["risk_score"]), "stocks": int(s["Stock_Count"]),
                "return_avg": num(s["Mean Returns|mean"]), "volatility_avg": num(s["Volatility|mean"]),
                "sharpe_avg": num(s["Sharpe Ratio|mean"]), "sharpe_min": num(s["Sharpe Ratio|min"]),
                "sharpe_max": num(s["Sharpe Ratio|max"]), "max_drawdown_avg": num(s["Max Drawdown|mean"]),
                "ma_ratio_avg": num(s["Rolling_50_200_Ratio|mean"]), "description": tiers_mod.describe(t, s),
                "members": sorted(mem.index[mem["Cluster"] == c].tolist()),
            })
        members = [{"stock": s, "sector": row["sector"], "cluster": int(row["Cluster"]),
                    "display_cluster": int(row["display_cluster"]), "tier": int(row["tier"]),
                    "mean_return": num(row["Mean Returns"]), "volatility": num(row["Volatility"]),
                    "sharpe": num(row["Sharpe Ratio"]), "max_drawdown": num(row["Max Drawdown"]),
                    "ma_ratio": num(row["Rolling_50_200_Ratio"])} for s, row in mem.sort_index().iterrows()]
        windows.append({"name": w.name, "start": w.start, "end": w.end, "data_first": w.data_first,
                        "data_last": w.data_last, "label": window_label(w), "partial": w.partial,
                        "excluded": [{"ticker": t, "reason": r} for t, r in sorted(w.excluded.items())],
                        "clusters": clusters, "members": members})

    sector_of = sector_ref.SECTORS
    watchlists = [{"from_window": x["from"], "to_window": x["to"],
                   "items": [{**{k: (num(v) if isinstance(v, float) else v) for k, v in it.items()},
                              "sector": sector_of.get(it["stock"])} for it in x["items"]]} for x in pr.watchlists]
    sc = []
    for s in pr.sector_comparison:
        sc.append({**{k: (num(v) if isinstance(v, float) else v) for k, v in s.items() if k != "sectors"},
                   "sectors": [{**r, "by_cluster": {str(k): v for k, v in r["by_cluster"].items()}} for r in s["sectors"]]})
    return {
        "k": config.K, "data_variant": pr.variant, "universe": pr.universe, "features": FEATURES,
        "windows": windows, "tier_rule": tiers_mod.RULE,
        "tier_labels": {str(k): v for k, v in tiers_mod.TIER_LABELS.items()},
        "alignment_note": ("Display colours follow a Hungarian matching of cluster mean feature vectors between "
                           "consecutive windows, for visual continuity only. Original cluster labels, memberships "
                           "and statistics are unchanged; migration analysis uses risk tiers."),
        "tier_migrations": [matrix(m) for m in pr.tier_migrations],
        "cluster_migrations": [matrix(m) for m in pr.cluster_migrations],
        "watchlist_rules": wl_mod.RULES, "watchlists": watchlists,
        "sector_source": sector_ref.SOURCE, "sector_comparison": sc,
    }


# --------------------------------------------------------------------------- assemble
def dashboard_data_block(vintage: str, last_price_date: str) -> dict:
    prov = snapshot.provenance(vintage)
    desc = ("Frozen reference snapshot with the original projects' date ranges (it reproduces the published "
            "results)." if vintage == "reference" else
            "Current snapshot: the reference download calls extended to the latest trading day "
            "(backend/scripts/fetch_current.py). The frozen reference snapshot is kept for the reproduction.")
    return {"vintage": vintage, "description": desc, "downloaded_at_utc": prov.get("downloaded_at_utc"),
            "yfinance_version": prov.get("yfinance_version"), "last_price_date": last_price_date,
            "corporate_action_breaks": ([{"ticker": t, "from_date": d, "note": n}
                                         for t, (d, n) in snapshot.CORPORATE_ACTION_BREAKS.items()]
                                        if vintage == "current" else [])}


def provenance_block(vintage: str = "reference", last_price_date: str = "") -> dict:
    prov = snapshot.provenance()
    rows = []
    decisions = []
    if REPRO.exists():
        rep = json.loads(REPRO.read_text())
        for r in rep["comparison"]:
            rows.append({"metric": r["metric"], "description": REPRO_DESCRIPTIONS.get(r["metric"], r["metric"]),
                         "published": r["published"], "reproduced": num(r["reproduced"]),
                         "difference": num(r["difference"]), "tolerance": r["tolerance"], "status": r["status"]})
    decisions.append("2026-12-20, decision A: the K-means reference uses dividend-adjusted closes and the 50-ticker "
                     "universe (Tata Motors via TMPV.NS). Published 3.07, reproduced 3.0628, recorded as "
                     "reproduced to two significant figures.")
    return {"sources": SOURCES, "data_source": prov.get("source", "Yahoo Finance via yfinance"),
            "data_downloaded_at_utc": prov.get("downloaded_at_utc"), "yfinance_version": prov.get("yfinance_version"),
            "garch_tickers": snapshot.GARCH_TICKERS, "kmeans_variant": "accepted",
            "kmeans_variant_note": ("Dividend-adjusted closes (auto_adjust=True); TATAMOTORS.NS history from "
                                    "TMPV.NS. See docs/reproduction_report.md."),
            "kmeans_failed_downloads": prov.get("kmeans", {}).get("failed", []),
            "reproduction": rows, "owner_decisions": decisions,
            "dashboard_data": dashboard_data_block(vintage, last_price_date)}


def model_specs() -> list[dict]:
    return [
        {"key": "garch_t", "label": "GARCH(1,1)-t", "origin": "original", "distribution": "Student-t (fitted ν)",
         "formula": "r_t = μ + ε_t, σ²_t = ω + α ε²_{t-1} + β σ²_{t-1}; VaR = −(μ + σ_t · t_ν⁻¹(q)·√((ν−2)/ν))",
         "parameters": {"window_days": config.WINDOW, "refit_every_days": config.REFIT_EVERY, "mean": "constant"}},
        {"key": "ewma", "label": "EWMA (RiskMetrics)", "origin": "original", "distribution": "Normal",
         "formula": "σ²_t = λ σ²_{t-1} + (1−λ) r²_{t-1}; VaR = −σ_t · Φ⁻¹(q)",
         "parameters": {"lambda": config.EWMA_LAMBDA, "seed_window_days": config.WINDOW, "mean": "zero"}},
        {"key": "hist21", "label": "Historical volatility (21-day)", "origin": "new", "distribution": "Normal",
         "formula": "σ²_t = sample variance of r_{t-21..t-1}; VaR = −σ_t · Φ⁻¹(q) (volatility forecast is original; "
                    "its VaR is new)",
         "parameters": {"window_days": config.HIST_WINDOW, "mean": "zero"}},
        {"key": "hs500", "label": "Historical simulation (500-day)", "origin": "new", "distribution": "Empirical",
         "formula": "VaR_t = −quantile_q(r_{t-500..t-1}), linear interpolation",
         "parameters": {"window_days": config.HS_WINDOW}},
    ]


def default_vintage() -> str:
    return "current" if snapshot.has_vintage("current") else "reference"


def build(out_path: Path = DEFAULT_OUT, vintage: str | None = None) -> dict:
    vintage = vintage or default_vintage()
    results = margin_pipeline.run_all(vintage=vintage)
    margin = margin_module(results, vintage)
    peer = peer_module(peer_pipeline.run("accepted", vintage=vintage))
    first_dates = next(iter(results.values())).returns.index
    last_price = max(r.returns.index[-1] for r in results.values())
    last_peer = peer["windows"][-1]
    doc = {
        "metadata": {"title": "Clearing-House Risk Intelligence", "schema_version": SCHEMA_VERSION,
                     "generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     "generator": "python -m risk_engine.build", "disclaimer": DISCLAIMER},
        "reporting_period": {"start": margin["oos_start"], "end": margin["oos_end"],
                             "out_of_sample_days": margin["instruments"][0]["backtests"][0]["days"],
                             "full_sample_start": iso(first_dates[0]),
                             "description": ("Out-of-sample backtest period of the margin risk monitor (rolling "
                                             "500-day estimation, refitted daily). Peer-risk windows cover data from "
                                             f"{peer['windows'][0]['data_first'][:4]} to {last_peer['data_last']}.")},
        "provenance": provenance_block(vintage, iso(last_price)),
        "model_specs": model_specs(),
        "margin": margin,
        "peer": peer,
        "committee": {"observations": observations.build(margin, peer), "rules": observations.RULES},
        "limitations": limitations(margin, peer, vintage),
    }
    validated = RiskDashboard.model_validate(doc)
    data = validated.model_dump(mode="json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False))
    return data


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--vintage", choices=snapshot.VINTAGES, default=None,
                    help="price snapshot (default: current if present, else reference)")
    args = ap.parse_args()
    data = build(args.out, args.vintage)
    size = args.out.stat().st_size / 1024
    print(f"wrote {args.out} ({size:.0f} KiB), schema {data['metadata']['schema_version']}, "
          f"data {data['provenance']['dashboard_data']['vintage']} to "
          f"{data['provenance']['dashboard_data']['last_price_date']}, "
          f"{len(data['margin']['instruments'])} instruments, {len(data['peer']['windows'])} peer windows, "
          f"{len(data['committee']['observations'])} committee observations")


if __name__ == "__main__":
    main()
