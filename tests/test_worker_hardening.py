"""Tests for v3 hardening: D1 deadlock, R1 cooperative cancel, D11 summary cancel, D14 child CPU, P1 log scrubbing, R6 path & LF locks."""

from __future__ import annotations

import hashlib
import json
import logging
import multiprocessing
import threading
import time
from pathlib import Path
from typing import Any

import pytest

from occi.config import LlmConfig, LlmProfileConfig, load_config
from occi.conversation.context import ContextEngine
from occi.events import Utterance
from occi.intelligence.llm_worker import LlmWorkerController
from occi.intelligence.recommender import RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.packs.loader import load_all_packs
from occi.system.monitor import ProcessMonitor
from tools.asr_eval import ensure_scripts, verify_asr_heldout_lock
from tools.check_coverage import check_coverage_report
from tools.llm_check import verify_heldout_hashes


class _CooperativeWorkerEngine:
    """Fake in-worker LLM engine supporting cooperative cancel & slow prefill."""

    def __init__(self, _cfg: Any, _app_dir: Path) -> None:
        self.load_error: str | None = None

    def resolve_model_path(self) -> Path:
        return Path("fake-cooperative.gguf")

    def load(self) -> bool:
        return True

    def unload(self) -> None:
        pass

    def count_tokens(self, text: str) -> int:
        return max(1, len(text) // 4)

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        on_token: Any = None,
        on_first_token: Any = None,
        cancel_event: threading.Event | None = None,
    ) -> str:
        for _ in range(80):
            if cancel_event is not None and cancel_event.is_set():
                raise InterruptedError("cooperatively cancelled")
            time.sleep(0.025)
        if on_first_token:
            on_first_token()
        out = json.dumps(
            {"should_suggest": True, "reply": "Verified cooperative reply."}
        )
        if on_token:
            on_token(out)
        return out

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,
        cancel_event: threading.Event | None = None,
    ) -> str | None:
        for _ in range(80):
            if cancel_event is not None and cancel_event.is_set():
                return None
            time.sleep(0.025)
        return "Concise summary."


def build_cooperative_worker_engine(
    cfg: Any, app_dir: Path
) -> _CooperativeWorkerEngine:
    return _CooperativeWorkerEngine(cfg, app_dir)


def _hanging_child() -> None:
    time.sleep(30.0)


def test_d1_worker_crash_cleanup_does_not_deadlock_lifecycle_lock(
    tmp_path: Path,
) -> None:
    """D1: _trigger_failure_recovery detaches process before blocking join/close."""
    cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=0.5,
        profiles={"low_memory": LlmProfileConfig(model_path="missing.gguf")},
    )
    ctrl = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.0,
        backoff_base_s=5.0,
    )
    ctx = multiprocessing.get_context("spawn")
    proc = ctx.Process(target=_hanging_child, daemon=True)
    proc.start()
    try:
        ctrl._proc = proc
        ctrl._loaded = True
        ctrl._req_queue = ctx.Queue(maxsize=4)
        ctrl._res_queue = ctx.Queue(maxsize=4)

        lock_acquired = threading.Event()
        crash_done = threading.Event()

        t_crash = threading.Thread(
            target=lambda: (
                ctrl._handle_worker_crash(reason="simulated_crash", force_kill=True),
                crash_done.set(),
            ),
            daemon=True,
        )
        t_crash.start()

        # Lifecycle lock must remain fast-acquirable even while child process cleanup runs.
        start = time.monotonic()
        assert ctrl._lifecycle_lock.acquire(timeout=0.35)
        try:
            lock_acquired.set()
        finally:
            ctrl._lifecycle_lock.release()
        elapsed = time.monotonic() - start
        assert elapsed < 0.35
        assert lock_acquired.is_set()
        assert crash_done.wait(timeout=3.0)
    finally:
        if proc.is_alive():
            proc.kill()
            proc.join(timeout=1.0)
        ctrl.unload()


