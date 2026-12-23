"""Shared Streamlit pieces: cached data, sidebar filters, KPI row, section and chart helpers."""
from dataclasses import dataclass

import pandas as pd
import streamlit as st

import eda

PRESETS = ["All data", "2019", "2020", "2021", "Last 90 days", "Custom range"]
FILTER_KEYS = ("f_period", "f_custom", "f_stores", "f_metric")
PLOTLY_CONFIG = {"displaylogo": False,
                 "modeBarButtonsToRemove": ["select2d", "lasso2d", "autoScale2d", "toggleSpikelines"]}

CSS = """
<style>
.block-container {padding-top: 2.2rem; max-width: 1280px;}
h1 {font-weight: 650; letter-spacing: -0.01em;}
.page-sub {color: #666; margin: -0.6rem 0 1.2rem 0; font-size: 0.95rem;}
.q-tag {display: inline-block; font-size: 0.72rem; font-weight: 600; color: #257de0;
        background: #eaf3fe; border-radius: 4px; padding: 1px 7px; margin-bottom: 4px;
        letter-spacing: 0.03em; text-transform: uppercase;}
.sec-title {font-size: 1.25rem; font-weight: 620; margin: 0 0 2px 0; color: #191919;}
.sec-sub {color: #666; font-size: 0.88rem; margin-bottom: 0.6rem;}
.answer {border-left: 3px solid #257de0; background: #f6f9fe; padding: 0.6rem 0.9rem;
         border-radius: 0 6px 6px 0; margin: 0.2rem 0 0.9rem 0; font-size: 0.95rem; color: #191919;}
.note {color: #666; font-size: 0.82rem;}
hr.sec {border: none; border-top: 1px solid #e7e7e7; margin: 1.8rem 0 1.2rem 0;}
</style>
"""


@dataclass
class Ctx:
    df_all: pd.DataFrame      # full dataset
    df: pd.DataFrame          # filtered by period + restaurants
    df_prev: pd.DataFrame | None  # same restaurants, the equally long period before (None if outside data)
    start: pd.Timestamp
    end: pd.Timestamp
    stores: list
    metric: str               # "revenue" | "item_count"
    colors: dict              # fixed store -> colour

    @property
    def metric_label(self):
        return eda.METRICS[self.metric]


@st.cache_data(show_spinner="Loading data…")
def load_data():
    return eda.load_data()


@st.cache_data(show_spinner="Separating trend and seasonal cycles…")
def decompose(daily):
    return eda.decompose(daily)


def _reset_filters():
    for k in FILTER_KEYS:
        st.session_state.pop(k, None)


def sidebar_filters():
    df = load_data()
    stores_all = eda.store_order(df)
    dmin, dmax = df["date"].min(), df["date"].max()

    with st.sidebar:
        st.markdown("### Filters")
        period = st.selectbox("Period", PRESETS, key="f_period")
        if period == "All data":
            start, end = dmin, dmax
        elif period == "Last 90 days":
            start, end = dmax - pd.Timedelta(days=89), dmax
        elif period == "Custom range":
            rng = st.date_input("Date range", value=(dmin.date(), dmax.date()),
                                min_value=dmin.date(), max_value=dmax.date(), key="f_custom")
            rng = rng if isinstance(rng, (list, tuple)) else (rng,)
            start = pd.Timestamp(rng[0]) if rng else dmin
            end = pd.Timestamp(rng[1]) if len(rng) > 1 else dmax
        else:
            year = int(period)
            start, end = pd.Timestamp(year, 1, 1), pd.Timestamp(year, 12, 31)

        stores = st.multiselect("Restaurants", stores_all, default=stores_all, key="f_stores",
                                placeholder="Choose restaurants")
        metric_label = st.segmented_control("Measure", list(eda.METRICS.values()), default="Revenue",
                                            required=True, key="f_metric")
        st.button("Reset filters", on_click=_reset_filters, width="stretch", type="secondary")
        st.markdown(f"<div class='note'>{start:%d %b %Y} – {end:%d %b %Y} · "
                    f"{len(stores)} of {len(stores_all)} restaurants</div>", unsafe_allow_html=True)

    metric = {v: k for k, v in eda.METRICS.items()}[metric_label]
    filtered = eda.filter_data(df, start, end, stores)
    p_start, p_end = eda.previous_period(start, end)
    df_prev = eda.filter_data(df, p_start, p_end, stores) if p_start >= dmin else None
    ctx = Ctx(df, filtered, df_prev, start, end, stores, metric, eda.store_colors(df))
    st.session_state["_ctx"] = ctx
    return ctx


def ctx() -> Ctx:
    return st.session_state["_ctx"]


# --------------------------------------------------------------------------- #
# Layout helpers
# --------------------------------------------------------------------------- #
def css():
    st.markdown(CSS, unsafe_allow_html=True)


def page_header(title, subtitle):
    st.title(title)
    st.markdown(f"<div class='page-sub'>{subtitle}</div>", unsafe_allow_html=True)


def section(tag, title, sub=None, divider=True):
    if divider:
        st.markdown("<hr class='sec'>", unsafe_allow_html=True)
    html = f"<span class='q-tag'>{tag}</span><div class='sec-title'>{title}</div>"
    if sub:
        html += f"<div class='sec-sub'>{sub}</div>"
    st.markdown(html, unsafe_allow_html=True)


def answer(html):
    st.markdown(f"<div class='answer'>{html}</div>", unsafe_allow_html=True)


def chart(fig, key, data=None, file_name=None):
    st.plotly_chart(fig, width="stretch", theme=None, config=PLOTLY_CONFIG, key=key)
    if data is not None:
        with st.expander("View data", expanded=False):
            st.dataframe(data, hide_index=True, width="stretch")
            st.download_button("Download CSV", data.to_csv(index=False).encode(),
                               file_name=file_name or f"{key}.csv", mime="text/csv", key=f"dl_{key}")


def kpi_row(c: Ctx):
    cur = eda.kpi_values(c.df)
    prev = eda.kpi_values(c.df_prev) if c.df_prev is not None and len(c.df_prev) else None
    spark_rev = eda.weekly_spark(c.df, "revenue")
    spark_units = eda.weekly_spark(c.df, "item_count")
    cards = [
        ("Revenue", "revenue", lambda v: eda.fmt(v, "revenue", compact=True), spark_rev),
        ("Units sold", "units", lambda v: eda.fmt(v, "item_count", compact=True), spark_units),
        ("Revenue per day", "revenue_per_day", lambda v: f"${v:,.0f}", None),
        ("Avg price per unit", "price_per_unit", lambda v: f"${v:,.2f}", None),
    ]
    cols = st.columns(len(cards))
    for col, (label, k, f, spark) in zip(cols, cards):
        change = eda.pct_change(cur[k], prev[k]) if prev else None
        col.metric(label, f(cur[k]) if pd.notna(cur[k]) else "–",
                   delta=f"{change:+.1f}%" if change is not None else None,
                   delta_description="vs previous period" if change is not None else None,
                   chart_data=spark if spark and len(spark) > 2 else None,
                   chart_type="area", border=True)
    if prev is None:
        st.caption("No change shown: the previous period of equal length falls outside the data.")
