"""Automated business insights computed from the data (no LLM needed) and the context brief for Gemini."""
from __future__ import annotations

import numpy as np
import pandas as pd

from ..models import CustomerProfile, DailyAnomaly, InvoiceAnomaly, ProductStat
from . import queries as Q

DOW = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def gbp(v, dec=0):
    return f"£{v:,.{dec}f}"


def _r2(v):
    return f"{v:.2f}" if v is not None else "n/a"


def forecast_summary() -> dict | None:
    fc = Q.artifact("forecast")
    if not fc or not fc.get("best_model"):
        return None
    d = Q.full_daily_series()
    fut = fc["future"]
    best = fc["best_model"]
    n = len(fut["dates"])
    total = float(sum(fut["models"][best]))
    recent = float(d["revenue"].tail(n).sum()) if len(d) >= n else None
    m = fc["models"][best]
    return {"model": best, "days": n, "from": fut["dates"][0], "to": fut["dates"][-1], "total": total,
            "recent_same_length": recent, "change_pct": (total / recent - 1) * 100 if recent else None,
            "test_r2": m["test"]["R2"], "test_mae": m["test"]["MAE"], "test_rmse": m["test"]["RMSE"],
            "pooled_r2": m["multistep"]["test"]["R2"], "pooled_mae": m["multistep"]["test"]["MAE"],
            "baseline": fc["best_baseline"],
            "baseline_pooled_rmse": fc["baselines"][fc["best_baseline"]]["test"]["pooled"]["RMSE"],
            "model_pooled_rmse": m["multistep"]["test"]["RMSE"]}


def rule_based(f: Q.Filters) -> list[dict]:
    out = []
    add = lambda level, title, text: out.append({"level": level, "title": title, "text": text})
    k = Q.kpis(f)["current"]
    d = Q.daily(f)
    if d.empty:
        return [{"level": "info", "title": "No data", "text": "No sales fall inside the selected filters."}]

    # trend: last 30 trading days vs the 30 before
    if len(d) >= 60:
        a, b = d["revenue"].tail(30).sum(), d["revenue"].iloc[-60:-30].sum()
        ch = (a / b - 1) * 100
        add("good" if ch >= 0 else "warn", "Recent momentum",
            f"Revenue over the last 30 trading days ({d.index[-30].date()} → {d.index[-1].date()}) was {gbp(a)}, "
            f"{ch:+.1f}% versus the 30 trading days before ({gbp(b)}).")
    # peak month
    m = Q.resampled(f, "MS")
    if len(m) >= 3:
        full = m.iloc[:-1] if len(m) > 3 else m
        pk = full["revenue"].idxmax()
        add("info", "Seasonality", f"{pk:%B %Y} was the strongest full month at {gbp(full['revenue'].max())} "
            f"({full['revenue'].max() / full['revenue'].median():.1f}× the median month).")
    # weekday pattern
    wd = d.groupby(d.index.dayofweek)["revenue"].mean()
    if len(wd) > 1:
        add("info", "Weekly rhythm", f"{DOW[int(wd.idxmax())]} is the best trading day (avg {gbp(wd.max())}); "
            f"{DOW[int(wd.idxmin())]} is the weakest (avg {gbp(wd.min())}).")
    # concentration
    p = Q.all_products(f)
    if not p.empty:
        cum = p["revenue"].cumsum() / p["revenue"].sum()
        n80 = int((cum <= 0.8).sum()) + 1
        top = p.iloc[0]
        add("info", "Product concentration",
            f"{n80:,} of {len(p):,} products ({n80 / len(p) * 100:.0f}%) generate 80% of revenue. "
            f"The #1 product is '{top['description']}' with {gbp(top['revenue'])} ({top['revenue'] / p['revenue'].sum() * 100:.1f}% of revenue).")
    # country
    c = Q.country_table(f)
    if not c.empty and len(c) > 1:
        top = c.iloc[0]
        non = c.iloc[1:]
        add("info", "Geography", f"{top['country']} accounts for {top['share'] * 100:.0f}% of revenue. The largest export market is "
            f"{non.iloc[0]['country']} ({gbp(non.iloc[0]['revenue'])}, avg order {gbp(non.iloc[0]['aov'])} vs {gbp(top['aov'])} at home).")
    # customers
    seg = Q.artifact("segments") or {}
    if seg.get("profile"):
        pr = pd.DataFrame(seg["profile"]).sort_values("total_revenue", ascending=False)
        t = pr.iloc[0]
        add("good", "Customer value concentration",
            f"'{t['cluster_label']}' ({int(t['customers']):,} customers, {t['customers'] / pr['customers'].sum() * 100:.0f}% of the base) "
            f"deliver {t['revenue_share'] * 100:.0f}% of customer-attributed revenue.")
        ar = pr[pr["cluster_label"].str.startswith("At Risk")]
        if len(ar):
            r = ar.iloc[0]
            add("warn", "Win-back opportunity", f"{int(r['customers']):,} 'At Risk' customers (median {r['recency']:.0f} days since last order, "
                f"median lifetime spend {gbp(r['monetary'])}) hold {r['revenue_share'] * 100:.0f}% of historic customer revenue - a prime target for re-engagement.")
    miss = Q.artifact("cleaning", {}).get("rows_missing_customer")
    if miss:
        tot = Q.artifact("cleaning")["clean_rows"]
        add("info", "Data coverage", f"{miss / tot * 100:.0f}% of sale lines have no CustomerID, so customer analytics describe the identified customers only.")
    # returns
    r = Q.artifact("returns")
    if r:
        add("warn" if r["return_rate_pct"] > 5 else "info", "Returns", f"Genuine returns/cancellations (excluding fully reversed orders) equal "
            f"{r['return_rate_pct']:.1f}% of gross sales value ({gbp(r['returns_value'])}).")
    # anomalies
    an = DailyAnomaly.objects.filter(is_anomaly=True)
    if f.start:
        an = an.filter(date__gte=f.start)
    if f.end:
        an = an.filter(date__lte=f.end)
    if an.exists():
        big = an.order_by("-iso_score").first()
        sp = an.filter(direction="spike").count()
        add("warn", "Anomalies", f"{an.count()} unusual trading days detected ({sp} spikes, {an.count() - sp} drops). Most unusual: "
            f"{big.date:%d %b %Y} ({gbp(big.revenue)} vs ~{gbp(big.expected)} expected).")
    inv = InvoiceAnomaly.objects.order_by("-revenue").first()
    if inv:
        add("info", "Largest unusual invoice", f"Invoice {inv.invoice_no} ({inv.country}) was {gbp(inv.revenue)} for {inv.quantity:,} units - "
            f"{inv.x_median:.0f}× the median invoice. Review for wholesale pricing or data entry issues.")
    # forecast
    fs = forecast_summary()
    if fs:
        txt = (f"{fs['model']} (selected on validation data) projects {gbp(fs['total'])} over the next {fs['days']} trading days "
               f"({fs['from']} → {fs['to']})")
        if fs["change_pct"] is not None:
            txt += f", {fs['change_pct']:+.0f}% vs the last {fs['days']} trading days"
        txt += (f". Honest accuracy: one-day-ahead test R² {fs['test_r2']:.2f}, MAE {gbp(fs['test_mae'])}; across horizons 1-14 "
                f"the RMSE is {gbp(fs['model_pooled_rmse'])} vs {gbp(fs['baseline_pooled_rmse'])} for the best naive baseline.")
        add("info", "Forecast", txt)
    sp = Q.artifact("spend")
    if sp and sp.get("best_model"):
        m = sp["models"][sp["best_model"]]["test"]
        b = sp["baselines"]["Last-90-day spend carried forward"]["test"]
        add("info", "Customer spend model",
            f"{sp['best_model']} predicts each customer's next-90-day spend with test MAE {gbp(m['MAE'])} (R² {m['R2']:.2f}); "
            f"carrying forward last-90-day spend gives MAE {gbp(b['MAE'])} (R² {b['R2']:.2f}). Use predictions to rank/prioritise customers rather than as exact amounts.")
    return out


