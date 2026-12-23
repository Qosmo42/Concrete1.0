"""Exploratory data analysis on the merged restaurant sales dataset.

Pure analysis + Plotly figure builders, no Streamlit. The dashboard (app.py and
views/) imports these; running this file directly prints a text summary.

Definitions
    revenue = price * item_count      ("sales" in money terms)
    units   = item_count              ("sales volume")
    "per day" figures divide by the number of calendar days in the selection,
    so periods of different lengths compare fairly.

Every analysis takes a `metric` argument: "revenue" or "item_count".
"""
import calendar
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from plotly.subplots import make_subplots

BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "data" / "merged" / "merged_sales.csv"

DOW_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
DOW_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MONTH_ORDER = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
               "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
QUARTERS = ["Q1", "Q2", "Q3", "Q4"]

METRICS = {"revenue": "Revenue", "item_count": "Units sold"}

# --------------------------------------------------------------------------- #
# Design tokens (light theme). Categorical order is fixed and validated:
# a store keeps its slot whatever the filter, so colour follows the entity.
# --------------------------------------------------------------------------- #
PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
ACCENT = PALETTE[0]
NEGATIVE = "#ec4647"          # diverging pole for "below average"
MUTED = "#d0d0d0"             # de-emphasised marks
INK, INK_2 = "#191919", "#666666"
GRID, AXIS = "#e7e7e7", "#c2c2c2"
SURFACE = "#ffffff"
SEQUENTIAL = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
DIVERGING = [[0.0, "#c93a3b"], [0.25, "#f19a9a"], [0.5, "#efefef"],
             [0.75, "#84b9f3"], [1.0, "#1b64be"]]
FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

TEMPLATE = go.layout.Template(layout=dict(
    font=dict(family=FONT, size=13, color=INK),
    paper_bgcolor=SURFACE, plot_bgcolor=SURFACE,
    colorway=PALETTE,
    margin=dict(l=64, r=20, t=40, b=44),
    xaxis=dict(showgrid=False, zeroline=False, showline=True, linecolor=AXIS, ticks="", automargin=True,
               tickfont=dict(color=INK_2), title=dict(font=dict(color=INK_2, size=12))),
    yaxis=dict(gridcolor=GRID, zeroline=False, showline=False, ticks="", automargin=True,
               tickfont=dict(color=INK_2), title=dict(font=dict(color=INK_2, size=12))),
    legend=dict(orientation="h", yanchor="bottom", y=1.0, x=0, xanchor="left",
                title_text="", font=dict(color=INK_2)),
    hoverlabel=dict(bgcolor=SURFACE, bordercolor=AXIS, font=dict(family=FONT, color=INK)),
    hovermode="closest",
    bargap=0.3, bargroupgap=0.08, barcornerradius=4,
    coloraxis=dict(colorbar=dict(outlinewidth=0, thickness=12, tickfont=dict(color=INK_2))),
))


def _fig(fig, y_title=None, x_title=None, height=360):
    fig.update_layout(template=TEMPLATE, height=height)
    if y_title is not None:
        fig.update_yaxes(title_text=y_title)
    if x_title is not None:
        fig.update_xaxes(title_text=x_title)
    return fig


def hover_format(metric):
    return "$,.0f" if metric == "revenue" else ",.0f"


def tick_prefix(metric):
    return "$" if metric == "revenue" else ""


def fmt(value, metric, compact=False):
    """Format a metric value for text: $1.2M / 12.3K when compact."""
    prefix = "$" if metric == "revenue" else ""
    if compact:
        for div, suffix in ((1e6, "M"), (1e3, "K")):
            if abs(value) >= div:
                return f"{prefix}{value / div:,.1f}{suffix}"
    return f"{prefix}{value:,.0f}"


