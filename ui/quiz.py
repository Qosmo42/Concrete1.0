"""Page 2: Quiz. 5 MCQs -> submit -> score, explanations, weak sections with pages.

The answer key never leaves the server: grading reads it from SQLite (app/diagnosis.py)."""

from __future__ import annotations

import streamlit as st

import app.db as db_mod
import app.diagnosis as diagnosis_mod
from ui.common import ASK_PAGE, LETTERS, PROGRESS_PAGE, current_student, needs_login

def page_quiz() -> None:
    st.title("Quiz")
    if needs_login():
        return
    quiz = st.session_state.get("quiz")
    if quiz is None:
        st.info("Ask a doubt first, then press **Take a 5-question quiz on this**.")
        if st.button("Go to Ask a Doubt"):
            st.switch_page(ASK_PAGE)
        return

    st.caption(f"On: “{quiz.topic}” · {len(quiz.questions)} questions · every question checked against the textbook")
    if not quiz.complete:
        st.caption(f"Only {len(quiz.questions)} questions passed the checks this time.")

    report = st.session_state.get("report")
    if report is None or report.quiz_id != quiz.quiz_id:
        quiz_form(quiz)
    else:
        quiz_results(report)


def option_labels(q) -> list[str]:
    """Radio labels "A) ..." (options are validated to be distinct, so labels map back to indexes)."""
    return [f"{LETTERS[i]}) {option}" for i, option in enumerate(q.options)]


def quiz_form(quiz) -> None:
    with st.form(f"quiz_{quiz.quiz_id}"):
        for n, q in enumerate(quiz.questions, start=1):
            st.markdown(f"**Q{n}. {q.question}**")
            st.caption(q.difficulty.capitalize())
            st.radio(f"Answer for question {n}", options=option_labels(q), index=None,
                     key=f"ans_{quiz.quiz_id}_{n}", label_visibility="collapsed")
        submitted = st.form_submit_button("Submit answers", type="primary")

    if submitted:
        responses = {}
        for n, q in enumerate(quiz.questions, start=1):
            choice = st.session_state.get(f"ans_{quiz.quiz_id}_{n}")
            responses[n] = option_labels(q).index(choice) if choice is not None else None
        skipped = sum(v is None for v in responses.values())
        if skipped and not st.session_state.get(f"confirm_skip_{quiz.quiz_id}"):
            st.session_state[f"confirm_skip_{quiz.quiz_id}"] = True
            st.warning(f"You left {skipped} question(s) blank. Press **Submit answers** again to submit anyway "
                       "(blank answers count as wrong).")
            return
        st.session_state.report = diagnosis_mod.submit_quiz(db_mod.get_db(), quiz.quiz_id, current_student().id, responses)
        st.rerun()


def quiz_results(report) -> None:
    with st.container(border=True):
        c1, c2 = st.columns([1, 2])
        c1.metric("Your score", f"{report.score} / {report.total}")
        c1.markdown(f"**{report.percent}%**")
        with c2:
            if report.suggestions:
                st.markdown("**Re-read these parts of the chapter**")
                for line in report.suggestions:
                    st.markdown(f"- {line}")
            else:
                st.markdown("**No weak sections. Well done!** 🎉")
    if report.already_submitted:
        st.caption("This quiz was already submitted, so your first answers are shown.")

    for r in report.results:
        icon = "✅" if r.is_correct else ("⏭️" if r.skipped else "❌")
        with st.container(border=True):
            st.markdown(f"{icon} **Q{r.number}. {r.question}**")
            if r.skipped:
                st.markdown("You skipped this one.")
            elif not r.is_correct:
                st.markdown(f"Your answer: {LETTERS[r.chosen_index]}) {r.options[r.chosen_index]}")
            st.markdown(f"Correct answer: **{LETTERS[r.correct_index]}) {r.options[r.correct_index]}**")
            st.caption(f"{r.explanation}  ·  Section {r.section_id}")

    c1, c2 = st.columns(2)
    if c1.button("Ask another doubt", width="stretch"):
        st.switch_page(ASK_PAGE)
    if c2.button("See my progress", width="stretch", type="primary"):
        st.switch_page(PROGRESS_PAGE)


page_quiz()
