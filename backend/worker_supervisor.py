"""Detached Background Worker Supervisor for LocalExecutionService (Desktop Simplification).

Spawns and controls per-project `LocalExecutionService` workers cleanly in their own
detached OS session (`start_new_session=True`) so authorized background work continues
independently when the browser window is closed or the UI server restarts.

Security invariants:
  - Reuses existing `SingleInstanceServiceLock` (`service.lock`) and wakeup datagram socket.
  - NEVER passes `FLOODGATE_API_KEY` or operator secrets on CLI `argv` or in logs.
  - NEVER starts a live worker without an active owner-approved policy or live/external grant.
  - Never touches unrelated processes or historical pilot directories.
"""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys
import time
from typing import Any, Callable, Dict, Optional, Sequence

from integration.local_execution_service import (
    inspect_local_service_status,
    inspect_service_lock,
    notify_local_service_wakeup,
)
from integration.project_store import ProjectStateStore
from integration.role_names import ARCHITECT
from backend.platform_support.processes import detached_popen_kwargs
from backend.platform_support.file_security import ensure_private_dir

BACKGROUND_EXECUTION_ACTIONS = frozenset({
    "plan",
    "plan_correction",
    "oneshot",
    "correction",
    "sol_review",
    "post_execution_eval",
    "replan_after_global_rejection",
})


def policy_authorizes_background_execution(policy: Optional[Dict[str, Any]]) -> bool:
    """Returns True only when a ProjectExecutionPolicy explicitly covers background planning/execution/review."""
    if not policy:
        return False
    actions = {str(a).strip().lower() for a in (policy.get("approved_actions") or ()) if str(a).strip()}
    return bool(actions & BACKGROUND_EXECUTION_ACTIONS)


