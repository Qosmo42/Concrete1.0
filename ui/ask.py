"""Page 1: Ask a Doubt. Question -> grounded answer + citations -> "Take a quiz on this"."""

from __future__ import annotations

import streamlit as st

import app.db as db_mod
import app.pipeline as pipeline
from app.catalog import ChapterInfo
from ui.common import QUIZ_PAGE, current_chapter, current_student, needs_login

EXAMPLES = [
    "photosynthesis kaise hota hai?",
    "How does respiration happen in cells?",
    "What is the role of bile in digestion?",
    "हृदय में कितने कक्ष होते हैं?",
]



def page_ask() -> None:
    st.title("Ask a Doubt")
    if needs_login():
        return
    chapter = current_chapter()
    st.caption(f"Answers come only from NCERT Class {chapter.class_level} {chapter.subject}, "
               f"{chapter.display_name}. English, Hinglish or Hindi.")

    def use_example(text: str) -> None:
        st.session_state.question_box = text

    cols = st.columns(2)
    for i, example in enumerate(EXAMPLES):
        cols[i % 2].button(example, key=f"ex{i}", on_click=use_example, args=(example,), width="stretch")

    with st.form("ask"):
        question = st.text_area("Your question", key="question_box", height=90, max_chars=500,
                                placeholder="e.g. photosynthesis kaise hota hai?")
        asked = st.form_submit_button("Get answer", type="primary")

    if asked:
        if not question.strip():
            st.warning("Please type a question first.")
        else:
            with st.spinner("Searching the chapter and writing an answer..."):
                st.session_state.answer = pipeline.ask(question.strip(), chapter.chapter_key,
                                                       db=db_mod.get_db(), student_id=current_student().id)
            st.session_state.pop("quiz", None)
            st.session_state.pop("report", None)

    answer = st.session_state.get("answer")
    if answer is None:
        return

    st.subheader(f"“{answer.question}”")
    if answer.status == "answered":
        with st.container(border=True):
            st.markdown(answer.answer)
            if answer.citations:
                st.markdown("**Sources from your textbook**")
                for cit in answer.citations:
                    st.markdown(f"[{cit.number}] {cit.label}")
        with st.expander("Show the textbook passages used"):
            for chunk in answer.cited_chunks or answer.source_chunks:
                st.markdown(f"**{chunk.citation}**")
                st.text(chunk.text)
        st.caption(answer_caption(answer))

        if st.button("📝 Take a 5-question quiz on this", type="primary"):
            make_quiz(answer, chapter)
    elif answer.status == "refused":
        st.info(answer.answer, icon="📖")
    else:
        st.error(answer.answer, icon="⚠️")


def answer_caption(answer) -> str:
    seconds = f"{answer.latency_ms / 1000:.1f} s"
    if answer.cache == "exact":
        return f"⚡ Answered in {seconds} from saved answers (this exact question was asked before)."
    if answer.cache == "semantic":
        return f"⚡ Answered in {seconds} from a saved answer to a similar question: “{answer.cached_question}”"
    return f"Answered in {seconds}"


def make_quiz(answer, chapter: ChapterInfo) -> None:
    with st.spinner("Writing questions and checking each one against the textbook (about 10 s)..."):
        quiz = pipeline.quiz_for(answer, chapter.chapter_key, current_student().id, db=db_mod.get_db())
    if not quiz.questions:
        st.error("Sorry, I couldn't make a reliable quiz right now. Please try again in a moment.")
        return
    st.session_state.quiz = quiz
    st.session_state.pop("report", None)
    st.switch_page(QUIZ_PAGE)


page_ask()