def test_r1_cooperative_cancel_keeps_same_pid_zero_restarts(tmp_path: Path) -> None:
    """R1: 6 consecutive cancellations stop generation cleanly on the exact same worker PID."""
    cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=4.0,
        profiles={"low_memory": LlmProfileConfig(model_path="fake.gguf")},
    )
    ctrl = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.0,
        worker_factory_path="tests.test_worker_hardening:build_cooperative_worker_engine",
        cancel_grace_s=1.5,
    )
    assert ctrl.load()
    try:
        initial_pid = ctrl.worker_pid
        assert initial_pid is not None
        for _ in range(6):
            cancel_ev = threading.Event()
            threading.Timer(0.06, cancel_ev.set).start()
            with pytest.raises(InterruptedError):
                ctrl.generate_json_stream(
                    messages=[{"role": "user", "content": "hi"}],
                    json_schema={"type": "object"},
                    cancel_event=cancel_ev,
                )
        stats = ctrl.session_stats()
        assert ctrl.worker_pid == initial_pid
        assert stats["restart_count"] == 0
        assert stats["circuit_open"] is False
    finally:
        ctrl.unload()


def test_d11_summary_cancel_and_timeout_do_not_kill_worker(tmp_path: Path) -> None:
    """D11: summary cancellation and short timeout send cancel cleanly and preserve PID."""
    cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=0.15,
        profiles={"low_memory": LlmProfileConfig(model_path="fake.gguf")},
    )
    ctrl = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.0,
        worker_factory_path="tests.test_worker_hardening:build_cooperative_worker_engine",
        cancel_grace_s=1.0,
    )
    assert ctrl.load()
    try:
        initial_pid = ctrl.worker_pid
        # Case 1: external cancel on summary
        c_ev = threading.Event()
        threading.Timer(0.05, c_ev.set).start()
        assert ctrl.generate_summary("OTHER: hi", "", cancel_event=c_ev) is None
        # Case 2: summary timeout (0.15s) cancels politely without killing worker
        assert ctrl.generate_summary("OTHER: hi", "") is None
        assert ctrl.worker_pid == initial_pid
        assert ctrl.restart_count == 0
    finally:
        ctrl.unload()


def test_d14_process_monitor_reuses_child_objects_for_cpu_percent() -> None:
    """D14: ProcessMonitor caches child psutil objects instead of always reading 0.0%."""

    class _FakeChild:
        def __init__(self, pid: int, rss: int) -> None:
            self.pid = pid
            self._rss = rss
            self.calls = 0

        def cpu_percent(self, interval: float | None = None) -> float:
            self.calls += 1
            # Real psutil returns 0.0 on the first priming call, nonzero on cached subsequent calls.
            return 0.0 if self.calls == 1 else 64.0

        def memory_info(self) -> Any:
            return type("M", (), {"rss": self._rss})()

        def memory_full_info(self) -> Any:
            return type("MF", (), {"private": self._rss, "uss": self._rss})()

    mon = ProcessMonitor()
    shared_child = _FakeChild(pid=99991, rss=10 * 1024 * 1024)
    mon._process = type(  # type: ignore[assignment]
        "P",
        (),
        {
            "cpu_percent": lambda _self, interval=None: 0.0,
            "memory_info": lambda _self: type("M", (), {"rss": 20 * 1024 * 1024})(),
            "memory_full_info": lambda _self: type(
                "MF", (), {"private": 20 * 1024 * 1024, "uss": 20 * 1024 * 1024}
            )(),
            "children": lambda _self, recursive=True: [
                _FakeChild(pid=99991, rss=10 * 1024 * 1024)
            ],
        },
    )()
    # Inject our stateful child spy cleanly via children(): each call to real psutil creates new Process objects.
    calls_counter = {"n": 0}

    def _mk_new_proc_each_call(recursive: bool = True) -> list[Any]:
        del recursive
        calls_counter["n"] += 1
        return [
            (
                shared_child
                if calls_counter["n"] == 1
                else _FakeChild(99991, 10 * 1024 * 1024)
            )
        ]

    mon._process.children = _mk_new_proc_each_call  # type: ignore[method-assign]
    s1 = mon.sample()
    assert s1.worker_rss_mb == pytest.approx(10.0, abs=0.2)
    s2 = mon.sample()
    assert s2.cpu_percent > 0.0


