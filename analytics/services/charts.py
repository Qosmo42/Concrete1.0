"""Plotly figure builders. Every figure is computed from the database / stored model results.

Figures are theme-neutral (transparent background); the front-end applies light/dark colours.
Each builder has the signature ``fn(f: Filters, q: QueryDict) -> plotly.graph_objects.Figure``.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots

from ..models import CustomerProfile, DailyAnomaly, InvoiceAnomaly, ProductStat
from . import queries as Q

COLORS = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24", "#34d399", "#60a5fa", "#fb923c", "#f87171", "#2dd4bf", "#c084fc"]
MODEL_COLORS = {"Linear Regression": "#60a5fa", "Random Forest": "#34d399", "XGBoost": "#fbbf24", "LSTM": "#f472b6",
                "Actual": "#e2e8f0"}
SEG_COLORS = {"Champions": "#34d399", "Loyal Customers": "#22d3ee", "New / Promising": "#a78bfa",
              "At Risk": "#fbbf24", "Hibernating": "#fb923c", "Lost / Churned": "#f87171", "Lost": "#f87171"}
DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _layout(fig, title=None, height=420, legend=True, **kw):
    margin = kw.pop("margin", dict(l=55, r=20, t=70 if title else 40, b=45))
    fig.update_layout(
        title=dict(text=title, x=0.01, font=dict(size=15)) if title else None,
        height=height, margin=margin,
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", colorway=COLORS,
        hovermode=kw.pop("hovermode", "x unified"), showlegend=legend,
        legend=dict(orientation="h", y=1.02, yanchor="bottom", x=1, xanchor="right", bgcolor="rgba(0,0,0,0)"), font=dict(size=12), **kw)
    return fig


def empty(msg="No data for this selection") -> go.Figure:
    fig = go.Figure()
    fig.add_annotation(text=msg, x=0.5, y=0.5, xref="paper", yref="paper", showarrow=False, font=dict(size=15))
    fig.update_xaxes(visible=False)
    fig.update_yaxes(visible=False)
    return _layout(fig, height=300, legend=False)


def _short(s, n=34):
    s = str(s)
    return s if len(s) <= n else s[: n - 1] + "…"


def pretty_feature(name: str) -> str:
    import re
    if name == "h":
        return "Forecast horizon (days ahead)"
    if name == "dom":
        return "Day of month"
    if name == "cal_gap":
        return "Calendar days ahead"
    m = re.match(r"dow_(\d)", name)
    if m:
        return f"Target day is {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][int(m.group(1))]}"
    m = re.match(r"lag_(\d+)_rel", name)
    if m:
        k = int(m.group(1))
        return "Latest day's revenue (rel.)" if k == 1 else f"Revenue {k - 1} trading days earlier (rel.)"
    m = re.match(r"roll_mean_(\d+)_rel", name)
    if m:
        return f"{m.group(1)}-day average revenue (rel.)"
    m = re.match(r"roll_std_(\d+)_rel", name)
    if m:
        return f"{m.group(1)}-day volatility (rel.)"
    return name.replace("_", " ")


def _range_buttons():
    return dict(buttons=[dict(count=1, label="1m", step="month", stepmode="backward"),
                         dict(count=3, label="3m", step="month", stepmode="backward"),
                         dict(count=6, label="6m", step="month", stepmode="backward"),
                         dict(step="all", label="All")])


def _crop(df, f, col=None):
    if df is None or len(df) == 0:
        return df
    idx = pd.to_datetime(df.index if col is None else df[col])
    m = np.ones(len(df), dtype=bool)
    if f.start:
        m &= idx >= pd.Timestamp(f.start)
    if f.end:
        m &= idx <= pd.Timestamp(f.end)
    return df[m]


# ===========================================================================
# Sales analytics
# ===========================================================================
def sales_trend(f, q):
    g = q.get("granularity", "daily")
    metric = q.get("metric", "revenue")
    if metric not in ("revenue", "orders", "quantity", "aov"):
        metric = "revenue"
    freq = {"daily": "D", "monthly": "MS", "yearly": "YS"}.get(g, "D")
    df = Q.resampled(f, freq)
    if df.empty:
        return empty()
    labels = {"revenue": "Revenue (£)", "orders": "Orders", "quantity": "Units sold", "aov": "Avg order value (£)"}
    fig = go.Figure()
    y = df[metric]
    if g == "daily":
        fig.add_trace(go.Scatter(x=df.index, y=y, mode="lines", name=labels[metric], line=dict(width=1.6, color=COLORS[0]),
                                 fill="tozeroy", fillcolor="rgba(34,211,238,0.10)"))
        fig.add_trace(go.Scatter(x=df.index, y=y.rolling(7, min_periods=1).mean(), mode="lines", name="7-trading-day average",
                                 line=dict(width=2.4, color=COLORS[2])))
        fig.update_xaxes(rangeselector=_range_buttons(), rangeslider=dict(visible=True, thickness=0.06))
    else:
        fig.add_trace(go.Bar(x=df.index, y=y, name=labels[metric], marker=dict(color=COLORS[1]),
                             text=[f"{v:,.0f}" for v in y] if g == "yearly" else None, textposition="outside"))
        if g == "monthly":
            fig.add_trace(go.Scatter(x=df.index, y=y, mode="lines+markers", name="Trend", line=dict(color=COLORS[0], width=2)))
    note = {"yearly": " (partial years: dataset spans 1 Dec 2010 - 9 Dec 2011)", "monthly": " (first/last month may be partial)"}.get(g, "")
    fig.update_yaxes(title=labels[metric], tickformat=",")
    fig.update_xaxes(dtick="M12" if g == "yearly" else None, tickformat="%Y" if g == "yearly" else None)
    return _layout(fig, f"{labels[metric]} - {g}{note}", height=460)


def sales_distribution(f, q):
    inv = Q.invoice_values(f)
    d = Q.daily(f)
    if inv.empty:
        return empty()
    fig = make_subplots(rows=1, cols=2, column_widths=[0.55, 0.45], subplot_titles=("Invoice value distribution (log scale)", "Daily revenue by weekday"))
    fig.add_trace(go.Histogram(x=np.log10(inv[inv > 0]), nbinsx=50, marker=dict(color=COLORS[1]), name="Invoices",
                               hovertemplate="%{y} invoices<extra></extra>"), 1, 1)
    ticks = [1, 10, 100, 1000, 10000, 100000]
    fig.update_xaxes(tickvals=np.log10(ticks), ticktext=[f"£{t:,}" for t in ticks], row=1, col=1)
    for dow in range(7):
        s = d[d.index.dayofweek == dow]["revenue"]
        if len(s):
            fig.add_trace(go.Box(y=s, name=DOW[dow], marker=dict(color=COLORS[dow % len(COLORS)]), boxmean=True,
                                 showlegend=False), 1, 2)
    fig.update_yaxes(title="Revenue (£)", tickformat=",", row=1, col=2)
    fig.update_yaxes(title="Invoices", row=1, col=1)
    return _layout(fig, None, height=420, legend=False, hovermode="closest")


def correlation_heatmap(f, q):
    c = Q.correlation_frame(f)
    if c.empty:
        return empty("Not enough days for a correlation matrix")
    names = {"revenue": "Revenue", "quantity": "Units", "orders": "Orders", "customers": "Customers", "lines": "Order lines",
             "aov": "Avg order value", "avg_unit_price": "Avg unit price", "items_per_order": "Items / order", "day_of_week": "Day of week"}
    labels = [names.get(x, x) for x in c.columns]
    fig = go.Figure(go.Heatmap(z=c.values.round(2), x=labels, y=labels, zmin=-1, zmax=1, colorscale="RdBu", reversescale=True,
                               text=c.values.round(2), texttemplate="%{text}", hovertemplate="%{y} vs %{x}: %{z:.2f}<extra></extra>"))
    fig.update_yaxes(autorange="reversed")
    return _layout(fig, "Correlation of daily metrics (Pearson)", height=500, legend=False, hovermode="closest")


def hour_dow_heatmap(f, q):
    h = Q.hour_dow(f)
    if h.empty:
        return empty()
    pv = h.pivot_table(index="dow", columns="hour", values="revenue", aggfunc="sum").reindex(range(7)).fillna(0)
    fig = go.Figure(go.Heatmap(z=pv.values, x=[f"{c:02d}:00" for c in pv.columns], y=DOW, colorscale="Viridis",
                               hovertemplate="%{y} %{x}<br>£%{z:,.0f}<extra></extra>", colorbar=dict(title="£")))
    fig.update_yaxes(autorange="reversed")
    return _layout(fig, "When do customers buy? Revenue by weekday and hour", height=380, legend=False, hovermode="closest")


# ===========================================================================
# Products & countries
# ===========================================================================
def top_products(f, q):
    by = "quantity" if q.get("by") == "quantity" else "revenue"
    df = Q.top_products(f, by=by, n=10)
    if df.empty:
        return empty()
    df = df.iloc[::-1]
    fig = go.Figure(go.Bar(
        x=df[by], y=[f"{_short(d)}  " for d in df["description"]], orientation="h",
        marker=dict(color=df[by], colorscale=[[0, "#6366f1"], [1, "#22d3ee"]]),
        customdata=np.stack([df["stock_code"], df["description"], df["orders"], df["revenue"], df["quantity"]], axis=-1),
        hovertemplate="<b>%{customdata[1]}</b><br>Code %{customdata[0]}<br>Revenue £%{customdata[3]:,.0f}<br>"
                      "Units %{customdata[4]:,}<br>Orders %{customdata[2]:,}<extra></extra>"))
    fig.update_xaxes(title="Revenue (£)" if by == "revenue" else "Units sold", tickformat=",")
    return _layout(fig, f"Top 10 best-selling products by {by}", height=440, legend=False, hovermode="closest", margin=dict(l=230, r=20, t=50, b=45))


def product_pareto(f, q):
    p = Q.all_products(f)
    if p.empty:
        return empty()
    p = p.head(60).copy()
    total = Q.all_products(f)["revenue"].sum()
    if not total:
        return empty()
    p["cum"] = p["revenue"].cumsum() / total * 100
    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(go.Bar(x=list(range(1, len(p) + 1)), y=p["revenue"], name="Revenue", marker=dict(color=COLORS[1]),
                         customdata=np.stack([p["description"], p["stock_code"]], axis=-1),
                         hovertemplate="#%{x} <b>%{customdata[0]}</b> (%{customdata[1]})<br>£%{y:,.0f}<extra></extra>"), secondary_y=False)
    fig.add_trace(go.Scatter(x=list(range(1, len(p) + 1)), y=p["cum"], name="Cumulative share of total revenue",
                             line=dict(color=COLORS[3], width=2.5), hovertemplate="%{y:.1f}% of revenue<extra></extra>"), secondary_y=True)
    fig.update_yaxes(title="Revenue (£)", tickformat=",", secondary_y=False)
    fig.update_yaxes(title="Cumulative %", range=[0, 100], secondary_y=True)
    fig.update_xaxes(title="Product rank (top 60)")
    return _layout(fig, "Pareto: how concentrated is revenue in the best products?", height=420)


def country_revenue(f, q):
    c = Q.country_table(f)
    if c.empty:
        return empty()
    c = c.head(15).iloc[::-1]
    log = q.get("scale") == "log"
    fig = go.Figure(go.Bar(
        x=c["revenue"], y=c["country"], orientation="h", marker=dict(color=c["revenue"], colorscale=[[0, "#a78bfa"], [1, "#f472b6"]]),
        customdata=np.stack([c["orders"], c["customers"], c["share"] * 100, c["aov"]], axis=-1),
        hovertemplate="<b>%{y}</b><br>Revenue £%{x:,.0f} (%{customdata[2]:.1f}%)<br>Orders %{customdata[0]:,}<br>"
                      "Customers %{customdata[1]:,}<br>Avg order £%{customdata[3]:,.0f}<extra></extra>"))
    fig.update_xaxes(type="log" if log else "linear", title="Revenue (£)" + (" - log scale" if log else ""), tickformat=",")
    return _layout(fig, "Revenue by country (top 15)", height=470, legend=False, hovermode="closest", margin=dict(l=130, r=20, t=50, b=45))


def country_treemap(f, q):
    c = Q.country_table(f)
    if c.empty:
        return empty()
    fig = go.Figure(go.Treemap(labels=c["country"], parents=[""] * len(c), values=c["revenue"],
                               marker=dict(colors=c["revenue"], colorscale="Purples"),
                               texttemplate="<b>%{label}</b><br>£%{value:,.0f}", hovertemplate="%{label}<br>£%{value:,.0f} (%{percentRoot:.1%})<extra></extra>"))
    return _layout(fig, "Country share of revenue", height=470, legend=False, hovermode="closest")


def product_country_heatmap(f, q):
    def _f():
        cn = Q.country_table(f).head(8)["country"].tolist()
        pr = Q.top_products(f, "revenue", 10)
        if not cn or pr.empty:
            return None
        rows = (Q.tx(f).filter(stock_code__in=pr["stock_code"].tolist(), country__in=cn).values("stock_code", "country")
                .annotate(rev=__import__("django.db.models", fromlist=["Sum"]).Sum("revenue")))
        df = pd.DataFrame(list(rows))
        return df, pr, cn
    res = Q.cached(["pc_heat", *f.key()], _f)
    if not res:
        return empty()
    df, pr, cn = res
    pv = df.pivot_table(index="stock_code", columns="country", values="rev", aggfunc="sum").reindex(index=pr["stock_code"], columns=cn).fillna(0)
    ylabels = [_short(d, 30) for d in pr["description"]]
    fig = go.Figure(go.Heatmap(z=pv.values, x=pv.columns, y=ylabels, colorscale="Magma", colorbar=dict(title="£"),
                               hovertemplate="%{y}<br>%{x}: £%{z:,.0f}<extra></extra>"))
    fig.update_yaxes(autorange="reversed")
    return _layout(fig, "Top-10 products x top-8 countries (revenue)", height=440, legend=False, hovermode="closest", margin=dict(l=220, r=20, t=50, b=60))


def product_trend(f, q):
    code = (q.get("code") or "").strip()
    if not code:
        t = Q.top_products(f, "revenue", 1)
        if t.empty:
            return empty()
        code = t["stock_code"].iloc[0]
    s = Q.product_series(code, f)
    if s.empty:
        return empty(f"No sales for product '{code}' in this selection")
    w = s.resample("W").sum()
    name = ProductStat.objects.filter(stock_code=code).values_list("description", flat=True).first() or code
    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(go.Bar(x=w.index, y=w["revenue"], name="Weekly revenue (£)", marker=dict(color=COLORS[1])), secondary_y=False)
    fig.add_trace(go.Scatter(x=w.index, y=w["quantity"], name="Weekly units", line=dict(color=COLORS[0], width=2)), secondary_y=True)
    fig.update_yaxes(title="Revenue (£)", tickformat=",", secondary_y=False)
    fig.update_yaxes(title="Units", secondary_y=True)
    fig.update_xaxes(rangeslider=dict(visible=True, thickness=0.06))
    return _layout(fig, f"{_short(name, 50)} ({code}) - weekly sales", height=440)


def product_growth(f, q):
    rows = list(ProductStat.objects.filter(rev_prev_90d__gte=1500, growth_pct__isnull=False)
                .values("stock_code", "description", "rev_last_90d", "rev_prev_90d", "growth_pct"))
    if not rows:
        return empty("Not enough history to compare 90-day periods")
    df = pd.DataFrame(rows).sort_values("growth_pct")
    sel = pd.concat([df.head(8), df.tail(8)])
    fig = go.Figure(go.Bar(
        x=sel["growth_pct"], y=[_short(d, 30) for d in sel["description"]], orientation="h",
        marker=dict(color=np.where(sel["growth_pct"] >= 0, "#34d399", "#f87171")),
        customdata=np.stack([sel["rev_last_90d"], sel["rev_prev_90d"]], axis=-1),
        hovertemplate="<b>%{y}</b><br>%{x:+.0f}%<br>Last 90d £%{customdata[0]:,.0f} vs previous £%{customdata[1]:,.0f}<extra></extra>"))
    fig.update_xaxes(title="Revenue change, last 90 days vs previous 90 (%)")
    return _layout(fig, "Product momentum (products with ≥ £1,500 in the previous period)", height=480, legend=False,
                   hovermode="closest", margin=dict(l=220, r=20, t=50, b=45))


def basket_pairs(f, q):
    pairs = Q.artifact("basket") or []
    if not pairs:
        return empty("No basket analysis available")
    pairs = pairs[:15][::-1]
    fig = go.Figure(go.Bar(
        x=[p["lift"] for p in pairs], y=[f"{_short(p['a_desc'], 22)} + {_short(p['b_desc'], 22)}" for p in pairs], orientation="h",
        marker=dict(color=[p["orders_together"] for p in pairs], colorscale="Tealgrn", colorbar=dict(title="Orders")),
        customdata=np.array([[p["orders_together"], p["confidence_a_to_b"] * 100, p["support"] * 100] for p in pairs]),
        hovertemplate="<b>%{y}</b><br>Lift %{x:.1f}x<br>%{customdata[0]:.0f} orders together<br>"
                      "P(B|A) %{customdata[1]:.0f}%<br>Support %{customdata[2]:.1f}%<extra></extra>"))
    fig.update_xaxes(title="Lift (how much more often bought together than by chance)")
    return _layout(fig, "Products frequently bought together (top-60 products)", height=520, legend=False,
                   hovermode="closest", margin=dict(l=330, r=20, t=50, b=45))


# ===========================================================================
# Forecasting & models
# ===========================================================================
def _fc():
    return Q.artifact("forecast")


def _split_shapes(fig, dates, splits):
    """Shade the validation / test regions."""
    s = pd.Series(splits)
    d = pd.to_datetime(pd.Series(dates))
    for name, color in (("validation", "rgba(251,191,36,0.07)"), ("test", "rgba(244,114,182,0.08)")):
        m = s == name
        if m.any():
            fig.add_vrect(x0=d[m].min(), x1=d[m].max(), fillcolor=color, line_width=0, layer="below",
                          annotation_text=name.capitalize(), annotation_position="top left", annotation_font_size=11)


def actual_vs_predicted(f, q):
    fc = _fc()
    if not fc:
        return empty("Forecasting results are not available for this dataset")
    h = q.get("h", "1")
    slot = fc["predictions"]["horizons"].get(h) or next(iter(fc["predictions"]["horizons"].values()))
    h = h if h in fc["predictions"]["horizons"] else next(iter(fc["predictions"]["horizons"]))
    sel = [m for m in (q.get("models") or "").split(",") if m] or [k for k, v in fc["models"].items() if v.get("status") == "ok"]
    df = pd.DataFrame({"date": pd.to_datetime(slot["dates"]), "split": slot["split"], "actual": slot["actual"]})
    for k, v in slot["models"].items():
        df[k] = v
    df = _crop(df, f, "date")
    if df.empty:
        return empty()
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=df["date"], y=df["actual"], name="Actual", line=dict(color=MODEL_COLORS["Actual"], width=3), mode="lines+markers", marker=dict(size=4)))
    for m in sel:
        if m in df:
            fig.add_trace(go.Scatter(x=df["date"], y=df[m], name=m, line=dict(color=MODEL_COLORS.get(m, "#94a3b8"), width=2)))
    if q.get("baseline") == "1" and fc.get("best_baseline") in df:
        fig.add_trace(go.Scatter(x=df["date"], y=df[fc["best_baseline"]], name=fc["best_baseline"], line=dict(color="#94a3b8", dash="dot", width=1.5)))
    _split_shapes(fig, df["date"], df["split"])
    fig.update_yaxes(title="Daily revenue (£)", tickformat=",")
    fig.update_xaxes(rangeslider=dict(visible=True, thickness=0.06), rangeselector=_range_buttons())
    ttl = "1 trading day ahead" if h == "1" else f"{h} trading days ahead"
    return _layout(fig, f"Actual vs predicted revenue - held-out data, forecast made {ttl}", height=480)


def revenue_forecast(f, q):
    fc = _fc()
    d = Q.full_daily_series()
    if not fc or d.empty or not fc.get("future"):
        return empty("Forecast not available")
    fut = fc["future"]
    try:
        days = int(q.get("days", 30) or 30)
    except (ValueError, TypeError):
        days = 30
    days = max(1, min(days, len(fut["dates"])))
    best = fc["best_model"]
    sel = [m for m in (q.get("models") or "").split(",") if m in fut["models"]] or [best]
    hist = d["revenue"].tail(75)
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=hist.index, y=hist.values, name="Actual (history)", line=dict(color=MODEL_COLORS["Actual"], width=2.5)))
    x = pd.to_datetime(fut["dates"][:days])
    for m in sel:
        y = np.array(fut["models"][m][:days])
        fig.add_trace(go.Scatter(x=x, y=y, name=f"{m} forecast" + (" (selected)" if m == best else ""),
                                 line=dict(color=MODEL_COLORS.get(m, COLORS[0]), width=3 if m == best else 2, dash="solid" if m == best else "dot")))
        if m == best and fut.get("band_rmse_by_h"):
            w = 1.2816 * np.array(fut["band_rmse_by_h"][:days])
            fig.add_trace(go.Scatter(x=list(x) + list(x[::-1]), y=list(np.maximum(y + w, 0)) + list(np.maximum(y - w, 0))[::-1],
                                     fill="toself", fillcolor="rgba(251,191,36,0.14)", line=dict(width=0), name="≈80% band", hoverinfo="skip"))
    fig.add_vline(x=hist.index[-1], line_dash="dash", line_color="rgba(148,163,184,0.7)")
    fig.update_yaxes(title="Daily revenue (£)", tickformat=",")
    fig.update_xaxes(rangeslider=dict(visible=True, thickness=0.06), rangeselector=_range_buttons())
    return _layout(fig, f"Revenue forecast - next {days} trading days (direct multi-horizon models)", height=480)


def model_comparison(f, q):
    fc = _fc()
    if not fc:
        return empty("No model results")
    metric = q.get("metric", "RMSE")
    metric = metric if metric in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "MASE", "Bias") else "RMSE"
    split = "val" if q.get("split") == "val" else "test"
    view = "pooled" if q.get("view") == "pooled" else "h1"
    names, vals, cols = [], [], []
    for k, v in fc["models"].items():
        if v.get("status") == "ok":
            m = v[split] if view == "h1" else v["multistep"][split]
            names.append(k)
            vals.append(m.get(metric))
            cols.append(MODEL_COLORS.get(k, COLORS[0]))
    for k, v in fc["baselines"].items():
        names.append(k + " (baseline)")
        vals.append(v[split][view if view == "pooled" else "h1"].get(metric))
        cols.append("#64748b")
    skipped = [f"{k}: {v.get('note', v.get('status'))}" for k, v in fc["models"].items() if v.get("status") != "ok"]
    fig = go.Figure(go.Bar(x=names, y=vals, marker=dict(color=cols), text=[f"{v:,.2f}" if v is not None else "n/a" for v in vals],
                           textposition="outside", hovertemplate="%{x}<br>" + metric + " = %{y:,.3f}<extra></extra>"))
    unit = {"MAE": " (£)", "RMSE": " (£)", "R2": "", "MAPE": " (%)", "sMAPE": " (%)", "MASE": " (<1 beats naive)", "Bias": " (£)"}.get(metric, "")
    fig.update_yaxes(title=metric + unit)
    where = {"val": "validation", "test": "test"}[split]
    vw = "1 day ahead" if view == "h1" else f"pooled horizons {fc['split']['pooled_horizons']}"
    if skipped:
        fig.add_annotation(text="; ".join(skipped), xref="paper", yref="paper", x=0, y=-0.28, showarrow=False, font=dict(size=11))
    return _layout(fig, f"Forecast model comparison - {metric} on {where} data ({vw})", height=440, legend=False, hovermode="closest")


def error_by_horizon(f, q):
    fc = _fc()
    if not fc:
        return empty()
    fig = go.Figure()
    for k, v in fc["models"].items():
        if v.get("status") == "ok":
            hs = sorted(v["by_horizon"], key=int)
            fig.add_trace(go.Scatter(x=[int(h) for h in hs], y=[v["by_horizon"][h]["RMSE"] for h in hs], name=k, mode="lines+markers",
                                     line=dict(color=MODEL_COLORS.get(k), width=2.5), marker=dict(size=4)))
    b = fc["baselines"].get(fc.get("best_baseline"))
    if b:
        hs = sorted(b["test"]["by_horizon"], key=int)
        fig.add_trace(go.Scatter(x=[int(h) for h in hs], y=[b["test"]["by_horizon"][h]["RMSE"] for h in hs],
                                 name=f"{fc['best_baseline']} (baseline)", line=dict(color="#94a3b8", dash="dot")))
    fig.update_xaxes(title="Forecast horizon (trading days ahead)")
    fig.update_yaxes(title="Test RMSE (£)", tickformat=",")
    return _layout(fig, "How forecast error grows with the horizon (test block)", height=400)


def feature_importance(f, q):
    fc = _fc()
    if not fc or not fc.get("importance"):
        return empty("No feature importance available")
    model = q.get("model") if q.get("model") in fc["importance"] else (
        fc["best_model"] if fc["best_model"] in fc["importance"] else next(iter(fc["importance"])))
    kind = "permutation" if q.get("kind") == "permutation" else "native"
    imp = fc["importance"][model].get(kind) or {}
    if not imp:
        return empty(f"No {kind} importance for {model}")
    s = pd.Series(imp).sort_values(ascending=False).head(12)[::-1]
    fig = go.Figure(go.Bar(x=s.values, y=[pretty_feature(i) for i in s.index], orientation="h",
                           marker=dict(color=s.values, colorscale=[[0, "#6366f1"], [1, "#f472b6"]])))
    xt = {"native": "|coefficient| (Linear) / impurity or gain importance", "permutation": "RMSE increase when the feature is shuffled (£)"}[kind]
    fig.update_xaxes(title=xt)
    return _layout(fig, f"Feature importance - {model} ({kind})", height=440, legend=False, hovermode="closest", margin=dict(l=250, r=20, t=50, b=50))


def residual_plots(f, q):
    fc = _fc()
    if not fc:
        return empty()
    h = q.get("h", "1") if q.get("h", "1") in fc["predictions"]["horizons"] else "1"
    slot = fc["predictions"]["horizons"][h]
    ok = [k for k, v in fc["models"].items() if v.get("status") == "ok"]
    if not ok:
        return empty("No trained forecast models available")
    model = q.get("model") if q.get("model") in ok else (fc["best_model"] or ok[0])
    test = np.array(slot["split"]) == "test"
    actual = np.array(slot["actual"])[test]
    pred = np.array(slot["models"][model])[test]
    dates = pd.to_datetime(np.array(slot["dates"])[test])
    resid = actual - pred
    fig = make_subplots(rows=1, cols=3, subplot_titles=("Residual over time", "Residual distribution", "Predicted vs actual"),
                        column_widths=[0.38, 0.27, 0.35])
    fig.add_trace(go.Scatter(x=dates, y=resid, mode="markers+lines", line=dict(width=1, color="rgba(148,163,184,.5)"),
                             marker=dict(size=7, color=np.where(resid >= 0, "#34d399", "#f87171")), name="Residual",
                             hovertemplate="%{x|%d %b %Y}<br>£%{y:,.0f}<extra></extra>"), 1, 1)
    fig.add_hline(y=0, line_dash="dash", line_color="rgba(148,163,184,.8)", row=1, col=1)
    fig.add_trace(go.Histogram(x=resid, nbinsx=18, marker=dict(color=COLORS[1]), name="Residuals"), 1, 2)
    lo, hi = float(min(actual.min(), pred.min())), float(max(actual.max(), pred.max()))
    fig.add_trace(go.Scatter(x=pred, y=actual, mode="markers", marker=dict(size=8, color=COLORS[0], opacity=.8), name="Days",
                             hovertemplate="Predicted £%{x:,.0f}<br>Actual £%{y:,.0f}<extra></extra>"), 1, 3)
    fig.add_trace(go.Scatter(x=[lo, hi], y=[lo, hi], mode="lines", line=dict(dash="dash", color="#fbbf24"), name="Perfect", hoverinfo="skip"), 1, 3)
    fig.update_xaxes(title="Predicted (£)", row=1, col=3)
    fig.update_yaxes(title="Actual (£)", row=1, col=3)
    fig.update_yaxes(title="Actual − predicted (£)", row=1, col=1)
    fig.update_xaxes(title="Error (£)", row=1, col=2)
    ttl = f"{model} - test-block errors (horizon {h}); mean error £{resid.mean():,.0f}, std £{resid.std():,.0f}"
    return _layout(fig, ttl, height=420, legend=False, hovermode="closest")


def lstm_training(f, q):
    fc = _fc()
    m = (fc or {}).get("models", {}).get("LSTM", {})
    if m.get("status") != "ok":
        return empty("LSTM not trained: " + str(m.get("note", "unavailable")))
    hst = m["history"]
    fig = go.Figure()
    fig.add_trace(go.Scatter(y=hst["loss"], name="Training loss", line=dict(color=COLORS[0])))
    fig.add_trace(go.Scatter(y=hst["val_loss"], name="Validation loss", line=dict(color=COLORS[2])))
    fig.add_vline(x=m["best_params"]["best_epoch"] - 1, line_dash="dash", line_color="#fbbf24", annotation_text="best epoch")
    fig.update_xaxes(title="Epoch")
    fig.update_yaxes(title="MSE (scaled target)")
    return _layout(fig, "LSTM training curve (early stopping on validation)", height=360)


# --- customer spend model ---------------------------------------------------
def spend_model_comparison(f, q):
    sp = Q.artifact("spend")
    if not sp:
        return empty("Customer spend model not available")
    metric = q.get("metric", "RMSE")
    metric = metric if metric in ("MAE", "RMSE", "R2", "MAPE", "sMAPE", "Bias") else "RMSE"
    names, vals, cols = [], [], []
    for k, v in sp["models"].items():
        if v.get("status") == "ok":
            names.append(k)
            vals.append(v["test"].get(metric))
            cols.append(MODEL_COLORS.get(k, COLORS[0]))
    for k, v in sp["baselines"].items():
        names.append(k)
        vals.append(v["test"].get(metric))
        cols.append("#64748b")
    fig = go.Figure(go.Bar(x=names, y=vals, marker=dict(color=cols), text=[f"{v:,.2f}" if v is not None else "n/a" for v in vals], textposition="outside"))
    fig.update_yaxes(title=metric + (" (£)" if metric in ("MAE", "RMSE") else ""))
    return _layout(fig, f"Next-90-day customer spend - {metric} on the test cut-off ({sp['cutoffs']['test']})", height=420, legend=False, hovermode="closest")


def spend_actual_vs_predicted(f, q):
    sp = Q.artifact("spend")
    if not sp or not sp.get("test_scatter"):
        return empty()
    ts = sp["test_scatter"]
    model = sp["best_by_test"] if sp["best_by_test"] in ts else sp["best_model"]
    if not model or model not in ts:
        return empty()
    a, p = np.array(ts["actual"]), np.array(ts[model])
    ids = sp["test_customer_ids"]
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=p + 1, y=a + 1, mode="markers", marker=dict(size=5, color=COLORS[0], opacity=.45), text=[f"Customer {i}" for i in ids],
                               hovertemplate="%{text}<br>Predicted £%{customdata[0]:,.0f}<br>Actual £%{customdata[1]:,.0f}<extra></extra>",
                               customdata=np.stack([p, a], axis=-1), name="Customers"))
    lo, hi = 1, float(max(a.max(), p.max()) + 1)
    fig.add_trace(go.Scatter(x=[lo, hi], y=[lo, hi], mode="lines", line=dict(dash="dash", color="#fbbf24"), name="Perfect prediction", hoverinfo="skip"))
    fig.update_xaxes(type="log", title="Predicted next-90-day spend (£, log, +1)")
    fig.update_yaxes(type="log", title="Actual next-90-day spend (£, log, +1)")
    return _layout(fig, f"{model}: predicted vs actual customer spend (test cut-off)", height=440, hovermode="closest")


def spend_importance(f, q):
    sp = Q.artifact("spend")
    if not sp or not sp.get("importance"):
        return empty()
    model = q.get("model") if q.get("model") in sp["importance"] else sp["best_model"]
    kind = "permutation" if q.get("kind") == "permutation" else "native"
    imp = sp["importance"][model].get(kind) or {}
    if not imp:
        return empty()
    s = pd.Series(imp).sort_values().tail(12)
    fig = go.Figure(go.Bar(x=s.values, y=[i.replace("_", " ") for i in s.index], orientation="h",
                           marker=dict(color=s.values, colorscale=[[0, "#6366f1"], [1, "#22d3ee"]])))
    return _layout(fig, f"Customer-spend drivers - {model} ({kind})", height=420, legend=False, hovermode="closest", margin=dict(l=150, r=20, t=50, b=45))


# ===========================================================================
# Customers (RFM + K-Means)
# ===========================================================================
def _customers():
    def _f():
        return pd.DataFrame(list(CustomerProfile.objects.values()))
    return Q.cached(["customers_df"], _f)


def rfm_heatmap(f, q):
    c = _customers()
    if c.empty:
        return empty("No customer data")
    pv = c.pivot_table(index="f_score", columns="r_score", values="monetary", aggfunc="mean").reindex(index=range(5, 0, -1), columns=range(1, 6))
    cnt = c.pivot_table(index="f_score", columns="r_score", values="monetary", aggfunc="size").reindex(index=range(5, 0, -1), columns=range(1, 6)).fillna(0)
    fig = go.Figure(go.Heatmap(z=pv.values, x=[f"R{i}" for i in range(1, 6)], y=[f"F{i}" for i in range(5, 0, -1)], colorscale="Plasma",
                               customdata=cnt.values, colorbar=dict(title="Avg £"),
                               text=[[f"£{v:,.0f}" if pd.notna(v) else "" for v in row] for row in pv.values], texttemplate="%{text}",
                               hovertemplate="%{y} %{x}<br>Avg spend £%{z:,.0f}<br>%{customdata:.0f} customers<extra></extra>"))
    fig.update_xaxes(title="Recency score (5 = bought most recently)")
    fig.update_yaxes(title="Frequency score (5 = most orders)")
    return _layout(fig, "RFM grid: average lifetime spend by recency × frequency quintile", height=420, legend=False, hovermode="closest")


def rfm_distributions(f, q):
    c = _customers()
    if c.empty:
        return empty()
    fig = make_subplots(rows=1, cols=3, subplot_titles=("Recency (days since last order)", "Frequency (orders, log)", "Monetary (£, log)"))
    fig.add_trace(go.Histogram(x=c["recency"], nbinsx=40, marker=dict(color=COLORS[0])), 1, 1)
    fig.add_trace(go.Histogram(x=np.log10(c["frequency"].clip(lower=1)), nbinsx=30, marker=dict(color=COLORS[1])), 1, 2)
    fig.add_trace(go.Histogram(x=np.log10(c["monetary"].clip(lower=1)), nbinsx=40, marker=dict(color=COLORS[2])), 1, 3)
    for col, ticks in ((2, [1, 2, 5, 10, 30, 100]), (3, [10, 100, 1000, 10000, 100000])):
        fig.update_xaxes(tickvals=np.log10(ticks), ticktext=[f"{t:,}" for t in ticks], row=1, col=col)
    return _layout(fig, None, height=360, legend=False, hovermode="closest")


def rfm_segments(f, q):
    c = _customers()
    if c.empty:
        return empty()
    g = c.groupby("rfm_segment").agg(customers=("monetary", "size"), revenue=("monetary", "sum")).sort_values("revenue", ascending=False).reset_index()
    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(go.Bar(x=g["rfm_segment"], y=g["customers"], name="Customers", marker=dict(color=[SEG_COLORS.get(s, COLORS[1]) for s in g["rfm_segment"]])), secondary_y=False)
    fig.add_trace(go.Scatter(x=g["rfm_segment"], y=g["revenue"], name="Lifetime revenue (£)", mode="lines+markers", line=dict(color="#e2e8f0", width=2)), secondary_y=True)
    fig.update_yaxes(title="Customers", secondary_y=False)
    fig.update_yaxes(title="Revenue (£)", tickformat=",", secondary_y=True)
    return _layout(fig, "Rule-based RFM segments (quintile scores)", height=400)


def segments_scatter(f, q):
    c = _customers()
    if c.empty:
        return empty()
    fig = go.Figure()
    for lab, d in c.groupby("cluster_label"):
        d = d.sample(min(len(d), 1500), random_state=1)
        fig.add_trace(go.Scatter(x=d["pc1"], y=d["pc2"], mode="markers", name=lab, marker=dict(size=5, opacity=.65, color=SEG_COLORS.get(lab)),
                                   customdata=np.stack([d["customer_id"], d["recency"], d["frequency"], d["monetary"]], axis=-1),
                                   hovertemplate="<b>" + lab + "</b><br>Customer %{customdata[0]}<br>Recency %{customdata[1]}d · "
                                                 "Orders %{customdata[2]}<br>Spend £%{customdata[3]:,.0f}<extra></extra>"))
    sv = (Q.artifact("segments") or {}).get("explained_variance_pca", [0, 0])
    fig.update_xaxes(title=f"PC1 ({sv[0] * 100:.0f}% of variance)")
    fig.update_yaxes(title=f"PC2 ({sv[1] * 100:.0f}% of variance)")
    return _layout(fig, "K-Means customer segments (PCA projection of log-scaled RFM)", height=470, hovermode="closest")


def segments_3d(f, q):
    c = _customers()
    if c.empty:
        return empty()
    fig = go.Figure()
    for lab, d in c.groupby("cluster_label"):
        d = d.sample(min(len(d), 900), random_state=2)
        fig.add_trace(go.Scatter3d(x=d["recency"], y=np.log10(d["frequency"]), z=np.log10(d["monetary"].clip(lower=1)), mode="markers", name=lab,
                                   marker=dict(size=2.6, opacity=.75, color=SEG_COLORS.get(lab)),
                                   customdata=np.stack([d["frequency"], d["monetary"]], axis=-1),
                                   hovertemplate="Recency %{x}d<br>Orders %{customdata[0]}<br>£%{customdata[1]:,.0f}<extra>" + lab + "</extra>"))
    fig.update_layout(scene=dict(xaxis_title="Recency (days)", yaxis_title="log10 frequency", zaxis_title="log10 monetary"))
    return _layout(fig, "Segments in RFM space (drag to rotate)", height=500, hovermode="closest", margin=dict(l=0, r=0, t=50, b=0))


def segment_sizes(f, q):
    seg = Q.artifact("segments")
    if not seg or not seg.get("profile"):
        return empty()
    p = pd.DataFrame(seg["profile"])
    fig = make_subplots(rows=1, cols=2, specs=[[{"type": "domain"}, {"type": "domain"}]], subplot_titles=("Customers", "Revenue"))
    cols = [SEG_COLORS.get(s, COLORS[1]) for s in p["cluster_label"]]
    fig.add_trace(go.Pie(labels=p["cluster_label"], values=p["customers"], hole=.55, marker=dict(colors=cols), sort=False,
                         hovertemplate="%{label}<br>%{value:,} customers (%{percent})<extra></extra>"), 1, 1)
    fig.add_trace(go.Pie(labels=p["cluster_label"], values=p["total_revenue"], hole=.55, marker=dict(colors=cols), sort=False,
                         hovertemplate="%{label}<br>£%{value:,.0f} (%{percent})<extra></extra>"), 1, 2)
    return _layout(fig, "Segment size vs revenue contribution", height=380, hovermode="closest")


def segment_profile(f, q):
    seg = Q.artifact("segments")
    if not seg or not seg.get("profile"):
        return empty()
    p = pd.DataFrame(seg["profile"])
    fig = go.Figure()
    for _, r in p.iterrows():
        vals = [1 - (r["recency"] - p["recency"].min()) / ((p["recency"].max() - p["recency"].min()) or 1),
                (r["frequency"] - p["frequency"].min()) / ((p["frequency"].max() - p["frequency"].min()) or 1),
                (r["monetary"] - p["monetary"].min()) / ((p["monetary"].max() - p["monetary"].min()) or 1)]
        fig.add_trace(go.Scatterpolar(r=vals + [vals[0]], theta=["Recency (recent=high)", "Frequency", "Monetary", "Recency (recent=high)"],
                                      fill="toself", name=r["cluster_label"], line=dict(color=SEG_COLORS.get(r["cluster_label"])), opacity=.7,
                                      hovertemplate=f"<b>{r['cluster_label']}</b><br>median recency {r['recency']:.0f}d · orders {r['frequency']:.0f} · £{r['monetary']:,.0f}<extra></extra>"))
    fig.update_layout(polar=dict(radialaxis=dict(visible=True, range=[0, 1], showticklabels=False)))
    return _layout(fig, "Segment fingerprints (min-max scaled cluster medians)", height=420, hovermode="closest")


def kmeans_selection(f, q):
    seg = Q.artifact("segments")
    if not seg or not seg.get("scan"):
        return empty()
    s = pd.DataFrame(seg["scan"])
    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(go.Scatter(x=s["k"], y=s["inertia"], name="Inertia (elbow)", mode="lines+markers", line=dict(color=COLORS[0])), secondary_y=False)
    fig.add_trace(go.Scatter(x=s["k"], y=s["silhouette"], name="Silhouette", mode="lines+markers", line=dict(color=COLORS[3])), secondary_y=True)
    fig.add_vline(x=seg["k"], line_dash="dash", line_color="#f472b6", annotation_text=f"chosen k={seg['k']}")
    fig.update_xaxes(title="Number of clusters k")
    fig.update_yaxes(title="Inertia", secondary_y=False)
    fig.update_yaxes(title="Silhouette score", secondary_y=True)
    return _layout(fig, "Choosing k: elbow and silhouette", height=380)


# ===========================================================================
# Anomalies
# ===========================================================================
def anomaly_daily(f, q):
    rows = list(DailyAnomaly.objects.order_by("date").values())
    if not rows:
        return empty()
    df = _crop(pd.DataFrame(rows), f, "date")
    if df.empty:
        return empty()
    df["date"] = pd.to_datetime(df["date"])
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=df["date"], y=df["expected"], name="Expected (weekday-adjusted)", line=dict(color="#94a3b8", dash="dot", width=1.5)))
    fig.add_trace(go.Scatter(x=df["date"], y=df["revenue"], name="Revenue", line=dict(color=COLORS[0], width=1.8)))
    a = df[df["is_anomaly"]]
    for flag, name, color, sym in ((a["z_flag"] & a["iso_flag"], "Flagged by both methods", "#f87171", "diamond"),
                                   (a["z_flag"] & ~a["iso_flag"], "Robust z-score only", "#fbbf24", "circle"),
                                   (~a["z_flag"] & a["iso_flag"], "Isolation Forest only", "#c084fc", "square")):
        d = a[flag]
        if len(d):
            fig.add_trace(go.Scatter(x=d["date"], y=d["revenue"], mode="markers", name=name, marker=dict(size=11, color=color, symbol=sym, line=dict(width=1, color="white")),
                                     customdata=np.stack([d["expected"], d["robust_z"], d["reason"]], axis=-1),
                                     hovertemplate="%{x|%a %d %b %Y}<br>Revenue £%{y:,.0f} (expected £%{customdata[0]:,.0f})<br>"
                                                   "z=%{customdata[1]:.1f}<br>%{customdata[2]}<extra></extra>"))
    fig.update_yaxes(title="Daily revenue (£)", tickformat=",")
    fig.update_xaxes(rangeslider=dict(visible=True, thickness=0.06), rangeselector=_range_buttons())
    return _layout(fig, f"Daily revenue anomalies ({int(df['is_anomaly'].sum())} flagged days)", height=480)


def anomaly_invoices(f, q):
    rows = list(InvoiceAnomaly.objects.values())
    if not rows:
        return empty("No invoice anomalies")
    df = pd.DataFrame(rows)
    if f.start:
        df = df[df["date"] >= pd.Timestamp(f.start)]
    if f.end:
        df = df[df["date"] <= pd.Timestamp(f.end) + pd.Timedelta(days=1)]
    if df.empty:
        return empty()
    fig = go.Figure(go.Scatter(
        x=df["quantity"], y=df["revenue"], mode="markers",
        marker=dict(size=np.clip(8 + df["score"] * 14, 8, 30), color=df["score"], colorscale="Turbo", showscale=True, colorbar=dict(title="Anomaly score"), opacity=.8),
        customdata=np.stack([df["invoice_no"], df["country"], df["lines"], df["reason"], df["date"].dt.strftime("%d %b %Y")], axis=-1),
        hovertemplate="Invoice %{customdata[0]} · %{customdata[4]}<br>%{customdata[1]} · %{customdata[2]} products<br>"
                      "£%{y:,.0f} for %{x:,} units<br>%{customdata[3]}<extra></extra>"))
    fig.update_xaxes(type="log", title="Units on invoice (log)")
    fig.update_yaxes(type="log", title="Invoice value (£, log)")
    return _layout(fig, f"Unusual invoices (Isolation Forest, {len(df)} shown)", height=470, legend=False, hovermode="closest")


CHARTS = {fn.__name__: fn for fn in (
    sales_trend, sales_distribution, correlation_heatmap, hour_dow_heatmap, top_products, product_pareto, country_revenue,
    country_treemap, product_country_heatmap, product_trend, product_growth, basket_pairs, actual_vs_predicted, revenue_forecast,
    model_comparison, error_by_horizon, feature_importance, residual_plots, lstm_training, spend_model_comparison,
    spend_actual_vs_predicted, spend_importance, rfm_heatmap, rfm_distributions, rfm_segments, segments_scatter, segments_3d,
    segment_sizes, segment_profile, kmeans_selection, anomaly_daily, anomaly_invoices)}
