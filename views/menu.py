"""Menu: questions f (popular items) and h (most expensive items)."""
import streamlit as st

import eda
import ui

c = ui.ctx()
df, m, label = c.df, c.metric, c.metric_label
low = label.lower()

ui.page_header("Menu", f"Which items sell, where, and at what price · {c.start:%d %b %Y} – {c.end:%d %b %Y}")

# --------------------------------------------------------------------------- f
items, n80 = eda.pareto(df, m)
top = eda.top_items(df, m, 1).iloc[0]
ui.section("f · Most popular items",
           f"{top.item_name} ({top.store_name}) leads with {top.share_pct:.0f}% of {low}",
           "Colour shows the restaurant that sells the item.", divider=False)
n = st.slider("Items to show", 5, 25, 10, key="top_n")
ui.chart(eda.fig_top_items(df, m, n, c.colors), "top_items", eda.top_items(df, m, n))

col1, col2 = st.columns(2)
with col1:
    st.markdown(f"**How concentrated are sales?**")
    ui.chart(eda.fig_pareto(items, n80), "pareto", items[["rank", "label", "store_name", "cum_share_pct"]])
with col2:
    st.markdown("**Price vs units sold, per item**")
    ui.chart(eda.fig_price_vs_units(df), "price_units")
ui.answer(f"Just <b>{n80} of {len(items)}</b> items make 80% of {low}. "
          "Cheap drinks sell the most units, while mid-priced mains carry much of the revenue.")

st.markdown("**Most popular item at each restaurant** (by units sold)")
best = eda.top_item_per_store(df)
st.dataframe(best, hide_index=True, width="stretch", column_config={
    "store_name": "Restaurant", "item_name": "Item",
    "units": st.column_config.NumberColumn("Units", format="%,d"),
    "revenue": st.column_config.NumberColumn("Revenue", format="$%,.0f"),
    "price": st.column_config.NumberColumn("Price", format="$%.2f"),
    "share_of_store_units_pct": st.column_config.ProgressColumn(
        "Share of restaurant's units", format="%.0f%%", min_value=0, max_value=100)})

# --------------------------------------------------------------------------- h
exp = eda.most_expensive_item_per_store(df)
ui.section("h · Most expensive item at each restaurant",
           f"{exp.iloc[0].item_name} at {exp.iloc[0].store_name} is the priciest, at ${exp.iloc[0].price:.2f}",
           "Every menu item by price and calories. The most expensive item per restaurant is highlighted and labelled.")
col1, col2 = st.columns([3, 2])
with col1:
    ui.chart(eda.fig_price_vs_kcal(df), "price_kcal")
with col2:
    st.dataframe(exp, hide_index=True, width="stretch", column_config={
        "store_name": "Restaurant", "item_name": "Item",
        "price": st.column_config.NumberColumn("Price", format="$%.2f"),
        "kcal": st.column_config.NumberColumn("Calories", format="%d kcal"),
        "store_avg_price": st.column_config.NumberColumn("Restaurant avg price", format="$%.2f")})
heaviest = exp.loc[exp["kcal"].idxmax()]
ui.answer(f"The priciest item at each restaurant ranges from <b>${exp.price.min():.2f}</b> to "
          f"<b>${exp.price.max():.2f}</b>. The most calorie-dense of them is "
          f"<b>{heaviest.item_name}</b> ({heaviest.store_name}, {heaviest.kcal:,} kcal). "
          "Price and calories are only loosely related.")
