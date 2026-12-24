"""Shared UI pieces: session state helpers, the sidebar (login + chapter picker), page paths.

Streamlit reruns the page script on every click, so anything that must survive a click lives in
st.session_state. Heavy objects (indexes, the DB handle) are cached inside their own modules.
"""

from __future__ import annotations

import streamlit as st

import app.db as db_mod
from app.catalog import ChapterInfo, load_catalog

LETTERS = "ABCD"
ASK_PAGE = "ui/ask.py"
QUIZ_PAGE = "ui/quiz.py"
PROGRESS_PAGE = "ui/progress.py"


def reset_work() -> None:
    """Forget the current answer/quiz (on a new student or a new chapter)."""
    for key in ("answer", "quiz", "report"):
        st.session_state.pop(key, None)


def theme_mode() -> str:
    try:
        return "dark" if st.context.theme.type == "dark" else "light"
    except AttributeError:   # older Streamlit without st.context.theme
        return "light"


def current_student():
    return st.session_state.get("student")


def current_chapter() -> ChapterInfo | None:
    return st.session_state.get("chapter")


# --------------------------------------------------------------------------------------------
# Sidebar: login + chapter selection
# --------------------------------------------------------------------------------------------
def sidebar() -> None:
    db = db_mod.get_db()
    with st.sidebar:
        st.header("📘 NCERT Doubt Solver")
        student = current_student()
        if student is None:
            with st.form("login"):
                name = st.text_input("Your name", placeholder="e.g. Asha", max_chars=db_mod.MAX_NAME_CHARS)
                st.caption("No password. Your name keeps your quiz history together.")
                if st.form_submit_button("Start", type="primary", width="stretch"):
                    try:
                        st.session_state.student = db.get_or_create_student(name)
                        reset_work()
                        st.rerun()
                    except ValueError as exc:
                        st.error(str(exc))
        else:
            st.markdown(f"Signed in as **{student.name}**")
            if st.button("Switch student", width="stretch"):
                st.session_state.pop("student", None)
                reset_work()
                st.rerun()

        st.divider()
        try:
            chapters = load_catalog().chapters
        except (FileNotFoundError, ValueError) as exc:
            st.error(f"Chapter list could not be loaded: {exc}")
            st.session_state.chapter = None
            return

        classes = sorted({c.class_level for c in chapters})
        class_level = st.selectbox("Class", classes, format_func=lambda c: f"Class {c}")
        subjects = sorted({c.subject for c in chapters if c.class_level == class_level})
        subject = st.selectbox("Subject", subjects)
        options = sorted((c for c in chapters if c.class_level == class_level and c.subject == subject),
                         key=lambda c: c.chapter_no)
        chapter = st.selectbox("Chapter", options, format_func=lambda c: c.display_name)

        previous = current_chapter()
        if previous is not None and chapter is not None and previous.chapter_key != chapter.chapter_key:
            reset_work()
        st.session_state.chapter = chapter
        if chapter is not None and not chapter.index_ready:
            st.warning("This chapter isn't indexed yet. Run:\n\n"
                       f"`python scripts/ingest.py --chapter {chapter.chapter_key}`")


def needs_login() -> bool:
    if current_student() is None:
        st.info("👈 Enter your name in the sidebar to start.")
        return True
    chapter = current_chapter()
    if chapter is None or not chapter.index_ready:
        st.info("👈 Pick a chapter that has been indexed.")
        return True
    return False