# --------------------------------------------------------------------------- #
# Data
# --------------------------------------------------------------------------- #
def load_data(path=DATA_FILE):
    df = pd.read_csv(path, parse_dates=["date"])
    df["revenue"] = df["price"] * df["item_count"]
    df["year"] = df["date"].dt.year
    df["month"] = pd.Categorical(df["date"].dt.strftime("%b"), MONTH_ORDER, ordered=True)
    df["quarter"] = pd.Categorical("Q" + df["date"].dt.quarter.astype(str), QUARTERS, ordered=True)
    df["day_of_week"] = pd.Categorical(df["date"].dt.day_name(), DOW_ORDER, ordered=True)
    return df


def store_order(df):
    return df.drop_duplicates("store_id").sort_values("store_id")["store_name"].tolist()


def store_colors(df):
    """Fixed store -> colour map. Build it from the FULL dataset, not a filtered one."""
    return {name: PALETTE[i % len(PALETTE)] for i, name in enumerate(store_order(df))}


def filter_data(df, start, end, stores):
    mask = df["date"].between(start, end) & df["store_name"].isin(stores)
    return df.loc[mask]


def n_days(df):
    return df["date"].nunique()


def daily_series(df, metric):
    """Total metric per calendar day (all selected stores combined)."""
    return df.groupby("date")[metric].sum()


def _add_calendar(frame, date_col="date"):
    d = frame[date_col].dt
    frame["year"] = d.year
    frame["month"] = pd.Categorical(d.strftime("%b"), MONTH_ORDER, ordered=True)
    frame["quarter"] = pd.Categorical("Q" + d.quarter.astype(str), QUARTERS, ordered=True)
    frame["day_of_week"] = pd.Categorical(d.day_name(), DOW_ORDER, ordered=True)
    return frame


def daily_frame(df, metric):
    return _add_calendar(daily_series(df, metric).rename("value").reset_index())


# --------------------------------------------------------------------------- #
# KPIs
# --------------------------------------------------------------------------- #
def kpi_values(df):
    days = max(n_days(df), 1)
    revenue, units = df["revenue"].sum(), df["item_count"].sum()
    return {
        "revenue": revenue,
        "units": units,
        "revenue_per_day": revenue / days,
        "price_per_unit": revenue / units if units else np.nan,
    }


def previous_period(start, end):
    """The equally long period that ends the day before `start`."""
    length = end - start
    prev_end = start - pd.Timedelta(days=1)
    return prev_end - length, prev_end


def pct_change(cur, prev):
    if prev is None or not prev or np.isnan(prev):
        return None
    return (cur - prev) / prev * 100


def weekly_spark(df, metric):
    return daily_series(df, metric).resample("W").sum().round(0).tolist()


# --------------------------------------------------------------------------- #
# a. Overall pattern
# --------------------------------------------------------------------------- #
def trend_data(df, metric, freq="D"):
    """Average per day within each period ('D', 'W' or 'M'), plus a 30-day average for daily."""
    daily = daily_series(df, metric)
    if freq == "D":
        out = daily.rename("value").to_frame()
        out["rolling_30d"] = daily.rolling(30, center=True, min_periods=15).mean()
    else:
        rule = {"W": "W-MON", "M": "MS"}[freq]
        out = daily.resample(rule, label="left", closed="left").mean().rename("value").to_frame()
    return out.reset_index()


def fig_trend(df, metric, freq="D"):
    data = trend_data(df, metric, freq)
    hf = hover_format(metric)
    fig = go.Figure()
    if freq == "D":
        fig.add_scatter(x=data["date"], y=data["value"], name="Daily", mode="lines",
                        line=dict(color="#b6d5f8", width=1),
                        hovertemplate=f"%{{x|%a %d %b %Y}}<br>Daily: %{{y:{hf}}}<extra></extra>")
        fig.add_scatter(x=data["date"], y=data["rolling_30d"], name="30-day average", mode="lines",
                        line=dict(color=ACCENT, width=2),
                        hovertemplate=f"30-day avg: %{{y:{hf}}}<extra></extra>")
        fig.update_layout(hovermode="x unified")
    else:
        label = {"W": "Week of %d %b %Y", "M": "%b %Y"}[freq]
        fig.add_scatter(x=data["date"], y=data["value"], mode="lines+markers" if freq == "M" else "lines",
                        line=dict(color=ACCENT, width=2), marker=dict(size=8), showlegend=False,
                        hovertemplate=f"%{{x|{label}}}<br>Avg per day: %{{y:{hf}}}<extra></extra>")
    fig.update_yaxes(tickprefix=tick_prefix(metric), rangemode="tozero")
    return _fig(fig, f"{METRICS[metric]} per day")


