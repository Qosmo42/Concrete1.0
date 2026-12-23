"""Session-local, non-persistent workspace for Streamlit."""
from contextlib import contextmanager
import secrets
import sqlite3
from threading import RLock

from .agent import run_agent
from .ingest import IngestError, MAX_FILE_BYTES
from .providers import ModelGateway
from .service import ingest_document
from .store import Store


class SessionStore(Store):
    """Retain a private in-memory SQLite DB across Streamlit script threads."""
    def __init__(self):
        self._lock = RLock()
        self._connection = sqlite3.connect(":memory:", check_same_thread=False)
        self._connection.row_factory = sqlite3.Row
        super().__init__(":memory:")

    @contextmanager
    def connect(self):
        with self._lock:
            self._connection.execute("PRAGMA foreign_keys=ON")
            with self._connection:
                yield self._connection

    def close(self):
        with self._lock:
            self._connection.close()


class NoRemote:
    """Do not send uploaded document vectors outside a Streamlit session."""
    def upsert(self, *args): return False
    def search(self, *args): return None
    def delete(self, *args): return True


class Workspace:
    def __init__(self, gateway=None):
        self.id = secrets.token_urlsafe(32)
        self.store = SessionStore()
        self.gateway = gateway or ModelGateway()
        self.remote = NoRemote()
        self.model_requests = 0

    def documents(self):
        return self.store.list(self.id)

    def upload(self, name, data):
        if not data or len(data) > MAX_FILE_BYTES:
            raise IngestError("File is empty or exceeds 20 MB.")
        return ingest_document(self.store, self.gateway, self.remote, self.id, name, data)

    def ask(self, question, ids, provider="offline", strategy="agentic", consent=False):
        question = question.strip()
        if not question or len(question) > 2000:
            raise ValueError("Enter a question of up to 2,000 characters.")
        if not ids or not set(ids) <= {d["id"] for d in self.documents()}:
            raise ValueError("Select at least one document from this session.")
        if provider not in {"offline", "ollama", "gemini"} or not self.gateway.available(provider):
            raise ValueError("Selected provider is unavailable.")
        if strategy not in {"agentic", "traditional"}:
            raise ValueError("Unknown retrieval strategy.")
        if provider == "gemini" and not consent:
            raise ValueError("Explicit consent is required for cloud processing.")
        if provider != "offline":
            # Session-level limit only, not a global billing or abuse protection mechanism.
            if self.model_requests >= 30:
                raise ValueError("Model request limit reached for this session; use offline mode.")
            self.model_requests += 1
        return run_agent(self.store, self.gateway, self.remote, self.id, question, ids, provider, strategy)

    def delete(self, doc_id):
        self.store.delete(self.id, doc_id)
        self.clear_chat()

    def clear_chat(self):
        self.store.clear_chat(self.id)

    def close(self):
        self.store.close()