def test_p1_failure_logs_contain_no_reply_or_card_text(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """P1: failed/rejected LLM attempts never write reply text or invented figures into logs."""
    packs = load_all_packs(Path("packs").resolve()).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    secret_reply = "SECRET_REPLY_LEAK_TOKEN_98765 cashback"

    class _BadJsonBackend:
        is_loaded = True

        def count_tokens(self, text: str) -> int:
            return len(text) // 4

        def generate_json_stream(self, **_kwargs: Any) -> str:
            raise ValueError(f"Malformed JSON around {secret_reply}")

        def generate_summary(self, **_kwargs: Any) -> None:
            return None

    try:
        cfg = load_config()
        svc = RecommenderService(
            config=cfg,
            system_prompt_path=Path("prompts/copilot_system.txt"),
            retriever=retriever,
            context_engine=ContextEngine(),
            llm_engine=_BadJsonBackend(),
        )
        utt = Utterance(
            id="u-p1",
            session_id="s-p1",
            speaker="other",
            start_time=0.0,
            end_time=1.0,
            text="What is the annual fee on this card?",
            normalized_text="What is the annual fee on this card?",
            language="english",
            is_final=True,
        )
        with caplog.at_level(logging.DEBUG, logger="occi.intelligence.recommender"):
            svc.generate_suggestion_sync(packs["sales"], [utt], utt, force=True)
        joined = "\n".join(rec.getMessage() for rec in caplog.records)
        assert "SECRET_REPLY_LEAK_TOKEN_98765" not in joined
        assert "98765" not in joined
    finally:
        retriever.close()


def test_r6_coverage_paths_and_lf_crlf_heldout_locks(tmp_path: Path) -> None:
    """R6: coverage gate normalizes Windows/POSIX paths and held-out locks accept LF or CRLF copies."""
    cov_json = tmp_path / "cov.json"
    cov_json.write_text(
        json.dumps(
            {
                "totals": {"percent_covered": 88.0},
                "files": {
                    r"C:\repo\occi\system\offline_guard.py": {
                        "summary": {"percent_covered": 92.0}
                    },
                    r"occi\conversation\redact.py": {
                        "summary": {"percent_covered": 93.0}
                    },
                    "./occi/intelligence/process_llm.py": {
                        "summary": {"percent_covered": 100.0}
                    },
                    r"occi\intelligence\llm_worker.py": {
                        "summary": {"percent_covered": 91.5}
                    },
                },
            }
        ),
        encoding="utf-8",
    )
    ok, _msgs = check_coverage_report(cov_json)
    assert ok

    # Test CRLF vs LF tolerance for eval_heldout/HASHES.json
    held_dir = tmp_path / "heldout"
    held_dir.mkdir()
    lf_bytes = b'[{"id": "h1",\n  "turns": ["hi"]}]\n'
    crlf_bytes = lf_bytes.replace(b"\n", b"\r\n")
    (held_dir / "heldout_cases.json").write_bytes(crlf_bytes)
    (held_dir / "HASHES.json").write_text(
        json.dumps(
            {"files": {"heldout_cases.json": hashlib.sha256(lf_bytes).hexdigest()}}
        ),
        encoding="utf-8",
    )
    assert "heldout_cases.json" in verify_heldout_hashes(held_dir)

    # Test CRLF vs LF tolerance for data/asr_eval/heldout.lock
    asr_dir = tmp_path / "asr_eval"
    ensure_scripts(overwrite=True, eval_dir=asr_dir)
    clip = asr_dir / "english" / "clip_08.txt"
    clip.write_bytes(clip.read_bytes().replace(b"\n", b"\r\n"))
    assert "english/clip_08.txt" in verify_asr_heldout_lock(asr_dir)


def test_d5_live_controller_loads_counts_and_streams_and_handles_missing_model(
    tmp_path: Path,
) -> None:
    """Exercise LlmWorkerController live count_tokens, _prepare_stream_request errors, and missing load."""
    missing_cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=1.0,
        profiles={"low_memory": LlmProfileConfig(model_path="missing.gguf")},
    )
    missing_ctrl = LlmWorkerController(
        missing_cfg, app_dir=tmp_path, heartbeat_interval_s=0.0
    )
    assert missing_ctrl.load() is False
    with pytest.raises(RuntimeError, match="not running"):
        missing_ctrl.generate_json_stream([{"role": "user", "content": "x"}], {})

    ctrl = LlmWorkerController(
        missing_cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.05,
        worker_factory_path="tests.test_worker_hardening:build_cooperative_worker_engine",
    )
    assert ctrl.load() is True
    try:
        assert ctrl.count_tokens("abcdefgh") == 2
        assert ctrl.poll_health() is True
        # Wait one heartbeat tick to exercise _heartbeat_loop + _ping_once_under_rpc_lock live
        time.sleep(0.12)
        assert ctrl.session_stats()["missed_heartbeats"] == 0
    finally:
        ctrl.unload()