def decompose(daily):
    """Split a daily series into trend + yearly + weekly components.

    Uses MSTL (weekly + yearly cycles) when there are 2+ years of data,
    STL with a weekly cycle when there are 4+ weeks, otherwise returns None.
    """
    from statsmodels.tsa.seasonal import MSTL, STL

    daily = daily.asfreq("D").fillna(0)
    if len(daily) >= 2 * 365 + 7:
        res = MSTL(daily, periods=(7, 365)).fit()
        out = pd.DataFrame({"trend": res.trend,
                            "weekly": res.seasonal["seasonal_7"],
                            "yearly": res.seasonal["seasonal_365"]})
    elif len(daily) >= 28:
        res = STL(daily, period=7).fit()
        out = pd.DataFrame({"trend": res.trend, "weekly": res.seasonal})
    else:
        return None
    out["observed"] = daily
    return out


def fig_decomposition(comp, metric):
    rows = [("trend", "Long-term trend")]
    if "yearly" in comp:
        rows.append(("yearly", "Yearly cycle (vs trend)"))
    rows.append(("weekly", "Weekly cycle (vs trend)"))
    fig = make_subplots(rows=len(rows), cols=1, shared_xaxes=True, vertical_spacing=0.09,
                        subplot_titles=[r[1] for r in rows])
    hf = hover_format(metric)
    for i, (col, label) in enumerate(rows, start=1):
        fig.add_scatter(x=comp.index, y=comp[col], mode="lines", name=label, showlegend=False,
                        line=dict(color=ACCENT, width=2 if col != "weekly" else 1),
                        hovertemplate=f"%{{x|%d %b %Y}}<br>{label}: %{{y:{hf}}}<extra></extra>",
                        row=i, col=1)
        if col != "trend":
            fig.add_hline(y=0, line=dict(color=AXIS, width=1), row=i, col=1)
    fig.update_yaxes(tickprefix=tick_prefix(metric))
    fig.update_annotations(font=dict(size=12, color=INK_2), x=0, xanchor="left")
    return _fig(fig, height=170 * len(rows) + 40)


def yoy_growth(df, metric):
    """Average per day for each FULL calendar year in the selection, and growth vs the year before."""
    daily = daily_frame(df, metric)
    per_year = daily.groupby("year").agg(days=("value", "size"), per_day=("value", "mean"))
    full_days = {y: 366 if calendar.isleap(y) else 365 for y in per_year.index}
    per_year = per_year[[per_year.loc[y, "days"] == full_days[y] for y in per_year.index]]
    per_year["growth_pct"] = per_year["per_day"].pct_change() * 100
    return per_year.reset_index()


# --------------------------------------------------------------------------- #
# b. Day of week
# --------------------------------------------------------------------------- #
def dow_stats(df, metric):
    daily = daily_frame(df, metric)
    overall = daily["value"].mean()
    stats = (daily.groupby("day_of_week", observed=True)["value"]
                  .agg(mean="mean", median="median", std="std", days="size").reset_index())
    stats["index"] = stats["mean"] / overall * 100
    stats["share_pct"] = (daily.groupby("day_of_week", observed=True)["value"].sum().values
                          / daily["value"].sum() * 100)
    return stats


def fig_dow_box(df, metric):
    daily = daily_frame(df, metric)
    daily["day"] = daily["day_of_week"].cat.rename_categories(DOW_SHORT)
    fig = px.box(daily, x="day", y="value", color_discrete_sequence=[ACCENT],
                 category_orders={"day": DOW_SHORT}, hover_data={"date": "|%d %b %Y"})
    fig.update_traces(marker=dict(size=4, opacity=0.5), line=dict(width=1.5), fillcolor="rgba(37,125,224,0.18)")
    fig.update_yaxes(tickprefix=tick_prefix(metric), rangemode="tozero")
    return _fig(fig, f"{METRICS[metric]} per day", "")


