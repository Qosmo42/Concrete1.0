"""Streamlit presentation and per-session conversation state."""

import hashlib
import json
import os
import time
from pathlib import Path

import streamlit as st
from dotenv import load_dotenv

from vpa.agent import VoiceAgent
from vpa.config import VOICES, DEFAULT_VOICE
from vpa.pdf_utils import PDFValidationError, validate_pdf
from vpa.sample_faq import SAMPLE_PDF_PATH
from vpa.sarvam_io import speak, transcribe
from vpa.tools import get_search_provider

RESULTS_DIR = Path(__file__).resolve().parents[2] / "benchmarks/results"

CSS = """
<style>
:root {color-scheme: light;}
[data-testid="stAppViewContainer"], [data-testid="stHeader"] {
    background: #ffffff; color: #243332;
}
[data-testid="stSidebar"] {background: #f3f6f5; color: #243332;}
[data-testid="stMainBlockContainer"] {max-width: 1100px; padding: 1.5rem clamp(1.25rem, 3.2vw, 3.5rem) 1.5rem;}
[data-testid="stSidebar"] hr {margin: 0.75rem 0;}
[data-testid="stSidebar"] [data-testid="stVerticalBlock"] {gap: 0.65rem;}
.st-key-conversation {border-color: #dce5e2; border-radius: 14px;}
div[data-testid="stChatMessage"] {border-radius: 12px;}
[data-testid="stSidebar"] h2 {font-size: 1.15rem; letter-spacing: -0.025em;}
h1 {letter-spacing: -0.045em;}
</style>
"""


def _load_credentials():
    """Support local .env and root-level Streamlit Cloud secrets."""
    load_dotenv()
    for key in ("SARVAM_API_KEY", "GEMINI_API_KEY"):
        if os.getenv(key):
            continue
        try:
            value = st.secrets[key]
        except (KeyError, FileNotFoundError):
            continue
        if isinstance(value, str) and value.strip():
            os.environ[key] = value


def _init_state():
    defaults = {
        "document": None,
        "agent": None,
        "turns": [],
        "mic_generation": 0,
        "upload_generation": 0,
        "last_audio_hash": None,
        "autoplay_index": None,
        "turn_error": None,
        "upload_error": None,
        "last_language": None,
        "document_origin": None,
    }
    for key, value in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


def _reset_chat():
    state = st.session_state
    state.agent = None
    state.turns = []
    state.mic_generation += 1
    state.last_audio_hash = None
    state.autoplay_index = None
    state.turn_error = None
    state.last_language = None


def _set_document(document, origin):
    state = st.session_state
    if state.document != document:
        _reset_chat()
    state.document = document
    state.document_origin = origin
    state.upload_error = None


def _upload_changed():
    state = st.session_state
    selected = state.get(f"pdf_upload_{state.upload_generation}")
    if selected is None:
        if state.document_origin == "upload":
            _set_document(None, None)
        state.upload_error = None
        return
    try:
        document = validate_pdf(selected.getvalue(), selected.name, selected.type)
        _set_document(document, "upload")
    except PDFValidationError as exc:
        _set_document(None, None)
        state.upload_error = str(exc)


def _load_sample():
    state = st.session_state
    try:
        document = validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name)
        _set_document(document, "sample")
        # Clear any previously selected file without mutating a widget's value.
        state.upload_generation += 1
    except (OSError, PDFValidationError):
        state.upload_error = "The sample PDF is unavailable. Generate it with scripts/make_sample_pdf.py."


def _friendly_error(exc, service):
    # Never expose provider exception bodies, which may contain private data.
    code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if code in {401, 403}:
        return f"{service} authorization failed. Check the API key in .env."
    if code == 429:
        return f"{service} rate limit or quota reached. Please try again later."
    if isinstance(exc, ValueError):
        message = str(exc)
        if message.startswith(("Set SARVAM_API_KEY", "Set GEMINI_API_KEY", "Record at most", "No speech was recognized", "Expected a valid WAV", "The recording is empty")):
            return message
    return f"{service} could not complete the request. Please try again."


