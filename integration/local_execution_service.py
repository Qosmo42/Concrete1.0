"""Phase 3C — Continuous Local Execution Service.

Extends the existing Luna-Sol workflow engine and Phase 3A/3B external-agent
controller into a persistent, governed, event-driven local execution service:

  - Single-instance kernel-enforced execution locking (`fcntl.flock` on 0600 `service.lock`).
  - Persistent worker and project state in SQLite WAL (`service_workers`, `service_events`).
  - Safe restart recovery (`recover_on_restart`, stale worker crash marking, staging salvage,
    zero duplicate execution of COMPLETED tasks).
  - Mandatory idle-without-authorization gate (`IDLE_NO_AUTHORIZATION`): remains strictly
    idle whenever no valid, unexpired, non-exhausted owner authorization exists — ZERO
    automatic grant renewal, ZERO account switching, ZERO unauthorized inference.
  - Event-driven waiting without busy loops using kernel `select.select` over a private
    `0600` Unix domain datagram wakeup socket (`AF_UNIX`/`SOCK_DGRAM`) + internal wakeup
    pipe + exact next-deadline timeout calculation (5-minute human decision alerts and
    documented usage-limit reset windows).
  - Automatic independent-task continuation, existing Phase 3B Codex <-> Claude Code
    handoff, R3 incident handling, explicit pause/resume/stop controls, durable global
    human rejection holds, graceful SIGTERM/SIGINT shutdown with checkpoint preservation,
    redacted JSONL local logs (`service.log`), and hardened user systemd unit rendering.
"""

from __future__ import annotations

from dataclasses import dataclass
import errno
import hashlib
import json
import os
from pathlib import Path
import select
import signal
import socket
import sys
import threading
import time
import uuid
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from integration.desktop_notifications import DesktopNotificationDispatcher
from integration.external_agent_controller import redact_event_object
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    canonical_grant_signing_fields,
    sync_grants_from_active_project_policy,
    verify_external_agent_grant_for_run,
)
from integration.project_store import ProjectNotComplete, ProjectStateStore, utc_now_iso
from integration.project_verifier import ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, redact_incident_text
from integration.work_backlog import WorkBacklog
from backend.platform_support.locks import lock_fd, unlock_fd
from backend.platform_support.processes import pid_alive
from backend.platform_support.local_ipc import WakeupChannel, send_udp_wakeup, unix_sockets_available


class ServiceLockError(RuntimeError):
    """Raised fail-closed when another active service instance already holds the execution lock."""


# ---------------------------------------------------------------------------
# Private Wakeup Socket & Single-Instance Lock Helpers
# ---------------------------------------------------------------------------


def _resolve_wake_socket_path(state_dir: Path) -> Path:
    """The service's private wakeup socket: inside the state folder when the path fits the system's socket-path limit,
    otherwise in a checked owner-only per-user folder (see `private_socket_path`)."""
    from backend.platform_support.local_ipc import private_socket_path

    return private_socket_path(state_dir.expanduser().resolve(), "service.wake.sock")


def notify_local_service_wakeup(state_dir: str | Path, *, reason: str = "operator_event") -> bool:
    """Sends a non-blocking 1-packet AF_UNIX wakeup datagram to a running local service (no-op if not running)."""
    sdir = Path(state_dir).expanduser().resolve()
    pointer = sdir / "service.wake.path"
    if not unix_sockets_available():  # Windows: the pointer names a token-checked loopback UDP port
        try:
            txt = pointer.read_text(encoding="utf-8").strip() if pointer.exists() else ""
        except OSError:
            txt = ""
        return bool(txt) and send_udp_wakeup(txt, {"reason": redact_incident_text(str(reason))[:120], "ts": utc_now_iso()})
    candidates: List[Path] = []
    if pointer.exists():
        try:
            txt = pointer.read_text(encoding="utf-8").strip()
            if txt:
                candidates.append(Path(txt))
        except OSError:
            pass
    default_sock = _resolve_wake_socket_path(sdir)
    if default_sock not in candidates:
        candidates.append(default_sock)

    payload = json.dumps({"reason": redact_incident_text(str(reason))[:120], "ts": utc_now_iso()}).encode("utf-8")
    for sock_path in candidates:
        if not sock_path.exists():
            continue
        sock: Optional[socket.socket] = None
        try:
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
            sock.setblocking(False)
            sock.sendto(payload, str(sock_path))
            return True
        except OSError:
            continue
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
    return False


def _pid_is_alive(pid: Optional[int]) -> bool:
    return pid_alive(pid)  # never os.kill(pid, 0): on Windows that ends the process


def inspect_service_lock(state_dir: str | Path) -> Dict[str, Any]:
    """Read-only non-blocking inspection of `<state_dir>/service.lock`."""
    sdir = Path(state_dir).expanduser().resolve()
    lock_path = sdir / "service.lock"
    if not lock_path.exists():
        return {"lock_path": str(lock_path), "locked": False, "holder": None, "pid_alive": False}
    holder: Optional[Dict[str, Any]] = None
    try:
        raw = lock_path.read_text(encoding="utf-8").strip()
        if raw:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                holder = parsed
    except Exception:
        holder = None

    locked = False
    fd = os.open(str(lock_path), os.O_RDWR | os.O_CREAT, 0o600)
    try:
        try:
            lock_fd(fd, exclusive=True, blocking=False)
            unlock_fd(fd)
            locked = False
        except OSError as exc:
            if exc.errno in (errno.EACCES, errno.EAGAIN, errno.EWOULDBLOCK):
                locked = True
            else:
                raise
    finally:
        os.close(fd)

    pid = holder.get("pid") if isinstance(holder, dict) else None
    return {
        "lock_path": str(lock_path),
        "locked": locked,
        "holder": holder,
        "pid_alive": _pid_is_alive(pid) if locked else False,
    }


class SingleInstanceServiceLock:
    """Kernel-enforced exclusive POSIX `fcntl.flock` preventing duplicate local worker instances."""

    def __init__(self, state_dir: Path, *, worker_id: str, project_id: str) -> None:
        self.state_dir = state_dir.expanduser().resolve()
        self.lock_path = self.state_dir / "service.lock"
        self.worker_id = worker_id
        self.project_id = project_id
        self._fd: Optional[int] = None

    def acquire(self) -> Dict[str, Any]:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(str(self.state_dir), 0o700)
        except OSError:
            pass
        fd = os.open(str(self.lock_path), os.O_RDWR | os.O_CREAT, 0o600)
        try:
            os.chmod(str(self.lock_path), 0o600)
        except OSError:
            pass
        try:
            lock_fd(fd, exclusive=True, blocking=False)
        except OSError as exc:
            existing = ""
            try:
                existing = self.lock_path.read_text(encoding="utf-8").strip()
            except OSError:
                pass
            os.close(fd)
            raise ServiceLockError(
                f"SINGLE_INSTANCE_LOCK_HELD: another local execution service instance already holds "
                f"{self.lock_path} ({existing or 'active holder'})."
            ) from exc

        meta = {
            "worker_id": self.worker_id,
            "project_id": self.project_id,
            "pid": os.getpid(),
            "started_at_utc": utc_now_iso(),
        }
        os.ftruncate(fd, 0)
        os.lseek(fd, 0, os.SEEK_SET)
        os.write(fd, (json.dumps(meta, sort_keys=True) + "\n").encode("utf-8"))
        os.fsync(fd)
        self._fd = fd
        return meta

    def release(self) -> None:
        if self._fd is None:
            return
        fd = self._fd
        self._fd = None
        try:
            os.ftruncate(fd, 0)
            unlock_fd(fd)
        except OSError:
            pass
        finally:
            try:
                os.close(fd)
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Redacted Local Service Log Helpers
# ---------------------------------------------------------------------------


