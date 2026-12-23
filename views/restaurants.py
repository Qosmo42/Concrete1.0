"""Restaurants: questions e (performance) and g (volume vs money per day)."""
import streamlit as st

import eda
import ui

c = ui.ctx()
df, m, label = c.df, c.metric, c.metric_label
low = label.lower()

ui.page_header("Restaurants", f"How the restaurants compare · {c.start:%d %b %Y} – {c.end:%d %b %Y}")

# --------------------------------------------------------------------------- e
rank = eda.store_ranking(df, m)
leader = rank.iloc[0]
ui.section("e · Restaurant performance",
           f"{leader.store_name} earns {leader.share_pct:.0f}% of all {low}",
           f"Average {low} per day for each restaurant. The leader is highlighted.", divider=False)
ui.chart(eda.fig_highlight_bars(rank, "per_day", "store_name", m), "store_rank", rank)
runner = rank.iloc[1] if len(rank) > 1 else None
ui.answer(f"Most sales: <b>{leader.store_name}</b> at {eda.fmt(leader.per_day, m)} per day"
          + (f", about <b>{leader.per_day / runner.per_day:,.0f}×</b> the runner-up "
             f"({runner.store_name}, {eda.fmt(runner.per_day, m)})." if runner is not None and runner.per_day else "."))

st.markdown(f"**{label} per day, by period**")
col1, col2 = st.columns([1, 1])
with col1:
    by_label = st.segmented_control("Break down by", ["Year", "Month", "Day of week"], default="Month",
                                    required=True, key="store_by")
with col2:
    scale = st.segmented_control("Scale", eda.SCALE_MODES, default="Own scale per restaurant",
                                 required=True, key="store_scale",
                                 help="One restaurant is far larger than the rest. "
                                      "'Own scale' gives each restaurant its own axis so every pattern is visible.")
by = {"Year": "year", "Month": "month", "Day of week": "day_of_week"}[by_label]
ui.chart(eda.fig_store_breakdown(df, m, by, scale, c.colors), "store_breakdown", eda.store_breakdown(df, m, by))

st.markdown("**Weekly rhythm of each restaurant**")
st.caption("Each row compares a restaurant with its own average day (100), so small and large restaurants "
           "can be read on one scale. Blue: above its average. Red: below.")
idx = eda.store_weekday_index(df, m)
ui.chart(eda.fig_store_weekday_heatmap(idx, c.colors), "store_dow", idx.reset_index())

# --------------------------------------------------------------------------- g
econ = eda.store_economics(df)
top_volume = econ.loc[econ["units"].idxmax(), "store_name"]
top_money = econ.loc[econ["revenue_per_day"].idxmax(), "store_name"]
same = top_volume == top_money
ui.section("g · Volume vs money",
           "The busiest restaurant is also the biggest earner per day" if same
           else f"{top_volume} sells the most, but {top_money} earns the most per day",
           "Units sold, revenue per day and average price per unit. The leader in each is highlighted.")
col1, col2, col3 = st.columns(3)
with col1:
    st.markdown("<div class='sec-sub'>Units sold</div>", unsafe_allow_html=True)
    ui.chart(eda.fig_highlight_bars(econ, "units", "store_name", "item_count"), "econ_units")
with col2:
    st.markdown("<div class='sec-sub'>Revenue per day</div>", unsafe_allow_html=True)
    ui.chart(eda.fig_highlight_bars(econ, "revenue_per_day", "store_name", "revenue"), "econ_money")
with col3:
    st.markdown("<div class='sec-sub'>Average price per unit ($)</div>", unsafe_allow_html=True)
    ui.chart(eda.fig_highlight_bars(econ.dropna(subset=["price_per_unit"]), "price_per_unit",
                                    "store_name", None), "econ_price")
priciest = econ.loc[econ["price_per_unit"].idxmax()]
ui.answer(f"<b>{'Yes' if same else 'No'}.</b> Highest volume: <b>{top_volume}</b>. Most money per day: "
          f"<b>{top_money}</b>. "
          + (f"{top_volume} wins on volume, not price: its average unit sells for "
             f"${econ.set_index('store_name').loc[top_volume, 'price_per_unit']:.2f}, while "
             f"{priciest.store_name} has the highest average price (${priciest.price_per_unit:.2f})."
             if priciest.store_name != top_volume else ""))
st.dataframe(econ, hide_index=True, width="stretch", column_config={
    "store_name": "Restaurant", "units": st.column_config.NumberColumn("Units", format="%,d"),
    "revenue": st.column_config.NumberColumn("Revenue", format="$%,.0f"),
    "revenue_per_day": st.column_config.NumberColumn("Revenue / day", format="$%,.2f"),
    "units_per_day": st.column_config.NumberColumn("Units / day", format="%.1f"),
    "price_per_unit": st.column_config.NumberColumn("Price / unit", format="$%.2f"),
    "volume_rank": "Volume rank", "money_rank": "Revenue/day rank"})