def context_brief(f: Q.Filters) -> str:
    """Compact, cached, factual text handed to Gemini. Aggregates only - no raw rows."""
    def _build():
        L = []
        ds_lo, ds_hi = Q.bounds()
        L.append(f"DATASET: Online Retail {ds_lo}..{ds_hi}. Filter: {f.start or 'start'}..{f.end or 'end'}, country={f.country or 'all'}.")
        k = Q.kpis(f)
        cur = k["current"]
        L.append(f"KPIS: revenue {gbp(cur['revenue'])}, orders {cur['orders']:,}, customers {cur['customers']:,}, units {cur['quantity']:,}, "
                 f"AOV {gbp(cur['aov'])}, products {cur['products']:,}.")
        if k["deltas"]:
            L.append("DELTA vs prior period: " + ", ".join(f"{a} {v:+.1f}%" for a, v in k["deltas"].items() if v is not None))
        m = Q.resampled(f, "MS")
        if len(m):
            L.append("MONTHLY: " + "; ".join(f"{i:%b %y} {gbp(r)}" for i, r in m["revenue"].items()))
        t = Q.top_products(f, "revenue", 8)
        if len(t):
            L.append("TOP PRODUCTS: " + "; ".join(f"{r.description} ({gbp(r.revenue)})" for r in t.itertuples()))
        ct = Q.country_table(f)
        if len(ct):
            L.append("TOP COUNTRIES: " + "; ".join(f"{r.country} {gbp(r.revenue)} ({r.share * 100:.1f}%)" for r in ct.head(6).itertuples()))
        seg = Q.artifact("segments")
        if seg and seg.get("profile"):
            L.append("SEGMENTS: " + "; ".join(
                f"{p['cluster_label']} ({p['customers']} cust, {p['revenue_share'] * 100:.0f}% rev, med spend {gbp(p['monetary'])})"
                for p in seg["profile"]))
        fc = Q.artifact("forecast")
        if fc:
            L.append(f"FORECAST MODEL ({fc['best_model']}): " + "; ".join(
                f"{n} 1d MAE {gbp(v['test']['MAE'])} R2 {_r2(v['test'].get('R2'))}"
                for n, v in fc["models"].items() if v.get("status") == "ok"))
        fs = forecast_summary()
        if fs:
            L.append(f"NEXT {fs['days']}d ({fs['model']}): {gbp(fs['total'])}"
                     + (f" ({fs['change_pct']:+.0f}% vs last {fs['days']}d)." if fs["change_pct"] is not None else "."))
        sp = Q.artifact("spend")
        if sp:
            L.append(f"SPEND MODEL ({sp['best_model']}): " + "; ".join(
                f"{n} MAE {gbp(v['test']['MAE'])} R2 {_r2(v['test'].get('R2'))}"
                for n, v in sp["models"].items() if v.get("status") == "ok"))
        an = DailyAnomaly.objects.filter(is_anomaly=True).order_by("-iso_score")[:5]
        if an:
            L.append("ANOMALIES: " + "; ".join(f"{a.date} {gbp(a.revenue)} vs {gbp(a.expected)}" for a in an))
        r = Q.artifact("returns")
        if r:
            L.append(f"RETURNS: {r['return_rate_pct']:.1f}% of gross sales.")
        return "\n".join(L)
    return Q.cached(["context_brief", *f.key()], _build)
