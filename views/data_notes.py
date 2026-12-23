"""Data notes: coverage, data quality flags and definitions."""
import streamlit as st

import eda
import ui

c = ui.ctx()
df = c.df

ui.page_header("Data notes", "What the data contains, its quirks, and how each number is defined")

dq = eda.data_quality(df)
ui.section("Coverage", "Every restaurant reports every item on every day, including zero sales",
           "Rows are item-days. A zero-sale row means the item was on the menu that day but did not sell.",
           divider=False)
st.dataframe(dq, hide_index=True, width="stretch", column_config={
    "store_name": "Restaurant", "items": "Menu items",
    "rows": st.column_config.NumberColumn("Item-days", format="%,d"),
    "zero_sale_rows_pct": st.column_config.ProgressColumn("Zero-sale item-days", format="%.0f%%",
                                                          min_value=0, max_value=100),
    "units": st.column_config.NumberColumn("Units", format="%,d"),
    "first_date": st.column_config.DateColumn("From"), "last_date": st.column_config.DateColumn("To"),
    "units_per_day": st.column_config.NumberColumn("Units / day", format="%.1f")})

small = dq[dq["units_per_day"] < 5]
if len(small):
    ui.answer(f"<b>Check with the data owner:</b> {len(small)} restaurant(s) sell under 5 units a day across "
              f"their whole menu ({', '.join(small['store_name'])}). Treat comparisons with them with care: "
              "the volumes may be real, or the source data may be incomplete.")

ui.section("Definitions", "How the numbers are calculated")
st.markdown("""
- **Revenue** = item price × units sold. Cost equals price in the source data, so profit cannot be computed.
- **Units sold** = `item_count`.
- **Per day** = total ÷ number of calendar days in the selection, so periods of different lengths compare fairly.
- **Index** = a value ÷ its average × 100. 100 is a typical day or month; 130 is 30% above it.
- **Quarter averages** use complete quarters only, so a filter that cuts a quarter does not distort it.
- **Year-on-year growth** compares the average per day of full calendar years.
- **Change vs previous period** (headline numbers) compares with the equally long period just before the selection.
- **Decomposition** uses MSTL (weekly + yearly cycles) with 2+ years selected, otherwise STL (weekly cycle).
""")

ui.section("Download", "Filtered data")
st.download_button("Download the filtered rows (CSV)", df.to_csv(index=False).encode(),
                   file_name="restaurant_sales_filtered.csv", mime="text/csv")