def test_r3_summary_spawn_errors_and_circuit_cooldown(tmp_path: Path) -> None:
    """Cover generate_summary happy/cancel/dead paths, spawn exit/reject, and circuit cooldown."""
    import queue

    cfg = LlmConfig(
        active_profile="normal",
        timeout_seconds=0.12,
        profiles={"normal": LlmProfileConfig(model_path="fake.gguf")},
    )
    ctrl = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.0,
        cancel_grace_s=0.06,
        backoff_base_s=0.01,
        max_crashes_in_window=1,
        circuit_cooldown_s=0.02,
    )

    class _FakeProc:
        pid = 22222

        def __init__(self, alive: bool = True) -> None:
            self.alive = alive

        def is_alive(self) -> bool:
            return self.alive

    rq: queue.Queue[Any] = queue.Queue()
    sq: queue.Queue[Any] = queue.Queue()
    ctrl._proc = _FakeProc(True)
    ctrl._loaded = True
    ctrl._req_queue = rq
    ctrl._res_queue = sq

    # 1. Happy generate_summary
    next_id = ctrl._req_counter + 1
    sq.put(("summary_done", next_id, "Concise summary result"))
    assert ctrl.generate_summary("OTHER: hi", "") == "Concise summary result"

    # 2. _rpc_lock busy -> returns None immediately
    ctrl._rpc_lock.acquire()
    try:
        assert ctrl.generate_summary("OTHER: hi", "") is None
        assert ctrl.count_tokens("hello") >= 1
    finally:
        ctrl._rpc_lock.release()

    # 3. _poll_summary_result dead proc + cancel_stall + timeout hard-kill
    ctrl._proc = _FakeProc(False)
    assert ctrl._poll_summary_result(ctrl._proc, rq, sq, 99, None) is None
    ctrl._proc = _FakeProc(True)
    ctrl._loaded = True
    c_ev = threading.Event()
    c_ev.set()
    # Empty res_q -> cancel grace expires -> triggers _hard_kill_and_restart("summary_cancelled")
    assert ctrl._poll_summary_result(ctrl._proc, rq, sq, 100, c_ev) is None

    # 4. _ping_once_under_rpc_lock timeout / dead / error
    ctrl._proc = _FakeProc(True)
    ctrl._req_queue = rq
    ctrl._res_queue = sq
    ctrl._loaded = True
    ctrl._restarting = False
    ctrl._unloading = False
    assert ctrl._ping_once_under_rpc_lock() == (False, False)

    class _BrokenQ:
        def put_nowait(self, _x: Any) -> None:
            raise OSError("broken pipe")

        def close(self) -> None:
            pass

        def join_thread(self) -> None:
            pass

    if ctrl._cooldown_thread is not None:
        ctrl._cooldown_thread.join(timeout=0.5)
    ctrl._proc = _FakeProc(True)
    ctrl._req_queue = _BrokenQ()
    ctrl._res_queue = sq
    ctrl._loaded = True
    ctrl._restarting = False
    ctrl._unloading = False
    assert ctrl._ping_once_under_rpc_lock() == (False, False)

    # 5. _circuit_cooldown_wait_and_recover runs cleanly
    ctrl._restarting = False
    ctrl._unloading = False
    ctrl._hb_stop.clear()
    ctrl._circuit_cooldown_wait_and_recover(0.01)

    # 6. _spawn_and_wait_ready when worker returns ("ready", False, "bad")
    class _SpawnCtx:
        def Queue(self, maxsize: int = 0) -> Any:
            del maxsize
            return queue.Queue()

        def Process(self, target: Any, args: tuple[Any, ...], **_kwargs: Any) -> Any:
            del target
            _cfg_d, _app, _lb, _rq, out_q, _fac = args

            class _P:
                pid = 33333
                _popen = None

                def start(self) -> None:
                    out_q.put(("ready", False, "bad weights"))

                def is_alive(self) -> bool:
                    return False

                def join(self, timeout: float = 0.0) -> None:
                    del timeout

            return _P()

    ctrl2 = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.0,
        worker_factory_path="tests.test_worker_hardening:build_cooperative_worker_engine",
    )
    ctrl2._ctx = _SpawnCtx()
    assert ctrl2._spawn_and_wait_ready(reset_restart_budget=True) is False
    assert ctrl2.load_error == "bad weights"

    # 7. _spawn_and_wait_ready when worker dies cleanly before ready
    class _DeadSpawnCtx(_SpawnCtx):
        def Process(self, target: Any, args: tuple[Any, ...], **_kwargs: Any) -> Any:
            del target, args

            class _DeadP:
                pid = 44444
                _popen = None

                def start(self) -> None:
                    pass

                def is_alive(self) -> bool:
                    return False

                def join(self, timeout: float = 0.0) -> None:
                    del timeout

            return _DeadP()

    ctrl2._ctx = _DeadSpawnCtx()
    assert ctrl2._spawn_and_wait_ready(reset_restart_budget=True) is False
    assert "exited during model load" in (ctrl2.load_error or "")
    ctrl2.unload()
    ctrl.unload()


