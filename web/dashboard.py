import streamlit as st
from streamlit.components.v1 import html

from anirank.results import load_results
from anirank.settings import DASHBOARD
from web.render import render

st.set_page_config(
    page_title="AniRank", layout="wide", initial_sidebar_state="collapsed"
)
st.markdown(
    """<style>header,footer{display:none!important}.stMainBlockContainer{padding:0!important;max-width:none!important}
.stApp{background:#fff9eb}</style>""",
    unsafe_allow_html=True,
)
try:
    document = render("Spark · CSV input", load_results())
except (OSError, ValueError):
    st.error(
        "Results unavailable. Run training.ipynb or python -m tools.train and build the web app."
    )
    st.stop()

html(document, height=DASHBOARD["height"], scrolling=True)