def fig_index_bars(labels, index_values, title_hover="Index"):
    """Bars around a 100 = average baseline: blue above, red below (diverging)."""
    delta = np.asarray(index_values) - 100
    colors = [ACCENT if d >= 0 else NEGATIVE for d in delta]
    fig = go.Figure(go.Bar(x=list(labels), y=delta, base=100, marker_color=colors,
                           customdata=np.asarray(index_values),
                           hovertemplate=f"%{{x}}<br>{title_hover}: %{{customdata:.0f}}<extra></extra>"))
    fig.add_hline(y=100, line=dict(color=INK_2, width=1, dash="dot"),
                  annotation_text="average = 100", annotation_position="top left",
                  annotation_font=dict(color=INK_2, size=11))
    return _fig(fig, "Index (average = 100)", "", height=300)


# --------------------------------------------------------------------------- #
# c. Months
# --------------------------------------------------------------------------- #
def month_year_matrix(df, metric):
    daily = daily_frame(df, metric)
    return daily.pivot_table(index="year", columns="month", values="value",
                             aggfunc="mean", observed=True)


def month_index(df, metric):
    daily = daily_frame(df, metric)
    overall = daily["value"].mean()
    out = daily.groupby("month", observed=True)["value"].mean().rename("per_day").reset_index()
    out["index"] = out["per_day"] / overall * 100
    return out


def fig_month_heatmap(df, metric):
    mat = month_year_matrix(df, metric)
    text = mat.map(lambda v: "" if pd.isna(v) else fmt(v, metric, compact=True))
    fig = go.Figure(go.Heatmap(
        z=mat.values, x=[str(c) for c in mat.columns], y=[str(i) for i in mat.index],
        text=text.values, texttemplate="%{text}", textfont=dict(size=11),
        colorscale=SEQUENTIAL, xgap=2, ygap=2, coloraxis=None,
        colorbar=dict(title=dict(text="per day", font=dict(color=INK_2, size=11)),
                      tickprefix=tick_prefix(metric), thickness=12, outlinewidth=0),
        hovertemplate=f"%{{x}} %{{y}}<br>Avg per day: %{{z:{hover_format(metric)}}}<extra></extra>"))
    fig.update_yaxes(autorange="reversed", type="category", showgrid=False)
    fig.update_xaxes(showline=False)
    return _fig(fig, "", "", height=80 + 56 * len(mat))


# --------------------------------------------------------------------------- #
# d. Quarters
# --------------------------------------------------------------------------- #
def quarter_stats(df, metric):
    """Totals per quarter for COMPLETE quarters only, then mean / min / max across years."""
    daily = daily_frame(df, metric)
    per_q = daily.groupby(["year", "quarter"], observed=True).agg(
        total=("value", "sum"), days=("value", "size")).reset_index()
    per_q["calendar_days"] = [
        (pd.Period(f"{y}{q}", freq="Q").end_time.normalize()
         - pd.Period(f"{y}{q}", freq="Q").start_time).days + 1
        for y, q in zip(per_q["year"], per_q["quarter"])]
    complete = per_q[per_q["days"] == per_q["calendar_days"]]
    stats = (complete.groupby("quarter", observed=True)["total"]
                     .agg(mean="mean", min="min", max="max", years="size").reset_index())
    stats["share_pct"] = stats["mean"] / stats["mean"].sum() * 100
    return stats, complete


