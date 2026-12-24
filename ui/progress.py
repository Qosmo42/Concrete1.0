"""Page 3: My Progress. Accuracy per section, scores over time, one section over time, history."""

from __future__ import annotations

import streamlit as st

import app.db as db_mod
import app.diagnosis as diagnosis_mod
from app import charts
from ui.common import current_chapter, current_student, needs_login, theme_mode

def page_progress() -> None:
    st.title("My Progress")
    if needs_login():
        return
    chapter = current_chapter()
    student = current_student()
    progress = diagnosis_mod.student_progress(db_mod.get_db(), student.id, chapter.chapter_key)
    st.caption(f"{student.name} · {chapter.display_name}")
    if not progress.total_answers:
        st.info("No quizzes yet in this chapter. Ask a doubt and take a quiz to see your progress here.")
        return

    mode = theme_mode()
    recent_correct = sum(s.correct for s in progress.sections)
    recent_total = sum(s.attempted for s in progress.sections)
    c1, c2, c3 = st.columns(3)
    c1.metric("Quizzes taken", len(progress.history))
    c2.metric("Recent accuracy", f"{recent_correct / recent_total:.0%}" if recent_total else "–")
    c3.metric("Weak sections", len(progress.weak))

    st.subheader("Accuracy by section")
    st.caption(f"Your last {diagnosis_mod.RECENT_WINDOW} answers in each section. Below "
               f"{diagnosis_mod.WEAK_THRESHOLD:.0%} counts as weak.")
    st.altair_chart(charts.section_accuracy_chart(progress, mode), width="stretch")
    if progress.suggestions:
        with st.container(border=True):
            st.markdown("**What to re-read next**")
            for line in progress.suggestions:
                st.markdown(f"- {line}")

    st.subheader("Scores over time")
    if len(progress.history) >= 2:
        st.altair_chart(charts.score_history_chart(progress, mode), width="stretch")
    else:
        st.caption("Take one more quiz to see a trend.")

    st.subheader("One section over time")
    section_ids = [s.section.section_id for s in progress.sections]
    titles = {s.section.section_id: f"{s.section.section_id} {s.section.title}" for s in progress.sections}
    chosen = st.selectbox("Section", section_ids, format_func=titles.get,
                          index=section_ids.index(progress.weak[0].section.section_id) if progress.weak else 0)
    st.altair_chart(charts.section_timeline_chart(progress, chosen, mode), width="stretch")
    st.caption("Accuracy over all your answers in this section, after each quiz.")

    with st.expander("Quiz history and chart data as tables"):
        history = charts.history_frame(progress)
        st.dataframe(history[["Quiz", "Date", "Topic", "Correct", "Questions", "Score %"]], hide_index=True,
                     width="stretch")
        table = charts.sections_frame(progress).assign(Accuracy=lambda d: (d["Accuracy"] * 100).round().astype(int))
        st.dataframe(table.rename(columns={"Accuracy": "Accuracy %"}).drop(columns=["Status"]), hide_index=True,
                     width="stretch")


page_progress()
