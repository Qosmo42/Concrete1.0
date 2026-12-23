"""Dedicated ``spawn`` worker process controller for local ``llama.cpp`` inference.

Runs ``LocalLlmEngine`` inside an isolated child process with below-normal
Windows priority, bounded message queues, a 2-second idle heartbeat monitor,
and parent-owned hard termination on deadlines or prefill stalls so the UI,
live transcription, and instant cards never freeze or crash.
"""

from __future__ import annotations

import contextlib
import logging
import multiprocessing
import queue
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import psutil

from occi.config import LlmConfig, LlmProfileConfig, resolve_app_path
from occi.system.offline_guard import install_offline_guard

_LOGGER = logging.getLogger("occi.intelligence.llm_worker")

WORKER_RESTARTING_STATUS = "AI restarting, cards still work (AI stopped, cards only)"
WORKER_STOPPED_STATUS = "AI stopped, cards only"
WORKER_CIRCUIT_OPEN_STATUS = (
    "AI paused after repeated crashes (cards only); retrying later"
)

WorkerCommandKind = Literal[
    "generate", "count_tokens", "summary", "ping", "cancel", "shutdown"
]


@dataclass(frozen=True)
class WorkerCommand:
    """Typed control/inference message sent from parent to child worker."""

    kind: WorkerCommandKind
    req_id: int
    payload: tuple[Any, ...] = ()

    def to_tuple(self) -> tuple[Any, ...]:
        return (self.kind, self.req_id, *self.payload)


def _build_worker_engine(
    llm_config_data: dict[str, Any],
    app_dir_str: str,
    custom_factory_path: str | None,
) -> Any:
    from occi.intelligence.llm_engine import LocalLlmEngine

    cfg = LlmConfig.model_validate(llm_config_data)
    if not custom_factory_path:
        return LocalLlmEngine(cfg, app_dir=Path(app_dir_str))
    import importlib

    mod_name, attr_name = custom_factory_path.rsplit(":", 1)
    factory = getattr(importlib.import_module(mod_name), attr_name)
    return factory(cfg, Path(app_dir_str))


def _execute_worker_command(
    msg: tuple[Any, ...],
    engine: Any,
    res_queue: Any,
    active_lock: threading.Lock,
    set_active_cancel: Callable[[tuple[int, threading.Event] | None], None],
) -> None:
    kind = msg[0]
    req_id = int(msg[1])
    if kind == "count_tokens":
        res_queue.put(("tokens", req_id, int(engine.count_tokens(str(msg[2])))))
        return

    cancel_ev = threading.Event()
    with active_lock:
        set_active_cancel((req_id, cancel_ev))
    try:
        if kind == "generate":
            raw_out = engine.generate_json_stream(
                messages=msg[2],
                json_schema=msg[3],
                on_token=lambda tok, rid=req_id: res_queue.put(("token", rid, tok)),
                on_first_token=lambda rid=req_id: res_queue.put(("first", rid)),
                cancel_event=cancel_ev,
            )
            res_queue.put(("done", req_id, raw_out))
        elif kind == "summary":
            summary = engine.generate_summary(
                turns_text=str(msg[2]),
                previous_summary=str(msg[3]),
                cancel_event=cancel_ev,
            )
            res_queue.put(("summary_done", req_id, summary))
    except InterruptedError as exc:
        if kind == "summary":
            res_queue.put(("summary_done", req_id, None))
        else:
            res_queue.put(("err", req_id, "InterruptedError", str(exc)))
    except TimeoutError as exc:
        if kind == "summary":
            res_queue.put(("summary_done", req_id, None))
        else:
            res_queue.put(("err", req_id, "TimeoutError", str(exc)))
    except Exception as exc:
        if kind == "summary":
            res_queue.put(("summary_done", req_id, None))
        else:
            res_queue.put(("err", req_id, "RuntimeError", str(exc)))
    finally:
        with active_lock:
            set_active_cancel(None)


