"""NCERT Doubt Solver + Diagnostic Quiz: the Streamlit app.

    streamlit run streamlit_app.py

Layout:
    sidebar          student name (no password), class -> subject -> chapter   (ui/common.py)
    Ask a Doubt      question -> grounded answer + citations -> "Take a quiz on this" (ui/ask.py)
    Quiz             5 MCQs -> submit -> score, explanations, weak sections   (ui/quiz.py)
    My Progress      accuracy per section, scores over time, history          (ui/progress.py)
"""

from __future__ import annotations

import logging

import streamlit as st

from ui.common import ASK_PAGE, PROGRESS_PAGE, QUIZ_PAGE, sidebar

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
st.set_page_config(page_title="NCERT Doubt Solver", page_icon="📘", layout="centered")

navigation = st.navigation([
    st.Page(ASK_PAGE, title="Ask a Doubt", icon="💬", url_path="ask", default=True),
    st.Page(QUIZ_PAGE, title="Quiz", icon="📝", url_path="quiz"),
    st.Page(PROGRESS_PAGE, title="My Progress", icon="📈", url_path="progress"),
])
sidebar()
navigation.run()