def _handle_turn(*, text, audio, language, voice, search_enabled, provider):
    """Execute one turn once and retain a text reply even if synthesis fails."""
    state = st.session_state
    if state.document is None:
        return
    state.turn_error = None
    stt_ms = None
    if audio is not None:
        digest = hashlib.sha256(audio).hexdigest()
        state.mic_generation += 1
        if digest == state.last_audio_hash:
            return
        state.last_audio_hash = digest
        try:
            with st.spinner("Transcribing your recording…"):
                start = time.perf_counter()
                transcript = transcribe(audio)
                stt_ms = round((time.perf_counter() - start) * 1000)
                text = transcript.transcript
            if language == "Auto":
                language = transcript.language
        except Exception as exc:
            state.turn_error = _friendly_error(exc, "Speech recognition")
            return

    text = (text or "").strip()
    if not text:
        return
    try:
        with st.spinner("Reading the document…"):
            if state.agent is None:
                company = "Sunrise Bank (fictional demo)" if state.document_origin == "sample" else "the organization described in the PDF"
                state.agent = VoiceAgent(state.document, search_provider=provider, company=company)
            result = state.agent.reply(
                text, language=None if language == "Auto" else language,
                search_enabled=search_enabled,
            )
    except Exception as exc:
        state.turn_error = _friendly_error(exc, "Gemini")
        return

    turn = {
        "question": text,
        "result": result,
        "audio": None,
        "stt_ms": stt_ms,
        "tts_ms": None,
        "audio_error": None,
    }
    state.turns.append(turn)
    state.last_language = result.language
    try:
        with st.spinner("Generating speech…"):
            start = time.perf_counter()
            turn["audio"] = speak(result.spoken_text, result.language, voice)
            turn["tts_ms"] = round((time.perf_counter() - start) * 1000)
        state.autoplay_index = len(state.turns) - 1
    except Exception as exc:
        turn["audio_error"] = _friendly_error(exc, "Speech generation")


def _sidebar(provider):
    state = st.session_state
    with st.sidebar:
        st.subheader("Document")
        st.file_uploader(
            "Upload a PDF", type=["pdf"], key=f"pdf_upload_{state.upload_generation}",
            on_change=_upload_changed, help="Maximum 10 MB. Password-protected PDFs are not supported.",
        )
        st.button("Use sample Sunrise Bank FAQ", on_click=_load_sample, width="stretch")
        if state.upload_error:
            st.error(state.upload_error)
        if state.document:
            st.success(f"{state.document.name} · {state.document.page_count} pages")
            if state.document.warning:
                st.warning(state.document.warning)

        st.divider()
        st.subheader("Conversation settings")
        search_enabled = st.toggle(
            "Web search", key="web_search", disabled=provider is None,
            help="An external search provider is not configured yet." if provider is None else "Allow public web search when the PDF lacks an answer.",
        )
        if provider is None:
            st.caption("Web search is unavailable until a provider is configured.")
        language = st.selectbox("Reply language", ["Auto", "English", "Hindi", "Hinglish"], key="reply_language")
        voice_name = st.selectbox("Voice", list(VOICES), key="voice")
        st.button("New conversation", on_click=_reset_chat, width="stretch")
        st.divider()
        st.caption("Record up to 30 seconds or type a question. Your document and questions are sent to Gemini; audio is processed by Sarvam. Avoid sensitive information.")
    return bool(search_enabled and provider is not None), language, VOICES.get(voice_name, DEFAULT_VOICE)


def _header(search_enabled, language):
    state = st.session_state
    st.title("Voice PDF Agent")
    st.caption("Talk to your document and get answers in your language.")
    with st.container(horizontal=True, gap="small"):
        st.badge("PDF loaded" if state.document else "No PDF loaded", color="green" if state.document else "gray")
        st.badge("Web search on" if search_enabled else "Web search off", color="green" if search_enabled else "gray")
        effective_language = state.last_language if language == "Auto" else language
        st.badge(effective_language or "Auto language", color="blue")


def _render_turn(turn, autoplay):
    result = turn["result"]
    with st.chat_message("user"):
        st.write(turn["question"])
    with st.chat_message("assistant"):
        st.write(result.display_text)
        if turn["audio"] is not None:
            st.audio(turn["audio"], format="audio/wav", autoplay=autoplay)
        elif turn["audio_error"]:
            st.warning(turn["audio_error"])
        if result.sources:
            with st.expander("Sources"):
                for source in result.sources:
                    st.link_button(source.title, source.url)
        string_ms = lambda value: "—" if value is None else f"{value:,} ms"
        st.caption(f"STT {string_ms(turn['stt_ms'])}  ·  LLM {string_ms(result.llm_ms)}  ·  TTS {string_ms(turn['tts_ms'])}")


