"""Tests for P3.1 hard-kill worker deadlines, cancel termination, heartbeat, and restarts."""

from __future__ import annotations

import threading
import time
from pathlib import Path

import pytest

from occi.config import LlmConfig, LlmProfileConfig
from occi.intelligence.llm_worker import (
    WORKER_CIRCUIT_OPEN_STATUS,
    WORKER_RESTARTING_STATUS,
    LlmWorkerController,
    WorkerRecoveryTracker,
)


def _fake_worker_cfg(timeout_seconds: float = 0.4) -> LlmConfig:
    return LlmConfig(
        active_profile="normal",
        timeout_seconds=timeout_seconds,
        profiles={
            "normal": LlmProfileConfig(
                model_path="fake-worker-model.gguf",
                n_ctx=1024,
                n_threads=1,
                n_batch=64,
                max_tokens=80,
                prompt_suffix="",
            )
        },
    )


def test_parent_hard_kills_hanging_worker_at_deadline_and_recovers() -> None:
    """Fake worker hanging forever is hard-killed at deadline; background restart serves next call."""
    statuses: list[str] = []
    restarts: list[tuple[bool, str]] = []
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=0.35),
        app_dir=Path(".").resolve(),
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        on_worker_status=statuses.append,
        on_worker_restarted=lambda ok, detail: restarts.append((ok, detail)),
        heartbeat_interval_s=0.0,
    )
    try:
        assert ctrl.load() is True
        pid1 = ctrl.worker_pid
        assert pid1 is not None

        t0 = time.monotonic()
        with pytest.raises(TimeoutError):
            ctrl.generate_json_stream(
                messages=[{"role": "user", "content": "HANG_FOREVER"}],
                json_schema={},
            )
        elapsed = time.monotonic() - t0
        assert elapsed < 1.5
        assert ctrl.restart_count >= 1
        assert WORKER_RESTARTING_STATUS in statuses

        # Wait briefly (or rely on next-call auto-wait) then verify next request succeeds cleanly.
        raw = ctrl.generate_json_stream(
            messages=[{"role": "user", "content": "What is the annual fee?"}],
            json_schema={},
        )
        assert "fee waiver" in raw
        assert ctrl.worker_pid is not None and ctrl.worker_pid != pid1
    finally:
        ctrl.unload()


def test_cancel_during_prefill_stall_hard_kills_and_recovers() -> None:
    """Setting cancel_event while child stalls in prefill force-kills worker and recovers."""
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=5.0),
        app_dir=Path(".").resolve(),
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        heartbeat_interval_s=0.0,
    )
    try:
        assert ctrl.load() is True
        cancel_ev = threading.Event()
        timer = threading.Timer(0.15, cancel_ev.set)
        timer.start()
        t0 = time.monotonic()
        with pytest.raises(InterruptedError):
            ctrl.generate_json_stream(
                messages=[{"role": "user", "content": "HANG_FOREVER"}],
                json_schema={},
                cancel_event=cancel_ev,
            )
        elapsed = time.monotonic() - t0
        assert elapsed < 1.2
        assert ctrl.restart_count >= 1

        raw = ctrl.generate_json_stream(
            messages=[{"role": "user", "content": "Next normal request"}],
            json_schema={},
        )
        assert "fee waiver" in raw
    finally:
        ctrl.unload()


def test_heartbeat_detects_dead_worker_and_summary_respects_low_memory() -> None:
    """2s heartbeat restarts a died worker automatically; low_memory disables summaries."""
    statuses: list[str] = []
    restarted = threading.Event()
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=1.0),
        app_dir=Path(".").resolve(),
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        on_worker_status=statuses.append,
        on_worker_restarted=lambda ok, _d: restarted.set() if ok else None,
        heartbeat_interval_s=0.2,
        low_memory_mode=True,
    )
    try:
        assert ctrl.load() is True
        assert ctrl.generate_summary("turn", "") is None  # skipped in low_memory_mode

        first_pid = ctrl.worker_pid
        assert first_pid is not None
        assert ctrl._proc is not None
        ctrl._proc.terminate()
        ctrl._proc.join(timeout=1.0)

        assert restarted.wait(timeout=5.0) is True
        assert ctrl.worker_pid is not None and ctrl.worker_pid != first_pid
        assert WORKER_RESTARTING_STATUS in statuses
    finally:
        ctrl.unload()


