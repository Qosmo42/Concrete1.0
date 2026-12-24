"""Product-level analysis helpers."""
from __future__ import annotations

import numpy as np
import pandas as pd


def product_summary(sales: pd.DataFrame) -> pd.DataFrame:
    g = sales.groupby("StockCode")
    p = pd.DataFrame({
        "description": g["Description"].agg(lambda s: s.value_counts().index[0]),
        "revenue": g["Revenue"].sum(), "quantity": g["Quantity"].sum(),
        "orders": g["InvoiceNo"].nunique(), "customers": g["CustomerID"].nunique(),
        "avg_price": g["UnitPrice"].mean(),
        "first_sale": g["InvoiceDate"].min().dt.normalize(), "last_sale": g["InvoiceDate"].max().dt.normalize(),
    }).sort_values("revenue", ascending=False)
    cum = p["revenue"].cumsum() / p["revenue"].sum()
    p["abc_class"] = np.where(cum <= 0.8, "A", np.where(cum <= 0.95, "B", "C"))
    # momentum: last 90 days vs the 90 days before
    end = sales["InvoiceDate"].max()
    rec = sales[sales["InvoiceDate"] > end - pd.Timedelta(days=90)].groupby("StockCode")["Revenue"].sum()
    prev = sales[(sales["InvoiceDate"] <= end - pd.Timedelta(days=90)) &
                 (sales["InvoiceDate"] > end - pd.Timedelta(days=180))].groupby("StockCode")["Revenue"].sum()
    p["rev_last_90d"] = rec.reindex(p.index).fillna(0.0)
    p["rev_prev_90d"] = prev.reindex(p.index).fillna(0.0)
    p["growth_pct"] = np.where(p["rev_prev_90d"] > 0, (p["rev_last_90d"] / p["rev_prev_90d"] - 1) * 100, np.nan)
    return p


def basket_pairs(sales: pd.DataFrame, top_products: int = 60, top_pairs: int = 25) -> list[dict]:
    """Support / confidence / lift for the most frequent product pairs (top products only)."""
    freq = sales.groupby("StockCode")["InvoiceNo"].nunique().sort_values(ascending=False).head(top_products).index
    s = sales[sales["StockCode"].isin(freq)][["InvoiceNo", "StockCode"]].drop_duplicates()
    desc = sales.groupby("StockCode")["Description"].agg(lambda x: x.value_counts().index[0])
    basket = pd.crosstab(s["InvoiceNo"], s["StockCode"]).astype(bool)
    n = len(sales["InvoiceNo"].unique())
    X = basket.values.astype(np.int32)
    co = X.T @ X
    item = np.diag(co)
    cols = basket.columns
    rows = []
    for i in range(len(cols)):
        for j in range(i + 1, len(cols)):
            c = int(co[i, j])
            if c < 20:
                continue
            support = c / n
            lift = support / ((item[i] / n) * (item[j] / n))
            rows.append({"a": cols[i], "a_desc": desc[cols[i]], "b": cols[j], "b_desc": desc[cols[j]],
                         "orders_together": c, "support": support,
                         "confidence_a_to_b": c / item[i], "lift": float(lift)})
    rows.sort(key=lambda r: (r["lift"], r["orders_together"]), reverse=True)
    return rows[:top_pairs]
