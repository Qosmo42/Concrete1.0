"""Focused unit tests for CI coverage gate, LocalLlmEngine, ProcessLlmEngine worker loop, and HistoryViewDialog."""

from __future__ import annotations

import json
import os
import queue
import threading
import time
from pathlib import Path
from typing import Any

import llama_cpp
import pytest
from PySide6.QtWidgets import QApplication, QFileDialog, QMessageBox

from occi.config import LlmConfig, LlmProfileConfig
from occi.events import Utterance
from occi.intelligence.llm_engine import LocalLlmEngine, resolve_thread_count
from occi.intelligence.output_schema import build_output_json_schema
from occi.intelligence.process_llm import _worker_main
from occi.storage.db import OcciDatabase
from occi.ui.history_view import HistoryViewDialog
from tools.check_coverage import check_coverage_report

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def _ensure_qapp() -> QApplication:
    app = QApplication.instance()
    if app is None:
        return QApplication([])
    assert isinstance(app, QApplication)
    return app


def test_check_coverage_report_thresholds(tmp_path: Path) -> None:
    """check_coverage_report enforces 85% global and 90% critical-module coverage."""
    ok_json = tmp_path / "cov_ok.json"
    ok_json.write_text(
        json.dumps(
            {
                "totals": {"percent_covered": 87.5},
                "files": {
                    "C:\\OCCI\\occi\\system\\offline_guard.py": {
                        "summary": {"percent_covered": 95.0}
                    },
                    "occi/conversation/redact.py": {
                        "summary": {"percent_covered": 93.2}
                    },
                    "occi/intelligence/process_llm.py": {
                        "summary": {"percent_covered": 100.0}
                    },
                    "occi/intelligence/llm_worker.py": {
                        "summary": {"percent_covered": 92.0}
                    },
                },
            }
        ),
        encoding="utf-8",
    )
    ok, msgs = check_coverage_report(ok_json)
    assert ok is True
    assert any("87.50%" in m for m in msgs)

    bad_json = tmp_path / "cov_bad.json"
    bad_json.write_text(
        json.dumps(
            {
                "totals": {"percent_covered": 82.0},
                "files": {
                    "occi/system/offline_guard.py": {
                        "summary": {"percent_covered": 53.0}
                    },
                },
            }
        ),
        encoding="utf-8",
    )
    ok2, msgs2 = check_coverage_report(bad_json)
    assert ok2 is False
    assert any("below 85.0%" in m for m in msgs2)
    assert any("below 90.0%" in m for m in msgs2)
    assert any(
        "Missing coverage entry for occi/conversation/redact.py" in m for m in msgs2
    )


