"""DocuMind AI — self-contained Streamlit app (no separate API server)."""
from pathlib import Path
import hashlib
import streamlit as st

from app.cloud_workspace import Workspace
from app.ingest import IngestError
from app.providers import ModelGateway

st.set_page_config(page_title="DocuMind AI", page_icon="📚", layout="wide")

if "workspace" not in st.session_state:
    gateway = ModelGateway()
    # Root-level Streamlit secrets are optional and never exposed to the page.
    try:
        gateway.gemini_key = st.secrets.get("GEMINI_API_KEY", gateway.gemini_key)
        gateway.gemini_model = st.secrets.get("GEMINI_MODEL", gateway.gemini_model)
    except FileNotFoundError:
        pass
    st.session_state.workspace = Workspace(gateway)
    st.session_state.history = []
    st.session_state.selected_ids = []
    st.session_state.last_scope = ()
    if "upload_rev" not in st.session_state:
        st.session_state.upload_rev = 0

ws = st.session_state.workspace
state = st.session_state

def load(name, content):
    r = ws.upload(name, content)
    doc = r["document"]
    if doc["id"] not in state.selected_ids:
        state.selected_ids.append(doc["id"])
    if r.get("embedding_fallback"):
        st.warning("Semantic embedding failed; indexed using local lexical vectors.")
    st.success(f"{'Already indexed' if r['duplicate'] else 'Indexed'}: {doc['name']} · {doc['chunks']} chunks")

def clear_conversation():
    state.history = []
    ws.clear_chat()

with st.sidebar:
    st.header("Your documents")
    st.caption("PDF, DOCX, TXT, Markdown, CSV, XLSX · 20 MB each")
    files = st.file_uploader("Upload files", type=["pdf", "docx", "txt", "md", "csv", "xlsx"],
                             accept_multiple_files=True, key=f"uploads_{state.upload_rev}")
    if st.button("Index selected files", disabled=not files, type="primary", use_container_width=True):
        with st.spinner("Parsing and indexing documents..."):
            for file in files:
                try:
                    load(file.name, file.getvalue())
                except (IngestError, ValueError):
                    st.error("Could not index " + file.name + ". Check format, text accessibility and workspace limits.")
    if st.button("Try sample documents", use_container_width=True):
        for p in sorted((Path(__file__).parent / "examples").glob("*Policy.txt")):
            try:
                load(p.name, p.read_bytes())
            except (IngestError, ValueError):
                st.warning("Workspace limit reached. Remove a document before loading more.")
    docs = ws.documents()
    labels_by_id = {d["id"]: f"{d['name']} · {d['id'][:8]}" for d in docs}
    ids_by_label = {label: i for i, label in labels_by_id.items()}
    # Recreate the widget when the library changes, preserving valid selections.
    doc_revision = hashlib.sha256("|".join(sorted(labels_by_id)).encode()).hexdigest()[:16]
    selection = st.multiselect("Search in", options=list(ids_by_label),
                               default=[labels_by_id[i] for i in state.selected_ids if i in labels_by_id],
                               key=f"document_scope_{doc_revision}")
    selected = [ids_by_label[label] for label in selection]
    state.selected_ids = selected
    if tuple(sorted(selected)) != state.last_scope:
        ws.clear_chat()
        state.last_scope = tuple(sorted(selected))
    for d in docs:
        with st.expander(d["name"]):
            st.caption(f"{d['chunks']} chunks · {d['size']/1024:.1f} KB · {d['embed_id']}")
            if st.button("Remove document", key="remove_"+d["id"]):
                ws.delete(d["id"])
                clear_conversation()
                state.upload_rev += 1
                st.rerun()
    st.divider()
    providers = [p for p in ["offline", "ollama", "gemini"] if ws.gateway.available(p)]
    labels = {"offline":"Offline · source excerpts", "ollama":"Ollama · server model", "gemini":"Gemini · cloud model"}
    provider = st.selectbox("Answer model", providers, format_func=labels.get)
    strategy = st.selectbox("Retrieval strategy", ["agentic", "traditional"],
                            format_func=lambda s: "Agentic hybrid RAG" if s == "agentic" else "Traditional RAG")
    if provider == "offline":
        st.caption("No model API key required. Answers are extractive, not free-form reasoning.")
    st.caption("Uploads are indexed in memory for this browser session. Do not upload confidential files to a public demonstration.")
    if st.button("Clear conversation", use_container_width=True):
        clear_conversation()
        st.rerun()
    if st.button("Clear entire workspace", use_container_width=True):
        ws.close()
        state.upload_rev += 1
        for k in ["workspace", "history", "selected_ids", "last_scope"]:
            state.pop(k, None)
        st.rerun()

st.title("DocuMind AI")
st.caption("Document intelligence · Hybrid retrieval · Verifiable answers")
chat_col, evidence_col = st.columns([3, 2], gap="large")

with chat_col:
    st.subheader("Ask your documents")
    if not state.history:
        st.info("Upload and index a document, then ask a question. Try a summary, a list of projects, or a comparison across documents.")
    for entry in state.history:
        with st.chat_message("user"):
            st.text(entry["question"])
        with st.chat_message("assistant"):
            st.text(entry["result"]["answer"])
            st.caption(f"{entry['result']['provider']} · {entry['result']['latency_ms']} ms")
    with st.form("ask_document", clear_on_submit=True):
        question = st.text_area("Your question", placeholder="What are the main findings in this document?", max_chars=2000)
        consent = st.checkbox("I agree to send this question and relevant selected document text to Gemini.") if provider == "gemini" else False
        submitted = st.form_submit_button("Ask DocuMind", type="primary", disabled=not selected)
        if submitted:
            try:
                with st.spinner("Planning, retrieving and checking evidence..."):
                    result = ws.ask(question, list(selected), provider, strategy, consent)
                state.history = (state.history + [{"question":question, "result":result}])[-30:]
                st.rerun()
            except ValueError as e:
                st.warning(str(e))

with evidence_col:
    st.subheader("Evidence & activity")
    if not state.history:
        st.caption("Sources and the agent's decisions will appear here after your first question.")
    else:
        result = state.history[-1]["result"]
        c1, c2 = st.columns(2)
        c1.metric("Source citations", len(result["citations"]))
        c2.metric("Retrieval calls", result["retrieval_calls"])
        sources, activity = st.tabs(["Sources", "Agent activity"])
        with sources:
            if not result["citations"]:
                st.warning("No supporting evidence found.")
            for c in result["citations"]:
                with st.expander(f"{c['id']} · {c['document']} · {c['location']}"):
                    st.text(c["excerpt"])
        with activity:
            for entry in result["trace"]:
                st.text(entry["stage"])
                st.caption(entry["detail"])