def test_r3_llm_worker_in_process_branches_and_recovery_tracker(tmp_path: Path) -> None:
    """R3: Exercise _execute_worker_command, _worker_main, heartbeats, count_tokens, and recovery tracker."""
    import queue

    from occi.intelligence.llm_worker import (
        WorkerCommand,
        WorkerRecoveryTracker,
        _build_worker_engine,
        _execute_worker_command,
        _worker_main,
    )

    assert WorkerCommand(kind="ping", req_id=7, payload=("a",)).to_tuple() == (
        "ping",
        7,
        "a",
    )

    # 1. WorkerRecoveryTracker backoff + cooldown + prune
    tr = WorkerRecoveryTracker(
        backoff_base_s=0.5,
        backoff_max_s=2.0,
        circuit_window_s=10.0,
        max_crashes_in_window=3,
        circuit_cooldown_s=5.0,
    )
    assert tr.try_close_circuit(now=1.0) is False
    ok1, d1 = tr.record_crash("exit", now=10.0)
    assert (ok1, d1) == (True, 0.5)
    ok2, d2 = tr.record_crash("exit", now=11.0)
    assert (ok2, d2) == (True, 1.0)
    ok3, _ = tr.record_crash("exit", now=12.0)
    assert ok3 is False
    assert tr.is_circuit_open(now=13.0) is True
    assert tr.try_close_circuit(now=13.0) is False
    assert tr.try_close_circuit(now=18.0) is True
    snap = tr.snapshot(now=100.0)
    assert snap["recent_crashes_in_window"] == 0

    # 2. _build_worker_engine & _execute_worker_command branches
    cfg = LlmConfig(
        active_profile="low_memory",
        timeout_seconds=1.0,
        profiles={"low_memory": LlmProfileConfig(model_path="missing.gguf")},
    )
    default_eng = _build_worker_engine(cfg.model_dump(mode="json"), str(tmp_path), None)
    assert default_eng.is_loaded is False

    class _FakeEng:
        load_error: str | None = None

        def __init__(self, fail_mode: str = "none") -> None:
            self.fail_mode = fail_mode

        def resolve_model_path(self) -> Path:
            return Path("fake.gguf")

        def load(self) -> bool:
            if self.fail_mode == "load_exc":
                raise RuntimeError("boom load")
            return self.fail_mode != "load_false"

        def unload(self) -> None:
            pass

        def count_tokens(self, txt: str) -> int:
            return len(txt)

        def generate_json_stream(
            self,
            *,
            messages: Any,
            json_schema: Any,
            on_token: Any,
            on_first_token: Any,
            cancel_event: Any,
        ) -> str:
            del messages, json_schema
            if self.fail_mode == "interrupted":
                raise InterruptedError("cancelled")
            if self.fail_mode == "timeout":
                raise TimeoutError("timed out")
            if self.fail_mode == "runtime":
                raise RuntimeError("bad")
            on_first_token()
            on_token("{}")
            return "{}"

        def generate_summary(
            self, *, turns_text: str, previous_summary: str, cancel_event: Any
        ) -> str | None:
            del turns_text, previous_summary, cancel_event
            if self.fail_mode == "interrupted":
                raise InterruptedError("cancelled")
            if self.fail_mode == "timeout":
                raise TimeoutError("timed out")
            if self.fail_mode == "runtime":
                raise RuntimeError("bad")
            return "sum"

    res_q: queue.Queue[Any] = queue.Queue()
    lock = threading.Lock()
    _execute_worker_command(
        ("count_tokens", 1, "abcd"), _FakeEng(), res_q, lock, lambda _v: None
    )
    assert res_q.get_nowait() == ("tokens", 1, 4)
    _execute_worker_command(
        ("generate", 2, [], {}), _FakeEng(), res_q, lock, lambda _v: None
    )
    assert res_q.get_nowait() == ("first", 2)
    assert res_q.get_nowait() == ("token", 2, "{}")
    assert res_q.get_nowait() == ("done", 2, "{}")
    _execute_worker_command(
        ("summary", 3, "t", ""), _FakeEng(), res_q, lock, lambda _v: None
    )
    assert res_q.get_nowait() == ("summary_done", 3, "sum")
    for mode, expected_err in (
        ("interrupted", "InterruptedError"),
        ("timeout", "TimeoutError"),
        ("runtime", "RuntimeError"),
    ):
        _execute_worker_command(
            ("generate", 4, [], {}), _FakeEng(mode), res_q, lock, lambda _v: None
        )
        msg = res_q.get_nowait()
        assert msg[0] == "err" and msg[2] == expected_err
        _execute_worker_command(
            ("summary", 5, "t", ""), _FakeEng(mode), res_q, lock, lambda _v: None
        )
        assert res_q.get_nowait() == ("summary_done", 5, None)

    # 3. _worker_main loop in-process with Queue (ready, ping, cancel queued/active, shutdown)
    in_q: queue.Queue[Any] = queue.Queue()
    out_q: queue.Queue[Any] = queue.Queue()
    in_q.put(None)
    in_q.put(("ping", 10))
    in_q.put(("count_tokens", 11, "hello"))
    in_q.put(("cancel", 12))
    in_q.put(("generate", 12, [], {}))
    in_q.put(("cancel", 13))
    in_q.put(("summary", 13, "t", ""))

    def _delayed_shutdown() -> None:
        time.sleep(0.15)
        in_q.put(("shutdown", 0))

    threading.Thread(target=_delayed_shutdown, daemon=True).start()
    _worker_main(
        cfg.model_dump(mode="json"),
        str(tmp_path),
        True,
        in_q,
        out_q,
        custom_factory_path="tests.test_worker_hardening:build_cooperative_worker_engine",
    )
    msgs = []
    while not out_q.empty():
        msgs.append(out_q.get_nowait())
    assert any(m[0] == "ready" and m[1] is True for m in msgs)
    assert ("pong", 10) in msgs
    assert ("tokens", 11, 1) in msgs

    # 4. Controller helper branches: count_tokens, _handle_stream_message, poll_health, ping, missed_hb
    ctrl = LlmWorkerController(
        cfg,
        app_dir=tmp_path,
        heartbeat_interval_s=0.1,
        missed_heartbeat_limit=1,
        backoff_base_s=0.05,
        max_crashes_in_window=1,
        circuit_cooldown_s=0.05,
    )
    assert ctrl.count_tokens("") == 0
    assert ctrl.count_tokens("hello world") >= 1
    assert ctrl.poll_health() is False

    # _handle_stream_message covers first, token, done, and errors
    got_first: list[bool] = []
    got_tok: list[str] = []
    assert ctrl._handle_stream_message(
        ("first", 9), 9, got_tok.append, lambda: got_first.append(True)
    ) == (False, "")
    assert got_first == [True]
    assert ctrl._handle_stream_message(("token", 9, "hi"), 9, got_tok.append, None) == (
        False,
        "",
    )
    assert got_tok == ["hi"]
    assert ctrl._handle_stream_message(("done", 9, "ok"), 9, None, None) == (True, "ok")
    assert ctrl._handle_stream_message(("done", 8, "stale"), 9, None, None) == (
        False,
        "",
    )
    with pytest.raises(InterruptedError):
        ctrl._handle_stream_message(("err", 9, "InterruptedError", "c"), 9, None, None)
    with pytest.raises(TimeoutError):
        ctrl._handle_stream_message(("err", 9, "TimeoutError", "t"), 9, None, None)
    with pytest.raises(RuntimeError):
        ctrl._handle_stream_message(("err", 9, "RuntimeError", "r"), 9, None, None)

    # _ping_once_under_rpc_lock + _record_missed_heartbeat + circuit cooldown recover
    class _AliveProc:
        pid = 12345

        def is_alive(self) -> bool:
            return True

    fake_rq: queue.Queue[Any] = queue.Queue()
    fake_sq: queue.Queue[Any] = queue.Queue()
    ctrl._proc = _AliveProc()
    ctrl._loaded = True
    ctrl._req_queue = fake_rq
    ctrl._res_queue = fake_sq
    fake_rq.put(("tokens", 0, 1))
    assert ctrl.count_tokens("test") >= 1
    # Push pong response for next ping_id
    next_ping = ctrl._req_counter + 1
    fake_sq.put(("pong", next_ping))
    assert ctrl._ping_once_under_rpc_lock() == (True, False)
    ctrl._loaded = True
    ctrl._record_missed_heartbeat()
    ctrl._unloading = True
    ctrl.unload()
