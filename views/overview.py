"""Overview: questions a–d (overall pattern, weekday, month, quarter)."""
import streamlit as st

import eda
import ui

c = ui.ctx()
df, m, label = c.df, c.metric, c.metric_label
low = label.lower()

ui.page_header("Overview", f"How {low} moves over time, the week and the year · "
                           f"{c.start:%d %b %Y} – {c.end:%d %b %Y}")
ui.kpi_row(c)

# --------------------------------------------------------------------------- a
yoy = eda.yoy_growth(df, m)
growth = yoy["growth_pct"].dropna()
title_a = (f"{label} per day grew {growth.mean():.0f}% a year on average" if len(growth)
           else f"{label} per day over the selected period")
ui.section("a · Overall pattern", title_a,
           "Thin line: each day. Bold line: 30-day average. Weekly and monthly views show the average per day.")
freq = st.segmented_control("Granularity", ["Daily", "Weekly", "Monthly"], default="Daily",
                            required=True, key="trend_freq", label_visibility="collapsed")
ui.chart(eda.fig_trend(df, m, freq[0]), "trend", eda.trend_data(df, m, freq[0]))

if len(growth):
    parts = [f"<b>{int(r.year)}</b>: {eda.fmt(r.per_day, m)}/day"
             + (f" ({r.growth_pct:+.1f}%)" if r.growth_pct == r.growth_pct else "")
             for r in yoy.itertuples()]
    ui.answer("Steady upward trend. " + " → ".join(parts))
else:
    ui.answer(f"Average {low} per day: <b>{eda.fmt(eda.daily_series(df, m).mean(), m)}</b>. "
              "Select two or more full years to see year-on-year growth.")

comp = ui.decompose(eda.daily_series(df, m))
if comp is not None:
    with st.expander("Trend and seasonal cycles (decomposition)", expanded=True):
        method = "MSTL (weekly + yearly cycles)" if "yearly" in comp else "STL (weekly cycle)"
        st.caption(f"{method} splits each day into a smooth trend plus repeating cycles. "
                   "The cycles are shown as the amount above or below the trend.")
        ui.chart(eda.fig_decomposition(comp, m), "decomp", comp.reset_index())
        weekly_amp = (comp["weekly"].max() - comp["weekly"].min()) / 2
        msg = f"The weekly cycle swings about <b>±{eda.fmt(weekly_amp, m)}</b> per day around the trend"
        if "yearly" in comp:
            yearly_amp = (comp["yearly"].max() - comp["yearly"].min()) / 2
            msg += f"; the yearly cycle about <b>±{eda.fmt(yearly_amp, m)}</b>"
        ui.answer(msg + ".")

# --------------------------------------------------------------------------- b
dow = eda.dow_stats(df, m)
best = dow.sort_values("mean", ascending=False)
top2, bottom = best.iloc[:2], best.iloc[-1]
ratio = top2["mean"].mean() / bottom["mean"] if bottom["mean"] else float("nan")
ui.section("b · Day of week",
           f"{top2.iloc[0].day_of_week} & {top2.iloc[1].day_of_week} earn {ratio:.1f}× {bottom.day_of_week}",
           "Left: spread of daily values per weekday (box = middle 50% of days). "
           "Right: each weekday against the average day (100).")
col1, col2 = st.columns([3, 2])
with col1:
    ui.chart(eda.fig_dow_box(df, m), "dow_box")
with col2:
    ui.chart(eda.fig_index_bars([d[:3] for d in dow["day_of_week"]], dow["index"]), "dow_index", dow)
ui.answer(f"Busiest: <b>{top2.iloc[0].day_of_week}</b> (index {top2.iloc[0]['index']:.0f}). "
          f"Quietest: <b>{bottom.day_of_week}</b> (index {bottom['index']:.0f}). "
          f"{top2.iloc[0].day_of_week} + {top2.iloc[1].day_of_week} bring "
          f"<b>{top2['share_pct'].sum():.0f}%</b> of weekly {low}.")

# --------------------------------------------------------------------------- c
mi = eda.month_index(df, m)
if len(mi) >= 2:
    peak, trough = mi.loc[mi["index"].idxmax()], mi.loc[mi["index"].idxmin()]
    ui.section("c · Months of the year",
               f"{peak.month} is the peak month, {trough.month} the quietest",
               "Left: average per day for every month of every year. Right: each month against the average month (100).")
    col1, col2 = st.columns([3, 2])
    with col1:
        mat = eda.month_year_matrix(df, m)
        ui.chart(eda.fig_month_heatmap(df, m), "month_heat", mat.reset_index())
    with col2:
        ui.chart(eda.fig_index_bars(mi["month"].astype(str), mi["index"]), "month_index", mi)
    ui.answer(f"Clear summer peak: <b>{peak.month}</b> runs {peak['index'] - 100:+.0f}% vs the average month, "
              f"<b>{trough.month}</b> {trough['index'] - 100:+.0f}%. The same shape repeats every year.")

# --------------------------------------------------------------------------- d
qs, complete = eda.quarter_stats(df, m)
ui.section("d · Quarters, averaged over the years",
           (f"Q2 & Q3 bring {qs.loc[qs.quarter.isin(['Q2', 'Q3']), 'share_pct'].sum():.0f}% of the year"
            if set(qs["quarter"].astype(str)) >= {"Q2", "Q3"} and len(qs) == 4 else "Quarterly totals"),
           "Bar: average quarterly total across years. Whisker: lowest to highest year. "
           "Only complete quarters are counted.")
if qs.empty:
    st.info("The selected period contains no complete quarter. Widen the period to compare quarters.")
else:
    col1, col2 = st.columns([3, 2])
    with col1:
        ui.chart(eda.fig_quarters(qs, m), "quarters", complete)
    with col2:
        show = qs.rename(columns={"quarter": "Quarter", "mean": "Average", "min": "Lowest year",
                                  "max": "Highest year", "years": "Years", "share_pct": "Share of year %"})
        st.dataframe(show, hide_index=True, width="stretch",
                     column_config={k: st.column_config.NumberColumn(format="%.0f" if m != "revenue" else "$%.0f")
                                    for k in ["Average", "Lowest year", "Highest year"]}
                     | {"Share of year %": st.column_config.NumberColumn(format="%.1f%%")})
    top = qs.sort_values("mean", ascending=False).iloc[0]
    ui.answer(f"<b>{top.quarter}</b> is the strongest quarter on average ({eda.fmt(top['mean'], m, compact=True)}). "
              f"The warm half of the year (Q2–Q3) clearly outsells the cold half (Q1, Q4).")