def start_project_worker(
    *,
    state_root: Path,
    project_state_dir: Path,
    operator_key_path: Path,
    project_id: str,
    store: ProjectStateStore,
    project_db_path: Optional[Path] = None,
    mode: str = "live",
    external_agent: str = "none",
    external_agent_fallback: Sequence[str] = (),
    auto_handoff: bool = True,
    repo_root: Optional[Path] = None,
    spawner: Optional[Callable[[Sequence[str], Path], int]] = None,
) -> Dict[str, Any]:
    """Starts a detached `LocalExecutionService` worker if not already running."""
    sdir = project_state_dir.expanduser().resolve()
    ensure_private_dir(sdir)

    lock = inspect_service_lock(sdir)
    if lock.get("locked") and lock.get("pid_alive"):
        holder = lock.get("holder") or {}
        store.set_operator_run_state(project_id, "RUNNING")
        notify_local_service_wakeup(sdir, reason="ui_worker_start_existing")
        return {
            "started": False,
            "already_running": True,
            "pid": holder.get("pid"),
            "worker_id": holder.get("worker_id"),
            "project_id": project_id,
            "mode": mode,
        }

    # Verify active execution authorization exists before spawning live or external-agent worker
    if mode == "live" or external_agent in ("codex", "claude_code", "antigravity"):
        active_pol = store.get_active_project_execution_policy(project_id)
        has_exec_policy = policy_authorizes_background_execution(active_pol)
        has_live = store.get_active_live_project_authorization(project_id, grant_category="workflow") is not None
        has_ext = store.get_active_external_agent_authorization(project_id) is not None
        if not (has_exec_policy or has_live or has_ext):
            if active_pol is not None:
                raise PermissionError(
                    "CONVERSATION_ONLY_POLICY: Your current project permissions authorize conversation only. "
                    f"Ordinary conversation with {ARCHITECT} does not require starting the background worker; enable "
                    "Planning & Review in Project Controls for autonomous background work."
                )
            raise PermissionError(
                "NO_ACTIVE_EXECUTION_AUTHORIZATION: project access is currently paused or revoked. "
                "Restore project access in Project Controls before starting autonomous background execution."
            )

    store.set_operator_run_state(project_id, "RUNNING")
    cwd = (repo_root or Path(__file__).resolve().parent.parent).resolve()

    resolved_db_path: Optional[Path] = None
    if project_db_path is not None:
        resolved_db_path = Path(project_db_path).expanduser().resolve()
    elif hasattr(store, "db_path") and getattr(store, "db_path", None):
        resolved_db_path = Path(getattr(store, "db_path")).expanduser().resolve()
    elif (sdir / "orchestrator.db").exists() and not (sdir / "workflow_state.db").exists():
        resolved_db_path = (sdir / "orchestrator.db").resolve()

    cmd = [
        sys.executable,
        "-m",
        "integration.operator_cli",
        "--state-dir",
        str(sdir),
        "--operator-key-path",
        str(operator_key_path.expanduser().resolve()),
        "--credential-state-root",
        str(state_root.expanduser().resolve()),
    ]
    if resolved_db_path is not None:
        cmd.extend(["--db-path", str(resolved_db_path)])
    cmd.extend([
        "service",
        "run",
        "--project-id",
        str(project_id),
        "--mode",
        str(mode),
        "--external-agent",
        str(external_agent or "none"),
    ])
    fb_clean = [a.strip().lower() for a in external_agent_fallback if a and a.strip()]
    if fb_clean:
        cmd.extend(["--external-agent-fallback", ",".join(fb_clean)])
    if auto_handoff and (external_agent in ("codex", "claude_code", "antigravity") or fb_clean):
        cmd.append("--auto-handoff")
    if mode == "offline-demo" and external_agent == "none" and not fb_clean:
        cmd.append("--allow-unauthenticated-offline-demo")

    if spawner is not None:
        pid = int(spawner(cmd, cwd))
        return {
            "started": True,
            "already_running": False,
            "pid": pid,
            "project_id": project_id,
            "mode": mode,
            "detached": True,
        }

    log_path = sdir / "worker_stdout.log"
    if log_path.is_symlink():
        raise PermissionError("SYMLINK_ESCAPE_FORBIDDEN: worker_stdout.log cannot be a symlink.")
    log_fd = os.open(str(log_path), os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600)
    try:
        os.chmod(log_path, 0o600)
    except OSError:
        pass

    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(cwd),
            stdin=subprocess.DEVNULL,
            stdout=log_fd,
            stderr=log_fd,
            **detached_popen_kwargs(),
            close_fds=True,
        )
    finally:
        os.close(log_fd)

    # Brief readiness wait so immediate startup crashes are surfaced honestly
    deadline = time.monotonic() + 2.5
    while time.monotonic() < deadline:
        rc = proc.poll()
        if rc is not None:
            detail_tail = ""
            try:
                raw_tail = log_path.read_text(encoding="utf-8", errors="replace").strip().splitlines()
                if raw_tail:
                    detail_tail = " Detail: " + " ".join(raw_tail[-4:])[:360]
            except OSError:
                pass
            raise RuntimeError(
                f"WORKER_EXITED_EARLY: background worker exited immediately with code {rc}.{detail_tail}"
            )
        cur_lock = inspect_service_lock(sdir)
        if cur_lock.get("locked") and cur_lock.get("pid_alive"):
            break
        time.sleep(0.1)

    return {
        "started": True,
        "already_running": False,
        "pid": int(proc.pid),
        "project_id": project_id,
        "mode": mode,
        "detached": True,
        "log_path": str(log_path),
    }


def set_project_worker_run_state(
    *,
    project_state_dir: Path,
    project_id: str,
    store: ProjectStateStore,
    target_state: str,
    actor_id: str,
    boundary: Any = None,
) -> Dict[str, Any]:
    """Updates persistent `operator_run_state` (PAUSED/RUNNING/STOPPED), checkpoints, and wakes worker."""
    norm = str(target_state or "").strip().upper()
    if norm not in ("RUNNING", "PAUSED", "STOPPED"):
        raise ValueError(f"Invalid worker run state: {target_state!r}")
    proj = store.set_operator_run_state(project_id, norm)
    store.record_checkpoint(
        project_id=project_id,
        phase=f"OPERATOR_{norm}",
        active_task_id=None,
        state_snapshot={"actor": actor_id, "run_state": norm, "source": "desktop_ui"},
    )
    store.record_orchestrator_event(
        project_id=project_id,
        event_type=f"WORKER_{norm}",
        severity="INFO",
        payload={"actor": actor_id, "operator_run_state": norm},
    )
    notify_local_service_wakeup(project_state_dir, reason=f"operator_{norm.lower()}")
    status = inspect_local_service_status(
        state_dir=project_state_dir,
        project_id=project_id,
        store=store,
        boundary=boundary,
    )
    return {
        "project_id": project_id,
        "operator_run_state": proj.get("operator_run_state"),
        "worker_status": status,
    }

