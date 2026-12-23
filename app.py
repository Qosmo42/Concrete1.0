"""Restaurant sales dashboard.  Run: streamlit run app.py"""
import streamlit as st

import ui

st.set_page_config(page_title="Restaurant Sales Dashboard", page_icon=":material/insights:",
                   layout="wide")
ui.css()

pages = [
    st.Page("views/overview.py", title="Overview", icon=":material/insights:", default=True),
    st.Page("views/restaurants.py", title="Restaurants", icon=":material/storefront:"),
    st.Page("views/menu.py", title="Menu", icon=":material/restaurant_menu:"),
    st.Page("views/forecasting.py", title="Forecasting Lab", icon=":material/query_stats:"),
    st.Page("views/data_notes.py", title="Data notes", icon=":material/info:"),
]
nav = st.navigation(pages)

ctx = ui.sidebar_filters()
if not ctx.stores:
    st.warning("Choose at least one restaurant in the sidebar.")
    st.stop()
if ctx.df.empty:
    st.warning("No data for this selection. Widen the period in the sidebar.")
    st.stop()

nav.run()