def _talk_tab(search_enabled, language, voice, provider):
    state = st.session_state
    if state.agent is not None and state.agent.escalated:
        st.warning("Escalated to a human agent (demo only). No human has been contacted.")
    with st.container(height=300, border=True, key="conversation", autoscroll=True):
        if not state.turns:
            st.subheader("Start a conversation")
            if state.document:
                st.write("Ask about the document using your microphone or type your question below.")
                if state.document_origin == "sample":
                    st.caption("Try: What is the minimum loan tenure?")
            else:
                st.write("Upload a PDF or select the sample FAQ in the sidebar to begin.")
        for index, turn in enumerate(state.turns):
            _render_turn(turn, index == state.autoplay_index)
    state.autoplay_index = None

    if state.turn_error:
        st.error(state.turn_error)
    audio = st.audio_input("Record a question", key=f"mic_{state.mic_generation}", disabled=state.document is None)
    text = st.chat_input("Or type your question…", key="typed_question", disabled=state.document is None)
    if audio is not None or text:
        _handle_turn(
            text=text, audio=audio.getvalue() if audio is not None else None,
            language=language, voice=voice, search_enabled=search_enabled, provider=provider,
        )
        st.rerun()


def _load_latest_benchmark():
    try:
        candidates = sorted(RESULTS_DIR.glob("*.json"), key=lambda file: file.stat().st_mtime, reverse=True)
        if candidates:
            return json.loads(candidates[0].read_text())
    except (OSError, ValueError):
        return None
    return None


def _benchmark_tab():
    st.subheader("Benchmark results")
    data = _load_latest_benchmark()
    if not isinstance(data, dict) or not data.get("summary"):
        st.info("No benchmark results yet. Run the benchmark suite to see accuracy and latency here.")
        return
    # Agreed JSON shape for the benchmark runner: run_at, summary, latency_ms.
    try:
        st.caption(f"Last run: {data['run_at']}")
        models = data.get("models", {})
        if models:
            st.caption(" · ".join(f"{key.upper()}: {value}" for key, value in models.items()))
        if data.get("mean_wer") is not None:
            st.metric("Mean word error rate (synthetic audio)", f"{data['mean_wer']:.1%}")
        if data.get("voice_turns_planned"):
            st.caption(f"Completed voice turns: {data['voice_turns_completed']}/{data['voice_turns_planned']}")
        rows = [
            {
                "Category": row["category"],
                "Passed": row["passed"],
                "Executed": row["total"],
                "Planned": row.get("planned", row["total"]),
                "API errors": row.get("errors", 0),
                "Status": "Blocked" if row.get("blocked", 0) else "Evaluated",
                "Pass rate (%)": round(100 * row["passed"] / row["total"], 1) if row["total"] else None,
            }
            for row in data["summary"]
        ]
        st.dataframe(rows, hide_index=True, width="stretch")
        scored_rows = [row for row in rows if row["Pass rate (%)"] is not None]
        if scored_rows:
            st.bar_chart(scored_rows, x="Category", y="Pass rate (%)", horizontal=True)
        if any(row["Status"] == "Blocked" for row in rows):
            st.info("Live web-search-on cases are blocked until a search provider is configured.")
        latency = [
            {"Stage": stage.upper(), "p50 (ms)": values["p50"], "p95 (ms)": values["p95"]}
            for stage, values in data.get("latency_ms", {}).items()
        ]
        if latency:
            st.subheader("Latency")
            st.dataframe(latency, hide_index=True, width="stretch")
            st.bar_chart(latency, x="Stage", y=["p50 (ms)", "p95 (ms)"], stack=False)
        if data.get("methodology"):
            with st.expander("Evaluation methodology"):
                for method in data["methodology"]:
                    st.write(f"- {method}")
    except (KeyError, TypeError, ValueError, AttributeError):
        st.warning("The benchmark results could not be displayed. Check the JSON output.")


def main():
    st.set_page_config(page_title="Voice PDF Agent", page_icon=":material/graphic_eq:", layout="wide")
    st.markdown(CSS, unsafe_allow_html=True)
    _load_credentials()
    _init_state()
    provider = get_search_provider()
    search_enabled, language, voice = _sidebar(provider)
    _header(search_enabled, language)
    talk, benchmarks = st.tabs(["Talk", "Benchmarks"])
    with talk:
        _talk_tab(search_enabled, language, voice, provider)
    with benchmarks:
        _benchmark_tab()