def test_local_llm_engine_load_stream_summary_and_unload(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """LocalLlmEngine load, stream, cancel, timeout, summary, count_tokens, and unload paths."""
    assert resolve_thread_count(3) == 3
    assert resolve_thread_count(0) >= 1

    gguf = tmp_path / "fake.gguf"
    gguf.write_bytes(b"GGUF-FAKE")

    class _FakeLlama:
        def __init__(self, **_kwargs: Any) -> None:
            self.metadata: dict[str, Any] = {}
            self.mode = "ok"

        def tokenize(self, data: bytes, add_bos: bool = False) -> list[int]:
            if data == b"boom":
                raise RuntimeError("tok failed")
            return list(range(max(1, len(data.split()))))

        def create_chat_completion(self, **kwargs: Any) -> Any:
            if not kwargs.get("stream"):
                return iter([])

            def _gen():
                if self.mode == "slow":
                    time.sleep(0.05)
                yield {"choices": []}
                yield {"choices": [{"delta": {"content": '{"should_suggest": true, '}}]}
                if self.mode == "slow":
                    time.sleep(0.15)
                yield {
                    "choices": [
                        {
                            "delta": {
                                "content": '"suggested_reply": "Let me check this for you."}'
                            }
                        }
                    ]
                }

            return _gen()

    monkeypatch.setattr(llama_cpp, "Llama", _FakeLlama)
    monkeypatch.setattr(
        llama_cpp.LlamaGrammar, "from_json_schema", lambda *_a, **_kw: object()
    )

    cfg = LlmConfig(
        active_profile="normal",
        timeout_seconds=1.0,
        profiles={
            "normal": LlmProfileConfig(
                model_path=str(gguf),
                n_ctx=1024,
                n_batch=64,
                max_tokens=64,
                prompt_suffix="/no_think",
            )
        },
    )
    engine = LocalLlmEngine(cfg, tmp_path)
    assert engine.load() is True
    assert engine.is_loaded is True
    assert engine.load_error is None

    assert engine.count_tokens("") == 0
    assert engine.count_tokens("hello world") == 2
    assert engine.count_tokens("boom") >= 1

    schema = build_output_json_schema(["other"], force_suggest=True)
    tokens: list[str] = []
    first_seen = []
    raw = engine.generate_json_stream(
        messages=[{"role": "user", "content": "hi"}],
        json_schema=schema,
        on_token=tokens.append,
        on_first_token=lambda: first_seen.append(True),
    )
    assert first_seen == [True]
    assert len(tokens) == 2
    assert "Let me check" in raw

    # Pre-cancelled event raises InterruptedError immediately.
    cancel_ev = threading.Event()
    cancel_ev.set()
    with pytest.raises(InterruptedError):
        engine.generate_json_stream(
            messages=[{"role": "user", "content": "hi"}],
            json_schema=schema,
            cancel_event=cancel_ev,
        )

    # Summary succeeds cleanly, and returns None if cancelled mid-stream.
    summary = engine.generate_summary("Other: hi", "Prev")
    assert summary is not None
    assert engine.generate_summary("Other: hi", "Prev", cancel_event=cancel_ev) is None

    # Contention on _gen_lock makes generate_summary skip immediately.
    assert engine._gen_lock.acquire(blocking=False)
    try:
        assert engine.generate_summary("Other: hi", "Prev") is None
    finally:
        engine._gen_lock.release()

    engine.unload()
    assert engine.is_loaded is False
    with pytest.raises(RuntimeError):
        engine.generate_json_stream([{"role": "user", "content": "hi"}], schema)


class _DummyWorkerEngine:
    """Custom factory engine used inside test_worker_main_in_process_commands."""

    def __init__(self, _cfg: Any, _app_dir: Path) -> None:
        self._error: str | None = None

    def resolve_model_path(self) -> Path:
        return Path("models/dummy.gguf")

    @property
    def load_error(self) -> str | None:
        return self._error

    def load(self) -> bool:
        return True

    def unload(self) -> None:
        return None

    def count_tokens(self, text: str) -> int:
        return len(text)

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],  # noqa: ARG002
        on_token: Any = None,
        on_first_token: Any = None,
        cancel_event: threading.Event | None = None,
    ) -> str:
        prompt = messages[0]["content"]
        if prompt == "timeout":
            raise TimeoutError("timed out")
        if prompt == "crash":
            raise ValueError("bad decode")
        if prompt == "wait_cancel":
            deadline = time.monotonic() + 2.0
            while time.monotonic() < deadline:
                if cancel_event is not None and cancel_event.is_set():
                    raise InterruptedError("cancelled")
                time.sleep(0.01)
        if on_first_token is not None:
            on_first_token()
        if on_token is not None:
            on_token("tok")
        return '{"should_suggest": true, "suggested_reply": "ok"}'

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,
        cancel_event: Any = None,  # noqa: ARG002
    ) -> str | None:
        if turns_text == "err":
            raise RuntimeError("summary err")
        return f"short summary ({previous_summary})".strip()