def test_n6_worker_ignores_cancel_killed_after_grace_and_3_crashes_recover() -> None:
    """N6: 1.5s grace before hard kill on ignored cancel; 3 sequential crashes all recover."""
    tracker = WorkerRecoveryTracker(
        backoff_base_s=1.0,
        backoff_max_s=60.0,
        circuit_window_s=600.0,
        max_crashes_in_window=5,
        circuit_cooldown_s=300.0,
    )
    ok1, d1 = tracker.record_crash("process_exit", now=10.0)
    ok2, d2 = tracker.record_crash("process_exit", now=12.0)
    ok3, d3 = tracker.record_crash("process_exit", now=14.0)
    ok4, d4 = tracker.record_crash("process_exit", now=16.0)
    ok5, d5 = tracker.record_crash("process_exit", now=18.0)
    assert (ok1, d1) == (True, 1.0)
    assert (ok2, d2) == (True, 2.0)
    assert (ok3, d3) == (True, 4.0)
    assert (ok4, d4) == (True, 8.0)
    assert (ok5, d5) == (False, 0.0)
    assert tracker.is_circuit_open(now=20.0) is True
    assert tracker.try_close_circuit(now=319.0) is True

    # Real spawned worker: 1.5s cancel grace before hard kill on ignored cancel.
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=0.2),
        app_dir=Path(".").resolve(),
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        heartbeat_interval_s=0.0,
        cancel_grace_s=1.5,
        backoff_base_s=0.02,
        backoff_max_s=0.1,
    )
    try:
        assert ctrl.load() is True
        t0 = time.monotonic()
        with pytest.raises(TimeoutError):
            ctrl.generate_json_stream(
                messages=[{"role": "user", "content": "HANG_FOREVER"}],
                json_schema={},
            )
        elapsed = time.monotonic() - t0
        assert elapsed >= 1.5
        assert elapsed < 3.5

        # Crash 3 times consecutively -> recovers cleanly each time.
        for _ in range(3):
            with pytest.raises(RuntimeError):
                ctrl.generate_json_stream(
                    messages=[{"role": "user", "content": "KILL_ME_MID_GEN"}],
                    json_schema={},
                )
            recovered = ctrl.generate_json_stream(
                messages=[{"role": "user", "content": "normal fee question"}],
                json_schema={},
            )
            assert "fee waiver" in recovered
        stats = ctrl.session_stats()
        assert stats["restart_count"] >= 4
        assert stats["circuit_open"] is False
    finally:
        ctrl.unload()


def test_n6_circuit_breaker_opens_after_5_crashes_and_auto_recovers() -> None:
    """N6: 6 crashes in window open circuit at crash #5 and auto-recover after cooldown."""
    statuses: list[str] = []
    recovered_evt = threading.Event()
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=1.0),
        app_dir=Path(".").resolve(),
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        on_worker_status=statuses.append,
        on_worker_restarted=lambda ok, _d: (
            recovered_evt.set()
            if ok and WORKER_CIRCUIT_OPEN_STATUS in statuses
            else None
        ),
        heartbeat_interval_s=0.0,
        backoff_base_s=0.01,
        backoff_max_s=0.05,
        circuit_window_s=60.0,
        max_crashes_in_window=5,
        circuit_cooldown_s=0.4,
    )
    try:
        assert ctrl.load() is True
        for i in range(6):
            if ctrl.is_loaded and ctrl._proc is not None:
                ctrl._proc.terminate()
                ctrl._proc.join(timeout=1.0)
                ctrl.poll_health()
            else:
                ctrl._handle_worker_crash(reason=f"crash_{i}", force_kill=False)
            deadline = time.monotonic() + 3.0
            while ctrl._restarting and time.monotonic() < deadline:
                time.sleep(0.02)

        assert WORKER_CIRCUIT_OPEN_STATUS in statuses
        assert ctrl.session_stats()["circuit_open_count"] >= 1

        # Wait for circuit cooldown auto-recovery and verify worker serves requests again.
        assert recovered_evt.wait(timeout=5.0) is True
        raw = ctrl.generate_json_stream(
            messages=[{"role": "user", "content": "fee question"}],
            json_schema={},
        )
        assert "fee waiver" in raw
    finally:
        ctrl.unload()


def test_n6_missed_heartbeats_limit_and_n10_parent_no_llama_cpp(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """N6: 3 missed heartbeats count as crash; N10: parent LlmWorkerController avoids llama_cpp."""
    import sys

    monkeypatch.delitem(sys.modules, "llama_cpp", raising=False)
    ctrl = LlmWorkerController(
        _fake_worker_cfg(timeout_seconds=1.0),
        app_dir=tmp_path,
        worker_factory_path="tests.fixtures.fake_llm_worker:make_fake_worker_backend",
        heartbeat_interval_s=0.0,
        missed_heartbeat_limit=3,
        backoff_base_s=0.01,
    )
    # Force _ping_once_under_rpc_lock failure 3 times -> triggers missed_heartbeat on #3.
    crashes: list[str] = []
    monkeypatch.setattr(
        ctrl,
        "_handle_worker_crash",
        lambda reason="process_exit", force_kill=False: crashes.append(reason),
    )
    ctrl._loaded = True
    ctrl._record_missed_heartbeat()
    ctrl._record_missed_heartbeat()
    assert crashes == []
    ctrl._record_missed_heartbeat()
    assert crashes == ["missed_heartbeat"]

    # Confirm parent controller module does not import llama_cpp itself.
    assert "llama_cpp" not in sys.modules

    # Also verify LocalLlmEngine configures use_mmap=True and use_mlock=False (N10).
    src = Path("occi/intelligence/llm_engine.py").read_text(encoding="utf-8")
    assert "use_mmap=True" in src
    assert "use_mlock=False" in src