def _worker_main(
    llm_config_data: dict[str, Any],
    app_dir_str: str,
    allow_loopback: bool,
    req_queue: Any,
    res_queue: Any,
    custom_factory_path: str | None = None,
) -> None:
    """Entry point executed inside the spawned child worker process."""
    import sys

    if app_dir_str not in sys.path:
        sys.path.insert(0, app_dir_str)
    install_offline_guard(allow_loopback=allow_loopback)

    try:
        proc = psutil.Process()
        if hasattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS"):
            proc.nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
    except Exception:
        _LOGGER.debug("Unable to lower worker process priority", exc_info=True)

    engine = _build_worker_engine(llm_config_data, app_dir_str, custom_factory_path)
    ok = False
    model_name = engine.resolve_model_path().name
    try:
        ok = bool(engine.load())
    except Exception as exc:
        engine._load_error = str(exc)  # noqa: SLF001

    res_queue.put(("ready", ok, engine.load_error, model_name))

    cmd_lock = threading.Lock()
    cmd_cond = threading.Condition(cmd_lock)
    pending_cmds: deque[tuple[Any, ...]] = deque()
    cancelled_queued_ids: set[int] = set()
    active_lock = threading.Lock()
    active_cancel: tuple[int, threading.Event] | None = None
    shutting_down = False

    def _set_active_cancel(val: tuple[int, threading.Event] | None) -> None:
        nonlocal active_cancel
        active_cancel = val

    def _reader() -> None:
        nonlocal shutting_down
        while True:
            try:
                msg = req_queue.get()
            except (EOFError, OSError, BrokenPipeError):
                with cmd_cond:
                    shutting_down = True
                    cmd_cond.notify_all()
                break
            if not msg:
                continue
            kind = msg[0]
            if kind == "ping":
                res_queue.put(("pong", int(msg[1])))
                continue
            if kind == "cancel":
                target_id = int(msg[1])
                matched_active = False
                with active_lock:
                    if active_cancel is not None and active_cancel[0] == target_id:
                        active_cancel[1].set()
                        matched_active = True
                if not matched_active:
                    with cmd_cond:
                        cancelled_queued_ids.add(target_id)
                continue
            if kind == "shutdown":
                with active_lock:
                    if active_cancel is not None:
                        active_cancel[1].set()
                with cmd_cond:
                    shutting_down = True
                    pending_cmds.clear()
                    cmd_cond.notify_all()
                break
            with cmd_cond:
                pending_cmds.append(msg)
                cmd_cond.notify_all()

    threading.Thread(target=_reader, name="occi-llm-worker-reader", daemon=True).start()

    try:
        while True:
            with cmd_cond:
                while not pending_cmds and not shutting_down:
                    cmd_cond.wait(timeout=0.2)
                if shutting_down:
                    break
                msg = pending_cmds.popleft()
                req_id_queued = int(msg[1]) if len(msg) >= 2 else -1
                if req_id_queued in cancelled_queued_ids:
                    cancelled_queued_ids.discard(req_id_queued)
                    msg_kind = str(msg[0])
                    if msg_kind == "summary":
                        res_queue.put(("summary_done", req_id_queued, None))
                    elif msg_kind == "generate":
                        res_queue.put(
                            ("err", req_id_queued, "InterruptedError", "cancelled")
                        )
                    continue
            _execute_worker_command(
                msg, engine, res_queue, active_lock, _set_active_cancel
            )
    finally:
        with contextlib.suppress(Exception):
            engine.unload()