def fig_quarters(stats, metric):
    hf = hover_format(metric)
    fig = go.Figure(go.Bar(
        x=stats["quarter"].astype(str), y=stats["mean"], marker_color=ACCENT,
        error_y=dict(type="data", symmetric=False, array=stats["max"] - stats["mean"],
                     arrayminus=stats["mean"] - stats["min"], color=INK_2, thickness=1.5, width=6),
        customdata=stats[["min", "max", "years", "share_pct"]].values,
        hovertemplate=(f"%{{x}}<br>Average: %{{y:{hf}}}<br>Range: %{{customdata[0]:{hf}}}"
                       f" – %{{customdata[1]:{hf}}}<br>Years: %{{customdata[2]}}"
                       "<br>Share of year: %{customdata[3]:.1f}%<extra></extra>")))
    fig.update_yaxes(tickprefix=tick_prefix(metric))
    return _fig(fig, f"{METRICS[metric]} per quarter", "")


# --------------------------------------------------------------------------- #
# e. Restaurants
# --------------------------------------------------------------------------- #
def store_daily(df, metric):
    """Metric per store per day (one row per store-day)."""
    out = df.groupby(["store_name", "date"], as_index=False)[metric].sum()
    return _add_calendar(out.rename(columns={metric: "value"}))


def store_ranking(df, metric):
    days = max(n_days(df), 1)
    out = df.groupby("store_name", as_index=False)[metric].sum().rename(columns={metric: "total"})
    out["per_day"] = out["total"] / days
    out["share_pct"] = out["total"] / out["total"].sum() * 100
    return out.sort_values("total", ascending=False).reset_index(drop=True)


def fig_highlight_bars(data, x, y, metric_for_format, highlight=None, height=None):
    """Horizontal bars: the leader (or `highlight`) in the accent colour, the rest muted."""
    data = data.sort_values(x, ascending=True)
    lead = highlight if highlight is not None else data.iloc[-1][y]
    colors = [ACCENT if v == lead else MUTED for v in data[y]]
    hf = hover_format(metric_for_format) if metric_for_format else ",.2f"
    fig = go.Figure(go.Bar(x=data[x], y=data[y], orientation="h", marker_color=colors,
                           text=[fmt(v, metric_for_format, compact=True) if metric_for_format
                                 else f"{v:,.2f}" for v in data[x]],
                           textposition="outside", cliponaxis=False,
                           textfont=dict(color=INK_2, size=12),
                           hovertemplate=f"%{{y}}: %{{x:{hf}}}<extra></extra>"))
    fig.update_xaxes(showgrid=False, showticklabels=False, showline=False)
    fig.update_yaxes(showgrid=False)
    return _fig(fig, "", "", height=height or 60 + 44 * len(data))


SCALE_MODES = ["Actual", "Share of total", "Log scale", "Own scale per restaurant"]


def store_breakdown(df, metric, by):
    """Average metric per day for each store within each year / month / weekday."""
    sd = store_daily(df, metric)
    out = sd.groupby(["store_name", by], observed=True)["value"].mean().rename("per_day").reset_index()
    if by == "year":
        out["year"] = out["year"].astype(str)
    if by == "day_of_week":
        out["day_of_week"] = out["day_of_week"].cat.rename_categories(DOW_SHORT)
    return out


