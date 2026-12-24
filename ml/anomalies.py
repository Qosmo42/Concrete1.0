"""Anomaly detection on daily revenue and on individual invoices."""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from . import config


def _dow_adjusted_expectation(series: pd.Series) -> pd.Series:
    """Expected value = centred rolling median x weekday factor (so quiet Sundays are not 'anomalies')."""
    mp = min(5, max(1, len(series)))
    med = series.rolling(15, center=True, min_periods=mp).median()
    med = med.fillna(float(series.median()) if len(series) else 1.0)
    ratio = series / med.replace(0, 1e-9)
    factor = ratio.groupby(series.index.dayofweek).transform("median").fillna(1.0)
    return (med * factor).clip(lower=1e-9)


def daily_anomalies(daily: pd.DataFrame) -> pd.DataFrame:
    """Two complementary detectors on the daily series, after removing weekday seasonality.

    1. Robust z-score (median/MAD) of log(revenue / expected).
    2. Isolation Forest on log-residuals of revenue, orders, customers, quantity and basket size.
    A day is flagged if either method fires; both flags are kept so the UI can show which.
    """
    d = daily.copy()
    d["expected"] = _dow_adjusted_expectation(d["revenue"])
    lr = np.log(d["revenue"].clip(lower=1) / d["expected"])
    mad = float(np.median(np.abs(lr - lr.median()))) or 1e-9
    d["robust_z"] = 0.6745 * (lr - lr.median()) / mad
    res = {}
    for col in ("revenue", "orders", "customers", "quantity", "aov"):
        e = _dow_adjusted_expectation(d[col])
        res[col] = np.log(d[col].clip(lower=1e-9) / e)
    X = StandardScaler().fit_transform(pd.DataFrame(res).fillna(0.0))
    iso = IsolationForest(n_estimators=300, contamination=config.DAILY_ANOMALY_CONTAMINATION,
                          random_state=config.RANDOM_STATE).fit(X)
    d["iso_score"] = -iso.score_samples(X)           # higher = more anomalous
    d["iso_flag"] = iso.predict(X) == -1
    d["z_flag"] = d["robust_z"].abs() > 3.5
    d["is_anomaly"] = d["iso_flag"] | d["z_flag"]
    d["direction"] = np.where(d["revenue"] >= d["expected"], "spike", "drop")

    def why(r):
        pct = (r["revenue"] / r["expected"] - 1) * 100
        bits = []
        if r["z_flag"]:
            bits.append(f"revenue {pct:+.0f}% vs weekday-adjusted expectation (robust z={r['robust_z']:.1f})")
        if r["iso_flag"]:
            bits.append(f"unusual mix of revenue/orders/customers/basket size ({pct:+.0f}% revenue; Isolation Forest)")
        return "; ".join(bits)

    d["reason"] = [why(r) if r["is_anomaly"] else "" for _, r in d.iterrows()]
    return d


def invoice_anomalies(sales: pd.DataFrame, top_n: int = 200) -> pd.DataFrame:
    """Isolation Forest over invoice-level behaviour; returns the most unusual invoices."""
    inv = sales.groupby("InvoiceNo").agg(
        date=("InvoiceDate", "min"), customer=("CustomerID", "first"), country=("Country", "first"),
        revenue=("Revenue", "sum"), quantity=("Quantity", "sum"), lines=("StockCode", "nunique"),
        max_price=("UnitPrice", "max"), mean_price=("UnitPrice", "mean"), max_line_qty=("Quantity", "max"),
    )
    X = StandardScaler().fit_transform(np.log1p(inv[["revenue", "quantity", "lines", "mean_price",
                                                     "max_line_qty"]].clip(lower=0)))
    iso = IsolationForest(n_estimators=200, contamination=config.INVOICE_ANOMALY_CONTAMINATION,
                          random_state=config.RANDOM_STATE, n_jobs=2).fit(X)
    inv["score"] = -iso.score_samples(X)
    inv["flag"] = iso.predict(X) == -1
    out = inv[inv["flag"]].sort_values("score", ascending=False).head(top_n).reset_index()
    med_rev = inv["revenue"].median()
    out["x_median_invoice"] = out["revenue"] / med_rev if med_rev else np.nan
    q = {c: inv[c].quantile(0.995) for c in ("revenue", "quantity", "max_line_qty", "mean_price")}

    def why(r):
        bits = []
        if r["revenue"] > q["revenue"]:
            bits.append(f"order value {r['x_median_invoice']:.0f}x the median invoice")
        if r["quantity"] > q["quantity"] or r["max_line_qty"] > q["max_line_qty"]:
            bits.append("very large quantity")
        if r["mean_price"] > q["mean_price"]:
            bits.append("unusually high unit price")
        return "; ".join(bits) or "atypical combination of value, size and price"

    out["reason"] = [why(r) for _, r in out.iterrows()]
    return out