class WorkerRecoveryTracker:
    """Tracks worker crashes, exponential backoff, and 10-minute circuit breaking."""

    def __init__(
        self,
        *,
        backoff_base_s: float = 1.0,
        backoff_max_s: float = 60.0,
        circuit_window_s: float = 600.0,
        max_crashes_in_window: int = 5,
        circuit_cooldown_s: float = 300.0,
    ) -> None:
        self.backoff_base_s = max(0.0, float(backoff_base_s))
        self.backoff_max_s = max(self.backoff_base_s, float(backoff_max_s))
        self.circuit_window_s = max(0.01, float(circuit_window_s))
        self.max_crashes_in_window = max(1, int(max_crashes_in_window))
        self.circuit_cooldown_s = max(0.01, float(circuit_cooldown_s))
        self.crash_timestamps: deque[float] = deque()
        self.restart_count = 0
        self.restart_reasons: dict[str, int] = {}
        self.circuit_open_until: float | None = None
        self.circuit_open_count = 0

    def _prune(self, now: float) -> None:
        cutoff = now - self.circuit_window_s
        while self.crash_timestamps and self.crash_timestamps[0] < cutoff:
            self.crash_timestamps.popleft()

    def is_circuit_open(self, now: float | None = None) -> bool:
        """Return True while the crash circuit breaker is open."""
        if self.circuit_open_until is None:
            return False
        ts = time.monotonic() if now is None else now
        return ts < self.circuit_open_until

    def try_close_circuit(self, now: float | None = None) -> bool:
        """Close the circuit and reset the window once cooldown has elapsed."""
        if self.circuit_open_until is None:
            return False
        ts = time.monotonic() if now is None else now
        if ts < self.circuit_open_until:
            return False
        self.circuit_open_until = None
        self.crash_timestamps.clear()
        return True

    def record_crash(self, reason: str, now: float | None = None) -> tuple[bool, float]:
        """Record a crash and return ``(should_restart, backoff_delay_s)``."""
        ts = time.monotonic() if now is None else now
        self._prune(ts)
        self.crash_timestamps.append(ts)
        self.restart_reasons[reason] = self.restart_reasons.get(reason, 0) + 1
        if len(self.crash_timestamps) >= self.max_crashes_in_window:
            self.circuit_open_until = ts + self.circuit_cooldown_s
            self.circuit_open_count += 1
            return False, 0.0
        exponent = max(0, len(self.crash_timestamps) - 1)
        delay = min(self.backoff_max_s, self.backoff_base_s * (2**exponent))
        self.restart_count += 1
        return True, float(delay)

    def snapshot(self, now: float | None = None) -> dict[str, Any]:
        """Return copy-safe crash, restart, and circuit-breaker counters."""
        ts = time.monotonic() if now is None else now
        self._prune(ts)
        return {
            "restart_count": self.restart_count,
            "restart_reasons": dict(self.restart_reasons),
            "circuit_open": self.is_circuit_open(ts),
            "circuit_open_count": self.circuit_open_count,
            "recent_crashes_in_window": len(self.crash_timestamps),
        }