def fig_store_breakdown(df, metric, by, scale, colors):
    data = store_breakdown(df, metric, by)
    x_order = sorted(data["year"].unique()) if by == "year" else \
        {"month": MONTH_ORDER, "day_of_week": DOW_SHORT}[by]
    orders = {by: x_order, "store_name": [s for s in colors if s in set(data["store_name"])]}
    hf = hover_format(metric)
    kwargs = dict(x=by, y="per_day", color="store_name", color_discrete_map=colors,
                  category_orders=orders)
    line_like = by != "year"

    if scale == "Share of total":
        fig = px.bar(data, barmode="stack", **kwargs)
        fig.update_layout(barnorm="percent")
        fig.update_traces(marker_line=dict(color=SURFACE, width=1),
                          hovertemplate="%{fullData.name}<br>%{x}: %{y:.1f}% of total<extra></extra>")
        fig.update_yaxes(ticksuffix="%", title_text="Share of total")
        return _fig(fig, None, "")

    if scale == "Own scale per restaurant":
        n = data["store_name"].nunique()
        plot = px.line if line_like else px.bar
        extra = dict(markers=True) if line_like else {}
        fig = plot(data, facet_col="store_name", facet_col_wrap=3, facet_row_spacing=0.16,
                   facet_col_spacing=0.06, **kwargs, **extra)
        fig.update_yaxes(matches=None, showticklabels=True, tickprefix=tick_prefix(metric), title_text="")
        fig.update_xaxes(title_text="", tickangle=0)
        fig.for_each_annotation(lambda a: a.update(text=a.text.split("=")[-1],
                                                   font=dict(color=INK, size=12)))
        fig.update_layout(showlegend=False)
        fig.update_traces(hovertemplate=f"%{{fullData.name}}<br>%{{x}}: %{{y:{hf}}} per day<extra></extra>")
        return _fig(fig, None, None, height=260 * int(np.ceil(n / 3)) + 20)

    plot = px.line if line_like else px.bar
    extra = dict(markers=True) if line_like else dict(barmode="group")
    fig = plot(data, **kwargs, **extra)
    if line_like:
        fig.update_traces(line=dict(width=2), marker=dict(size=8, line=dict(color=SURFACE, width=2)))
    fig.update_traces(hovertemplate=f"%{{fullData.name}}<br>%{{x}}: %{{y:{hf}}} per day<extra></extra>")
    fig.update_yaxes(tickprefix=tick_prefix(metric))
    if scale == "Log scale":
        fig.update_yaxes(type="log")
    else:
        fig.update_yaxes(rangemode="tozero")
    return _fig(fig, f"{METRICS[metric]} per day", "")


def store_weekday_index(df, metric):
    """Each store's weekday average as an index of its own daily average (100 = typical day)."""
    sd = store_daily(df, metric)
    by_dow = sd.groupby(["store_name", "day_of_week"], observed=True)["value"].mean().unstack()
    base = sd.groupby("store_name")["value"].mean()
    idx = by_dow.div(base.replace(0, np.nan), axis=0) * 100
    idx.columns = DOW_SHORT[:len(idx.columns)]
    return idx


def fig_store_weekday_heatmap(idx, colors):
    idx = idx.reindex([s for s in colors if s in idx.index])
    span = float(np.nanmax(np.abs(idx.values - 100))) if idx.size else 50
    fig = go.Figure(go.Heatmap(
        z=idx.values, x=list(idx.columns), y=list(idx.index), colorscale=DIVERGING,
        zmid=100, zmin=100 - span, zmax=100 + span, xgap=2, ygap=2,
        text=np.vectorize(lambda v: "" if np.isnan(v) else f"{v:.0f}")(idx.values),
        texttemplate="%{text}", textfont=dict(size=11),
        colorbar=dict(title=dict(text="index", font=dict(color=INK_2, size=11)),
                      thickness=12, outlinewidth=0),
        hovertemplate="%{y} · %{x}<br>Index: %{z:.0f} (100 = its average day)<extra></extra>"))
    fig.update_yaxes(autorange="reversed", showgrid=False)
    fig.update_xaxes(showline=False, side="top")
    return _fig(fig, "", "", height=80 + 44 * len(idx))


# --------------------------------------------------------------------------- #
# f. Items
# --------------------------------------------------------------------------- #
def item_table(df):
    out = (df.groupby(["item_id", "item_name", "store_name"], as_index=False)
             .agg(units=("item_count", "sum"), revenue=("revenue", "sum"),
                  price=("price", "first"), kcal=("kcal", "first")))
    dup = out["item_name"].duplicated(keep=False)
    out["label"] = np.where(dup, out["item_name"] + " (" + out["store_name"] + ")", out["item_name"])
    return out


def _metric_col(metric):
    return "revenue" if metric == "revenue" else "units"


def top_items(df, metric, n=10):
    col = _metric_col(metric)
    items = item_table(df).sort_values(col, ascending=False)
    items["share_pct"] = items[col] / items[col].sum() * 100
    return items.head(n).reset_index(drop=True)