def test_worker_main_in_process_commands() -> None:
    """Exercise _worker_main message loop in-process with Queue stand-ins."""
    req_q: queue.Queue[Any] = queue.Queue()
    res_q: queue.Queue[Any] = queue.Queue()
    cfg = LlmConfig()

    thread = threading.Thread(
        target=_worker_main,
        args=(
            cfg.model_dump(),
            str(Path(".").resolve()),
            True,
            req_q,
            res_q,
            f"{__name__}:_DummyWorkerEngine",
        ),
        daemon=True,
    )
    thread.start()
    try:
        ready = res_q.get(timeout=5.0)
        assert ready == ("ready", True, None, "dummy.gguf")

        req_q.put(("count_tokens", 1, "abcd"))
        assert res_q.get(timeout=2.0) == ("tokens", 1, 4)

        req_q.put(("generate", 2, [{"role": "user", "content": "ok"}], {}))
        events = [
            res_q.get(timeout=2.0),
            res_q.get(timeout=2.0),
            res_q.get(timeout=2.0),
        ]
        assert ("first", 2) in events
        assert ("token", 2, "tok") in events
        assert any(e[0] == "done" and e[1] == 2 for e in events)

        req_q.put(("generate", 3, [{"role": "user", "content": "timeout"}], {}))
        assert res_q.get(timeout=2.0)[2] == "TimeoutError"

        req_q.put(("generate", 4, [{"role": "user", "content": "crash"}], {}))
        assert res_q.get(timeout=2.0)[2] == "RuntimeError"

        req_q.put(("generate", 5, [{"role": "user", "content": "wait_cancel"}], {}))
        time.sleep(0.05)
        req_q.put(("cancel", 5))
        assert res_q.get(timeout=2.0)[2] == "InterruptedError"

        req_q.put(("summary", 6, "turn", ""))
        assert res_q.get(timeout=2.0) == ("summary_done", 6, "short summary ()")

        req_q.put(("summary", 7, "err", ""))
        assert res_q.get(timeout=2.0) == ("summary_done", 7, None)

        req_q.put(("shutdown", 0))
    finally:
        thread.join(timeout=5.0)
    assert not thread.is_alive()


def test_history_view_dialog_export_and_delete(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """HistoryViewDialog exports decrypted text and deletes a session on confirmation."""
    _ensure_qapp()
    db = OcciDatabase(tmp_path / "hist.db")
    try:
        db.create_session("sess-1", time.time() - 60, "sales", "english")
        db.add_utterance(
            Utterance(
                id="u1",
                session_id="sess-1",
                speaker="other",
                start_time=1.0,
                end_time=2.0,
                text="Price is high",
                normalized_text="Price is high",
                language="english",
                is_final=True,
            )
        )
        db.add_suggestion(
            "s1",
            "sess-1",
            "u1",
            {
                "intent": "pricing_concern",
                "suggested_reply": "Let me share the value.",
                "reason": "Pricing",
                "strategy": "handle_objection",
                "confidence": "high",
            },
            shown_at=time.time() - 50,
            action="copied",
        )
        db.end_session("sess-1", time.time())

        dlg = HistoryViewDialog(db)
        assert dlg._session_list.count() == 1
        assert "Price is high" in dlg._detail_view.toPlainText()

        out_txt = tmp_path / "exported.txt"
        monkeypatch.setattr(
            QFileDialog,
            "getSaveFileName",
            lambda *_a, **_kw: (str(out_txt), "Text Files (*.txt)"),
        )
        info_calls: list[str] = []
        monkeypatch.setattr(
            QMessageBox,
            "information",
            lambda *_a, **_kw: info_calls.append("shown"),
        )
        dlg._on_export()
        assert out_txt.is_file()
        assert "Let me share the value." in out_txt.read_text(encoding="utf-8")
        assert info_calls == ["shown"]

        monkeypatch.setattr(
            QMessageBox, "question", lambda *_a, **_kw: QMessageBox.StandardButton.Yes
        )
        dlg._on_delete()
        assert dlg._session_list.count() == 0
        assert dlg._detail_view.toPlainText() == "No saved sessions."
        dlg.close()
    finally:
        db.close()