def append_redacted_service_log(
    state_dir: Path,
    *,
    worker_id: Optional[str],
    project_id: str,
    event_type: str,
    severity: str,
    summary: str,
    details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Appends one credential-redacted JSONL record to `<state_dir>/service.log` (0600)."""
    log_path = state_dir.expanduser().resolve() / "service.log"
    entry = {
        "timestamp_utc": utc_now_iso(),
        "project_id": str(project_id),
        "worker_id": worker_id,
        "event_type": str(event_type),
        "severity": str(severity),
        "summary": redact_incident_text(str(summary))[:1000],
        "details": redact_event_object(details or {}),
    }
    line = json.dumps(entry, sort_keys=True) + "\n"
    fd = os.open(str(log_path), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    try:
        os.chmod(str(log_path), 0o600)
    except OSError:
        pass
    try:
        os.write(fd, line.encode("utf-8"))
    finally:
        os.close(fd)
    return entry


def read_redacted_service_log_tail(state_dir: str | Path, *, limit: int = 100) -> List[Dict[str, Any]]:
    log_path = Path(state_dir).expanduser().resolve() / "service.log"
    if not log_path.exists():
        return []
    lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    out: List[Dict[str, Any]] = []
    for raw in lines[-max(1, int(limit)) :]:
        if not raw.strip():
            continue
        try:
            obj = json.loads(raw)
            out.append(redact_event_object(obj))
        except json.JSONDecodeError:
            out.append({"raw": redact_incident_text(raw)[:500]})
    return out


# ---------------------------------------------------------------------------
# Continuous Local Execution Service
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ServiceConfig:
    """Runtime configuration for one project-scoped continuous local execution service."""

    project_id: str
    state_dir: Path
    workspace_dir: Path
    mode: str = "offline-demo"
    external_agent: Optional[str] = None
    external_agent_fallback: Tuple[str, ...] = ()
    enable_automatic_agent_handoff: bool = False
    require_valid_authorization: bool = True
    max_idle_wait_seconds: float = 5.0
    install_signal_handlers: bool = True


class LocalExecutionService:
    """Persistent, event-driven, single-instance local orchestrator service (Phase 3C).

    Strictly reuses the existing `LunaSolWorkflowEngine`, `ExternalAgentController`,
    `ProjectStateStore`, and `ProjectVerificationContract`.
    """

    def __init__(
        self,
        *,
        config: ServiceConfig,
        store: ProjectStateStore,
        engine: LunaSolWorkflowEngine,
        contract: ProjectVerificationContract,
        boundary: Optional[TrustedLocalOperatorBoundary] = None,
        clock_fn: Optional[Callable[[], float]] = None,
        worker_id: Optional[str] = None,
        desktop_notifier: Optional[DesktopNotificationDispatcher] = None,
        notion_sync: Optional[Any] = None,
        notion_sync_factory: Optional[Callable[[], Optional[Any]]] = None,
    ) -> None:
        self.config = config
        # A project can be connected to Notion (by an owner approval in chat) while this worker is running.
        self._notion_sync_factory = notion_sync_factory
        self._next_notion_connect_at = 0.0
        # Optional NotionProjectSync: reads owner-approved Notion tasks into the durable backlog and
        # writes honest progress back. It never dispatches model or agent work itself.
        self.notion_sync = notion_sync
        self._backlog = WorkBacklog(store)
        self.store = store
        self.engine = engine
        self.engine.source_check = self._why_source_not_current
        self.contract = contract
        self.boundary = boundary or getattr(engine, "operator_boundary", None)
        self.clock_fn = clock_fn or getattr(engine, "clock_fn", None) or time.time
        self.worker_id = worker_id or f"svc_{uuid.uuid4().hex[:12]}"
        self._desktop_notifier = desktop_notifier or DesktopNotificationDispatcher(clock_fn=self.clock_fn)

        self._lock = SingleInstanceServiceLock(
            self.config.state_dir, worker_id=self.worker_id, project_id=self.config.project_id
        )
        self._account_lease: Optional[Any] = None
        self.account_change_wait_seconds = 60.0
        self._shutdown_event = threading.Event()
        self._shutdown_reason: Optional[str] = None
        self._wake_sock: Optional[socket.socket] = None
        self._wake_sock_path: Optional[Path] = None
        self._wake_pipe_r: Optional[int] = None
        self._wake_pipe_w: Optional[int] = None
        self._last_idle_logged_key: Optional[str] = None
        self._started = False
        self._wait_calls = 0

    def _emit_event(
        self,
        event_type: str,
        severity: str,
        summary: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        clean_summary = redact_incident_text(str(summary))[:1000]
        clean_details = redact_event_object(details or {})
        self.store.record_service_event(
            project_id=self.config.project_id,
            worker_id=self.worker_id,
            event_type=event_type,
            severity=severity,
            summary=clean_summary,
            details=clean_details,
        )
        append_redacted_service_log(
            self.config.state_dir,
            worker_id=self.worker_id,
            project_id=self.config.project_id,
            event_type=event_type,
            severity=severity,
            summary=clean_summary,
            details=clean_details,
        )

    def _setup_wakeup_channels(self) -> None:
        if not unix_sockets_available():
            self._setup_portable_wakeup_channels()
            return
        r_fd, w_fd = os.pipe()
        os.set_blocking(r_fd, False)
        os.set_blocking(w_fd, False)
        self._wake_pipe_r = r_fd
        self._wake_pipe_w = w_fd

        sock_path = _resolve_wake_socket_path(self.config.state_dir)
        try:
            if sock_path.exists():
                sock_path.unlink()
        except OSError:
            pass
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        sock.bind(str(sock_path))
        try:
            os.chmod(str(sock_path), 0o600)
        except OSError:
            pass
        sock.setblocking(False)
        self._wake_sock = sock
        self._wake_sock_path = sock_path

        pointer = self.config.state_dir / "service.wake.path"
        pointer.write_text(str(sock_path) + "\n", encoding="utf-8")
        try:
            os.chmod(str(pointer), 0o600)
        except OSError:
            pass

    def _setup_portable_wakeup_channels(self) -> None:
        """Windows: select() waits on sockets only, so the internal pipe is a socket pair and outside wake-ups arrive on
        a loopback UDP port named, with a random token, in the owner-only pointer file."""
        r_sock, w_sock = socket.socketpair()
        r_sock.setblocking(False)
        w_sock.setblocking(False)
        self._wake_pair = (r_sock, w_sock)
        self._wake_udp = WakeupChannel()
        pointer = self.config.state_dir / "service.wake.path"
        pointer.write_text(self._wake_udp.pointer_text() + "\n", encoding="utf-8")

    def _teardown_wakeup_channels(self) -> None:
        for s in tuple(getattr(self, "_wake_pair", None) or ()):
            try:
                s.close()
            except OSError:
                pass
        self._wake_pair = None
        if getattr(self, "_wake_udp", None) is not None:
            self._wake_udp.close()
            self._wake_udp = None
        if self._wake_sock is not None:
            try:
                self._wake_sock.close()
            except OSError:
                pass
            self._wake_sock = None
        if self._wake_sock_path is not None:
            try:
                self._wake_sock_path.unlink(missing_ok=True)
            except OSError:
                pass
            self._wake_sock_path = None
        pointer = self.config.state_dir / "service.wake.path"
        try:
            pointer.unlink(missing_ok=True)
        except OSError:
            pass
        for fd_attr in ("_wake_pipe_r", "_wake_pipe_w"):
            fd = getattr(self, fd_attr)
            if fd is not None:
                try:
                    os.close(fd)
                except OSError:
                    pass
                setattr(self, fd_attr, None)

    def notify_wakeup(self) -> None:
        """Wakes an event-driven wait immediately from another thread or signal handler."""
        pair = getattr(self, "_wake_pair", None)
        if pair is not None:
            try:
                pair[1].send(b"w")
            except OSError:
                pass
            return
        w_fd = self._wake_pipe_w
        if w_fd is not None:
            try:
                os.write(w_fd, b"w")
            except OSError:
                pass

    def request_shutdown(self, reason: str = "operator_shutdown") -> None:
        """Triggers graceful service shutdown and cancels any active external-agent subprocess."""
        if self._shutdown_reason is None:
            self._shutdown_reason = reason
        self._shutdown_event.set()
        ctl = getattr(self.engine, "external_agent_controller", None)
        if ctl is not None:
            for active_run_id in ctl.list_active_run_ids():
                try:
                    ctl.cancel_run(active_run_id, reason=f"service_shutdown:{reason}")
                except Exception:
                    pass
        self.notify_wakeup()

    def _drain_wakeup_fds(self) -> List[str]:
        reasons: List[str] = []
        pair = getattr(self, "_wake_pair", None)
        if pair is not None:
            while True:
                try:
                    if not pair[0].recv(256):
                        break
                    reasons.append("internal_signal")
                except (BlockingIOError, OSError):
                    break
        udp = getattr(self, "_wake_udp", None)
        if udp is not None:
            while True:
                try:
                    pkt, _addr = udp.sock.recvfrom(1024)
                except (BlockingIOError, OSError):
                    break
                parsed = udp.accept_packet(pkt)
                if parsed is not None:
                    reasons.append(str(parsed.get("reason") or "socket_wakeup"))
        if self._wake_pipe_r is not None:
            while True:
                try:
                    chunk = os.read(self._wake_pipe_r, 256)
                    if not chunk:
                        break
                    reasons.append("internal_signal")
                except BlockingIOError:
                    break
                except OSError:
                    break
        if self._wake_sock is not None:
            while True:
                try:
                    pkt, _addr = self._wake_sock.recvfrom(1024)
                    if not pkt:
                        break
                    try:
                        parsed = json.loads(pkt.decode("utf-8", errors="replace"))
                        reasons.append(str(parsed.get("reason") or "socket_wakeup"))
                    except json.JSONDecodeError:
                        reasons.append("socket_wakeup")
                except BlockingIOError:
                    break
                except OSError:
                    break
        return reasons

    def check_execution_authorization(self) -> Tuple[bool, str, Dict[str, Any]]:
        """Read-only check verifying whether valid owner execution authorization currently exists.

        NEVER renews expired grants, NEVER consumes grant slots, and NEVER circumvents limits.
        """
        pid = self.config.project_id
        proj = self.store.get_project(pid)
        if proj is None:
            return False, "PROJECT_NOT_FOUND", {}
        now = float(self.clock_fn())

        # 0. If an owner-signed unified ProjectExecutionPolicy is ACTIVE, keep internal
        #    plan_revision/plan_hash-bound sub-grants synchronized under the exact same
        #    non-resetting cumulative caps and fixed expiry (NEVER renews expired policies!).
        if self.boundary is not None and self.store.get_active_project_execution_policy(pid) is not None:
            sync_grants_from_active_project_policy(
                store=self.store,
                boundary=self.boundary,
                frozen_config=self.engine.config,
                project_id=pid,
                workspace_dir=self.config.workspace_dir,
                now_epoch=now,
            )

        # 1. Live mode requires an ACTIVE, HMAC-verified owner LiveProjectAuthorizationGrant
        #    (local monetary ceilings, dispatch limits, and budget-related expiry are not enforced).
        if self.config.mode == "live":
            live_grant = self.store.get_active_live_project_authorization(pid)
            if live_grant is None:
                return False, "MISSING_LIVE_PROJECT_AUTHORIZATION", {"mode": "live"}
            if self.boundary is None or not self.boundary.verify_grant_signature(
                canonical_grant_signing_fields(live_grant), str(live_grant.get("grant_hmac_sha256") or "")
            ):
                return False, "INVALID_LIVE_AUTHORIZATION_SIGNATURE", {"grant_id": live_grant.get("grant_id")}
            if live_grant.get("status") != "ACTIVE":
                return False, f"LIVE_AUTHORIZATION_{live_grant.get('status')}", {"grant_id": live_grant.get("grant_id")}

        # 2. If external coding agents are configured (or require_valid_authorization=True), verify valid external grant
        ctl = getattr(self.engine, "external_agent_controller", None)
        ext_configured = bool(
            ctl is not None
            and (
                self.config.external_agent in ("codex", "claude_code", "antigravity")
                or bool(self.config.external_agent_fallback)
                or bool(self.engine.task_external_agent_map)
                or bool(self.engine.default_external_agent_kind)
            )
        )
        if ext_configured and (self.config.require_valid_authorization or getattr(ctl, "require_owner_authorization", True)):
            ext_grant = self.store.get_active_external_agent_authorization(pid)
            cum_runs = self.store.get_project_cumulative_external_runs(pid)
            candidates: List[str] = []
            for k in (
                ([self.config.external_agent] if self.config.external_agent in ("codex", "claude_code", "antigravity") else [])
                + list(self.config.external_agent_fallback)
                + list(self.engine.task_external_agent_map.values())
                + ([self.engine.default_external_agent_kind] if self.engine.default_external_agent_kind else [])
            ):
                if k in ("codex", "claude_code", "antigravity") and k not in candidates:
                    candidates.append(k)
            if ext_grant is None:
                # Pre-plan standing ProjectExecutionPolicy: external-agent grants are intentionally
                # bound to the validated plan_revision (>= 1) & plan_hash after Sol plans the DAG.
                # Permit the initial planning step when an ACTIVE standing policy authorizes planning
                # AND still has remaining external-agent run capacity; ExternalAgentController still
                # verifies the derived plan-bound external grant fail-closed before any agent spawns.
                active_pol = self.store.get_active_project_execution_policy(pid)
                if (
                    active_pol is not None
                    and int(proj["plan_revision"]) == 0
                    and len(self.store.list_tasks(pid)) == 0
                ):
                    pol_actions = set(active_pol.get("approved_actions") or ())
                    pol_agents = {
                        str(a).strip().lower()
                        for a in (active_pol.get("approved_external_agents") or ())
                        if str(a).strip()
                    }
                    live_covers_plan = True
                    if self.config.mode == "live":
                        lg = self.store.get_active_live_project_authorization(pid)
                        live_covers_plan = bool(lg is not None and "plan" in (lg.get("approved_actions") or ()))
                    if (
                        "plan" in pol_actions
                        and live_covers_plan
                        and (not candidates or bool(pol_agents & set(candidates)))
                    ):
                        return True, "AUTHORIZED_PRE_PLAN_POLICY", {
                            "policy_id": active_pol.get("policy_id"),
                            "awaiting_plan_revision_for_external_grant": True,
                            "configured_candidates": candidates,
                            "policy_approved_external_agents": sorted(pol_agents),
                        }
                return False, "MISSING_EXTERNAL_AGENT_AUTHORIZATION", {"external_agents_configured": True}
            if self.boundary is None:
                return False, "MISSING_OPERATOR_BOUNDARY", {}
            if not candidates:
                candidates = list(ext_grant.get("approved_agent_kinds") or [])
            last_err = "NO_AUTHORIZED_EXTERNAL_AGENT"
            authorized_kinds: List[str] = []
            for kind in candidates:
                try:
                    verify_external_agent_grant_for_run(
                        grant=ext_grant,
                        boundary=self.boundary,
                        project_id=pid,
                        workspace_dir=self.config.workspace_dir,
                        agent_kind=kind,
                        current_plan_revision=int(proj["plan_revision"]),
                        current_plan_hash=str(proj["plan_hash"]),
                        project_cumulative_runs=cum_runs,
                        now_epoch=now,
                    )
                    authorized_kinds.append(kind)
                except LiveAuthorizationError as exc:
                    last_err = str(exc)
            if not authorized_kinds:
                return False, last_err, {"grant_id": ext_grant.get("grant_id"), "cumulative_runs": cum_runs}
            return True, "AUTHORIZED", {
                "external_grant_id": ext_grant.get("grant_id"),
                "authorized_agent_kinds": authorized_kinds,
                "runs_used": ext_grant.get("runs_used"),
                "max_runs": ext_grant.get("max_runs"),
                "cumulative_runs": cum_runs,
                "cumulative_max_runs": ext_grant.get("cumulative_max_runs"),
            }

        # 3. Offline-demo mode without external agents: still respect require_valid_authorization if explicitly enabled
        if self.config.mode != "live" and not ext_configured:
            if self.config.require_valid_authorization:
                live_g = self.store.get_active_live_project_authorization(pid)
                ext_g = self.store.get_active_external_agent_authorization(pid)
                if live_g is None and ext_g is None:
                    return False, "NO_ACTIVE_EXECUTION_AUTHORIZATION", {"mode": self.config.mode}
            return True, "AUTHORIZED_OFFLINE_DEMO", {"mode": self.config.mode}

        return True, "AUTHORIZED", {"mode": self.config.mode}

    def _emit_due_human_decision_timeout_alerts(self) -> List[str]:
        """Enforces the 5-minute unanswered human decision alert rule even while waiting/idle (NEVER auto-approves!)."""
        pid = self.config.project_id
        now = float(self.clock_fn())
        threshold = float(getattr(self.engine, "human_decision_timeout_seconds", 300.0))
        emitted: List[str] = []
        snap = self.store.export_project_snapshot(pid)
        for dec in snap["human_decisions"]:
            if dec["status"] != "PENDING" or dec.get("timeout_alert_emitted"):
                continue
            elapsed = now - float(dec["requested_at_epoch"])
            if elapsed >= threshold:
                self.store.mark_human_decision_timeout_alerted(dec["decision_id"])
                alert_id = self.store.record_operator_alert(
                    project_id=pid,
                    task_id=dec["task_id"],
                    alert_code="HUMAN_APPROVAL_TIMEOUT_PENDING",
                    severity="WARNING",
                    summary=(
                        f"Human decision '{dec['decision_id']}' for task '{dec['task_id']}' ({dec['gate_type']}) "
                        f"has remained unanswered for {elapsed:.1f}s (>= {threshold:.0f}s). "
                        "Decision remains PENDING (NEVER auto-approved)."
                    ),
                    details={
                        "decision_id": dec["decision_id"],
                        "elapsed_seconds": round(elapsed, 2),
                        "timeout_threshold_seconds": threshold,
                        "auto_approved": False,
                        "emitted_by_service_worker": self.worker_id,
                    },
                )
                self._emit_event(
                    "HUMAN_DECISION_ALERT",
                    "WARNING",
                    f"Emitted 5-minute unanswered human decision alert {alert_id} for {dec['decision_id']} ({dec['task_id']}); decision remains PENDING.",
                    {"decision_id": dec["decision_id"], "task_id": dec["task_id"], "alert_id": alert_id, "auto_approved": False},
                )
                try:
                    gt_low = str(dec.get("gate_type") or "").lower()
                    hint = "clarification" if ("clarif" in gt_low or "question" in gt_low) and not dec.get("bound_artifact_sha256") else "approval"
                    self._desktop_notifier.notify(
                        category="HUMAN_DECISION_NEEDED",
                        project_id=pid,
                        dedupe_key=str(dec["decision_id"]),
                        detail_hint=hint,
                    )
                except Exception:
                    pass
                emitted.append(alert_id)
        return emitted

    def _why_source_not_current(self, item: Dict[str, Any]) -> Optional[Dict[str, str]]:
        """The engine asks this before planning an item and right before writing its files. Raises if it cannot be checked."""
        from integration.project_approval import DECISION_PROVENANCES

        if item["source"] != "notion" and item["approval"].get("provenance") not in DECISION_PROVENANCES:
            return None
        self._connect_notion_if_needed()
        if self.notion_sync is None:
            raise RuntimeError("Notion is not connected")
        return self.notion_sync.why_not_current(item)

    def _connect_notion_if_needed(self) -> None:
        if (
            self.notion_sync is None
            and self._notion_sync_factory is not None
            and time.monotonic() >= self._next_notion_connect_at
        ):
            self._next_notion_connect_at = time.monotonic() + 120.0
            try:
                self.notion_sync = self._notion_sync_factory()
            except Exception:  # reported once at startup; a broken binding never stops other work
                self.notion_sync = None

    def _run_notion_sync(self, *, phase: str) -> Optional[Dict[str, Any]]:
        """Runs one rate-limited Notion intake/writeback pass; failures are recorded, never raised."""
        self._connect_notion_if_needed()
        if self.notion_sync is None:
            return None
        try:
            res = self.notion_sync.run_cycle()
        except Exception as exc:  # defensive: run_cycle already contains its own errors
            res = {"intake": None, "writeback": None, "error": redact_incident_text(f"{type(exc).__name__}: {exc}")}
        intake = res.get("intake") or {}
        wb = res.get("writeback") or {}
        if intake.get("actions") or wb.get("applied") or res.get("error"):
            self._emit_event(
                "NOTION_SYNC",
                "WARNING" if res.get("error") else "INFO",
                f"Notion sync ({phase}): {len(intake.get('actions') or [])} intake change(s), "
                f"{len(wb.get('applied') or [])} writeback(s)" + (f", error: {res['error']}" if res.get("error") else "."),
                {"phase": phase, "intake_actions": intake.get("actions") or [], "writebacks": wb.get("applied") or [],
                 "error": res.get("error")},
            )
        return res

    def _compute_next_wait_timeout(self) -> float:
        """Computes exact kernel select() wait timeout from next human-alert or usage-limit reset deadline."""
        max_wait = max(0.05, float(self.config.max_idle_wait_seconds))
        now = float(self.clock_fn())
        best = max_wait
        if self.notion_sync is not None:
            try:
                best = min(best, max(0.05, float(self.notion_sync.seconds_until_next_intake())))
            except Exception:
                pass
        threshold = float(getattr(self.engine, "human_decision_timeout_seconds", 300.0))
        snap = self.store.export_project_snapshot(self.config.project_id)
        for dec in snap["human_decisions"]:
            if dec["status"] == "PENDING" and not dec.get("timeout_alert_emitted"):
                rem = (float(dec["requested_at_epoch"]) + threshold) - now
                if rem <= 0.0:
                    return 0.05
                best = min(best, rem)
        for av in snap["external_agent_availability"]:
            if av["status"] == "USAGE_LIMITED" and av.get("reset_at_epoch") is not None:
                rem = float(av["reset_at_epoch"]) - now
                if rem > 0.0:
                    best = min(best, rem)
        return max(0.05, min(best, max_wait))

    def _wait_event_driven(self, timeout_seconds: Optional[float] = None) -> List[str]:
        """Sleeps inside kernel `select.select` until a wakeup event, signal, or exact deadline (0% busy polling)."""
        if self._shutdown_event.is_set():
            return ["shutdown_requested"]
        wait_s = self._compute_next_wait_timeout() if timeout_seconds is None else max(0.01, float(timeout_seconds))
        fds: List[Any] = []
        if self._wake_pipe_r is not None:
            fds.append(self._wake_pipe_r)
        if self._wake_sock is not None:
            fds.append(self._wake_sock)
        if getattr(self, "_wake_pair", None) is not None:
            fds.append(self._wake_pair[0])
        if getattr(self, "_wake_udp", None) is not None:
            fds.append(self._wake_udp.sock)
        self._wait_calls += 1
        if not fds:
            self._shutdown_event.wait(timeout=wait_s)
            return ["shutdown_requested"] if self._shutdown_event.is_set() else ["deadline"]
        try:
            readable, _, _ = select.select(fds, [], [], wait_s)
        except InterruptedError:
            readable = []
        if not readable:
            return ["deadline"]
        reasons = self._drain_wakeup_fds()
        return reasons or ["wakeup"]

    def start(self) -> Dict[str, Any]:
        """Acquires single-instance lock, runs crash/restart recovery, sets up event channels, and registers worker."""
        if self._started:
            return {"worker_id": self.worker_id, "already_started": True}

        # Taken before anything else and held until this worker stops: from here on no account can change, and a change
        # that is already under way is waited for (for a bounded time) instead of being raced.
        account_store = getattr(getattr(self.engine, "external_agent_controller", None), "account_store", None)
        if account_store is not None and self._account_lease is None:
            from integration.executor_accounts import AccountChangeInProgress

            try:
                self._account_lease = account_store.execution_lease(
                    wait_seconds=self.account_change_wait_seconds, stop_fn=self._shutdown_event.is_set)
            except AccountChangeInProgress as exc:
                self._emit_event("ACCOUNT_CHANGE_IN_PROGRESS", "WARNING", str(exc), {"project_id": self.config.project_id})
                self.store.record_operator_alert(
                    project_id=self.config.project_id, task_id=None, alert_code="ACCOUNT_CHANGE_IN_PROGRESS", severity="WARNING",
                    summary=str(exc), details={"worker_id": self.worker_id, "work_started": False},
                )
                raise ServiceLockError(str(exc)) from exc

        try:
            lock_meta = self._lock.acquire()
        except ServiceLockError as exc:
            self._release_account_lease()
            self._emit_event("LOCK_CONTENTION_REJECTED", "WARNING", str(exc), {"project_id": self.config.project_id})
            raise

        # Crash/restart recovery: mark stale prior workers CRASHED & recover interrupted project/handoff state
        stale_workers = self.store.mark_stale_service_workers_crashed(
            self.config.project_id, exclude_worker_id=self.worker_id
        )
        recovery = self.store.recover_on_restart(
            self.config.project_id, workspace_dir=self.config.workspace_dir
        )
        self.engine.reconcile_work_items(self.config.project_id)

        self.store.register_service_worker(
            worker_id=self.worker_id,
            project_id=self.config.project_id,
            pid=os.getpid(),
            mode=self.config.mode,
            external_agent_config={
                "external_agent": self.config.external_agent,
                "external_agent_fallback": list(self.config.external_agent_fallback),
                "enable_automatic_agent_handoff": self.config.enable_automatic_agent_handoff,
                "require_valid_authorization": self.config.require_valid_authorization,
            },
            status="RUNNING",
        )
        self._setup_wakeup_channels()
        self._started = True

        self._emit_event(
            "SERVICE_STARTED",
            "INFO",
            f"Local execution service worker {self.worker_id} started (pid={os.getpid()}, mode={self.config.mode}).",
            {
                "lock": lock_meta,
                "recovered_stale_workers": stale_workers,
                "restart_recovery": recovery,
            },
        )
        if stale_workers or recovery.get("recovered_interrupted_tasks") or recovery.get("recovered_interrupted_external_runs"):
            self._emit_event(
                "RESTART_RECOVERED",
                "WARNING",
                f"Recovered prior interrupted state on startup: stale_workers={stale_workers}, tasks={recovery.get('recovered_interrupted_tasks')}, ext_runs={recovery.get('recovered_interrupted_external_runs')}.",
                {"stale_workers": stale_workers, "recovery": recovery},
            )
        return {"worker_id": self.worker_id, "lock": lock_meta, "stale_workers": stale_workers, "recovery": recovery}

    def run_single_cycle(self) -> Dict[str, Any]:
        """Executes ONE governed service evaluation cycle (returns whether work ran or service should wait/stop)."""
        if not self._started:
            self.start()

        pid = self.config.project_id
        if self._shutdown_event.is_set():
            return {"cycle_state": "SHUTDOWN_REQUESTED", "should_wait": False, "should_stop": True}

        # Always check 5-minute unanswered human decision timeout alerts first (even while paused/idle!)
        due_alerts = self._emit_due_human_decision_timeout_alerts()

        # Notion intake/writeback (reads approved work into the backlog; no execution happens here).
        # Skipped once the operator has STOPPED the project; runs while paused or held so status stays honest.
        _proj_pre = self.store.get_project(pid)
        if _proj_pre is not None and _proj_pre.get("operator_run_state", "RUNNING") != "STOPPED":
            self._run_notion_sync(phase="cycle_start")

        # Gate 1: Active Global Human Rejection Hold -> remain cleanly idle waiting for owner clarification/release
        active_hold = self.store.settle_requested_hold(pid)
        if active_hold is not None:
            self.store.update_service_worker(
                self.worker_id,
                status="GLOBAL_HOLD",
                clear_current_task=True,
                idle_reason=f"GLOBAL_HUMAN_REJECTION_HOLD:{active_hold['hold_id']}",
                increment_cycles=1,
                last_action="GLOBAL_HUMAN_REJECTION_HOLD",
            )
            key = f"GLOBAL_HOLD:{active_hold['hold_id']}:{active_hold['status']}"
            if self._last_idle_logged_key != key:
                self._last_idle_logged_key = key
                self._emit_event(
                    "GLOBAL_HOLD_IDLE",
                    "WARNING",
                    f"Service idle under durable GLOBAL_HUMAN_REJECTION_HOLD {active_hold['hold_id']} (status={active_hold['status']}).",
                    {"hold_id": active_hold["hold_id"], "timeout_releases_hold": False},
                )
                try:
                    self._desktop_notifier.notify(
                        category="GLOBAL_HOLD_ATTENTION",
                        project_id=pid,
                        dedupe_key=f"{active_hold['hold_id']}:{active_hold['status']}",
                        detail_hint="revised_plan_ready" if active_hold.get("status") == "UPDATED_PLAN_PROPOSED" else None,
                    )
                except Exception:
                    pass
            return {
                "cycle_state": "GLOBAL_HOLD",
                "hold_id": active_hold["hold_id"],
                "due_alerts": due_alerts,
                "should_wait": True,
                "should_stop": False,
            }

        # Gate 2: Explicit Operator Pause / Stop Control
        proj = self.store.get_project(pid)
        if proj is None:
            raise KeyError(f"Project {pid!r} not found.")
        op_state = proj.get("operator_run_state", "RUNNING")
        if op_state == "STOPPED":
            self.request_shutdown("operator_stopped")
            self.store.update_service_worker(
                self.worker_id,
                status="STOPPING",
                clear_current_task=True,
                idle_reason="OPERATOR_STOPPED",
                increment_cycles=1,
                last_action="OPERATOR_STOPPED",
            )
            self._emit_event("OPERATOR_STOPPED", "INFO", "Operator STOP command observed; initiating safe shutdown.")
            return {"cycle_state": "OPERATOR_STOPPED", "due_alerts": due_alerts, "should_wait": False, "should_stop": True}

        if op_state == "PAUSED":
            self.store.update_service_worker(
                self.worker_id,
                status="PAUSED",
                clear_current_task=True,
                idle_reason="OPERATOR_PAUSED",
                increment_cycles=1,
                last_action="OPERATOR_PAUSED",
            )
            if self._last_idle_logged_key != "PAUSED":
                self._last_idle_logged_key = "PAUSED"
                self._emit_event("OPERATOR_PAUSED", "INFO", "Service paused by explicit operator control; waiting for resume.")
            return {"cycle_state": "PAUSED", "due_alerts": due_alerts, "should_wait": True, "should_stop": False}

        # Gate 3: If all planned tasks are already COMPLETED, finalize & wait cleanly (zero duplicate execution!)
        # Work items are brought up to date first: a stop may have hit between finishing a task and recording it there.
        self.engine.reconcile_work_items(pid)
        unfinished = self.store.project_completion_blockers(pid)
        if unfinished and proj.get("status") == "COMPLETED_VERIFIED":
            self.store.update_project_status(pid, "WAITING_FOR_REMAINING_WORK")
        if not unfinished:
            if proj.get("status") != "COMPLETED_VERIFIED":
                report = self.engine.build_completion_report(pid, final_status="COMPLETED_VERIFIED")
                try:
                    self.store.update_project_status(pid, "COMPLETED_VERIFIED", final_report=report)
                except ProjectNotComplete:  # new work or a stop arrived since the check above
                    return {"cycle_state": "RUNNING", "due_alerts": due_alerts, "should_wait": False, "should_stop": False}
            self.store.update_service_worker(
                self.worker_id,
                status="COMPLETED_VERIFIED",
                clear_current_task=True,
                idle_reason="ALL_TASKS_COMPLETED_VERIFIED",
                increment_cycles=1,
                last_action="COMPLETED_VERIFIED",
            )
            if self._last_idle_logged_key != "COMPLETED_VERIFIED":
                self._last_idle_logged_key = "COMPLETED_VERIFIED"
                self._emit_event("PROJECT_COMPLETED_VERIFIED", "INFO", "All project tasks are COMPLETED_VERIFIED; service idling.")
                try:
                    self._desktop_notifier.notify(
                        category="COMPLETED_VERIFIED",
                        project_id=pid,
                        dedupe_key=f"completed_rev_{proj.get('plan_revision', 0)}",
                    )
                except Exception:
                    pass
            return {"cycle_state": "COMPLETED_VERIFIED", "due_alerts": due_alerts, "should_wait": True, "should_stop": False}

        # Gate 4: Mandatory Valid Execution Authorization Gate (MUST stay idle without valid authorization!)
        auth_ok, auth_reason, auth_details = self.check_execution_authorization()
        if not auth_ok:
            self.store.update_service_worker(
                self.worker_id,
                status="IDLE_NO_AUTHORIZATION",
                clear_current_task=True,
                idle_reason=auth_reason,
                increment_cycles=1,
                last_action="IDLE_NO_AUTHORIZATION",
            )
            key = f"IDLE_NO_AUTH:{auth_reason}"
            if self._last_idle_logged_key != key:
                self._last_idle_logged_key = key
                self._emit_event(
                    "SERVICE_IDLE_NO_AUTHORIZATION",
                    "INFO",
                    f"Service idling without active owner project authorization ({auth_reason}); zero inference executed, zero self-authorization.",
                    {"reason": auth_reason, "automatic_renewal_attempted": False, **auth_details},
                )
            return {
                "cycle_state": "IDLE_NO_AUTHORIZATION",
                "reason": auth_reason,
                "auth_details": auth_details,
                "due_alerts": due_alerts,
                "should_wait": True,
                "should_stop": False,
            }

        # Valid authorization exists -> if tasks were paused solely awaiting valid authorization
        # while at least one authorized agent is genuinely AVAILABLE, re-queue them safely!
        authorized_kinds = list(auth_details.get("authorized_agent_kinds") or [])
        if authorized_kinds:
            # What was recorded for an account the owner has since replaced says nothing about the one in use now.
            ctl = getattr(self.engine, "external_agent_controller", None)
            av_map = {
                row["agent_kind"]: "AVAILABLE" if self.engine._unavailability_was_the_earlier_accounts(ctl, row["agent_kind"], row)
                else row["status"]
                for row in self.store.list_external_agent_availability(pid)
            }
            available_authorized = [
                k for k in authorized_kinds if av_map.get(k, "AVAILABLE") == "AVAILABLE"
            ]
            if available_authorized:
                requeued: List[str] = []
                for t in self.store.list_tasks(pid):
                    if t["status"] == "EXTERNAL_AGENT_UNAVAILABLE_PAUSED":
                        pending_h = self.store.get_pending_handoff_for_task(pid, t["task_id"])
                        target_status = "HANDOFF_PENDING" if pending_h is not None else "PENDING"
                        self.store.update_task_state(pid, t["task_id"], target_status)
                        requeued.append(t["task_id"])
                if requeued:
                    self._emit_event(
                        "PAUSED_TASKS_REQUEUED_ON_VALID_AUTH",
                        "INFO",
                        f"Re-queued paused task(s) {requeued} now that valid authorization covers AVAILABLE agent(s) {available_authorized}.",
                        {"requeued_tasks": requeued, "available_authorized_agents": available_authorized},
                    )

        # Reset idle dedupe key and execute ONE workflow step!
        self._last_idle_logged_key = None
        self.store.update_service_worker(
            self.worker_id,
            status="RUNNING",
            clear_idle_reason=True,
        )
        try:
            step_res = self.engine.execute_single_step(
                project_id=pid,
                workspace_dir=self.config.workspace_dir,
                contract=self.contract,
            )
        except LiveAuthorizationError as exc:
            err_msg = redact_incident_text(str(exc))
            # The same block seen again on the next idle wake-up keeps its first alert, event and notification
            # instead of adding an identical copy every few seconds. A different reason, or any cycle that gets
            # past this point, records normally again.
            last_block = getattr(self, "_last_auth_block", None)
            repeated = last_block is not None and last_block[0] == err_msg
            if repeated:
                alert_id = last_block[1]
            else:
                alert_id = self.store.record_operator_alert(
                    project_id=pid,
                    task_id=None,
                    alert_code="LIVE_PREFLIGHT_OR_AUTH_BLOCKED",
                    severity="HIGH",
                    summary=f"Paid dispatch blocked before sending: {err_msg}",
                    details={"reason": err_msg, "worker_id": self.worker_id},
                )
                self._last_auth_block = (err_msg, alert_id)
            self.store.update_service_worker(
                self.worker_id,
                status="WAITING_FOR_EVENT",
                clear_current_task=True,
                idle_reason=err_msg[:240],
                increment_cycles=1,
                last_action="LIVE_PREFLIGHT_OR_AUTH_BLOCKED",
            )
            if not repeated:
                self._emit_event(
                    "PREFLIGHT_OR_AUTH_BLOCKED",
                    "WARNING",
                    f"Paid dispatch blocked cleanly before POST: {err_msg}",
                    {"reason": err_msg, "alert_id": alert_id},
                )
                try:
                    self._desktop_notifier.notify(
                        category="SERIOUS_FAILURE",
                        project_id=pid,
                        dedupe_key="preflight_or_auth_blocked",
                    )
                except Exception:
                    pass
            return {
                "cycle_state": "WAITING_FOR_EVENT",
                "reason": err_msg,
                "alert_id": alert_id,
                "due_alerts": due_alerts,
                "should_wait": True,
                "should_stop": False,
            }
        self._last_auth_block = None
        action = str(step_res.get("action") or "UNKNOWN")
        status_val = str(step_res.get("status") or action)
        step_task_id = step_res.get("task_id")

        # Determine whether the service should wait for an external event or immediately run the next eligible task
        wait_actions = {
            "COMPLETED",
            "AWAITING_HUMAN_APPROVAL",
            "GLOBAL_HUMAN_REJECTION_HOLD",
            "OPERATOR_PAUSED",
            "SAFE_STOP",
            "HALTED",
            "USAGE_LIMITED_PAUSED",
            "STALE_APPROVAL_REJECTED",
            "HANDOFF_CONFLICT_BLOCKED",
            "IDLE_NO_QUEUED_WORK",
            "PROJECT_APPROVAL_UNVERIFIABLE",
            "EXECUTION_PERMISSION_REVOKED",
            "WAITING_FOR_REMAINING_WORK",
        }
        stop_actions = {"OPERATOR_STOPPED"}
        should_stop = action in stop_actions
        should_wait = (action in wait_actions) and not should_stop

        worker_status = "RUNNING"
        idle_reason: Optional[str] = None
        if action == "COMPLETED":
            worker_status = "COMPLETED_VERIFIED"
            idle_reason = "ALL_TASKS_COMPLETED_VERIFIED"
            try:
                self._desktop_notifier.notify(
                    category="COMPLETED_VERIFIED",
                    project_id=pid,
                    dedupe_key=f"completed_step_{step_task_id or 'all'}",
                )
            except Exception:
                pass
        elif action == "AWAITING_HUMAN_APPROVAL":
            worker_status = "AWAITING_HUMAN_APPROVAL"
            idle_reason = "AWAITING_HUMAN_APPROVAL"
            try:
                self._desktop_notifier.notify(
                    category="HUMAN_DECISION_NEEDED",
                    project_id=pid,
                    dedupe_key=str(step_res.get("decision_id") or step_task_id or "human_gate"),
                    detail_hint="approval",
                )
            except Exception:
                pass
        elif action == "GLOBAL_HUMAN_REJECTION_HOLD":
            worker_status = "GLOBAL_HOLD"
            idle_reason = f"GLOBAL_HOLD:{step_res.get('hold_id')}"
            try:
                self._desktop_notifier.notify(
                    category="GLOBAL_HOLD_ATTENTION",
                    project_id=pid,
                    dedupe_key=str(step_res.get("hold_id") or "global_hold"),
                )
            except Exception:
                pass
        elif action == "OPERATOR_PAUSED":
            worker_status = "PAUSED"
            idle_reason = "OPERATOR_PAUSED"
        elif action == "OPERATOR_STOPPED":
            worker_status = "STOPPING"
            idle_reason = "OPERATOR_STOPPED"
            self.request_shutdown("operator_stopped")
        elif action in ("SAFE_STOP", "HALTED", "USAGE_LIMITED_PAUSED", "HANDOFF_CONFLICT_BLOCKED"):
            worker_status = "SAFE_STOPPED"
            idle_reason = status_val
            try:
                self._desktop_notifier.notify(
                    category="SERIOUS_FAILURE",
                    project_id=pid,
                    dedupe_key=f"{action}:{status_val}",
                )
            except Exception:
                pass
        elif should_wait:
            worker_status = "WAITING_FOR_EVENT"
            idle_reason = status_val

        self.store.update_service_worker(
            self.worker_id,
            status=worker_status,
            current_task_id=step_task_id,
            clear_current_task=(step_task_id is None or should_wait),
            idle_reason=idle_reason,
            clear_idle_reason=(idle_reason is None),
            increment_cycles=1,
            increment_steps=1,
            last_action=action,
        )
        self._emit_event(
            "STEP_EXECUTED",
            "INFO" if action in ("TASK_COMPLETED", "COMPLETED") else "WARNING",
            f"Executed workflow step: action={action}, status={status_val}, task_id={step_task_id}.",
            {
                "action": action,
                "status": status_val,
                "task_id": step_task_id,
                "execution_backend": step_res.get("execution_backend"),
                "handoff_id": step_res.get("handoff_id"),
                "alert_id": step_res.get("alert_id"),
                "should_wait": should_wait,
            },
        )
        self._run_notion_sync(phase="after_step")
        return {
            "cycle_state": worker_status,
            "step_result": step_res,
            "due_alerts": due_alerts,
            "should_wait": should_wait,
            "should_stop": should_stop,
        }

    def _release_account_lease(self) -> None:
        lease, self._account_lease = self._account_lease, None
        if lease is not None:
            lease.release()

    def shutdown(self, *, reason: Optional[str] = None) -> Dict[str, Any]:
        """Gracefully stops the service, preserves a durable shutdown checkpoint, and releases the lock."""
        final_reason = reason or self._shutdown_reason or "normal_shutdown"
        self._shutdown_event.set()
        ctl = getattr(self.engine, "external_agent_controller", None)
        cancelled_runs: List[str] = []
        if ctl is not None:
            for active_run_id in ctl.list_active_run_ids():
                try:
                    if ctl.cancel_run(active_run_id, reason=f"service_shutdown:{final_reason}"):
                        cancelled_runs.append(active_run_id)
                except Exception:
                    pass
        cp_id: Optional[str] = None
        if self._started:
            cp_id = self.store.record_checkpoint(
                project_id=self.config.project_id,
                phase="SERVICE_SAFE_SHUTDOWN",
                active_task_id=None,
                state_snapshot={
                    "worker_id": self.worker_id,
                    "pid": os.getpid(),
                    "reason": final_reason,
                    "cancelled_active_runs": cancelled_runs,
                },
            )
            self.store.update_service_worker(
                self.worker_id,
                status="STOPPED",
                clear_current_task=True,
                idle_reason=final_reason,
                last_action="SERVICE_SAFE_SHUTDOWN",
                stopped=True,
            )
            self._emit_event(
                "SAFE_SHUTDOWN",
                "INFO",
                f"Local execution service worker {self.worker_id} shut down cleanly ({final_reason}).",
                {"reason": final_reason, "checkpoint_id": cp_id, "cancelled_active_runs": cancelled_runs},
            )
        self._teardown_wakeup_channels()
        self._lock.release()
        self._release_account_lease()
        self._started = False
        return {
            "worker_id": self.worker_id,
            "status": "STOPPED",
            "reason": final_reason,
            "checkpoint_id": cp_id,
            "cancelled_active_runs": cancelled_runs,
        }

    def run_forever(
        self,
        *,
        max_cycles: Optional[int] = None,
        stop_when_idle: bool = False,
    ) -> Dict[str, Any]:
        """Runs the continuous event-driven execution loop until stopped, signalled, or `max_cycles` reached."""
        prev_sigterm = None
        prev_sigint = None
        installed_signals = False

        if self.config.install_signal_handlers and threading.current_thread() is threading.main_thread():
            def _sig_handler(signum: int, _frame: Any) -> None:
                sig_name = signal.Signals(signum).name
                self.request_shutdown(f"signal_{sig_name}")

            prev_sigterm = signal.signal(signal.SIGTERM, _sig_handler)
            prev_sigint = signal.signal(signal.SIGINT, _sig_handler)
            installed_signals = True

        cycles_log: List[Dict[str, Any]] = []
        startup_info = self.start()
        try:
            cycle_idx = 0
            while not self._shutdown_event.is_set():
                if max_cycles is not None and cycle_idx >= int(max_cycles):
                    break
                cycle_idx += 1
                res = self.run_single_cycle()
                cycles_log.append(res)
                if res.get("should_stop") or self._shutdown_event.is_set():
                    break
                if res.get("should_wait"):
                    if stop_when_idle:
                        break
                    if max_cycles is not None and cycle_idx >= int(max_cycles):
                        break
                    wake_reasons = self._wait_event_driven()
                    if not self._shutdown_event.is_set() and any(r != "deadline" for r in wake_reasons):
                        self._emit_event(
                            "WAKEUP_SIGNAL",
                            "INFO",
                            f"Service woken by event-driven signal: {wake_reasons}.",
                            {"wake_reasons": wake_reasons},
                        )
        finally:
            shutdown_info = self.shutdown()
            if installed_signals:
                try:
                    signal.signal(signal.SIGTERM, prev_sigterm)
                    signal.signal(signal.SIGINT, prev_sigint)
                except Exception:
                    pass

        return {
            "worker_id": self.worker_id,
            "startup": startup_info,
            "cycles_count": len(cycles_log),
            "wait_calls": self._wait_calls,
            "last_cycle": cycles_log[-1] if cycles_log else None,
            "cycles": cycles_log,
            "shutdown": shutdown_info,
        }


# ---------------------------------------------------------------------------
# Local Service Status Inspection & Hardened User systemd Unit Rendering
# ---------------------------------------------------------------------------


def inspect_local_service_status(
    *,
    state_dir: str | Path,
    project_id: str,
    store: ProjectStateStore,
    boundary: Optional[TrustedLocalOperatorBoundary] = None,
    mode: str = "offline-demo",
    external_agent: Optional[str] = None,
    external_agent_fallback: Sequence[str] = (),
) -> Dict[str, Any]:
    """Read-only status summary combining OS lock state, worker DB state, project state, and grant validity."""
    sdir = Path(state_dir).expanduser().resolve()
    lock_info = inspect_service_lock(sdir)
    proj = store.get_project(project_id)
    latest_worker = store.get_latest_service_worker(project_id)
    tasks = store.list_tasks(project_id) if proj else []
    active_hold = store.get_active_global_rejection_hold(project_id) if proj else None
    active_live = store.get_active_live_project_authorization(project_id) if proj else None
    active_ext = store.get_active_external_agent_authorization(project_id) if proj else None
    pending_decisions = (
        [d for d in store.export_project_snapshot(project_id)["human_decisions"] if d["status"] == "PENDING"]
        if proj
        else []
    )
    availability = store.list_external_agent_availability(project_id) if proj else []
    pending_handoffs = store.list_external_agent_handoffs(project_id, status="PENDING") if proj else []
    recent_events = store.list_service_events(project_id, limit=20) if proj else []

    now = time.time()
    ext_valid = False
    ext_reason = "NO_ACTIVE_EXTERNAL_GRANT"
    if active_ext is not None and proj is not None and boundary is not None:
        cum = store.get_project_cumulative_external_runs(project_id)
        for k in active_ext.get("approved_agent_kinds") or []:
            try:
                verify_external_agent_grant_for_run(
                    grant=active_ext,
                    boundary=boundary,
                    project_id=project_id,
                    workspace_dir=proj["workspace_path"],
                    agent_kind=k,
                    current_plan_revision=int(proj["plan_revision"]),
                    current_plan_hash=str(proj["plan_hash"]),
                    project_cumulative_runs=cum,
                    now_epoch=now,
                )
                ext_valid = True
                ext_reason = "VALID"
                break
            except LiveAuthorizationError as exc:
                ext_reason = str(exc)

    return {
        "project_id": project_id,
        "state_dir": str(sdir),
        "service_running": bool(lock_info["locked"] and lock_info["pid_alive"]),
        "lock": lock_info,
        "latest_worker": latest_worker,
        "project_status": proj["status"] if proj else None,
        "operator_run_state": proj.get("operator_run_state") if proj else None,
        "active_global_hold": active_hold,
        "pending_human_decisions": [
            {"decision_id": d["decision_id"], "task_id": d["task_id"], "gate_type": d["gate_type"], "timeout_alert_emitted": d["timeout_alert_emitted"]}
            for d in pending_decisions
        ],
        "tasks_summary": [
            {
                "task_id": t["task_id"],
                "status": t["status"],
                "execution_count": t["execution_count"],
                "scheduled_correction_count": t.get("scheduled_correction_count", 0),
                "dispatched_correction_count": t["correction_count"],
            }
            for t in tasks
        ],
        "authorization_summary": {
            "active_external_grant_id": active_ext["grant_id"] if active_ext else None,
            "external_grant_valid_now": ext_valid,
            "external_grant_status_detail": ext_reason,
            "active_live_grant_id": active_live["grant_id"] if active_live else None,
            "project_cumulative_external_runs": store.get_project_cumulative_external_runs(project_id) if proj else 0,
            "project_cumulative_live_dispatches": store.get_project_cumulative_dispatches(project_id) if proj else 0,
        },
        "external_agent_availability": availability,
        "pending_handoffs": [
            {"handoff_id": h["handoff_id"], "task_id": h["task_id"], "source_agent_kind": h["source_agent_kind"], "target_agent_kind": h["target_agent_kind"]}
            for h in pending_handoffs
        ],
        "recent_service_events": recent_events,
    }


def render_systemd_user_unit(
    *,
    project_id: str,
    state_dir: str | Path,
    repo_root: str | Path,
    operator_key_path: str | Path,
    mode: str = "offline-demo",
    external_agent: str = "codex",
    external_agent_fallback: str = "codex,claude_code",
    max_idle_wait_seconds: float = 5.0,
) -> Dict[str, Any]:
    """Renders a hardened user-level systemd service unit (zero embedded secrets, non-root, UMask=0077)."""
    safe_unit_slug = "".join(ch if (ch.isalnum() or ch in "-_.") else "_" for ch in project_id)
    unit_name = f"luna-sol-{safe_unit_slug}.service"
    repo_p = str(Path(repo_root).expanduser().resolve())
    state_p = str(Path(state_dir).expanduser().resolve())
    op_key_p = str(Path(operator_key_path).expanduser().resolve())

    exec_args = [
        sys.executable,
        "-m",
        "integration.operator_cli",
        "--state-dir",
        state_p,
        "--operator-key-path",
        op_key_p,
        "--non-interactive",
        "service",
        "run",
        "--project-id",
        project_id,
        "--mode",
        mode,
        "--external-agent",
        external_agent,
    ]
    if external_agent_fallback:
        exec_args.extend(["--external-agent-fallback", external_agent_fallback])
    exec_args.extend(["--max-wait-seconds", f"{max_idle_wait_seconds:.1f}"])
    exec_start = " ".join(exec_args)

    unit_content = (
        f"[Unit]\n"
        f"Description=Deciplain Governed Continuous Local Execution Service ({project_id})\n"
        f"After=network-online.target\n\n"
        f"[Service]\n"
        f"Type=simple\n"
        f"WorkingDirectory={repo_p}\n"
        f"ExecStart={exec_start}\n"
        f"Restart=on-failure\n"
        f"RestartSec=5\n"
        f"KillSignal=SIGTERM\n"
        f"TimeoutStopSec=30\n"
        f"UMask=0077\n"
        f"NoNewPrivileges=true\n"
        f"PrivateTmp=true\n"
        f"# NOTE: Never embed FLOODGATE_API_KEY or operator.key secrets in this unit file.\n"
        f"# The service remains strictly IDLE_NO_AUTHORIZATION until you explicitly sign an owner grant.\n\n"
        f"[Install]\n"
        f"WantedBy=default.target\n"
    )
    install_commands = [
        "mkdir -p ~/.config/systemd/user",
        f"# Save unit_content to ~/.config/systemd/user/{unit_name}",
        "systemctl --user daemon-reload",
        f"systemctl --user enable --now {unit_name}",
        f"systemctl --user status {unit_name}",
        f"journalctl --user -u {unit_name} -f",
    ]
    return {
        "unit_name": unit_name,
        "unit_path": str(Path.home() / ".config" / "systemd" / "user" / unit_name),
        "unit_content": unit_content,
        "install_commands": install_commands,
    }