def score_daily_point(daily: pd.DataFrame, point: dict) -> dict:
    """Evaluate a new daily summary against the active dataset's weekday baseline & Isolation Forest."""
    d = daily.copy()
    if d.empty:
        raise ValueError("No daily history available.")
    d["expected"] = _dow_adjusted_expectation(d["revenue"])
    lr = np.log(d["revenue"].clip(lower=1) / d["expected"])
    lr_med = float(lr.median())
    mad = float(np.median(np.abs(lr - lr_med))) or 1e-9

    res = {}
    exps = {}
    for col in ("revenue", "orders", "customers", "quantity", "aov"):
        e = _dow_adjusted_expectation(d[col])
        exps[col] = e
        res[col] = np.log(d[col].clip(lower=1e-9) / e)
    X_df = pd.DataFrame(res).fillna(0.0)
    scaler = StandardScaler().fit(X_df)
    iso = IsolationForest(n_estimators=300, contamination=config.DAILY_ANOMALY_CONTAMINATION,
                          random_state=config.RANDOM_STATE).fit(scaler.transform(X_df))

    dow = int(point["dow"]) % 7
    rev = float(point["revenue"])
    orders = max(int(point["orders"]), 1)
    customers = max(int(point["customers"]), 1)
    qty = max(int(point["quantity"]), 1)
    aov = rev / orders

    def _exp_for(col, fallback):
        sub = exps[col][d.index.dayofweek == dow]
        return float(sub.median()) if len(sub) else float(exps[col].median() or fallback)

    exp_rev = max(_exp_for("revenue", rev), 1e-9)
    pt_lr = float(np.log(max(rev, 1.0) / exp_rev))
    robust_z = float(0.6745 * (pt_lr - lr_med) / mad)

    pt_vec = np.array([[
        np.log(max(rev, 1e-9) / exp_rev),
        np.log(max(orders, 1e-9) / max(_exp_for("orders", orders), 1e-9)),
        np.log(max(customers, 1e-9) / max(_exp_for("customers", customers), 1e-9)),
        np.log(max(qty, 1e-9) / max(_exp_for("quantity", qty), 1e-9)),
        np.log(max(aov, 1e-9) / max(_exp_for("aov", aov), 1e-9)),
    ]], dtype=float)
    pt_scaled = scaler.transform(pt_vec)
    iso_score = float(-iso.score_samples(pt_scaled)[0])
    iso_flag = bool(iso.predict(pt_scaled)[0] == -1)
    z_flag = bool(abs(robust_z) > 3.5)
    is_anomaly = bool(iso_flag or z_flag)
    direction = "spike" if rev >= exp_rev else "drop"
    pct = (rev / exp_rev - 1.0) * 100.0
    reasons = []
    if z_flag:
        reasons.append(f"revenue {pct:+.0f}% vs weekday expectation (robust z={robust_z:.1f})")
    if iso_flag:
        reasons.append(f"unusual combination of revenue/orders/customers/quantity ({pct:+.0f}% vs expected)")
    if not reasons:
        reasons.append(f"within normal weekday range ({pct:+.0f}% vs £{exp_rev:,.0f} expected)")
    return {
        "mode": "daily",
        "is_anomaly": is_anomaly,
        "direction": direction,
        "expected_revenue": round(exp_rev, 2),
        "revenue": round(rev, 2),
        "robust_z": round(robust_z, 2),
        "iso_score": round(iso_score, 3),
        "z_flag": z_flag,
        "iso_flag": iso_flag,
        "reason": "; ".join(reasons),
    }


def score_invoice_point(inv: pd.DataFrame, point: dict) -> dict:
    """Evaluate a new invoice against the active dataset's invoice Isolation Forest."""
    if inv.empty:
        raise ValueError("No invoice history available.")
    cols = ["revenue", "quantity", "lines", "mean_price", "max_line_qty"]
    X = np.log1p(inv[cols].clip(lower=0))
    scaler = StandardScaler().fit(X)
    iso = IsolationForest(n_estimators=200, contamination=config.INVOICE_ANOMALY_CONTAMINATION,
                          random_state=config.RANDOM_STATE, n_jobs=2).fit(scaler.transform(X))
    rev = float(point["revenue"])
    qty = max(int(point["quantity"]), 1)
    lines = max(int(point["lines"]), 1)
    mean_price = float(point["mean_price"])
    max_line_qty = max(int(point.get("max_line_qty") or max(1, qty // lines)), 1)
    pt = np.log1p(np.clip(np.array([[rev, qty, lines, mean_price, max_line_qty]], dtype=float), 0, None))
    pt_s = scaler.transform(pt)
    score = float(-iso.score_samples(pt_s)[0])
    is_anomaly = bool(iso.predict(pt_s)[0] == -1)
    med_rev = float(inv["revenue"].median()) or 1.0
    x_med = rev / med_rev
    q = {c: float(inv[c].quantile(0.995)) for c in ("revenue", "quantity", "max_line_qty", "mean_price")}
    reasons = []
    if rev > q["revenue"]:
        reasons.append(f"order value {x_med:.1f}x the median invoice (£{med_rev:,.0f})")
    if qty > q["quantity"] or max_line_qty > q["max_line_qty"]:
        reasons.append("very large quantity")
    if mean_price > q["mean_price"]:
        reasons.append("unusually high unit price")
    if not reasons:
        reasons.append("atypical feature combination" if is_anomaly else f"typical order size ({x_med:.1f}x median invoice)")
    return {
        "mode": "invoice",
        "is_anomaly": is_anomaly,
        "revenue": round(rev, 2),
        "median_invoice": round(med_rev, 2),
        "x_median": round(x_med, 2),
        "score": round(score, 3),
        "reason": "; ".join(reasons),
    }