def fig_top_items(df, metric, n, colors):
    data = top_items(df, metric, n)
    col = _metric_col(metric)
    hf = hover_format(metric)
    present = [s for s in colors if s in set(data["store_name"])]
    fig = px.bar(data, x=col, y="label", orientation="h", color="store_name",
                 color_discrete_map=colors, category_orders={"store_name": present},
                 custom_data=["store_name", "share_pct"])
    fig.update_traces(hovertemplate=(f"%{{y}}<br>%{{customdata[0]}}<br>{METRICS[metric]}: %{{x:{hf}}}"
                                     "<br>Share of selection: %{customdata[1]:.1f}%<extra></extra>"))
    fig.update_yaxes(categoryorder="total ascending", title_text="")
    fig.update_xaxes(tickprefix=tick_prefix(metric), showgrid=True, gridcolor=GRID, showline=False)
    fig.update_layout(bargap=0.25)
    return _fig(fig, None, METRICS[metric], height=90 + 30 * len(data))


def pareto(df, metric):
    col = _metric_col(metric)
    items = item_table(df).sort_values(col, ascending=False).reset_index(drop=True)
    total = items[col].sum()
    items["rank"] = np.arange(1, len(items) + 1)
    items["cum_share_pct"] = items[col].cumsum() / total * 100 if total else 0
    n80 = int((items["cum_share_pct"] < 80).sum() + 1) if total else 0
    return items, min(n80, len(items))


def fig_pareto(items, n80):
    fig = go.Figure(go.Scatter(
        x=items["rank"], y=items["cum_share_pct"], mode="lines+markers",
        line=dict(color=ACCENT, width=2), marker=dict(size=6),
        customdata=items[["label", "store_name"]].values,
        hovertemplate="#%{x} %{customdata[0]} (%{customdata[1]})<br>Cumulative: %{y:.1f}%<extra></extra>"))
    fig.add_hline(y=80, line=dict(color=INK_2, width=1, dash="dot"))
    if n80:
        fig.add_vline(x=n80, line=dict(color=INK_2, width=1, dash="dot"))
        fig.add_annotation(x=n80, y=80, text=f"{n80} items → 80%", showarrow=False,
                           xanchor="left", yanchor="top", xshift=6, yshift=-4,
                           font=dict(color=INK, size=12))
    fig.update_yaxes(ticksuffix="%", range=[0, 102])
    return _fig(fig, "Cumulative share", "Items ranked by contribution", height=320)


def top_item_per_store(df):
    items = item_table(df)
    idx = items.groupby("store_name")["units"].idxmax()
    best = items.loc[idx, ["store_name", "item_name", "units", "revenue", "price"]]
    store_units = items.groupby("store_name")["units"].sum()
    best["share_of_store_units_pct"] = best["units"] / best["store_name"].map(store_units) * 100
    return best.sort_values("units", ascending=False).reset_index(drop=True)


def fig_price_vs_units(df):
    items = item_table(df)
    items = items[items["units"] > 0]
    fig = go.Figure(go.Scatter(
        x=items["price"], y=items["units"], mode="markers",
        marker=dict(size=9, color=ACCENT, opacity=0.75, line=dict(color=SURFACE, width=1.5)),
        customdata=items[["label", "store_name", "revenue"]].values,
        hovertemplate=("%{customdata[0]}<br>%{customdata[1]}<br>Price: $%{x:.2f}"
                       "<br>Units: %{y:,.0f}<br>Revenue: $%{customdata[2]:,.0f}<extra></extra>")))
    fig.update_yaxes(type="log")
    fig.update_xaxes(tickprefix="$", showgrid=True, gridcolor=GRID)
    return _fig(fig, "Units sold (log scale)", "Price", height=360)


# --------------------------------------------------------------------------- #
# g. Volume vs money
# --------------------------------------------------------------------------- #
def store_economics(df):
    days = max(n_days(df), 1)
    out = df.groupby("store_name", as_index=False).agg(
        units=("item_count", "sum"), revenue=("revenue", "sum"))
    out["revenue_per_day"] = out["revenue"] / days
    out["units_per_day"] = out["units"] / days
    out["price_per_unit"] = out["revenue"] / out["units"].replace(0, np.nan)
    out["volume_rank"] = out["units"].rank(ascending=False, method="min").astype(int)
    out["money_rank"] = out["revenue_per_day"].rank(ascending=False, method="min").astype(int)
    return out.sort_values("volume_rank").reset_index(drop=True)