class LlmWorkerController:
    """Thread-safe controller managing one ``spawn`` LLM worker process."""

    def __init__(
        self,
        llm_config: LlmConfig,
        app_dir: Path,
        allow_loopback: bool = False,
        on_worker_status: Callable[[str], None] | None = None,
        on_worker_restarted: Callable[[bool, str], None] | None = None,
        worker_factory_path: str | None = None,
        heartbeat_interval_s: float = 2.0,
        low_memory_mode: bool = False,
        cancel_grace_s: float | None = None,
        backoff_base_s: float = 1.0,
        backoff_max_s: float = 60.0,
        circuit_window_s: float = 600.0,
        max_crashes_in_window: int = 5,
        circuit_cooldown_s: float = 300.0,
        missed_heartbeat_limit: int = 3,
    ) -> None:
        self._config = llm_config
        self._app_dir = app_dir
        self._allow_loopback = allow_loopback
        self._on_worker_status = on_worker_status
        self._on_worker_restarted = on_worker_restarted
        self._worker_factory_path = worker_factory_path
        self._heartbeat_interval_s = max(0.0, float(heartbeat_interval_s))
        self._low_memory_mode = bool(
            low_memory_mode or llm_config.active_profile == "low_memory"
        )
        self._cancel_grace_s = (
            max(0.05, float(cancel_grace_s))
            if cancel_grace_s is not None
            else min(1.5, max(0.25, float(llm_config.timeout_seconds)))
        )
        self._cooperative_cancel_grace_s = min(0.75, self._cancel_grace_s)
        self._missed_heartbeat_limit = max(1, int(missed_heartbeat_limit))
        self._recovery = WorkerRecoveryTracker(
            backoff_base_s=backoff_base_s,
            backoff_max_s=backoff_max_s,
            circuit_window_s=circuit_window_s,
            max_crashes_in_window=max_crashes_in_window,
            circuit_cooldown_s=circuit_cooldown_s,
        )

        self._ctx = multiprocessing.get_context("spawn")
        self._lifecycle_lock = threading.Lock()
        self._ready_cond = threading.Condition(self._lifecycle_lock)
        self._rpc_lock = threading.Lock()
        self._proc: Any = None
        self._req_queue: Any = None
        self._res_queue: Any = None
        self._req_counter = 0

        self._loaded = False
        self._load_error: str | None = None
        self._unloading = False
        self._restarting = False
        self._missed_heartbeats = 0
        self._cooldown_thread: threading.Thread | None = None

        self._hb_stop = threading.Event()
        self._hb_thread: threading.Thread | None = None

    @property
    def is_loaded(self) -> bool:
        """Return True if the worker process is alive with a loaded GGUF model."""
        with self._lifecycle_lock:
            if not self._loaded or self._proc is None:
                return False
            return bool(self._proc.is_alive())

    @property
    def load_error(self) -> str | None:
        """Return the last load or crash error reason, or None if healthy."""
        return self._load_error

    @property
    def restart_count(self) -> int:
        """Return total background restarts performed by this controller."""
        with self._lifecycle_lock:
            return self._recovery.restart_count

    def session_stats(self) -> dict[str, Any]:
        """Return worker restart, crash-reason, and circuit-breaker telemetry."""
        with self._lifecycle_lock:
            stats = self._recovery.snapshot()
            stats["missed_heartbeats"] = self._missed_heartbeats
            stats["restarting"] = self._restarting
            return stats

    @property
    def active_profile(self) -> LlmProfileConfig:
        """Return the currently configured LLM profile settings."""
        return self._config.get_active_profile()

    @property
    def worker_pid(self) -> int | None:
        """Return the child worker PID when alive (useful for tests & monitoring)."""
        with self._lifecycle_lock:
            if self._proc is not None and self._proc.is_alive():
                return int(self._proc.pid)
            return None

    def resolve_model_path(self) -> Path:
        """Return the resolved path to the active GGUF file."""
        raw = self._config.custom_model_path or self.active_profile.model_path
        return resolve_app_path(raw, app_dir=self._app_dir)

    @staticmethod
    def _close_queue_pair(req_q: Any, res_q: Any) -> None:
        for q in (req_q, res_q):
            if q is not None:
                with contextlib.suppress(Exception):
                    q.close()
                    q.join_thread()

    @staticmethod
    def _finalize_detached_proc(
        proc: Any, req_q: Any, res_q: Any, *, force_kill: bool = False
    ) -> None:
        """Stop/join a detached worker process & close its queues outside all locks."""
        if (
            not force_kill
            and req_q is not None
            and proc is not None
            and proc.is_alive()
        ):
            with contextlib.suppress(Exception):
                req_q.put_nowait(("shutdown", 0))
        if proc is not None and getattr(proc, "_popen", None) is not None:
            wait_s = 0.1 if force_kill else 0.8
            if force_kill and proc.is_alive():
                with contextlib.suppress(Exception):
                    proc.terminate()
            with contextlib.suppress(AssertionError, ValueError):
                proc.join(timeout=wait_s)
            if proc.is_alive():
                with contextlib.suppress(Exception):
                    if hasattr(proc, "kill"):
                        proc.kill()
                    else:
                        proc.terminate()
                with contextlib.suppress(AssertionError, ValueError):
                    proc.join(timeout=0.5)
        LlmWorkerController._close_queue_pair(req_q, res_q)

    def _detach_proc_locked(self) -> tuple[Any, Any, Any]:
        """Clear and return active process and queues while holding ``_lifecycle_lock``."""
        proc = self._proc
        req_q = self._req_queue
        res_q = self._res_queue
        self._proc = None
        self._req_queue = None
        self._res_queue = None
        self._loaded = False
        self._ready_cond.notify_all()
        return proc, req_q, res_q

    def _start_heartbeat_locked(self) -> None:
        if self._heartbeat_interval_s <= 0.0:
            return
        if self._hb_thread is not None and self._hb_thread.is_alive():
            return
        self._hb_stop.clear()
        self._hb_thread = threading.Thread(
            target=self._heartbeat_loop,
            name="occi-llm-heartbeat",
            daemon=True,
        )
        self._hb_thread.start()

    def _heartbeat_loop(self) -> None:
        while not self._hb_stop.wait(timeout=self._heartbeat_interval_s):
            if self._unloading:
                break
            if not self._rpc_lock.acquire(blocking=False):
                # Worker is actively executing an RPC (its own deadline enforces health).
                continue
            try:
                alive, exited = self._ping_once_under_rpc_lock()
            finally:
                self._rpc_lock.release()
            if self._unloading or self._restarting:
                continue
            if alive:
                with self._lifecycle_lock:
                    self._missed_heartbeats = 0
            elif exited:
                self._handle_worker_crash(reason="process_exit", force_kill=False)
            else:
                self._record_missed_heartbeat()

    def _record_missed_heartbeat(self) -> None:
        with self._lifecycle_lock:
            if self._unloading or self._restarting or not self._loaded:
                return
            self._missed_heartbeats += 1
            missed = self._missed_heartbeats
        if missed >= self._missed_heartbeat_limit:
            _LOGGER.warning(
                "LLM worker missed %d consecutive heartbeats; treating as hung.",
                missed,
            )
            self._handle_worker_crash(reason="missed_heartbeat", force_kill=True)

    def _ping_once_under_rpc_lock(self) -> tuple[bool, bool]:
        """Send one ping and return ``(alive, process_exited)``."""
        with self._lifecycle_lock:
            proc = self._proc
            req_q = self._req_queue
            res_q = self._res_queue
            if self._unloading or self._restarting or not self._loaded:
                return True, False
            if proc is None or req_q is None or res_q is None or not proc.is_alive():
                return False, True
            self._req_counter += 1
            ping_id = self._req_counter
        try:
            req_q.put_nowait(("ping", ping_id))
        except Exception:
            return False, not proc.is_alive()
        deadline = time.monotonic() + min(1.0, max(0.05, self._heartbeat_interval_s))
        while time.monotonic() < deadline:
            try:
                msg = res_q.get(timeout=0.02)
            except queue.Empty:
                if not proc.is_alive():
                    return False, True
                continue
            if msg and msg[0] == "pong" and int(msg[1]) == ping_id:
                return True, False
        return False, not proc.is_alive()

    def _spawn_and_wait_ready(self, reset_restart_budget: bool) -> bool:
        model_path = self.resolve_model_path()
        if not model_path.is_file() and not self._worker_factory_path:
            with self._lifecycle_lock:
                self._loaded = False
                self._load_error = f"LLM model file not found: {model_path}"
                self._ready_cond.notify_all()
            _LOGGER.warning("%s — running in cards-only mode.", self._load_error)
            return False

        req_q = self._ctx.Queue(maxsize=64)
        res_q = self._ctx.Queue(maxsize=256)
        proc = self._ctx.Process(
            target=_worker_main,
            args=(
                self._config.model_dump(mode="json"),
                str(self._app_dir),
                self._allow_loopback,
                req_q,
                res_q,
                self._worker_factory_path,
            ),
            name="occi-llm-worker",
            daemon=True,
        )

        with self._lifecycle_lock:
            old_proc, old_req, old_res = self._detach_proc_locked()
        self._finalize_detached_proc(old_proc, old_req, old_res)

        with self._lifecycle_lock:
            self._unloading = False
            self._missed_heartbeats = 0
            if reset_restart_budget:
                self._recovery.crash_timestamps.clear()
                self._recovery.circuit_open_until = None
            self._req_queue = req_q
            self._res_queue = res_q
            self._proc = proc
            proc.start()
            self._start_heartbeat_locked()

        deadline = time.monotonic() + 60.0
        while time.monotonic() < deadline:
            if self._unloading:
                with self._lifecycle_lock:
                    d_proc, d_req, d_res = self._detach_proc_locked()
                self._finalize_detached_proc(d_proc, d_req, d_res, force_kill=True)
                return False
            try:
                msg = res_q.get(timeout=0.05)
            except (queue.Empty, OSError, ValueError, EOFError):
                if self._unloading or not proc.is_alive():
                    with self._lifecycle_lock:
                        if self._proc is proc:
                            self._proc = None
                            self._req_queue = None
                            self._res_queue = None
                        self._loaded = False
                        self._load_error = "LLM worker exited during model load."
                        self._ready_cond.notify_all()
                    self._finalize_detached_proc(proc, req_q, res_q)
                    return False
                continue
            if msg and msg[0] == "ready":
                ok = bool(msg[1])
                err = msg[2]
                if not ok:
                    with self._lifecycle_lock:
                        if self._proc is proc:
                            self._detach_proc_locked()
                        self._load_error = (
                            str(err) if err else "Failed to load LLM model in worker."
                        )
                    self._finalize_detached_proc(proc, req_q, res_q)
                    return False
                with self._lifecycle_lock:
                    self._loaded = True
                    self._load_error = None
                    self._ready_cond.notify_all()
                return True

        with self._lifecycle_lock:
            d_proc, d_req, d_res = self._detach_proc_locked()
            self._load_error = "LLM worker timed out while loading model."
        self._finalize_detached_proc(d_proc, d_req, d_res, force_kill=True)
        return False

    def load(self) -> bool:
        """Start the dedicated worker process and load the GGUF model inside it."""
        return self._spawn_and_wait_ready(reset_restart_budget=True)

    def unload(self) -> None:
        """Shut down the worker process, heartbeat thread, and queues cleanly."""
        self._hb_stop.set()
        with self._lifecycle_lock:
            self._unloading = True
            self._restarting = False
            d_proc, d_req, d_res = self._detach_proc_locked()
        self._finalize_detached_proc(d_proc, d_req, d_res)
        if self._hb_thread is not None and self._hb_thread.is_alive():
            with contextlib.suppress(RuntimeError):
                self._hb_thread.join(timeout=1.0)
        self._hb_thread = None

    def _schedule_circuit_recovery_locked(self) -> None:
        if self._cooldown_thread is not None and self._cooldown_thread.is_alive():
            return
        delay = self._recovery.circuit_cooldown_s
        self._cooldown_thread = threading.Thread(
            target=self._circuit_cooldown_wait_and_recover,
            args=(delay,),
            name="occi-llm-circuit-recover",
            daemon=True,
        )
        self._cooldown_thread.start()

    def _circuit_cooldown_wait_and_recover(self, delay_s: float) -> None:
        if self._hb_stop.wait(timeout=delay_s):
            return
        with self._lifecycle_lock:
            if self._unloading:
                return
            self._recovery.try_close_circuit()
            if self._restarting:
                return
            self._restarting = True
        self._restart_worker_in_background(True, 0.0)

    def _trigger_failure_recovery(self, *, reason: str, force_kill: bool) -> None:
        status_cb = self._on_worker_status
        should_spawn = False
        backoff_s = 0.0
        circuit_opened = False
        d_proc: Any = None
        d_req: Any = None
        d_res: Any = None
        with self._lifecycle_lock:
            if self._unloading:
                return
            if force_kill or (self._proc is not None and not self._proc.is_alive()):
                d_proc, d_req, d_res = self._detach_proc_locked()
            else:
                self._loaded = False
                self._ready_cond.notify_all()
            self._missed_heartbeats = 0
            if not self._restarting:
                should_spawn, backoff_s = self._recovery.record_crash(reason)
                if should_spawn:
                    self._restarting = True
                    self._load_error = WORKER_RESTARTING_STATUS
                else:
                    circuit_opened = True
                    self._load_error = WORKER_CIRCUIT_OPEN_STATUS
                    self._schedule_circuit_recovery_locked()
            self._ready_cond.notify_all()
            restarts = self._recovery.restart_count

        if d_proc is not None or d_req is not None or d_res is not None:
            self._finalize_detached_proc(d_proc, d_req, d_res, force_kill=force_kill)

        if circuit_opened:
            _LOGGER.error(
                "LLM worker circuit breaker opened after %d crashes (reason=%s); cooling down %.1fs.",
                self._recovery.max_crashes_in_window,
                reason,
                self._recovery.circuit_cooldown_s,
            )
            if status_cb is not None:
                with contextlib.suppress(Exception):
                    status_cb(WORKER_CIRCUIT_OPEN_STATUS)
            return

        if should_spawn:
            _LOGGER.warning(
                "LLM worker recovery triggered (reason=%s, restart_count=%d, backoff=%.2fs).",
                reason,
                restarts,
                backoff_s,
            )
            if status_cb is not None:
                with contextlib.suppress(Exception):
                    status_cb(WORKER_RESTARTING_STATUS)
            threading.Thread(
                target=self._restart_worker_in_background,
                args=(False, backoff_s),
                name="occi-llm-restart",
                daemon=True,
            ).start()

    def _hard_kill_and_restart(self, reason: str) -> None:
        """Force-kill a hanging/prefill-stalled worker and schedule backoff respawn."""
        self._trigger_failure_recovery(reason=reason, force_kill=True)

    def _handle_worker_crash(
        self, reason: str = "process_exit", force_kill: bool = False
    ) -> None:
        self._trigger_failure_recovery(reason=reason, force_kill=force_kill)

    def _restart_worker_in_background(
        self, reset_restart_budget: bool, backoff_s: float = 0.0
    ) -> None:
        ok = False
        try:
            if backoff_s > 0.0 and self._hb_stop.wait(timeout=backoff_s):
                return
            if self._unloading:
                return
            ok = self._spawn_and_wait_ready(reset_restart_budget=reset_restart_budget)
        finally:
            with self._lifecycle_lock:
                self._restarting = False
                self._ready_cond.notify_all()
        restarted_cb = self._on_worker_restarted
        if restarted_cb is not None:
            detail = self.resolve_model_path().name if ok else WORKER_STOPPED_STATUS
            with contextlib.suppress(Exception):
                restarted_cb(ok, detail)

    def poll_health(self) -> bool:
        """Check whether an expected-loaded worker died while idle."""
        crashed = False
        with self._lifecycle_lock:
            if (
                self._loaded
                and not self._unloading
                and not self._restarting
                and self._proc is not None
                and not self._proc.is_alive()
            ):
                crashed = True
        if crashed:
            self._handle_worker_crash()
            return False
        return self.is_loaded

    def count_tokens(self, text: str) -> int:
        """Count tokens using the worker tokenizer, with conservative offline fallback."""
        if not text:
            return 0
        fallback = max(1, (len(text) + 2) // 3)
        if not self.is_loaded:
            return fallback
        if not self._rpc_lock.acquire(blocking=False):
            return fallback
        try:
            with self._lifecycle_lock:
                proc = self._proc
                req_q = self._req_queue
                res_q = self._res_queue
                if (
                    not self._loaded
                    or proc is None
                    or req_q is None
                    or res_q is None
                    or not proc.is_alive()
                ):
                    return fallback
                self._req_counter += 1
                req_id = self._req_counter
            req_q.put(("count_tokens", req_id, text))
            deadline = time.monotonic() + 0.5
            while time.monotonic() < deadline:
                try:
                    msg = res_q.get(timeout=0.05)
                except queue.Empty:
                    if not proc.is_alive():
                        self._handle_worker_crash()
                        return fallback
                    continue
                if msg and msg[0] == "tokens" and int(msg[1]) == req_id:
                    return int(msg[2])
            return fallback
        except Exception:
            return fallback
        finally:
            self._rpc_lock.release()

    def _wait_if_restarting_locked(
        self, cancel_event: threading.Event | None, timeout_s: float
    ) -> None:
        wait_deadline = time.monotonic() + timeout_s
        while self._restarting and not self._unloading:
            if cancel_event is not None and cancel_event.is_set():
                return
            rem = wait_deadline - time.monotonic()
            if rem <= 0.0:
                return
            self._ready_cond.wait(timeout=min(0.05, rem))

    def _prepare_stream_request(
        self,
        cancel_event: threading.Event | None,
    ) -> tuple[Any, Any, Any, int]:
        if cancel_event is not None and cancel_event.is_set():
            raise InterruptedError("Generation cancelled before start.")
        with self._lifecycle_lock:
            if self._recovery.try_close_circuit() and not self._restarting:
                self._restarting = True
                threading.Thread(
                    target=self._restart_worker_in_background,
                    args=(True, 0.0),
                    name="occi-llm-circuit-recover",
                    daemon=True,
                ).start()
            self._wait_if_restarting_locked(
                cancel_event, min(5.0, max(2.5, self._config.timeout_seconds))
            )
            if cancel_event is not None and cancel_event.is_set():
                raise InterruptedError("Generation cancelled while restarting.")
            proc = self._proc
            req_q = self._req_queue
            res_q = self._res_queue
            if (
                not self._loaded
                or proc is None
                or req_q is None
                or res_q is None
                or not proc.is_alive()
            ):
                if proc is not None and not proc.is_alive():
                    self._handle_worker_crash(reason="process_exit")
                raise RuntimeError("LLM worker is not running (cards-only mode).")
            while True:
                try:
                    res_q.get_nowait()
                except queue.Empty:
                    break
            self._req_counter += 1
            return proc, req_q, res_q, self._req_counter

    @staticmethod
    def _await_cancel_grace(
        res_q: Any,
        req_id: int,
        grace_s: float,
        done_kinds: tuple[str, ...] = ("err", "done"),
    ) -> bool:
        """Wait up to ``grace_s`` for worker cancel acknowledgment."""
        grace_end = time.monotonic() + grace_s
        while time.monotonic() < grace_end:
            try:
                cmsg = res_q.get(timeout=0.01)
                if (
                    cmsg
                    and len(cmsg) >= 2
                    and int(cmsg[1]) == req_id
                    and cmsg[0] in done_kinds
                ):
                    return True
            except queue.Empty:
                continue
        return False

    def _cancel_worker_request(self, req_q: Any, res_q: Any, req_id: int) -> None:
        with contextlib.suppress(Exception):
            req_q.put_nowait(("cancel", req_id))
        if not self._await_cancel_grace(
            res_q, req_id, self._cooperative_cancel_grace_s
        ):
            self._hard_kill_and_restart(reason="cancel_stall")
        raise InterruptedError("Generation cancelled.")

    @staticmethod
    def _handle_stream_message(
        msg: Any,
        req_id: int,
        on_token: Callable[[str], None] | None,
        on_first_token: Callable[[], None] | None,
    ) -> tuple[bool, str]:
        if not msg or len(msg) < 2 or int(msg[1]) != req_id:
            return False, ""
        kind = msg[0]
        if kind == "first" and on_first_token is not None:
            on_first_token()
            return False, ""
        if kind == "token" and on_token is not None:
            on_token(str(msg[2]))
            return False, ""
        if kind == "done":
            return True, str(msg[2])
        if kind == "err":
            err_kind = str(msg[2])
            err_text = str(msg[3])
            if err_kind == "InterruptedError":
                raise InterruptedError(err_text)
            if err_kind == "TimeoutError":
                raise TimeoutError(err_text)
            raise RuntimeError(err_text)
        return False, ""

    def generate_json_stream(
        self,
        messages: list[dict[str, str]],
        json_schema: dict[str, Any],
        on_token: Callable[[str], None] | None = None,
        on_first_token: Callable[[], None] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> str:
        """Run streaming completion in child process; hard-kill if deadline/cancel blocks."""
        with self._rpc_lock:
            proc, req_q, res_q, req_id = self._prepare_stream_request(cancel_event)
            deadline = time.monotonic() + self._config.timeout_seconds
            req_q.put(("generate", req_id, messages, json_schema))
            while True:
                if cancel_event is not None and cancel_event.is_set():
                    self._cancel_worker_request(req_q, res_q, req_id)
                if time.monotonic() >= deadline:
                    with contextlib.suppress(Exception):
                        req_q.put_nowait(("cancel", req_id))
                    if not self._await_cancel_grace(
                        res_q, req_id, self._cancel_grace_s
                    ):
                        self._hard_kill_and_restart(reason="timeout")
                    raise TimeoutError(
                        f"LLM worker exceeded {self._config.timeout_seconds:.1f}s timeout."
                    )
                try:
                    msg = res_q.get(timeout=0.02)
                except queue.Empty:
                    if not proc.is_alive():
                        self._handle_worker_crash()
                        raise RuntimeError(WORKER_STOPPED_STATUS) from None
                    continue
                done, payload = self._handle_stream_message(
                    msg, req_id, on_token, on_first_token
                )
                if done:
                    return payload

    def _cancel_summary_with_grace(
        self, req_q: Any, res_q: Any, req_id: int, reason: str
    ) -> None:
        with contextlib.suppress(Exception):
            req_q.put_nowait(("cancel", req_id))
        if not self._await_cancel_grace(
            res_q,
            req_id,
            self._cancel_grace_s,
            done_kinds=("summary_done", "err", "done"),
        ):
            self._hard_kill_and_restart(reason=reason)

    def _poll_summary_result(
        self,
        proc: Any,
        req_q: Any,
        res_q: Any,
        req_id: int,
        cancel_event: threading.Event | None,
    ) -> str | None:
        deadline = time.monotonic() + self._config.timeout_seconds
        while True:
            if cancel_event is not None and cancel_event.is_set():
                self._cancel_summary_with_grace(
                    req_q, res_q, req_id, "summary_cancelled"
                )
                return None
            if time.monotonic() >= deadline:
                self._cancel_summary_with_grace(req_q, res_q, req_id, "summary_timeout")
                return None
            try:
                msg = res_q.get(timeout=0.05)
            except queue.Empty:
                if not proc.is_alive():
                    self._handle_worker_crash()
                    return None
                continue
            if msg and msg[0] == "summary_done" and int(msg[1]) == req_id:
                return str(msg[2]) if msg[2] is not None else None

    def generate_summary(
        self,
        turns_text: str,
        previous_summary: str,
        cancel_event: threading.Event | None = None,
    ) -> str | None:
        """Request a cancellable low-priority summary when idle; cancel cooperatively first."""
        if self._low_memory_mode or not self.is_loaded:
            return None
        if not self._rpc_lock.acquire(blocking=False):
            return None
        try:
            with self._lifecycle_lock:
                proc = self._proc
                req_q = self._req_queue
                res_q = self._res_queue
                if (
                    not self._loaded
                    or proc is None
                    or req_q is None
                    or res_q is None
                    or not proc.is_alive()
                ):
                    return None
                self._req_counter += 1
                req_id = self._req_counter

            req_q.put(("summary", req_id, turns_text, previous_summary))
            return self._poll_summary_result(proc, req_q, res_q, req_id, cancel_event)
        except Exception:
            return None
        finally:
            self._rpc_lock.release()