# --------------------------------------------------------------------------- #
# h. Most expensive items
# --------------------------------------------------------------------------- #
def most_expensive_item_per_store(df):
    items = df.drop_duplicates(["store_name", "item_id"])
    idx = items.groupby("store_name")["price"].idxmax()
    out = items.loc[idx, ["store_name", "item_name", "price", "kcal"]]
    out["store_avg_price"] = out["store_name"].map(items.groupby("store_name")["price"].mean())
    return out.sort_values("price", ascending=False).reset_index(drop=True)


def fig_price_vs_kcal(df):
    items = df.drop_duplicates(["store_name", "item_id"])
    top = most_expensive_item_per_store(df)
    is_top = items.set_index(["store_name", "item_name"]).index.isin(
        top.set_index(["store_name", "item_name"]).index)
    rest = items[~is_top]
    fig = go.Figure()
    fig.add_scatter(x=rest["kcal"], y=rest["price"], mode="markers", name="Other items",
                    marker=dict(size=8, color=MUTED, line=dict(color=SURFACE, width=1.5)),
                    customdata=rest[["item_name", "store_name"]].values,
                    hovertemplate="%{customdata[0]}<br>%{customdata[1]}<br>$%{y:.2f} · %{x} kcal<extra></extra>")
    top = top.sort_values("price")
    positions = ["bottom center" if i % 2 else "top center" for i in range(len(top))]
    fig.add_scatter(x=top["kcal"], y=top["price"], mode="markers+text", name="Most expensive per store",
                    marker=dict(size=11, color=ACCENT, line=dict(color=SURFACE, width=2)),
                    text=top["store_name"], textposition=positions,
                    textfont=dict(color=INK, size=11),
                    customdata=top[["item_name", "store_name"]].values,
                    hovertemplate="%{customdata[0]}<br>%{customdata[1]}<br>$%{y:.2f} · %{x} kcal<extra></extra>")
    fig.update_xaxes(showgrid=True, gridcolor=GRID)
    fig.update_yaxes(tickprefix="$")
    return _fig(fig, "Price", "Calories (kcal)", height=400)


# --------------------------------------------------------------------------- #
# Data notes
# --------------------------------------------------------------------------- #
def data_quality(df):
    days = max(n_days(df), 1)
    out = df.groupby("store_name").agg(
        items=("item_id", "nunique"), rows=("item_id", "size"),
        zero_sale_rows_pct=("item_count", lambda s: (s == 0).mean() * 100),
        units=("item_count", "sum"), first_date=("date", "min"), last_date=("date", "max"))
    out["units_per_day"] = out["units"] / days
    return out.sort_values("units", ascending=False).reset_index()


# --------------------------------------------------------------------------- #
# CLI summary
# --------------------------------------------------------------------------- #
def main():
    df = load_data()
    m = "revenue"
    pd.set_option("display.width", 140)
    print(f"Rows: {len(df):,} | {df['date'].min():%Y-%m-%d} to {df['date'].max():%Y-%m-%d}\n")
    print("a. Year-on-year\n", yoy_growth(df, m), "\n")
    print("b. Day of week\n", dow_stats(df, m), "\n")
    print("c. Month index\n", month_index(df, m), "\n")
    print("d. Quarters\n", quarter_stats(df, m)[0], "\n")
    print("e. Restaurants\n", store_ranking(df, m), "\n")
    items, n80 = pareto(df, m)
    print("f. Top items\n", top_items(df, m), f"\n   {n80} of {len(items)} items make 80% of revenue")
    print("   Top item per store\n", top_item_per_store(df), "\n")
    print("g. Store economics\n", store_economics(df), "\n")
    print("h. Most expensive item per store\n", most_expensive_item_per_store(df), "\n")
    print("Data quality\n", data_quality(df))


if __name__ == "__main__":
    main()
