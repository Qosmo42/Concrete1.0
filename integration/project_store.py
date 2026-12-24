"""Durable SQLite Project & Task State Store for the Local Luna-Sol Workflow.

Uses an isolated per-project SQLite WAL database (never touching any of the 14
historical benchmark databases) with transactional BEGIN IMMEDIATE writes.

Durably records:
  - Project objectives and constraints
  - Task identifiers, revisions, scope hashes, dependencies, assigned roles, and execution counts
  - Model decisions and produced artifacts (with explicit provenance tagging & SHA-256 hashes)
  - Artifact-hash-bound isolated verification results
  - Bounded self-correction history (with persistent correction limits across restarts)
  - Revision- and artifact-hash-bound human authorization decisions (never auto-approved)
  - Durable Global Human Rejection holds (never released by timeouts or restarts)
  - Persistent R3 model route attempt state and redacted support-ready model incidents
  - Unresolved external / financial liability outcomes (never auto-released)
  - Operator alerts and crash/restart recovery checkpoints
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
import time
import uuid
from typing import Any, Callable, Dict, Iterator, List, Optional, Sequence, Tuple
from integration.role_names import ARCHITECT
from backend.platform_support.file_security import open_nofollow
from backend.platform_support.local_db import keep_log_between_connections
from backend.platform_support.locks import lock_fd, unlock_fd


_EVENT_LISTENERS_LOCK = threading.Lock()
_EVENT_LISTENERS: Dict[Tuple[str, str], List[Callable[[], None]]] = {}


def register_project_event_listener(db_path: Path | str, project_id: str, callback: Callable[[], None]) -> None:
    key = (str(Path(db_path).resolve()), str(project_id))
    with _EVENT_LISTENERS_LOCK:
        _EVENT_LISTENERS.setdefault(key, []).append(callback)


def unregister_project_event_listener(db_path: Path | str, project_id: str, callback: Callable[[], None]) -> None:
    key = (str(Path(db_path).resolve()), str(project_id))
    with _EVENT_LISTENERS_LOCK:
        lst = _EVENT_LISTENERS.get(key)
        if not lst:
            return
        try:
            lst.remove(callback)
        except ValueError:
            pass
        if not lst:
            _EVENT_LISTENERS.pop(key, None)


def _notify_project_event_listeners(db_path: Path | str, project_id: str) -> None:
    key = (str(Path(db_path).resolve()), str(project_id))
    with _EVENT_LISTENERS_LOCK:
        cbs = list(_EVENT_LISTENERS.get(key) or ())
    for cb in cbs:
        try:
            cb()
        except Exception:
            pass


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


VALID_RESPONSE_ORIGINS = frozenset({
    "SIMULATED_OFFLINE_FIXTURE",
    "CAPTURED_BENCHMARK_REPLAY",
    "LIVE_MODEL_GENERATED",
    "EXTERNAL_AGENT_GENERATED",
})

VALID_TASK_STATUSES = frozenset({
    "PENDING",
    "IN_PROGRESS",
    "AWAITING_VERIFICATION",
    "NEEDS_CORRECTION",
    "AWAITING_HUMAN_APPROVAL",
    "WAITING_FOR_HUMAN",
    "QUIESCED_ON_GLOBAL_HOLD",
    "ROLE_UNAVAILABLE_BLOCKED",
    "USAGE_LIMITED_PAUSED",
    "HANDOFF_PENDING",
    "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
    "COMPLETED",
    "SUPERSEDED",
    "FAILED_ESCALATED",
    "SAFE_STOPPED",
})

CLARIFICATION_GATE_TYPES = frozenset({
    "clarification_needed",
    "requirements_clarification",
    "product_decision_clarification",
})


def is_clarification_gate_type(gate_type: Optional[str]) -> bool:
    """Returns True ONLY for non-privileged ordinary clarification questions."""
    return str(gate_type or "").strip().lower() in CLARIFICATION_GATE_TYPES

VALID_EXTERNAL_AGENT_AVAILABILITY_STATUSES = frozenset({
    "AVAILABLE",
    "USAGE_LIMITED",
    "UNAVAILABLE",
    "RECOVERY_REQUESTED",
    "RECOVERY_VERIFIED",
})

VALID_EXTERNAL_AGENT_HANDOFF_STATUSES = frozenset({
    "PENDING",
    "CLAIMED",
    "COMPLETED",
    "SUPERSEDED",
    "STALE_REJECTED",
    "CONFLICT_BLOCKED",
    "CANCELLED",
})

VALID_SERVICE_WORKER_STATUSES = frozenset({
    "STARTING",
    "RUNNING",
    "IDLE_NO_AUTHORIZATION",
    "WAITING_FOR_EVENT",
    "PAUSED",
    "AWAITING_HUMAN_APPROVAL",
    "GLOBAL_HOLD",
    "SAFE_STOPPED",
    "COMPLETED_VERIFIED",
    "STOPPING",
    "STOPPED",
    "CRASHED",
})

VALID_GLOBAL_HOLD_STATUSES = frozenset({
    "HOLD_ACTIVE",
    "CLARIFICATION_RECORDED",
    "UPDATED_PLAN_PROPOSED",
    "AUTHORIZED_TO_RESUME",
})

VALID_INCIDENT_STATUSES = frozenset({
    "OPEN",
    "RECOVERY_REQUESTED",
    "RECOVERY_VERIFIED",
    "RESOLVED",
})

VALID_RECOVERY_STATUSES = frozenset({
    "NONE",
    "RECOVERY_REQUESTED",
    "RECOVERY_VERIFIED",
    "RESTORED",
})

VALID_EXTERNAL_OUTCOME_STATUSES = frozenset({
    "DISPATCH_PENDING",
    "COMMITTED",
    "UNRESOLVED_LIABILITY",
    "RECONCILED_ZERO_COST",
    "RECONCILED_COMMITTED",
})


class DuplicateProviderDispatch(RuntimeError):
    """The same provider request was already sent or is on its way; sending it again could charge twice."""

VALID_OPERATOR_RUN_STATES = frozenset({
    "RUNNING",
    "PAUSED",
    "STOPPED",
})

VALID_PROMOTION_JOURNAL_STATUSES = frozenset({
    "STAGING",
    "APPLYING",
    "APPLIED_PENDING_DB_COMMIT",
    "COMMITTED",
    "ROLLED_BACK",
})

VALID_CONVERSATION_STATUSES = frozenset({
    "ACTIVE",
    "ARCHIVED",
    "HOLD_CLARIFICATION",
})

VALID_MESSAGE_SENDER_ROLES = frozenset({
    "owner",
    "luna",
    "sol",
    "external_agent",
    "system",
})

VALID_MESSAGE_STATUSES = frozenset({
    "STREAMING",
    "COMPLETED",
    "INTERRUPTED_PARTIAL",
    "FAILED",
    "CANCELLED_UI_ONLY",
})

VALID_STREAM_CHECKPOINT_STATUSES = frozenset({
    "ACTIVE",
    "COMPLETED",
    "INTERRUPTED",
    "ABORTED_UI_DETACHED",
    "FAILED",
})

VALID_GRANT_CATEGORIES = frozenset({
    "workflow",
    "conversation",
})

def _default_orchestrator_state_root() -> Path:
    """Windows: %LOCALAPPDATA%\\Deciplain\\state; macOS: ~/Library/Application Support/Deciplain/state. Linux: an existing
    installation keeps its folder (~/.local/state/system_orchestrator); a new one uses the XDG state folder
    ($XDG_STATE_HOME/deciplain, normally ~/.local/state/deciplain). Same rule as integration/runtime_config.py, so the
    launcher, the server and diagnostics always agree on one folder."""
    from backend.platform_support.paths import native_state_root

    native = native_state_root(os.environ, Path.home())
    if native is not None:
        return native.resolve()
    legacy = Path.home() / ".local" / "state" / "system_orchestrator"
    if legacy.is_dir():
        return legacy.resolve()
    xdg = (os.environ.get("XDG_STATE_HOME") or "").strip()
    base = Path(xdg) if xdg and Path(xdg).is_absolute() else Path.home() / ".local" / "state"
    return (base / "deciplain").resolve()


ORCHESTRATOR_DEDICATED_STATE_ROOT = _default_orchestrator_state_root()
DEFAULT_ORCHESTRATOR_STATE_ROOT = ORCHESTRATOR_DEDICATED_STATE_ROOT
LEGACY_PILOTS_STATE_ROOT = (Path.home() / ".local" / "state" / "luna_sol_pilots").resolve()

ORCHESTRATOR_V2_TABLES = (
    "conversations",
    "conversation_messages",
    "conversation_task_links",
    "stream_checkpoints",
    "orchestrator_events",
)

PROTECTED_HISTORICAL_DB_NAMES = frozenset({
    "benchmark.db",
    "gate_b_smoke_real.db",
    "stage2_real.db",
    "canary_real.db",
    "stage2_responses_final.db",
    "stage2_native_final.db",
    "stage2_sol_recovery.db",
    "advanced_round1.db",
    "advanced_recovery.db",
    "advanced_stability_campaign.db",
    "full_fair_campaign.db",
    "gpt61_sol_diag.db",
    "sol_r3_diag.db",
    "sol_definitive.db",
})


def _assert_not_protected_legacy_db_path(db_path: Path) -> None:
    """Blocks v2 schema migration on historical benchmark databases or legacy pilot databases."""
    resolved = db_path.expanduser().resolve()
    pilots_prefix = str(LEGACY_PILOTS_STATE_ROOT) + os.sep
    if (
        str(resolved).startswith(pilots_prefix)
        or resolved == LEGACY_PILOTS_STATE_ROOT
        or "luna_sol_pilots" in [p.lower() for p in resolved.parts]
    ):
        raise PermissionError(
            f"PROTECTED_LEGACY_DB_MIGRATION_FORBIDDEN: refusing to apply Gap 2B v2 schema migration to pilot database {resolved}."
        )
    if resolved.name in PROTECTED_HISTORICAL_DB_NAMES:
        raise PermissionError(
            f"PROTECTED_LEGACY_DB_MIGRATION_FORBIDDEN: refusing to mutate protected historical benchmark database {resolved.name!r} ({resolved})."
        )
    try:
        from integration.freeze_selection import HISTORICAL_14_DBS
        for name, raw_p in HISTORICAL_14_DBS.items():
            if resolved == Path(raw_p).expanduser().resolve():
                raise PermissionError(
                    f"PROTECTED_LEGACY_DB_MIGRATION_FORBIDDEN: refusing to mutate historical benchmark database {name!r} ({resolved})."
                )
    except ImportError:
        pass

# Non-human / model / automation actors that MUST NEVER self-authorize human gates,
# global rejection releases, or provider recovery verifications.
DISALLOWED_HUMAN_ACTORS = frozenset({
    "luna",
    "sol",
    "deepseek-v4.1-flash",
    "glm-5.3-flash",
    "glm-5.4",
    "gemini-4-argon",
    "gemini-4-carbon",
    "gpt-6.1-sol",
    "gpt-6.1-terra",
    "model",
    "agent",
    "auto",
    "automatic",
    "timeout",
    "system",
    "orchestrator",
    "runtime",
    "scheduler",
    "bot",
    "codex",
    "claude",
    "claude_code",
})

DISALLOWED_HUMAN_ACTOR_PREFIXES = ("model:", "agent:", "auto:", "system:", "llm:", "luna:", "sol:", "codex:", "claude:")


def assert_human_actor(actor: str, action_label: str) -> str:
    """Mechanically prevents models, roles, or automated timers from self-authorizing."""
    cleaned = (actor or "").strip()
    if not cleaned:
        raise ValueError(f"Human actor identifier is required for '{action_label}'.")
    low = cleaned.lower()
    if low in DISALLOWED_HUMAN_ACTORS or any(low.startswith(p) for p in DISALLOWED_HUMAN_ACTOR_PREFIXES):
        raise PermissionError(
            f"Self-authorization blocked for '{action_label}': actor {cleaned!r} is not an authorized human operator."
        )
    return cleaned


def compute_task_scope_hash(
    *,
    title: str,
    description: str,
    assigned_role: str,
    dependencies: Sequence[str],
    scope_paths: Sequence[str],
    prerequisites: Sequence[str],
    requires_human_approval: bool,
    approval_gate_type: Optional[str],
) -> str:
    """Deterministic SHA-256 fingerprint of a task's definition, scope, dependencies, and auth gate."""
    canonical = {
        "title": str(title),
        "description": str(description),
        "assigned_role": str(assigned_role),
        "dependencies": sorted(str(d) for d in dependencies),
        "scope_paths": sorted(str(s) for s in scope_paths),
        "prerequisites": sorted(str(p) for p in prerequisites),
        "requires_human_approval": bool(requires_human_approval),
        "approval_gate_type": str(approval_gate_type) if approval_gate_type else None,
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def compute_handoff_package_sha256(
    *,
    project_id: str,
    task_id: str,
    task_revision: int,
    scope_hash: str,
    continuation_mode: str,
    source_agent_kind: str,
    reason: str,
    reason_detail: str,
    source_run_id: Optional[str],
    source_session_id: Optional[str],
    source_checkpoint_id: Optional[str],
    git_head_baseline: Optional[str],
    baseline_file_hashes: Dict[str, str],
    partial_files: Dict[str, str],
    partial_file_hashes: Dict[str, str],
    partial_diff_summary: str,
    source_final_message: str,
    recent_events: Sequence[str],
    verification_summary: Optional[Dict[str, Any]],
    sol_review_feedback: Optional[str],
    human_decision_summary: Optional[str],
) -> str:
    """Deterministic SHA-256 integrity fingerprint over a sanitized cross-provider handoff package."""
    canonical = {
        "project_id": str(project_id),
        "task_id": str(task_id),
        "task_revision": int(task_revision),
        "scope_hash": str(scope_hash),
        "continuation_mode": str(continuation_mode),
        "source_agent_kind": str(source_agent_kind),
        "reason": str(reason),
        "reason_detail": str(reason_detail or ""),
        "source_run_id": str(source_run_id) if source_run_id else None,
        "source_session_id": str(source_session_id) if source_session_id else None,
        "source_checkpoint_id": str(source_checkpoint_id) if source_checkpoint_id else None,
        "git_head_baseline": str(git_head_baseline) if git_head_baseline else None,
        "baseline_file_hashes": {str(k): str(v) for k, v in sorted((baseline_file_hashes or {}).items())},
        "partial_files": {str(k): str(v) for k, v in sorted((partial_files or {}).items())},
        "partial_file_hashes": {str(k): str(v) for k, v in sorted((partial_file_hashes or {}).items())},
        "partial_diff_summary": str(partial_diff_summary or ""),
        "source_final_message": str(source_final_message or ""),
        "recent_events": [str(e) for e in (recent_events or [])],
        "verification_summary": verification_summary,
        "sol_review_feedback": str(sol_review_feedback) if sol_review_feedback else None,
        "human_decision_summary": str(human_decision_summary) if human_decision_summary else None,
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


# Grant statuses that end an authorization for good. Recovery is a fresh owner-signed grant (or policy resume,
# which mints fresh grants), never reactivation of the old row.
_TERMINAL_GRANT_STATUSES = frozenset({"REVOKED", "EXPIRED", "EXHAUSTED"})


# Shown while the owner's stop is saved and obeyed but a file write may still be finishing. Not a stored status.
HOLD_REQUESTED = "HOLD_REQUESTED"
HOLD_CONFIRM_WAIT_SECONDS = 5.0  # how long the owner's request waits for an answer; the stop itself never expires


class ApprovalLockBusyError(RuntimeError):
    """Verified files are being written right now; the caller changed nothing and may try again."""


class ProjectNotComplete(RuntimeError):
    """The project may not be recorded as COMPLETED_VERIFIED: something required is unresolved."""


class ProjectStateStore:
    """Persistent SQLite WAL store for collaborative Luna-Sol project workflows."""

    def __init__(
        self,
        db_path: str | Path,
        *,
        enable_orchestrator_v2_schema: bool = False,
        enforce_private_mode: bool = False,
    ) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        resolved_parent = self.db_path.parent.resolve()
        orch_prefix = str(ORCHESTRATOR_DEDICATED_STATE_ROOT) + os.sep
        self._in_dedicated_orch_root = (
            resolved_parent == ORCHESTRATOR_DEDICATED_STATE_ROOT
            or str(resolved_parent).startswith(orch_prefix)
        )
        self._enforce_private_mode = bool(enforce_private_mode or self._in_dedicated_orch_root)
        if self._enforce_private_mode:
            try:
                os.chmod(str(self.db_path.parent), 0o700)
            except OSError:
                pass
        is_brand_new = (not self.db_path.exists()) or (self.db_path.stat().st_size == 0)
        self._init_schema()
        # Explicit migration boundary:
        # - Pre-existing databases are NEVER silently migrated to the Gap 2B v2 schema on ordinary init.
        # - Brand-new databases (or callers passing enable_orchestrator_v2_schema=True on non-protected DBs)
        #   initialize the additive v2 conversation/stream/event tables and columns explicitly.
        if enable_orchestrator_v2_schema or is_brand_new:
            self.migrate_orchestrator_v2_schema()
        if self._enforce_private_mode:
            self._enforce_db_file_permissions()

    def _enforce_db_file_permissions(self) -> None:
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{self.db_path}{suffix}")
            if p.exists():
                try:
                    os.chmod(str(p), 0o600)
                except OSError:
                    pass

    @staticmethod
    def _table_exists(conn: sqlite3.Connection, table: str) -> bool:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
            (table,),
        ).fetchone()
        return row is not None

    @staticmethod
    def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
        cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        return column in cols

    def has_orchestrator_v2_schema(self) -> bool:
        """Read-only check reporting whether all 5 Gap 2B tables and 2 columns exist in this database."""
        conn = self._connect()
        try:
            required_tables = (
                "conversations",
                "conversation_messages",
                "conversation_task_links",
                "stream_checkpoints",
                "orchestrator_events",
            )
            if not all(self._table_exists(conn, t) for t in required_tables):
                return False
            return (
                self._column_exists(conn, "global_rejection_holds", "clarification_turns_json")
                and self._column_exists(conn, "live_project_authorizations", "grant_category")
            )
        finally:
            conn.close()

    def migrate_orchestrator_v2_schema(self) -> Dict[str, Any]:
        """Explicit, guarded additive migration creating the 5 Gap 2B tables and 2 columns.

        Mechanically blocks migrating any historical benchmark database or legacy pilot database.
        """
        _assert_not_protected_legacy_db_path(self.db_path)
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    conversation_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'ARCHIVED', 'HOLD_CLARIFICATION')),
                    active_hold_id TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS conversation_messages (
                    message_id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    project_id TEXT NOT NULL,
                    seq INTEGER NOT NULL,
                    sender_role TEXT NOT NULL CHECK(sender_role IN ('owner', 'luna', 'sol', 'external_agent', 'system')),
                    sender_actor TEXT NOT NULL,
                    model_id TEXT,
                    turn_type TEXT,
                    response_origin TEXT,
                    status TEXT NOT NULL CHECK(status IN (
                        'STREAMING', 'COMPLETED', 'INTERRUPTED_PARTIAL', 'FAILED', 'CANCELLED_UI_ONLY'
                    )),
                    content_text TEXT NOT NULL DEFAULT '',
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    linked_task_id TEXT,
                    linked_decision_id TEXT,
                    linked_hold_id TEXT,
                    linked_artifact_id TEXT,
                    external_outcome_id TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    UNIQUE (conversation_id, seq),
                    FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS conversation_task_links (
                    conversation_id TEXT NOT NULL,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    message_id TEXT,
                    link_reason TEXT NOT NULL DEFAULT 'referenced',
                    created_at_utc TEXT NOT NULL,
                    PRIMARY KEY (conversation_id, task_id, link_reason),
                    FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS stream_checkpoints (
                    stream_id TEXT PRIMARY KEY,
                    conversation_id TEXT NOT NULL,
                    message_id TEXT NOT NULL,
                    project_id TEXT NOT NULL,
                    external_outcome_id TEXT,
                    provider_request_id TEXT,
                    model_id TEXT,
                    status TEXT NOT NULL CHECK(status IN (
                        'ACTIVE', 'COMPLETED', 'INTERRUPTED', 'ABORTED_UI_DETACHED', 'FAILED'
                    )),
                    last_event_seq INTEGER NOT NULL DEFAULT 0,
                    accumulated_text TEXT NOT NULL DEFAULT '',
                    accumulated_bytes INTEGER NOT NULL DEFAULT 0,
                    ui_stop_requested INTEGER NOT NULL DEFAULT 0,
                    upstream_confirmed_terminated INTEGER NOT NULL DEFAULT 0,
                    error_summary TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(conversation_id),
                    FOREIGN KEY (message_id) REFERENCES conversation_messages(message_id),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS orchestrator_events (
                    event_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    event_id TEXT NOT NULL UNIQUE,
                    project_id TEXT NOT NULL,
                    conversation_id TEXT,
                    message_id TEXT,
                    task_id TEXT,
                    event_type TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'INFO',
                    payload_json TEXT NOT NULL DEFAULT '{}',
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS project_execution_policies (
                    policy_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    workspace_path TEXT NOT NULL,
                    verification_contract_sha256 TEXT NOT NULL DEFAULT '',
                    approved_actions_json TEXT NOT NULL,
                    approved_external_agents_json TEXT NOT NULL DEFAULT '[]',
                    max_total_spend_micro_usd INTEGER NOT NULL,
                    max_request_micro_usd INTEGER NOT NULL,
                    max_total_dispatches INTEGER NOT NULL,
                    max_external_agent_runs INTEGER NOT NULL DEFAULT 0,
                    external_agent_wall_time_seconds INTEGER NOT NULL DEFAULT 180,
                    issued_at_epoch REAL NOT NULL,
                    expires_at_epoch REAL NOT NULL,
                    approved_by TEXT NOT NULL,
                    owner_approval_nonce TEXT NOT NULL,
                    owner_approval_hmac TEXT NOT NULL,
                    approval_note TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'PAUSED', 'REVOKED', 'EXPIRED')),
                    policy_hmac_sha256 TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );
                """
            )
            self._ensure_column(conn, "global_rejection_holds", "clarification_turns_json", "TEXT NOT NULL DEFAULT '[]'")
            self._ensure_column(conn, "live_project_authorizations", "grant_category", "TEXT NOT NULL DEFAULT 'workflow'")
            if conn.in_transaction:
                conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
        if self._enforce_private_mode:
            self._enforce_db_file_permissions()
        return {
            "migrated": True,
            "db_path": str(self.db_path),
            "tables": [
                "conversations",
                "conversation_messages",
                "conversation_task_links",
                "stream_checkpoints",
                "orchestrator_events",
            ],
            "columns": [
                "global_rejection_holds.clarification_turns_json",
                "live_project_authorizations.grant_category",
            ],
        }

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0, isolation_level=None)
        keep_log_between_connections(conn)  # durability unchanged: WAL + synchronous=FULL below
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=FULL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    @contextmanager
    def approval_lock(self, *, timeout_seconds: float = 60.0) -> Iterator[None]:
        """Puts withdrawing a permission and writing verified files into one order, across threads and processes.

        File promotion holds it from its last permission check until the task is recorded as completed.
        Withdrawing holds it while it ends the permission. So a withdrawal lands entirely before a promotion
        (which then writes nothing) or entirely after it. The OS releases the lock if its holder dies.
        Not re-entrant: never withdraw from code that runs inside a promotion.
        """
        fd = open_nofollow(  # POSIX: O_NOFOLLOW | O_CLOEXEC as before; Windows: reparse-point checks
            self.db_path.with_name(f".{self.db_path.name}.approval.lock"),
            os.O_RDWR | os.O_CREAT,
            0o600,
        )
        try:
            deadline = time.monotonic() + float(timeout_seconds)
            while True:
                try:
                    lock_fd(fd, exclusive=True, blocking=False)
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        raise ApprovalLockBusyError(
                            "Deciplain is still writing verified files for this project, so nothing was changed. Try again."
                        ) from None
                    time.sleep(0.02)
            yield
        finally:
            os.close(fd)

    @staticmethod
    def _ensure_column(conn: sqlite3.Connection, table: str, column: str, col_def: str) -> None:
        cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def};")

    def _init_schema(self) -> None:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS projects (
                    project_id TEXT PRIMARY KEY,
                    objective TEXT NOT NULL,
                    constraints_json TEXT NOT NULL,
                    workspace_path TEXT NOT NULL,
                    status TEXT NOT NULL,
                    operator_run_state TEXT NOT NULL DEFAULT 'RUNNING',
                    plan_revision INTEGER NOT NULL DEFAULT 0,
                    plan_hash TEXT NOT NULL DEFAULT '',
                    active_luna_model TEXT NOT NULL,
                    active_sol_model TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    final_report_json TEXT
                );

                CREATE TABLE IF NOT EXISTS tasks (
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL,
                    assigned_role TEXT NOT NULL,
                    dependencies_json TEXT NOT NULL,
                    scope_paths_json TEXT NOT NULL,
                    prerequisites_json TEXT NOT NULL,
                    requires_human_approval INTEGER NOT NULL DEFAULT 0,
                    approval_gate_type TEXT,
                    status TEXT NOT NULL,
                    task_revision INTEGER NOT NULL DEFAULT 1,
                    scope_hash TEXT NOT NULL DEFAULT '',
                    execution_count INTEGER NOT NULL DEFAULT 0,
                    correction_count INTEGER NOT NULL DEFAULT 0,
                    assigned_model_id TEXT,
                    recommended_execution_agent TEXT,
                    latest_artifact_id TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    completed_at_utc TEXT,
                    PRIMARY KEY (project_id, task_id),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS model_artifacts (
                    artifact_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT,
                    role TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    turn_type TEXT NOT NULL,
                    response_origin TEXT NOT NULL,
                    source_reference TEXT,
                    decision_summary TEXT NOT NULL,
                    payload_text TEXT NOT NULL,
                    content_sha256 TEXT NOT NULL,
                    reviewed_artifact_id TEXT,
                    reviewed_artifact_sha256 TEXT,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS verification_results (
                    verification_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    artifact_id TEXT NOT NULL,
                    artifact_sha256 TEXT NOT NULL DEFAULT '',
                    turn_index INTEGER NOT NULL,
                    verifier_kind TEXT NOT NULL,
                    passed INTEGER NOT NULL,
                    apply_status TEXT NOT NULL,
                    test_passed_count INTEGER NOT NULL,
                    test_total_count INTEGER NOT NULL,
                    regression_count INTEGER NOT NULL,
                    security_checks_passed INTEGER NOT NULL,
                    blockers_json TEXT NOT NULL,
                    sanitized_feedback TEXT NOT NULL,
                    details_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS correction_history (
                    correction_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    turn_index INTEGER NOT NULL,
                    trigger_verification_id TEXT NOT NULL,
                    sanitized_feedback TEXT NOT NULL,
                    result_artifact_id TEXT NOT NULL,
                    result_verification_id TEXT NOT NULL,
                    resolved INTEGER NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS human_decisions (
                    decision_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    gate_type TEXT NOT NULL,
                    prompt_summary TEXT NOT NULL,
                    question_context_json TEXT NOT NULL DEFAULT '{}',
                    consequences_text TEXT NOT NULL DEFAULT '',
                    bound_task_revision INTEGER NOT NULL DEFAULT 1,
                    bound_scope_hash TEXT NOT NULL DEFAULT '',
                    bound_artifact_id TEXT,
                    bound_artifact_sha256 TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED', 'STALE_REJECTED')),
                    requested_at_epoch REAL NOT NULL,
                    requested_at_utc TEXT NOT NULL,
                    resolved_at_utc TEXT,
                    resolved_by TEXT,
                    decision_note TEXT,
                    timeout_alert_emitted INTEGER NOT NULL DEFAULT 0,
                    UNIQUE (project_id, task_id, gate_type, bound_task_revision, bound_scope_hash, bound_artifact_sha256),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS operator_alerts (
                    alert_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT,
                    alert_code TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    details_json TEXT NOT NULL,
                    acknowledged INTEGER NOT NULL DEFAULT 0,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS recovery_checkpoints (
                    checkpoint_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    step_number INTEGER NOT NULL,
                    phase TEXT NOT NULL,
                    active_task_id TEXT,
                    state_snapshot_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS global_rejection_holds (
                    hold_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'HOLD_ACTIVE',
                        'CLARIFICATION_RECORDED',
                        'UPDATED_PLAN_PROPOSED',
                        'AUTHORIZED_TO_RESUME'
                    )),
                    trigger_statement TEXT NOT NULL,
                    triggered_by TEXT NOT NULL,
                    triggered_at_epoch REAL NOT NULL,
                    triggered_at_utc TEXT NOT NULL,
                    clarification_question TEXT NOT NULL,
                    owner_clarification TEXT,
                    changed_requirements_json TEXT NOT NULL DEFAULT '[]',
                    quiesced_in_flight_tasks_json TEXT NOT NULL DEFAULT '[]',
                    preserved_external_outcomes_json TEXT NOT NULL DEFAULT '[]',
                    affected_tasks_json TEXT NOT NULL DEFAULT '[]',
                    affected_artifacts_json TEXT NOT NULL DEFAULT '[]',
                    affected_approvals_json TEXT NOT NULL DEFAULT '[]',
                    affected_dependencies_json TEXT NOT NULL DEFAULT '[]',
                    updated_understanding_json TEXT,
                    updated_plan_json TEXT,
                    resume_authorized_by TEXT,
                    resume_authorized_at_utc TEXT,
                    resume_note TEXT,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS model_route_state (
                    project_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    quality_rank INTEGER NOT NULL,
                    availability_status TEXT NOT NULL,
                    consecutive_recoverable_failures INTEGER NOT NULL DEFAULT 0,
                    total_attempts INTEGER NOT NULL DEFAULT 0,
                    attempt_history_json TEXT NOT NULL DEFAULT '[]',
                    active_incident_id TEXT,
                    recovery_status TEXT NOT NULL DEFAULT 'NONE' CHECK(recovery_status IN (
                        'NONE', 'RECOVERY_REQUESTED', 'RECOVERY_VERIFIED', 'RESTORED'
                    )),
                    pending_primary_restore INTEGER NOT NULL DEFAULT 0,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (project_id, role, model_id),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS model_incidents (
                    incident_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'OPEN', 'RECOVERY_REQUESTED', 'RECOVERY_VERIFIED', 'RESOLVED'
                    )),
                    availability_status TEXT NOT NULL,
                    failover_model_id TEXT,
                    blocked_without_fallback INTEGER NOT NULL DEFAULT 0,
                    attempt_count INTEGER NOT NULL,
                    attempt_history_json TEXT NOT NULL,
                    support_report_json TEXT NOT NULL,
                    preserved_task_id TEXT,
                    preserved_checkpoint_id TEXT,
                    recovery_requested_by TEXT,
                    recovery_requested_at_utc TEXT,
                    recovery_note TEXT,
                    recovery_authorized_by TEXT,
                    recovery_verification_json TEXT,
                    restored_at_utc TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_outcomes (
                    outcome_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT,
                    role TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    attempt_id TEXT NOT NULL,
                    provider_request_id TEXT,
                    outcome_status TEXT NOT NULL CHECK(outcome_status IN (
                        'DISPATCH_PENDING', 'COMMITTED', 'UNRESOLVED_LIABILITY',
                        'RECONCILED_ZERO_COST', 'RECONCILED_COMMITTED'
                    )),
                    reserved_micro_usd INTEGER NOT NULL DEFAULT 0,
                    actual_billed_micro_usd INTEGER,
                    details_json TEXT NOT NULL DEFAULT '{}',
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS promotion_journals (
                    journal_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    task_revision INTEGER NOT NULL,
                    scope_hash TEXT NOT NULL,
                    artifact_id TEXT NOT NULL,
                    artifact_sha256 TEXT NOT NULL,
                    verification_id TEXT NOT NULL,
                    review_artifact_id TEXT,
                    review_artifact_sha256 TEXT,
                    failure_reason TEXT,
                    status TEXT NOT NULL CHECK(status IN (
                        'STAGING', 'APPLYING', 'APPLIED_PENDING_DB_COMMIT', 'COMMITTED', 'ROLLED_BACK'
                    )),
                    backup_dir TEXT NOT NULL,
                    file_manifest_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS live_project_authorizations (
                    grant_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    workspace_path TEXT NOT NULL,
                    approved_actions_json TEXT NOT NULL,
                    approved_model_routes_json TEXT NOT NULL,
                    plan_revision INTEGER NOT NULL,
                    plan_hash TEXT NOT NULL,
                    max_spend_micro_usd INTEGER NOT NULL,
                    max_request_micro_usd INTEGER NOT NULL,
                    max_dispatch_count INTEGER NOT NULL,
                    cumulative_max_dispatches INTEGER NOT NULL DEFAULT 0,
                    dispatches_used INTEGER NOT NULL DEFAULT 0,
                    issued_at_epoch REAL NOT NULL,
                    expires_at_epoch REAL NOT NULL,
                    approved_by TEXT NOT NULL,
                    owner_approval_nonce TEXT NOT NULL,
                    owner_approval_hmac TEXT NOT NULL,
                    approval_note TEXT NOT NULL DEFAULT '',
                    grant_hmac_sha256 TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'REVOKED', 'EXHAUSTED', 'EXPIRED')),
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS dispatch_telemetry (
                    telemetry_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT,
                    task_revision INTEGER,
                    role TEXT NOT NULL,
                    model_id TEXT NOT NULL,
                    endpoint TEXT NOT NULL,
                    turn_type TEXT NOT NULL,
                    attempt_index INTEGER NOT NULL,
                    grant_id TEXT,
                    reservation_id TEXT,
                    external_outcome_id TEXT,
                    http_status INTEGER,
                    completed INTEGER NOT NULL,
                    provider_request_id TEXT,
                    settlement_status TEXT NOT NULL,
                    reserved_micro_usd INTEGER NOT NULL DEFAULT 0,
                    actual_billed_micro_usd INTEGER,
                    redacted_diagnostics_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_authorizations (
                    grant_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    workspace_path TEXT NOT NULL,
                    approved_agent_kinds_json TEXT NOT NULL,
                    plan_revision INTEGER NOT NULL,
                    plan_hash TEXT NOT NULL,
                    max_runs INTEGER NOT NULL,
                    cumulative_max_runs INTEGER NOT NULL DEFAULT 0,
                    runs_used INTEGER NOT NULL DEFAULT 0,
                    allow_dirty_git INTEGER NOT NULL DEFAULT 0,
                    issued_at_epoch REAL NOT NULL,
                    expires_at_epoch REAL NOT NULL,
                    approved_by TEXT NOT NULL,
                    owner_approval_nonce TEXT NOT NULL,
                    owner_approval_hmac TEXT NOT NULL,
                    approval_note TEXT NOT NULL DEFAULT '',
                    grant_hmac_sha256 TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'REVOKED', 'EXHAUSTED', 'EXPIRED')),
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_runs (
                    run_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    task_revision INTEGER NOT NULL,
                    agent_kind TEXT NOT NULL,
                    grant_id TEXT,
                    status TEXT NOT NULL,
                    session_id TEXT,
                    resume_session_id TEXT,
                    pid INTEGER,
                    exit_code INTEGER,
                    usage_limit_detected INTEGER NOT NULL DEFAULT 0,
                    usage_limit_reset_hint TEXT,
                    git_head_before TEXT,
                    git_head_after TEXT,
                    command_argv_json TEXT NOT NULL DEFAULT '[]',
                    modified_files_json TEXT NOT NULL DEFAULT '[]',
                    unauthorized_paths_json TEXT NOT NULL DEFAULT '[]',
                    error_message TEXT,
                    started_at_utc TEXT NOT NULL,
                    finished_at_utc TEXT,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_events (
                    event_id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    project_id TEXT NOT NULL,
                    seq INTEGER NOT NULL,
                    event_type TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    raw_redacted_json TEXT NOT NULL,
                    session_id TEXT,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_sessions (
                    session_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    agent_kind TEXT NOT NULL,
                    last_run_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    resumable INTEGER NOT NULL DEFAULT 1,
                    checkpoint_id TEXT,
                    usage_limit_reset_hint TEXT,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_availability (
                    project_id TEXT NOT NULL,
                    agent_kind TEXT NOT NULL,
                    preferred_rank INTEGER NOT NULL DEFAULT 1,
                    status TEXT NOT NULL CHECK(status IN (
                        'AVAILABLE', 'USAGE_LIMITED', 'UNAVAILABLE', 'RECOVERY_REQUESTED', 'RECOVERY_VERIFIED'
                    )),
                    reason TEXT NOT NULL DEFAULT '',
                    reset_hint TEXT,
                    reset_at_epoch REAL,
                    last_run_id TEXT,
                    last_error TEXT,
                    unavailable_since_utc TEXT,
                    recovery_requested_by TEXT,
                    recovery_requested_at_utc TEXT,
                    recovery_note TEXT,
                    recovery_verified_by TEXT,
                    recovery_verified_at_utc TEXT,
                    recovery_verification_json TEXT,
                    pending_preferred_restore INTEGER NOT NULL DEFAULT 0,
                    restored_at_utc TEXT,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (project_id, agent_kind),
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS external_agent_handoffs (
                    handoff_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    task_revision INTEGER NOT NULL,
                    scope_hash TEXT NOT NULL,
                    continuation_mode TEXT NOT NULL DEFAULT 'CROSS_PROVIDER_STRUCTURED_HANDOFF',
                    source_agent_kind TEXT NOT NULL,
                    target_agent_kind TEXT,
                    reason TEXT NOT NULL,
                    reason_detail TEXT NOT NULL DEFAULT '',
                    source_run_id TEXT,
                    source_session_id TEXT,
                    source_checkpoint_id TEXT,
                    git_head_baseline TEXT,
                    baseline_file_hashes_json TEXT NOT NULL DEFAULT '{}',
                    partial_files_json TEXT NOT NULL DEFAULT '{}',
                    partial_file_hashes_json TEXT NOT NULL DEFAULT '{}',
                    partial_diff_summary TEXT NOT NULL DEFAULT '',
                    source_final_message TEXT NOT NULL DEFAULT '',
                    recent_events_json TEXT NOT NULL DEFAULT '[]',
                    verification_summary_json TEXT,
                    sol_review_feedback TEXT,
                    human_decision_summary TEXT,
                    package_sha256 TEXT NOT NULL,
                    status TEXT NOT NULL CHECK(status IN (
                        'PENDING', 'CLAIMED', 'COMPLETED', 'SUPERSEDED', 'STALE_REJECTED', 'CONFLICT_BLOCKED', 'CANCELLED'
                    )),
                    claimed_by_run_id TEXT,
                    claimed_by_agent_kind TEXT,
                    completed_by_run_id TEXT,
                    rejection_reason TEXT,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS service_workers (
                    worker_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    pid INTEGER NOT NULL,
                    status TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    external_agent_config_json TEXT NOT NULL DEFAULT '{}',
                    current_task_id TEXT,
                    idle_reason TEXT,
                    cycles_completed INTEGER NOT NULL DEFAULT 0,
                    steps_executed INTEGER NOT NULL DEFAULT 0,
                    last_action TEXT,
                    last_error TEXT,
                    started_at_utc TEXT NOT NULL,
                    heartbeat_at_utc TEXT NOT NULL,
                    stopped_at_utc TEXT,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );

                CREATE TABLE IF NOT EXISTS service_events (
                    event_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    worker_id TEXT,
                    event_type TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    details_json TEXT NOT NULL DEFAULT '{}',
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                );
                """
            )
            # Safe additive upgrades if an existing Phase 2A/2B SQLite DB is opened
            self._ensure_column(conn, "projects", "operator_run_state", "TEXT NOT NULL DEFAULT 'RUNNING'")
            self._ensure_column(conn, "projects", "plan_revision", "INTEGER NOT NULL DEFAULT 0")
            self._ensure_column(conn, "projects", "plan_hash", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "live_project_authorizations", "cumulative_max_dispatches", "INTEGER NOT NULL DEFAULT 0")
            self._ensure_column(conn, "tasks", "task_revision", "INTEGER NOT NULL DEFAULT 1")
            self._ensure_column(conn, "tasks", "scope_hash", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "tasks", "scheduled_correction_count", "INTEGER NOT NULL DEFAULT 0")
            self._ensure_column(conn, "tasks", "recommended_execution_agent", "TEXT")
            self._ensure_column(conn, "verification_results", "artifact_sha256", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "human_decisions", "question_context_json", "TEXT NOT NULL DEFAULT '{}'")
            self._ensure_column(conn, "human_decisions", "consequences_text", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "human_decisions", "bound_task_revision", "INTEGER NOT NULL DEFAULT 1")
            self._ensure_column(conn, "human_decisions", "bound_scope_hash", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "human_decisions", "bound_artifact_id", "TEXT")
            self._ensure_column(conn, "human_decisions", "bound_artifact_sha256", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "external_agent_runs", "handoff_id", "TEXT")
            self._ensure_column(conn, "external_agent_runs", "continuation_mode", "TEXT NOT NULL DEFAULT 'FRESH'")
            self._ensure_column(conn, "external_agent_runs", "staging_dir_path", "TEXT")
            # What each run asked for and what the executor itself reported (None = not reported).
            for col in ("requested_model_id", "reported_model_id", "provider_status", "usage_json", "billing_note",
                        "execution_origin", "routing_decision_id"):
                self._ensure_column(conn, "external_agent_runs", col, "TEXT")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS executor_routing_decisions (
                    decision_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    task_id TEXT NOT NULL,
                    task_revision INTEGER NOT NULL,
                    attempt_seq INTEGER NOT NULL,
                    chosen_agent_kind TEXT,
                    chosen_model_id TEXT,
                    model_basis TEXT NOT NULL,
                    basis TEXT NOT NULL,
                    provisional INTEGER NOT NULL,
                    category TEXT NOT NULL,
                    complexity TEXT NOT NULL,
                    explanation TEXT NOT NULL,
                    decision_json TEXT NOT NULL,
                    inputs_sha256 TEXT NOT NULL,
                    trigger TEXT NOT NULL,
                    run_id TEXT,
                    outcome TEXT NOT NULL DEFAULT 'SELECTED',
                    outcome_detail TEXT NOT NULL DEFAULT '',
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    FOREIGN KEY (project_id) REFERENCES projects(project_id)
                )
                """
            )
            self._ensure_column(conn, "model_artifacts", "reviewed_artifact_id", "TEXT")
            self._ensure_column(conn, "model_artifacts", "reviewed_artifact_sha256", "TEXT")
            self._ensure_column(conn, "promotion_journals", "review_artifact_id", "TEXT")
            self._ensure_column(conn, "promotion_journals", "review_artifact_sha256", "TEXT")
            self._ensure_column(conn, "promotion_journals", "failure_reason", "TEXT")
            if conn.in_transaction:
                conn.execute("COMMIT;")
        finally:
            conn.close()

    # ---------------- Projects ----------------

    def create_or_load_project(
        self,
        *,
        project_id: str,
        objective: str,
        constraints: Sequence[str],
        workspace_path: str,
        active_luna_model: str,
        active_sol_model: str,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            if row is None:
                conn.execute(
                    """
                    INSERT INTO projects (
                        project_id, objective, constraints_json, workspace_path,
                        status, active_luna_model, active_sol_model, created_at_utc, updated_at_utc
                    ) VALUES (?, ?, ?, ?, 'INITIALIZED', ?, ?, ?, ?)
                    """,
                    (
                        project_id,
                        objective,
                        json.dumps(list(constraints)),
                        str(workspace_path),
                        active_luna_model,
                        active_sol_model,
                        now,
                        now,
                    ),
                )
                row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_project(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_project(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            return self._decode_project(dict(row)) if row else None
        finally:
            conn.close()

    def update_project_objective(
        self,
        project_id: str,
        objective: str,
        *,
        only_if_empty: bool = False,
    ) -> Optional[Dict[str, Any]]:
        """Updates `projects.objective` cleanly without any schema migration."""
        clean_obj = str(objective or "").strip()
        if not clean_obj:
            return self.get_project(project_id)
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            if row is None:
                conn.execute("ROLLBACK;")
                return None
            existing_obj = str(row["objective"] or "").strip()
            if only_if_empty and existing_obj:
                conn.execute("COMMIT;")
                return self._decode_project(dict(row))
            conn.execute(
                "UPDATE projects SET objective = ?, updated_at_utc = ? WHERE project_id = ?",
                (clean_obj, now, project_id),
            )
            updated = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_project(dict(updated)) if updated else None
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_project_status(
        self,
        project_id: str,
        status: str,
        *,
        final_report: Optional[Dict[str, Any]] = None,
        active_luna_model: Optional[str] = None,
        active_sol_model: Optional[str] = None,
    ) -> None:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            if status == "COMPLETED_VERIFIED":
                blockers = self._completion_blockers(conn, project_id)
                if blockers:
                    raise ProjectNotComplete("PROJECT_COMPLETION_BLOCKED: " + "; ".join(b["detail"] for b in blockers)[:600])
            updates = ["status = ?", "updated_at_utc = ?"]
            params: List[Any] = [status, now]
            if final_report is not None:
                updates.append("final_report_json = ?")
                params.append(json.dumps(final_report))
            if active_luna_model is not None:
                updates.append("active_luna_model = ?")
                params.append(active_luna_model)
            if active_sol_model is not None:
                updates.append("active_sol_model = ?")
                params.append(active_sol_model)
            params.append(project_id)
            conn.execute(
                f"UPDATE projects SET {', '.join(updates)} WHERE project_id = ?",
                tuple(params),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def project_completion_blockers(self, project_id: str) -> List[Dict[str, str]]:
        """Why the project may not be called COMPLETED_VERIFIED; empty only if nothing required is unresolved."""
        conn = self._connect()
        try:
            return self._completion_blockers(conn, project_id)
        finally:
            conn.close()

    def _completion_blockers(self, conn: sqlite3.Connection, project_id: str) -> List[Dict[str, str]]:
        out: List[Dict[str, str]] = []

        def block(code: str, ref: str, detail: str, state: str = "") -> None:
            out.append({"code": code, "ref": ref, "detail": detail, "state": state})

        tasks = conn.execute("SELECT * FROM tasks WHERE project_id = ? ORDER BY rowid", (project_id,)).fetchall()
        if not any(t["status"] == "COMPLETED" for t in tasks):
            block("NO_COMPLETED_TASK", "", "no task is completed")
        for t in tasks:
            if t["status"] == "SUPERSEDED":
                continue
            if t["status"] != "COMPLETED":
                block("TASK_UNFINISHED", t["task_id"], f"task {t['task_id']} is {t['status']}")
            elif conn.execute(
                "SELECT 1 FROM verification_results WHERE project_id = ? AND task_id = ? AND passed = 1 AND (? IS NULL OR artifact_id = ?)",
                (project_id, t["task_id"], t["latest_artifact_id"], t["latest_artifact_id"]),
            ).fetchone() is None:
                block("TASK_UNVERIFIED", t["task_id"], f"task {t['task_id']} has no passing verification")
        for e in self._pending_evaluations(conn, project_id):
            block("EVALUATION_PENDING", e["task_id"], f"task {e['task_id']} is waiting for its evaluation")

        latest: Dict[Tuple[str, str], sqlite3.Row] = {}
        if self._table_exists(conn, "work_items"):
            for i in conn.execute("SELECT * FROM work_items WHERE project_id = ? ORDER BY seq, rowid", (project_id,)).fetchall():
                latest[(i["source"], i["source_ref"])] = i
        for i in latest.values():
            if i["status"] not in ("COMPLETED_VERIFIED", "WITHDRAWN", "SUPERSEDED"):
                block("WORK_ITEM_UNFINISHED", i["work_item_id"], f"'{i['title']}' is {i['status']}", i["status"])

        # What the owner's latest approval includes stays required until a new one, even if its work item is gone or the
        # approval was withdrawn: stopped work is not finished work.
        # Tasks the owner left out of the approval (for example on hold) are not.
        approval = (
            conn.execute("SELECT decision_json FROM project_approvals WHERE project_id = ? ORDER BY rowid DESC LIMIT 1", (project_id,)).fetchone()
            if self._table_exists(conn, "project_approvals")
            else None
        )
        if approval is not None:
            try:
                snap = json.loads(approval["decision_json"])["snapshot"]
                required = [("notion", t["page_id"], t["title"]) for t in snap["tasks"] if t["state"] == "INCLUDED"]
                if snap["brief"]["as_task"]:
                    required.append(("deciplain", f"brief:{snap['notion']['brief_page_id']}", snap["notion"]["title"]))
            except (KeyError, TypeError, ValueError):
                required = []
                block("APPROVAL_UNREADABLE", "", "the approved task list cannot be read")
            for source, ref, title in required:
                item = latest.get((source, ref))
                if item is None:
                    block("APPROVED_TASK_NOT_STARTED", ref, f"approved task '{title}' has not started")
                elif item["status"] in ("WITHDRAWN", "SUPERSEDED"):
                    block("APPROVED_TASK_WITHDRAWN", ref, f"approved task '{title}' was stopped before it was verified")

        for oid in self._blocking_liabilities(conn, project_id, conversation_key=None):
            block("UNRESOLVED_LIABILITY", oid, f"the charge of request {oid} is not confirmed")
        if conn.execute(
            "SELECT 1 FROM global_rejection_holds WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME'", (project_id,)
        ).fetchone() is not None:
            block("PROJECT_ON_HOLD", "", "the project is on hold")
        return out

    @staticmethod
    def _decode_project(row: Dict[str, Any]) -> Dict[str, Any]:
        row["constraints"] = json.loads(row.pop("constraints_json"))
        fr = row.pop("final_report_json", None)
        row["final_report"] = json.loads(fr) if fr else None
        row["operator_run_state"] = row.get("operator_run_state") or "RUNNING"
        row["plan_revision"] = int(row.get("plan_revision") or 0)
        row["plan_hash"] = row.get("plan_hash") or ""
        return row

    @staticmethod
    def compute_plan_hash(tasks: Sequence[Dict[str, Any]]) -> str:
        canonical = [
            {
                "task_id": str(t["task_id"]),
                "task_revision": int(t.get("task_revision", 1)),
                "scope_hash": str(t.get("scope_hash") or compute_task_scope_hash(
                    title=str(t["title"]),
                    description=str(t["description"]),
                    assigned_role=str(t["assigned_role"]),
                    dependencies=list(t.get("dependencies") or []),
                    scope_paths=list(t.get("scope_paths") or []),
                    prerequisites=list(t.get("prerequisites") or []),
                    requires_human_approval=bool(t.get("requires_human_approval")),
                    approval_gate_type=t.get("approval_gate_type"),
                )),
            }
            for t in sorted(tasks, key=lambda x: str(x["task_id"]))
        ]
        raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
        return hashlib.sha256(raw).hexdigest()

    def set_operator_run_state(self, project_id: str, run_state: str) -> Dict[str, Any]:
        norm = run_state.strip().upper()
        if norm not in VALID_OPERATOR_RUN_STATES:
            raise ValueError(f"Invalid operator_run_state {run_state!r}; expected {sorted(VALID_OPERATOR_RUN_STATES)}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                "UPDATE projects SET operator_run_state = ?, updated_at_utc = ? WHERE project_id = ?",
                (norm, now, project_id),
            )
            row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            if row is None:
                raise KeyError(f"Project {project_id!r} not found")
            conn.execute("COMMIT;")
            return self._decode_project(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Tasks ----------------

    @staticmethod
    def _insert_planned_task_row(
        conn: sqlite3.Connection, project_id: str, t: Dict[str, Any], now: str
    ) -> None:
        """Inserts one validated planned task row as PENDING / task_revision 1 (shared by initial and appended plans)."""
        deps = list(t.get("dependencies") or [])
        scope = list(t.get("scope_paths") or [])
        prereqs = list(t.get("prerequisites") or [])
        req_app = bool(t.get("requires_human_approval"))
        gate_type = t.get("approval_gate_type")
        rec_exec_agent = (
            str(t.get("recommended_execution_agent")).strip().lower()
            if t.get("recommended_execution_agent")
            else None
        )
        scope_hash = compute_task_scope_hash(
            title=str(t["title"]),
            description=str(t["description"]),
            assigned_role=str(t["assigned_role"]),
            dependencies=deps,
            scope_paths=scope,
            prerequisites=prereqs,
            requires_human_approval=req_app,
            approval_gate_type=gate_type,
        )
        conn.execute(
            """
            INSERT INTO tasks (
                project_id, task_id, title, description, assigned_role,
                dependencies_json, scope_paths_json, prerequisites_json,
                requires_human_approval, approval_gate_type, status,
                task_revision, scope_hash,
                execution_count, correction_count, recommended_execution_agent,
                created_at_utc, updated_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 1, ?, 0, 0, ?, ?, ?)
            """,
            (
                project_id,
                str(t["task_id"]),
                str(t["title"]),
                str(t["description"]),
                str(t["assigned_role"]),
                json.dumps(deps),
                json.dumps(scope),
                json.dumps(prereqs),
                1 if req_app else 0,
                gate_type,
                scope_hash,
                rec_exec_agent,
                now,
                now,
            ),
        )

    def append_planned_tasks(
        self,
        project_id: str,
        tasks: Sequence[Dict[str, Any]],
        *,
        extra_statements: Sequence[Tuple[str, Sequence[Any]]] = (),
        guard_queries: Sequence[Tuple[str, Sequence[Any]]] = (),
    ) -> Dict[str, Any]:
        """Atomically appends a validated task group to an EXISTING plan as a new plan revision.

        Used for continuous work intake (one appended group per backlog work item). Existing tasks,
        their statuses, revisions, approvals and evidence are never modified. The plan revision is
        bumped and the plan hash recomputed over ALL tasks in the same transaction, so revision-bound
        grants re-derive exactly as they do after a replan. `extra_statements` run inside the same
        transaction (e.g. linking the work item to its tasks) so a crash can never leave a half-linked plan.
        Every `guard_queries` entry must return a row whose first column is truthy, otherwise nothing is
        written (e.g. the work item was withdrawn while Sol was planning it).
        """
        if not tasks:
            raise ValueError("append_planned_tasks requires at least one task.")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            for gsql, gparams in guard_queries:
                grow = conn.execute(gsql, tuple(gparams)).fetchone()
                if grow is None or not grow[0]:
                    raise ValueError(f"APPEND_GUARD_FAILED: {gsql.strip()[:120]}")
            existing_ids = {
                r["task_id"]
                for r in conn.execute("SELECT task_id FROM tasks WHERE project_id = ?", (project_id,)).fetchall()
            }
            new_ids = [str(t["task_id"]) for t in tasks]
            clash = sorted(set(new_ids) & existing_ids)
            if clash or len(set(new_ids)) != len(new_ids):
                raise ValueError(f"APPENDED_TASK_ID_CONFLICT: {clash or new_ids}")
            for t in tasks:
                self._insert_planned_task_row(conn, project_id, t, now)
            for sql, params in extra_statements:
                conn.execute(sql, tuple(params))
            rows = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? ORDER BY rowid ASC", (project_id,)
            ).fetchall()
            decoded = [self._decode_task(dict(r)) for r in rows]
            p_hash = self.compute_plan_hash(decoded)
            conn.execute(
                "UPDATE projects SET plan_revision = plan_revision + 1, plan_hash = ?, updated_at_utc = ? WHERE project_id = ?",
                (p_hash, now, project_id),
            )
            prow = conn.execute(
                "SELECT plan_revision FROM projects WHERE project_id = ?", (project_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            appended = [t for t in decoded if t["task_id"] in set(new_ids)]
            return {
                "appended_tasks": appended,
                "plan_revision": int(prow["plan_revision"]) if prow else None,
                "plan_hash": p_hash,
            }
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def save_planned_tasks(self, project_id: str, tasks: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Persists validated planned tasks idempotently (does not overwrite on restart)."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute(
                "SELECT COUNT(*) AS c FROM tasks WHERE project_id = ?", (project_id,)
            ).fetchone()["c"]
            if existing == 0 and tasks:
                for t in tasks:
                    self._insert_planned_task_row(conn, project_id, t, now)
            rows = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? ORDER BY rowid ASC", (project_id,)
            ).fetchall()
            decoded = [self._decode_task(dict(r)) for r in rows]
            if existing == 0 and decoded:
                p_hash = self.compute_plan_hash(decoded)
                conn.execute(
                    "UPDATE projects SET plan_revision = plan_revision + 1, plan_hash = ?, updated_at_utc = ? WHERE project_id = ?",
                    (p_hash, now, project_id),
                )
            conn.execute("COMMIT;")
            return decoded
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_tasks(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? ORDER BY rowid ASC", (project_id,)
            ).fetchall()
            return [self._decode_task(dict(r)) for r in rows]
        finally:
            conn.close()

    def get_task(self, project_id: str, task_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            return self._decode_task(dict(row)) if row else None
        finally:
            conn.close()

    def update_task_definition(
        self,
        project_id: str,
        task_id: str,
        *,
        title: Optional[str] = None,
        description: Optional[str] = None,
        assigned_role: Optional[str] = None,
        dependencies: Optional[Sequence[str]] = None,
        scope_paths: Optional[Sequence[str]] = None,
        prerequisites: Optional[Sequence[str]] = None,
        requires_human_approval: Optional[bool] = None,
        approval_gate_type: Optional[str] = None,
        reset_to_pending: bool = False,
        allow_reopen_completed: bool = False,
    ) -> Dict[str, Any]:
        """Updates a task definition, increments task_revision, and recomputes scope_hash.

        Automatically invalidates any previously granted approval bound to the old revision/hash
        when validated by the scheduler or promotion guard.
        """
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            if row is None:
                raise KeyError(f"Task {task_id!r} not found in project {project_id!r}")
            if row["status"] == "COMPLETED" and reset_to_pending and not allow_reopen_completed:
                raise RuntimeError(
                    f"Cannot reopen COMPLETED task {task_id!r} without explicit authorized plan revision."
                )
            cur = self._decode_task(dict(row))
            new_title = str(title) if title is not None else cur["title"]
            new_desc = str(description) if description is not None else cur["description"]
            new_role = str(assigned_role) if assigned_role is not None else cur["assigned_role"]
            new_deps = list(dependencies) if dependencies is not None else cur["dependencies"]
            new_scope = list(scope_paths) if scope_paths is not None else cur["scope_paths"]
            new_prereqs = list(prerequisites) if prerequisites is not None else cur["prerequisites"]
            new_req = bool(requires_human_approval) if requires_human_approval is not None else cur["requires_human_approval"]
            new_gate = approval_gate_type if approval_gate_type is not None else cur["approval_gate_type"]
            new_rev = int(cur.get("task_revision", 1)) + 1
            new_hash = compute_task_scope_hash(
                title=new_title,
                description=new_desc,
                assigned_role=new_role,
                dependencies=new_deps,
                scope_paths=new_scope,
                prerequisites=new_prereqs,
                requires_human_approval=new_req,
                approval_gate_type=new_gate,
            )
            new_status = "PENDING" if reset_to_pending else cur["status"]
            new_completed_at = None if reset_to_pending else cur["completed_at_utc"]
            conn.execute(
                """
                UPDATE tasks
                SET title = ?, description = ?, assigned_role = ?,
                    dependencies_json = ?, scope_paths_json = ?, prerequisites_json = ?,
                    requires_human_approval = ?, approval_gate_type = ?,
                    task_revision = ?, scope_hash = ?, status = ?, completed_at_utc = ?,
                    updated_at_utc = ?
                WHERE project_id = ? AND task_id = ?
                """,
                (
                    new_title,
                    new_desc,
                    new_role,
                    json.dumps(new_deps),
                    json.dumps(new_scope),
                    json.dumps(new_prereqs),
                    1 if new_req else 0,
                    new_gate,
                    new_rev,
                    new_hash,
                    new_status,
                    new_completed_at,
                    now,
                    project_id,
                    task_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_task(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def start_task_execution(self, project_id: str, task_id: str, model_id: str) -> Dict[str, Any]:
        """Atomically claims a non-completed task and increments execution_count."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            active_hold = conn.execute(
                "SELECT hold_id, status FROM global_rejection_holds WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME' LIMIT 1",
                (project_id,),
            ).fetchone()
            if active_hold is not None:
                raise RuntimeError(
                    f"Cannot start task {task_id!r} while GLOBAL_HUMAN_REJECTION_HOLD "
                    f"({active_hold['hold_id']}, status={active_hold['status']}) is active."
                )
            row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            if row is None:
                raise KeyError(f"Task {task_id!r} not found in project {project_id!r}")
            if row["status"] == "COMPLETED":
                raise RuntimeError(
                    f"Idempotency violation blocked: task {task_id!r} is already COMPLETED "
                    f"(execution_count={row['execution_count']}) and MUST NOT execute twice."
                )
            conn.execute(
                """
                UPDATE tasks
                SET status = 'IN_PROGRESS',
                    execution_count = execution_count + 1,
                    assigned_model_id = ?,
                    updated_at_utc = ?
                WHERE project_id = ? AND task_id = ?
                """,
                (model_id, now, project_id, task_id),
            )
            updated = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_task(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_task_state(
        self,
        project_id: str,
        task_id: str,
        status: str,
        *,
        latest_artifact_id: Optional[str] = None,
        increment_correction: bool = False,
        increment_scheduled_correction: bool = False,
        verified_pass: bool = False,
        human_gate_satisfied: bool = False,
    ) -> Dict[str, Any]:
        """Updates task state with mechanical anti-self-certification invariants.

        Distinguishes `scheduled_correction_count` (correction requested/queued) from
        `correction_count` (correction actually dispatched to an authorized model/agent).
        """
        if status not in VALID_TASK_STATUSES:
            raise ValueError(f"Invalid task status: {status!r}")
        if status == "COMPLETED":
            if not verified_pass:
                raise RuntimeError(
                    f"Verification gate violation: cannot mark task {task_id!r} COMPLETED without verified_pass=True."
                )
            if not human_gate_satisfied:
                raise RuntimeError(
                    f"Authorization gate violation: cannot mark task {task_id!r} COMPLETED without satisfied human approval."
                )

        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            if row is None:
                raise KeyError(f"Task {task_id!r} not found")
            if row["status"] == "COMPLETED" and status != "COMPLETED":
                raise RuntimeError(f"Cannot regress completed task {task_id!r} back to {status!r}")
            new_corr = int(row["correction_count"]) + (1 if increment_correction else 0)
            cur_sched = int(row["scheduled_correction_count"]) if "scheduled_correction_count" in row.keys() else 0
            new_sched = cur_sched + (1 if (increment_scheduled_correction or increment_correction) else 0)
            art_id = latest_artifact_id if latest_artifact_id is not None else row["latest_artifact_id"]
            comp_at = now if status == "COMPLETED" else row["completed_at_utc"]
            conn.execute(
                """
                UPDATE tasks
                SET status = ?,
                    latest_artifact_id = ?,
                    correction_count = ?,
                    scheduled_correction_count = ?,
                    updated_at_utc = ?,
                    completed_at_utc = ?
                WHERE project_id = ? AND task_id = ?
                """,
                (status, art_id, new_corr, new_sched, now, comp_at, project_id, task_id),
            )
            updated = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_task(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_in_flight_tasks_for_role(self, project_id: str, role: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                """
                SELECT * FROM tasks
                WHERE project_id = ? AND assigned_role = ?
                  AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION')
                ORDER BY rowid ASC
                """,
                (project_id, role),
            ).fetchall()
            return [self._decode_task(dict(r)) for r in rows]
        finally:
            conn.close()

    @staticmethod
    def _decode_task(row: Dict[str, Any]) -> Dict[str, Any]:
        row["dependencies"] = json.loads(row.pop("dependencies_json"))
        row["scope_paths"] = json.loads(row.pop("scope_paths_json"))
        row["prerequisites"] = json.loads(row.pop("prerequisites_json"))
        row["requires_human_approval"] = bool(row["requires_human_approval"])
        row["task_revision"] = int(row.get("task_revision") or 1)
        if not row.get("scope_hash"):
            row["scope_hash"] = compute_task_scope_hash(
                title=row["title"],
                description=row["description"],
                assigned_role=row["assigned_role"],
                dependencies=row["dependencies"],
                scope_paths=row["scope_paths"],
                prerequisites=row["prerequisites"],
                requires_human_approval=row["requires_human_approval"],
                approval_gate_type=row.get("approval_gate_type"),
            )
        return row

    # ---------------- Model Artifacts, Verification & Correction ----------------

    def record_artifact(
        self,
        *,
        project_id: str,
        task_id: Optional[str],
        role: str,
        model_id: str,
        turn_type: str,
        response_origin: str,
        decision_summary: str,
        payload_text: str,
        source_reference: Optional[str] = None,
        reviewed_artifact_id: Optional[str] = None,
        reviewed_artifact_sha256: Optional[str] = None,
    ) -> str:
        if response_origin not in VALID_RESPONSE_ORIGINS:
            raise ValueError(
                f"Invalid response_origin {response_origin!r}; must be one of {sorted(VALID_RESPONSE_ORIGINS)}"
            )
        art_id = f"art_{uuid.uuid4().hex[:12]}"
        sha = hashlib.sha256(payload_text.encode("utf-8")).hexdigest()
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO model_artifacts (
                    artifact_id, project_id, task_id, role, model_id, turn_type,
                    response_origin, source_reference, decision_summary,
                    payload_text, content_sha256, reviewed_artifact_id, reviewed_artifact_sha256,
                    created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    art_id,
                    project_id,
                    task_id,
                    role,
                    model_id,
                    turn_type,
                    response_origin,
                    source_reference,
                    decision_summary,
                    payload_text,
                    sha,
                    reviewed_artifact_id,
                    reviewed_artifact_sha256,
                    now,
                ),
            )
            conn.execute("COMMIT;")
            return art_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_artifact_with_hash_check(self, artifact_id: str) -> Dict[str, Any]:
        """Fetches an artifact and mechanically verifies sha256(payload_text) == content_sha256."""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM model_artifacts WHERE artifact_id = ?", (artifact_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Artifact {artifact_id!r} not found")
            art = dict(row)
            computed = hashlib.sha256(art["payload_text"].encode("utf-8")).hexdigest()
            if computed != art["content_sha256"]:
                raise RuntimeError(
                    f"ARTIFACT_HASH_MISMATCH: persisted artifact {artifact_id!r} failed SHA-256 integrity check "
                    f"(expected={art['content_sha256']}, computed={computed})."
                )
            return art
        finally:
            conn.close()

    def record_verification(
        self,
        *,
        project_id: str,
        task_id: str,
        artifact_id: str,
        turn_index: int,
        verifier_kind: str,
        passed: bool,
        apply_status: str,
        test_passed_count: int,
        test_total_count: int,
        regression_count: int,
        security_checks_passed: bool,
        blockers: Sequence[str],
        sanitized_feedback: str,
        details: Dict[str, Any],
        artifact_sha256: Optional[str] = None,
    ) -> str:
        ver_id = f"ver_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            art_row = conn.execute(
                "SELECT payload_text, content_sha256 FROM model_artifacts WHERE artifact_id = ?",
                (artifact_id,),
            ).fetchone()
            resolved_sha = ""
            if art_row is not None:
                computed_sha = hashlib.sha256(art_row["payload_text"].encode("utf-8")).hexdigest()
                if computed_sha != art_row["content_sha256"]:
                    raise RuntimeError(
                        f"ARTIFACT_HASH_MISMATCH: cannot record verification for tampered artifact {artifact_id!r}."
                    )
                if artifact_sha256 and artifact_sha256 != art_row["content_sha256"]:
                    raise RuntimeError(
                        f"ARTIFACT_HASH_MISMATCH: verification sha256 {artifact_sha256!r} != artifact sha256 {art_row['content_sha256']!r}."
                    )
                resolved_sha = art_row["content_sha256"]
            else:
                resolved_sha = artifact_sha256 or ""
            conn.execute(
                """
                INSERT INTO verification_results (
                    verification_id, project_id, task_id, artifact_id, artifact_sha256, turn_index,
                    verifier_kind, passed, apply_status, test_passed_count, test_total_count,
                    regression_count, security_checks_passed, blockers_json,
                    sanitized_feedback, details_json, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ver_id,
                    project_id,
                    task_id,
                    artifact_id,
                    resolved_sha,
                    turn_index,
                    verifier_kind,
                    1 if passed else 0,
                    apply_status,
                    int(test_passed_count),
                    int(test_total_count),
                    int(regression_count),
                    1 if security_checks_passed else 0,
                    json.dumps(list(blockers)),
                    sanitized_feedback,
                    json.dumps(details),
                    now,
                ),
            )
            conn.execute("COMMIT;")
            return ver_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def verify_artifact_has_passing_verification(self, verification_id: str, artifact_id: str) -> Dict[str, Any]:
        """Mechanically asserts that artifact payload hash matches its passing verification record."""
        art = self.get_artifact_with_hash_check(artifact_id)
        conn = self._connect()
        try:
            vrow = conn.execute(
                "SELECT * FROM verification_results WHERE verification_id = ?", (verification_id,)
            ).fetchone()
            if vrow is None:
                raise KeyError(f"Verification {verification_id!r} not found")
            if not bool(vrow["passed"]):
                raise RuntimeError(f"Verification {verification_id!r} did not pass; promotion blocked.")
            if vrow["artifact_id"] != artifact_id:
                raise RuntimeError(
                    f"Verification {verification_id!r} is bound to artifact {vrow['artifact_id']!r}, not {artifact_id!r}."
                )
            if vrow["artifact_sha256"] != art["content_sha256"]:
                raise RuntimeError(
                    f"ARTIFACT_HASH_MISMATCH: verification {verification_id!r} hash "
                    f"{vrow['artifact_sha256']!r} != artifact {artifact_id!r} hash {art['content_sha256']!r}."
                )
            return dict(vrow)
        finally:
            conn.close()

    def verify_sol_review_for_promotion(
        self,
        *,
        project_id: str,
        task_id: str,
        proposed_artifact_id: str,
        proposed_artifact_sha256: str,
        review_artifact_id: Optional[str],
        review_artifact_sha256: Optional[str],
        expected_agent_kind: str,
        forbidden_privilege_flags: Sequence[str] = (),
    ) -> Dict[str, Any]:
        """Mechanically asserts Sol review artifact integrity, identity, approval, and exact binding to the proposed artifact."""
        if not review_artifact_id or not review_artifact_sha256:
            raise RuntimeError(
                "SOL_REVIEW_EVIDENCE_MISSING: promotion requires bound review_artifact_id and review_artifact_sha256."
            )
        proposed_art = self.get_artifact_with_hash_check(proposed_artifact_id)
        if proposed_art["project_id"] != project_id or proposed_art["task_id"] != task_id:
            raise RuntimeError(
                f"SOL_REVIEW_ARTIFACT_MISMATCH: proposed artifact {proposed_artifact_id!r} does not belong to {project_id}/{task_id}."
            )
        if proposed_art["content_sha256"] != proposed_artifact_sha256:
            raise RuntimeError(
                f"SOL_REVIEW_ARTIFACT_HASH_MISMATCH: proposed artifact {proposed_artifact_id!r} hash mismatch."
            )

        review_art = self.get_artifact_with_hash_check(review_artifact_id)
        if review_art["content_sha256"] != review_artifact_sha256:
            raise RuntimeError(
                f"SOL_REVIEW_HASH_MISMATCH: review artifact {review_artifact_id!r} hash "
                f"{review_art['content_sha256']!r} != expected {review_artifact_sha256!r}."
            )
        if (
            review_art["project_id"] != project_id
            or review_art["task_id"] != task_id
            or review_art["role"] != "sol"
            or review_art["turn_type"] != "sol_review"
        ):
            raise RuntimeError(
                f"SOL_REVIEW_PROVENANCE_MISMATCH: review artifact {review_artifact_id!r} is not a {ARCHITECT} review for {project_id}/{task_id}."
            )
        if (
            review_art.get("reviewed_artifact_id") != proposed_artifact_id
            or review_art.get("reviewed_artifact_sha256") != proposed_artifact_sha256
        ):
            raise RuntimeError(
                f"SOL_REVIEW_STALE_OR_REUSED: review artifact {review_artifact_id!r} reviewed "
                f"({review_art.get('reviewed_artifact_id')!r}, {review_art.get('reviewed_artifact_sha256')!r}), "
                f"not proposed artifact ({proposed_artifact_id!r}, {proposed_artifact_sha256!r})."
            )

        cleaned = (review_art["payload_text"] or "").strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1]
            if cleaned.endswith("```"):
                cleaned = cleaned[:-3].strip()
        try:
            doc = json.loads(cleaned)
        except Exception as exc:
            raise RuntimeError(f"SOL_REVIEW_INVALID_OUTPUT: stored review {review_artifact_id!r} is not valid JSON ({exc}).")
        if not isinstance(doc, dict):
            raise RuntimeError(f"SOL_REVIEW_INVALID_OUTPUT: stored review {review_artifact_id!r} is not a JSON object.")
        for flag in forbidden_privilege_flags:
            if doc.get(flag):
                raise RuntimeError(f"SOL_REVIEW_PRIVILEGE_FLAG_REJECTED:{flag}")
        if doc.get("approved") is not True:
            raise RuntimeError(f"SOL_REVIEW_NOT_APPROVED: review {review_artifact_id!r} does not have approved=true.")
        if isinstance(doc.get("blockers"), list) and len(doc["blockers"]) > 0:
            raise RuntimeError(f"SOL_REVIEW_HAS_BLOCKERS: review {review_artifact_id!r} contains unresolved blockers.")
        rev_kind = doc.get("reviewed_agent_kind")
        if not isinstance(rev_kind, str) or not rev_kind.strip():
            raise RuntimeError(f"SOL_REVIEW_MISSING_AGENT_KIND: review {review_artifact_id!r} lacks reviewed_agent_kind.")
        if rev_kind.strip() != expected_agent_kind:
            raise RuntimeError(
                f"SOL_REVIEW_AGENT_KIND_MISMATCH: review {review_artifact_id!r} has reviewed_agent_kind={rev_kind!r}, "
                f"expected {expected_agent_kind!r}."
            )
        return review_art

    def record_correction(
        self,
        *,
        project_id: str,
        task_id: str,
        turn_index: int,
        trigger_verification_id: str,
        sanitized_feedback: str,
        result_artifact_id: str,
        result_verification_id: str,
        resolved: bool,
    ) -> str:
        corr_id = f"corr_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO correction_history (
                    correction_id, project_id, task_id, turn_index,
                    trigger_verification_id, sanitized_feedback,
                    result_artifact_id, result_verification_id, resolved, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    corr_id,
                    project_id,
                    task_id,
                    turn_index,
                    trigger_verification_id,
                    sanitized_feedback,
                    result_artifact_id,
                    result_verification_id,
                    1 if resolved else 0,
                    now,
                ),
            )
            conn.execute("COMMIT;")
            return corr_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Human Decisions (Revision- & Artifact-Hash-Bound) ----------------

    @staticmethod
    def _decode_decision(row: Dict[str, Any]) -> Dict[str, Any]:
        row["timeout_alert_emitted"] = bool(row["timeout_alert_emitted"])
        qc = row.pop("question_context_json", "{}")
        row["question_context"] = json.loads(qc) if qc else {}
        row["bound_task_revision"] = int(row.get("bound_task_revision") or 1)
        row["bound_scope_hash"] = row.get("bound_scope_hash") or ""
        row["bound_artifact_sha256"] = row.get("bound_artifact_sha256") or ""
        is_clarif = is_clarification_gate_type(row.get("gate_type")) and not bool(row["bound_artifact_sha256"])
        row["decision_kind"] = "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL"
        row["requires_operator_proof"] = not is_clarif
        return row

    def ensure_human_decision(
        self,
        *,
        project_id: str,
        task_id: str,
        gate_type: str,
        prompt_summary: str,
        now_epoch: float,
        question_context: Optional[Dict[str, Any]] = None,
        consequences_text: str = "",
        bound_task_revision: Optional[int] = None,
        bound_scope_hash: Optional[str] = None,
        bound_artifact_id: Optional[str] = None,
        bound_artifact_sha256: str = "",
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            task_row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)
            ).fetchone()
            eff_rev = int(bound_task_revision) if bound_task_revision is not None else (
                int(task_row["task_revision"]) if task_row is not None else 1
            )
            eff_scope_hash = bound_scope_hash if bound_scope_hash is not None else (
                str(task_row["scope_hash"]) if task_row is not None else ""
            )
            eff_art_sha = str(bound_artifact_sha256 or "")

            row = conn.execute(
                """
                SELECT * FROM human_decisions
                WHERE project_id = ? AND task_id = ? AND gate_type = ?
                  AND bound_task_revision = ? AND bound_scope_hash = ? AND bound_artifact_sha256 = ?
                """,
                (project_id, task_id, gate_type, eff_rev, eff_scope_hash, eff_art_sha),
            ).fetchone()
            if row is None:
                dec_id = f"hdec_{uuid.uuid4().hex[:12]}"
                conn.execute(
                    """
                    INSERT INTO human_decisions (
                        decision_id, project_id, task_id, gate_type, prompt_summary,
                        question_context_json, consequences_text,
                        bound_task_revision, bound_scope_hash, bound_artifact_id, bound_artifact_sha256,
                        status, requested_at_epoch, requested_at_utc, timeout_alert_emitted
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, 0)
                    """,
                    (
                        dec_id,
                        project_id,
                        task_id,
                        gate_type,
                        prompt_summary,
                        json.dumps(question_context or {}),
                        consequences_text or "",
                        eff_rev,
                        eff_scope_hash,
                        bound_artifact_id,
                        eff_art_sha,
                        float(now_epoch),
                        now,
                    ),
                )
                row = conn.execute(
                    "SELECT * FROM human_decisions WHERE decision_id = ?", (dec_id,)
                ).fetchone()
            elif (question_context or consequences_text) and row["status"] == "PENDING":
                # Enrich existing pending decision with structured context/consequences if previously empty
                existing_ctx = json.loads(row["question_context_json"] or "{}")
                if (not existing_ctx and question_context) or (not row["consequences_text"] and consequences_text):
                    conn.execute(
                        """
                        UPDATE human_decisions
                        SET question_context_json = ?, consequences_text = ?
                        WHERE decision_id = ?
                        """,
                        (
                            json.dumps(question_context or existing_ctx),
                            consequences_text or row["consequences_text"],
                            row["decision_id"],
                        ),
                    )
                    row = conn.execute(
                        "SELECT * FROM human_decisions WHERE decision_id = ?", (row["decision_id"],)
                    ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_decision(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_human_decision_for_task(self, project_id: str, task_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM human_decisions WHERE project_id = ? AND task_id = ? ORDER BY rowid DESC LIMIT 1",
                (project_id, task_id),
            ).fetchone()
            return self._decode_decision(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_human_decisions_for_task(self, project_id: str, task_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM human_decisions WHERE project_id = ? AND task_id = ? ORDER BY rowid ASC",
                (project_id, task_id),
            ).fetchall()
            return [self._decode_decision(dict(r)) for r in rows]
        finally:
            conn.close()

    def validate_human_decision_binding(
        self,
        decision: Dict[str, Any],
        task: Dict[str, Any],
        *,
        current_artifact_sha256: Optional[str] = None,
    ) -> Tuple[bool, str]:
        """Checks whether a human decision still matches exact task revision, scope hash, and artifact hash."""
        if int(decision["bound_task_revision"]) != int(task["task_revision"]):
            return (
                False,
                f"STALE_TASK_REVISION: decision bound to revision {decision['bound_task_revision']} "
                f"but task {task['task_id']!r} is now at revision {task['task_revision']}",
            )
        if decision["bound_scope_hash"] and task.get("scope_hash") and decision["bound_scope_hash"] != task["scope_hash"]:
            return (
                False,
                f"STALE_TASK_SCOPE_HASH: decision bound to scope_hash={decision['bound_scope_hash'][:12]} "
                f"but task {task['task_id']!r} now has scope_hash={task['scope_hash'][:12]}",
            )
        if decision["bound_artifact_sha256"]:
            if current_artifact_sha256 is not None and decision["bound_artifact_sha256"] != current_artifact_sha256:
                return (
                    False,
                    f"STALE_ARTIFACT_SHA256: decision bound to artifact sha256={decision['bound_artifact_sha256'][:12]} "
                    f"but current artifact sha256={current_artifact_sha256[:12]}",
                )
        return True, "binding_valid"

    def mark_human_decision_stale(self, decision_id: str, reason: str) -> Dict[str, Any]:
        """Transitions a superseded or mismatched decision to STALE_REJECTED without deleting audit trail."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Human decision {decision_id!r} not found")
            prev_note = row["decision_note"] or ""
            new_note = f"{prev_note} | STALE_REJECTED: {reason}".strip(" |")
            conn.execute(
                """
                UPDATE human_decisions
                SET status = 'STALE_REJECTED', decision_note = ?, resolved_at_utc = COALESCE(resolved_at_utc, ?)
                WHERE decision_id = ?
                """,
                (new_note, now, decision_id),
            )
            updated = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_decision(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def mark_human_decision_timeout_alerted(self, decision_id: str) -> None:
        """Marks timeout alert emitted WITHOUT ever auto-approving the PENDING decision."""
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                "UPDATE human_decisions SET timeout_alert_emitted = 1 WHERE decision_id = ? AND status = 'PENDING'",
                (decision_id,),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def resolve_human_decision(
        self,
        *,
        decision_id: str,
        decision: str,
        resolved_by: str,
        decision_note: str = "",
        expected_task_revision: Optional[int] = None,
        expected_scope_hash: Optional[str] = None,
        expected_artifact_sha256: Optional[str] = None,
    ) -> Dict[str, Any]:
        norm = decision.strip().upper()
        if norm not in ("APPROVED", "REJECTED"):
            raise ValueError(f"Human decision must be 'APPROVED' or 'REJECTED', got {decision!r}")
        actor = assert_human_actor(resolved_by, "resolve_human_decision")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Human decision {decision_id!r} not found")
            if row["status"] != "PENDING":
                raise RuntimeError(f"Human decision {decision_id!r} already resolved as {row['status']!r}")
            # Reject stale approval submissions against current task state or caller-supplied revision/hash
            task_row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?",
                (row["project_id"], row["task_id"]),
            ).fetchone()
            if task_row is not None:
                task_dec = self._decode_task(dict(task_row))
                dec_obj = self._decode_decision(dict(row))
                ok_bind, bind_reason = self.validate_human_decision_binding(
                    dec_obj,
                    task_dec,
                    current_artifact_sha256=expected_artifact_sha256,
                )
                if not ok_bind:
                    conn.execute(
                        "UPDATE human_decisions SET status = 'STALE_REJECTED', decision_note = ? WHERE decision_id = ?",
                        (f"STALE_REJECTED: {bind_reason}", decision_id),
                    )
                    conn.execute("COMMIT;")
                    raise RuntimeError(f"Stale approval rejected: {bind_reason}")
            if expected_task_revision is not None and int(expected_task_revision) != int(row["bound_task_revision"]):
                raise RuntimeError(
                    f"Stale approval rejected: expected_task_revision={expected_task_revision} != "
                    f"decision bound_task_revision={row['bound_task_revision']}."
                )
            if expected_scope_hash is not None and expected_scope_hash != row["bound_scope_hash"]:
                raise RuntimeError(
                    f"Stale approval rejected: expected_scope_hash={expected_scope_hash[:12]} != "
                    f"decision bound_scope_hash={row['bound_scope_hash'][:12]}."
                )
            if expected_artifact_sha256 is not None and row["bound_artifact_sha256"] and expected_artifact_sha256 != row["bound_artifact_sha256"]:
                raise RuntimeError(
                    f"Stale approval rejected: expected_artifact_sha256={expected_artifact_sha256[:12]} != "
                    f"decision bound_artifact_sha256={row['bound_artifact_sha256'][:12]}."
                )

            conn.execute(
                """
                UPDATE human_decisions
                SET status = ?, resolved_at_utc = ?, resolved_by = ?, decision_note = ?
                WHERE decision_id = ?
                """,
                (norm, now, actor, decision_note, decision_id),
            )
            updated = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_decision(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def answer_clarification_decision(
        self,
        *,
        decision_id: str,
        answer_text: str,
        answered_by: str,
        expected_task_revision: Optional[int] = None,
        expected_scope_hash: Optional[str] = None,
    ) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
        """Answers an ordinary clarification question WITHOUT weakening privileged OperatorAuthProof gates.

        Mechanically rejects any decision whose `gate_type` is not in CLARIFICATION_GATE_TYPES
        or that is bound to an artifact hash (always privileged). Atomically resumes a parked
        `WAITING_FOR_HUMAN` task back to `PENDING`.
        """
        clean_answer = (answer_text or "").strip()
        if not clean_answer:
            raise ValueError("Clarification answer must be non-empty.")
        actor = assert_human_actor(answered_by, "answer_clarification_decision")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Human decision {decision_id!r} not found")
            if row["status"] != "PENDING":
                raise RuntimeError(f"Human decision {decision_id!r} already resolved as {row['status']!r}")
            if not is_clarification_gate_type(row["gate_type"]) or bool(row["bound_artifact_sha256"]):
                raise PermissionError(
                    f"OPERATOR_PROOF_REQUIRED: decision {decision_id!r} (gate_type={row['gate_type']!r}) "
                    "is a privileged authorization gate and cannot be resolved via ordinary clarification."
                )

            task_row = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?",
                (row["project_id"], row["task_id"]),
            ).fetchone()
            task_dec: Optional[Dict[str, Any]] = None
            if task_row is not None:
                task_dec = self._decode_task(dict(task_row))
                if (
                    task_dec.get("approval_gate_type")
                    and not is_clarification_gate_type(task_dec.get("approval_gate_type"))
                ):
                    raise PermissionError(
                        f"OPERATOR_PROOF_REQUIRED: task {task_dec['task_id']!r} carries privileged gate "
                        f"{task_dec['approval_gate_type']!r}."
                    )
                dec_obj = self._decode_decision(dict(row))
                ok_bind, bind_reason = self.validate_human_decision_binding(dec_obj, task_dec)
                if not ok_bind:
                    conn.execute(
                        "UPDATE human_decisions SET status = 'STALE_REJECTED', decision_note = ? WHERE decision_id = ?",
                        (f"STALE_REJECTED: {bind_reason}", decision_id),
                    )
                    conn.execute("COMMIT;")
                    raise RuntimeError(f"Stale clarification rejected: {bind_reason}")

            if expected_task_revision is not None and int(expected_task_revision) != int(row["bound_task_revision"]):
                raise RuntimeError(
                    f"Stale clarification rejected: expected_task_revision={expected_task_revision} != "
                    f"bound_task_revision={row['bound_task_revision']}."
                )
            if expected_scope_hash is not None and expected_scope_hash != row["bound_scope_hash"]:
                raise RuntimeError(
                    f"Stale clarification rejected: expected_scope_hash={expected_scope_hash[:12]} != "
                    f"bound_scope_hash={row['bound_scope_hash'][:12]}."
                )

            existing_ctx = json.loads(row["question_context_json"] or "{}")
            existing_ctx["clarification_answer"] = clean_answer
            existing_ctx["resolved_via"] = "ordinary_clarification"
            existing_ctx["answered_by"] = actor
            existing_ctx["answered_at_utc"] = now

            conn.execute(
                """
                UPDATE human_decisions
                SET status = 'APPROVED',
                    resolved_at_utc = ?,
                    resolved_by = ?,
                    decision_note = ?,
                    question_context_json = ?
                WHERE decision_id = ?
                """,
                (now, actor, clean_answer, json.dumps(existing_ctx), decision_id),
            )

            updated_task_dec: Optional[Dict[str, Any]] = None
            if task_row is not None and task_row["status"] in ("WAITING_FOR_HUMAN", "AWAITING_HUMAN_APPROVAL"):
                conn.execute(
                    "UPDATE tasks SET status = 'PENDING', updated_at_utc = ? WHERE project_id = ? AND task_id = ?",
                    (now, row["project_id"], row["task_id"]),
                )
                refreshed_t = conn.execute(
                    "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?",
                    (row["project_id"], row["task_id"]),
                ).fetchone()
                if refreshed_t is not None:
                    updated_task_dec = self._decode_task(dict(refreshed_t))
            elif task_dec is not None:
                updated_task_dec = task_dec

            updated = conn.execute(
                "SELECT * FROM human_decisions WHERE decision_id = ?", (decision_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_decision(dict(updated)), updated_task_dec
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Global Human Rejection Holds ----------------

    @staticmethod
    def _decode_global_hold(row: Dict[str, Any]) -> Dict[str, Any]:
        if row.pop("confirmation_pending", 0) and row["status"] != "AUTHORIZED_TO_RESUME":
            row["status"] = HOLD_REQUESTED  # saved and obeyed, but a file write may still be finishing
        for k in (
            "changed_requirements",
            "quiesced_in_flight_tasks",
            "preserved_external_outcomes",
            "affected_tasks",
            "affected_artifacts",
            "affected_approvals",
            "affected_dependencies",
        ):
            raw = row.pop(f"{k}_json", "[]")
            row[k] = json.loads(raw) if raw else []
        ct = row.pop("clarification_turns_json", "[]")
        row["clarification_turns"] = json.loads(ct) if ct else []
        uu = row.pop("updated_understanding_json", None)
        row["updated_understanding"] = json.loads(uu) if uu else None
        up = row.pop("updated_plan_json", None)
        row["updated_plan"] = json.loads(up) if up else None
        return row

    def append_global_rejection_clarification_turn(
        self,
        hold_id: str,
        *,
        role: str,
        actor: str,
        text: str,
        verified_observations: Sequence[str] = (),
        owner_preferences: Sequence[str] = (),
        new_constraints: Sequence[str] = (),
        unresolved_assumptions: Sequence[str] = (),
    ) -> Dict[str, Any]:
        """Appends one multi-turn clarification entry to an active GLOBAL_HUMAN_REJECTION_HOLD without releasing it."""
        role_norm = str(role or "").strip().lower()
        if role_norm not in ("owner", "luna", "system"):
            raise ValueError(f"Invalid clarification turn role {role!r}; expected owner, luna, or system.")
        if role_norm == "owner":
            actor = assert_human_actor(actor, "append_global_rejection_clarification_turn")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            if not self._column_exists(conn, "global_rejection_holds", "clarification_turns_json"):
                raise RuntimeError(
                    "ORCHESTRATOR_V2_SCHEMA_REQUIRED: global_rejection_holds.clarification_turns_json not migrated on this database."
                )
            row = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?",
                (hold_id,),
            ).fetchone()
            if row is None:
                raise KeyError(f"Global rejection hold {hold_id!r} not found.")
            if row["status"] == "AUTHORIZED_TO_RESUME":
                raise RuntimeError(f"Global rejection hold {hold_id!r} is already resumed.")
            turns = json.loads(row["clarification_turns_json"] or "[]")
            turn_entry = {
                "turn_index": len(turns) + 1,
                "role": role_norm,
                "actor": str(actor),
                "text": str(text),
                "verified_observations": [str(x) for x in verified_observations],
                "owner_preferences": [str(x) for x in owner_preferences],
                "new_constraints": [str(x) for x in new_constraints],
                "unresolved_assumptions": [str(x) for x in unresolved_assumptions],
                "created_at_utc": now,
            }
            turns.append(turn_entry)
            existing_reqs = json.loads(row["changed_requirements_json"] or "[]")
            for c in new_constraints:
                cs = str(c).strip()
                if cs and cs not in existing_reqs:
                    existing_reqs.append(cs)
            new_status = "CLARIFICATION_RECORDED" if row["status"] == "HOLD_ACTIVE" else row["status"]
            combined_owner_clarif = "\n".join(
                t["text"] for t in turns if t.get("role") == "owner" and str(t.get("text") or "").strip()
            )
            conn.execute(
                """
                UPDATE global_rejection_holds
                SET status = ?,
                    clarification_turns_json = ?,
                    owner_clarification = COALESCE(NULLIF(?, ''), owner_clarification),
                    changed_requirements_json = ?,
                    updated_at_utc = ?
                WHERE hold_id = ?
                """,
                (
                    new_status,
                    json.dumps(turns),
                    combined_owner_clarif,
                    json.dumps(existing_reqs),
                    now,
                    hold_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?",
                (hold_id,),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_global_hold(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def create_global_rejection_hold(
        self,
        *,
        project_id: str,
        trigger_statement: str,
        triggered_by: str,
        triggered_at_epoch: float,
        clarification_question: str,
        wait_seconds: float = HOLD_CONFIRM_WAIT_SECONDS,
    ) -> Dict[str, Any]:
        """Saves the owner's stop at once, then confirms it as HOLD_ACTIVE once no file write can follow.

        The saved request already stops new tasks, model calls and promotions. If verified files are being written
        at this moment, the hold is returned as HOLD_REQUESTED and stays so, however long that takes, until
        `settle_requested_hold` gets the promotion lock. It is never confirmed without that lock.
        """
        self._request_global_rejection_hold(
            project_id=project_id,
            trigger_statement=trigger_statement,
            triggered_by=triggered_by,
            triggered_at_epoch=triggered_at_epoch,
            clarification_question=clarification_question,
        )
        hold = self.settle_requested_hold(project_id, wait_seconds=wait_seconds, announce=False)
        assert hold is not None
        return hold

    def _request_global_rejection_hold(
        self, *, project_id: str, trigger_statement: str, triggered_by: str, triggered_at_epoch: float, clarification_question: str
    ) -> None:
        actor = assert_human_actor(triggered_by, "create_global_rejection_hold")
        now = utc_now_iso()
        hold_id = f"ghold_{uuid.uuid4().hex[:12]}"
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME' LIMIT 1",
                (project_id,),
            ).fetchone()
            if existing is not None:
                conn.execute("COMMIT;")
                return
            self._ensure_column(conn, "global_rejection_holds", "confirmation_pending", "INTEGER NOT NULL DEFAULT 0")

            conn.execute(
                """
                INSERT INTO global_rejection_holds (
                    hold_id, project_id, status, trigger_statement, triggered_by,
                    triggered_at_epoch, triggered_at_utc, clarification_question,
                    confirmation_pending, updated_at_utc
                ) VALUES (?, ?, 'HOLD_ACTIVE', ?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    hold_id,
                    project_id,
                    trigger_statement,
                    actor,
                    float(triggered_at_epoch),
                    now,
                    clarification_question,
                    now,
                ),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def settle_requested_hold(
        self, project_id: str, *, wait_seconds: float = 0.0, announce: bool = True
    ) -> Optional[Dict[str, Any]]:
        """Returns the current hold, confirming a requested one if the promotion lock is free within `wait_seconds`."""
        hold = self.get_active_global_rejection_hold(project_id)
        if hold is None or hold["status"] != HOLD_REQUESTED:
            return hold
        try:
            with self.approval_lock(timeout_seconds=wait_seconds):
                confirmed = self._confirm_requested_hold_locked(project_id)
        except ApprovalLockBusyError:
            return hold
        if confirmed and announce:
            self._announce_hold_confirmed(project_id)
        return self.get_active_global_rejection_hold(project_id)

    def _announce_hold_confirmed(self, project_id: str) -> None:
        hold = self.get_active_global_rejection_hold(project_id)
        if hold is None:
            return
        self.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="GLOBAL_HUMAN_REJECTION_HOLD_CONFIRMED",
            severity="CRITICAL",
            summary=f"The stop you requested ('{hold['hold_id']}') is now confirmed: no further files are written until you release it.",
            details={"hold_id": hold["hold_id"]},
        )
        if self.has_orchestrator_v2_schema():
            self.record_orchestrator_event(
                project_id=project_id,
                event_type="GLOBAL_HOLD_ENTERED",
                severity="CRITICAL",
                payload={"hold_id": hold["hold_id"], "confirmed_after_request": True},
            )

    @staticmethod
    def _completion_already_recorded(conn: sqlite3.Connection, project_id: str, journal_id: str) -> bool:
        """True if the task was recorded as completed with exactly this journal's answer before the writer died.

        Only the journal entry is still open then. The files belong to finished work and must never be rolled back.
        """
        return conn.execute(
            "SELECT 1 FROM promotion_journals j JOIN tasks t USING (project_id, task_id) WHERE j.project_id = ? AND j.journal_id = ? "
            "AND j.status = 'APPLIED_PENDING_DB_COMMIT' AND t.status = 'COMPLETED' AND t.latest_artifact_id = j.artifact_id",
            (project_id, journal_id),
        ).fetchone() is not None

    def _confirm_requested_hold_locked(self, project_id: str) -> bool:
        """Confirms a requested hold. The caller holds `approval_lock`, so no promotion is running.

        A promotion that is still open therefore belongs to a dead writer. Its files are restored first; if that
        fails, the hold stays requested and the owner is told why.
        """
        from integration.project_verifier import rollback_promoted_files

        now = utc_now_iso()
        conn = self._connect()
        try:
            if not self._column_exists(conn, "global_rejection_holds", "confirmation_pending"):
                return False
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT h.hold_id, p.workspace_path FROM global_rejection_holds h JOIN projects p USING (project_id) "
                "WHERE h.project_id = ? AND h.status != 'AUTHORIZED_TO_RESUME' AND h.confirmation_pending = 1",
                (project_id,),
            ).fetchone()
            if row is None:
                conn.execute("COMMIT;")
                return False
            for j in conn.execute(
                "SELECT journal_id, file_manifest_json FROM promotion_journals WHERE project_id = ? "
                "AND status IN ('STAGING', 'APPLYING', 'APPLIED_PENDING_DB_COMMIT') ORDER BY rowid DESC",
                (project_id,),
            ).fetchall():
                if self._completion_already_recorded(conn, project_id, j["journal_id"]):
                    conn.execute("UPDATE promotion_journals SET status = 'COMMITTED', updated_at_utc = ? WHERE journal_id = ?", (now, j["journal_id"]))
                    continue
                rollback_promoted_files(Path(row["workspace_path"]), json.loads(j["file_manifest_json"] or "{}"))
                conn.execute(
                    "UPDATE promotion_journals SET status = 'ROLLED_BACK', failure_reason = COALESCE(failure_reason, ?), updated_at_utc = ? WHERE journal_id = ?",
                    (f"GLOBAL_HOLD_UNFINISHED_PROMOTION: {row['hold_id']}", now, j["journal_id"]),
                )
            # Quiesce in-flight or handoff-pending tasks WITHOUT deleting checkpoints, artifacts, or liabilities
            conn.execute(
                """
                UPDATE tasks
                SET status = 'QUIESCED_ON_GLOBAL_HOLD', updated_at_utc = ?
                WHERE project_id = ?
                  AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION', 'HANDOFF_PENDING')
                """,
                (now, project_id),
            )
            quiesced_ids = [
                r["task_id"]
                for r in conn.execute(
                    "SELECT task_id FROM tasks WHERE project_id = ? AND status = 'QUIESCED_ON_GLOBAL_HOLD' ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            ]
            unresolved_ids = [
                r["outcome_id"]
                for r in conn.execute(
                    "SELECT outcome_id FROM external_outcomes WHERE project_id = ? AND outcome_status = 'UNRESOLVED_LIABILITY' ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            ]
            conn.execute(
                "UPDATE global_rejection_holds SET confirmation_pending = 0, quiesced_in_flight_tasks_json = ?, "
                "preserved_external_outcomes_json = ?, updated_at_utc = ? WHERE hold_id = ?",
                (json.dumps(quiesced_ids), json.dumps(unresolved_ids), now, row["hold_id"]),
            )
            conn.execute(
                "UPDATE projects SET status = 'GLOBAL_HUMAN_REJECTION_HOLD', updated_at_utc = ? WHERE project_id = ?",
                (now, project_id),
            )
            conn.execute("COMMIT;")
            return True
        except sqlite3.OperationalError:  # e.g. the database is busy: still requested, tried again by the next caller
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            return False
        except Exception as exc:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            self._alert_hold_not_confirmable(project_id, exc)
            return False
        finally:
            conn.close()

    def _alert_hold_not_confirmable(self, project_id: str, exc: Exception) -> None:
        code = "GLOBAL_HOLD_WAITING_FOR_FILE_RESTORE"
        if any(a["alert_code"] == code for a in self.export_project_snapshot(project_id)["operator_alerts"]):
            return
        self.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code=code,
            severity="CRITICAL",
            summary=(
                "Your stop is saved and no new work starts, but an interrupted file write could not be undone, "
                f"so the stop is not confirmed yet: {exc}"
            ),
            details={"error_type": type(exc).__name__},
        )

    def get_active_global_rejection_hold(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                """
                SELECT * FROM global_rejection_holds
                WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id,),
            ).fetchone()
            return self._decode_global_hold(dict(row)) if row is not None else None
        finally:
            conn.close()

    def get_global_rejection_hold(self, hold_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?", (hold_id,)
            ).fetchone()
            return self._decode_global_hold(dict(row)) if row is not None else None
        finally:
            conn.close()

    def record_global_rejection_clarification_and_plan(
        self,
        *,
        hold_id: str,
        owner_clarification: str,
        changed_requirements: Sequence[str],
        affected_tasks: Sequence[str],
        affected_artifacts: Sequence[str],
        affected_approvals: Sequence[str],
        affected_dependencies: Sequence[Dict[str, str]],
        updated_understanding: Dict[str, Any],
        updated_plan: Sequence[Dict[str, Any]],
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?", (hold_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Global rejection hold {hold_id!r} not found")
            if row["status"] == "AUTHORIZED_TO_RESUME":
                raise RuntimeError(f"Global rejection hold {hold_id!r} is already resumed.")
            conn.execute(
                """
                UPDATE global_rejection_holds
                SET status = 'UPDATED_PLAN_PROPOSED',
                    owner_clarification = ?,
                    changed_requirements_json = ?,
                    affected_tasks_json = ?,
                    affected_artifacts_json = ?,
                    affected_approvals_json = ?,
                    affected_dependencies_json = ?,
                    updated_understanding_json = ?,
                    updated_plan_json = ?,
                    updated_at_utc = ?
                WHERE hold_id = ?
                """,
                (
                    owner_clarification,
                    json.dumps(list(changed_requirements)),
                    json.dumps(list(affected_tasks)),
                    json.dumps(list(affected_artifacts)),
                    json.dumps(list(affected_approvals)),
                    json.dumps(list(affected_dependencies)),
                    json.dumps(updated_understanding),
                    json.dumps(list(updated_plan)),
                    now,
                    hold_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?", (hold_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_global_hold(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def authorize_global_rejection_hold_resume(
        self,
        *,
        project_id: str,
        hold_id: str,
        authorized_by: str,
        resume_note: str = "",
    ) -> Dict[str, Any]:
        """Explicit owner-authorized release of GLOBAL_HUMAN_REJECTION_HOLD with atomic plan revision."""
        actor = assert_human_actor(authorized_by, "authorize_global_rejection_resume")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ? AND project_id = ?",
                (hold_id, project_id),
            ).fetchone()
            if row is None:
                raise KeyError(f"Global rejection hold {hold_id!r} not found in project {project_id!r}")
            hold = self._decode_global_hold(dict(row))
            if hold["status"] == "AUTHORIZED_TO_RESUME":
                raise RuntimeError(f"Global rejection hold {hold_id!r} was already authorized to resume.")
            if hold["status"] == HOLD_REQUESTED:
                raise RuntimeError(f"Cannot resume global rejection hold {hold_id!r}: the stop is not confirmed yet.")
            if hold["status"] != "UPDATED_PLAN_PROPOSED" or not hold["updated_plan"]:
                raise RuntimeError(
                    f"Cannot resume global rejection hold {hold_id!r} before recording owner clarification "
                    f"and producing a validated updated plan (current status={hold['status']!r})."
                )

            affected_set = set(hold["affected_tasks"])
            updated_plan_ids = {str(t["task_id"]) for t in hold["updated_plan"]}
            tasks_needing_approval_invalidation = set(affected_set)

            existing_tasks = {
                r["task_id"]: self._decode_task(dict(r))
                for r in conn.execute("SELECT * FROM tasks WHERE project_id = ?", (project_id,)).fetchall()
            }
            revised_task_ids: List[str] = []
            added_task_ids: List[str] = []
            superseded_task_ids: List[str] = []
            preserved_completed_ids: List[str] = []

            for t in hold["updated_plan"]:
                tid = str(t["task_id"])
                deps = list(t.get("dependencies") or [])
                scope = list(t.get("scope_paths") or [])
                prereqs = list(t.get("prerequisites") or [])
                req_app = bool(t.get("requires_human_approval"))
                gate_type = t.get("approval_gate_type")
                rec_exec_agent = (
                    str(t.get("recommended_execution_agent")).strip().lower()
                    if t.get("recommended_execution_agent")
                    else None
                )
                new_hash = compute_task_scope_hash(
                    title=str(t["title"]),
                    description=str(t["description"]),
                    assigned_role=str(t["assigned_role"]),
                    dependencies=deps,
                    scope_paths=scope,
                    prerequisites=prereqs,
                    requires_human_approval=req_app,
                    approval_gate_type=gate_type,
                )
                if tid not in existing_tasks:
                    conn.execute(
                        """
                        INSERT INTO tasks (
                            project_id, task_id, title, description, assigned_role,
                            dependencies_json, scope_paths_json, prerequisites_json,
                            requires_human_approval, approval_gate_type, status,
                            task_revision, scope_hash, execution_count, correction_count,
                            recommended_execution_agent, created_at_utc, updated_at_utc
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 1, ?, 0, 0, ?, ?, ?)
                        """,
                        (
                            project_id,
                            tid,
                            str(t["title"]),
                            str(t["description"]),
                            str(t["assigned_role"]),
                            json.dumps(deps),
                            json.dumps(scope),
                            json.dumps(prereqs),
                            1 if req_app else 0,
                            gate_type,
                            new_hash,
                            rec_exec_agent,
                            now,
                            now,
                        ),
                    )
                    added_task_ids.append(tid)
                else:
                    old_t = existing_tasks[tid]
                    changed = (new_hash != old_t["scope_hash"]) or (tid in affected_set)
                    if changed:
                        tasks_needing_approval_invalidation.add(tid)
                        new_rev = int(old_t["task_revision"]) + 1
                        conn.execute(
                            """
                            UPDATE tasks
                            SET title = ?, description = ?, assigned_role = ?,
                                dependencies_json = ?, scope_paths_json = ?, prerequisites_json = ?,
                                requires_human_approval = ?, approval_gate_type = ?,
                                recommended_execution_agent = ?,
                                task_revision = ?, scope_hash = ?,
                                status = 'PENDING', completed_at_utc = NULL, updated_at_utc = ?
                            WHERE project_id = ? AND task_id = ?
                            """,
                            (
                                str(t["title"]),
                                str(t["description"]),
                                str(t["assigned_role"]),
                                json.dumps(deps),
                                json.dumps(scope),
                                json.dumps(prereqs),
                                1 if req_app else 0,
                                gate_type,
                                rec_exec_agent,
                                new_rev,
                                new_hash,
                                now,
                                project_id,
                                tid,
                            ),
                        )
                        revised_task_ids.append(tid)
                        # Invalidate any pending/claimed external-agent handoffs bound to the superseded revision/scope!
                        conn.execute(
                            """
                            UPDATE external_agent_handoffs
                            SET status = 'STALE_REJECTED',
                                rejection_reason = ?,
                                updated_at_utc = ?
                            WHERE project_id = ? AND task_id = ? AND status IN ('PENDING', 'CLAIMED')
                            """,
                            (
                                f"invalidated by global hold {hold_id}: task_revision bumped to {new_rev}",
                                now,
                                project_id,
                                tid,
                            ),
                        )
                    elif old_t["status"] == "COMPLETED":
                        preserved_completed_ids.append(tid)
                    elif old_t["status"] == "QUIESCED_ON_GLOBAL_HOLD":
                        conn.execute(
                            "UPDATE tasks SET status = 'PENDING', updated_at_utc = ? WHERE project_id = ? AND task_id = ?",
                            (now, project_id, tid),
                        )

            # Supersede any existing tasks dropped from Sol's revised plan (preserve audit history; never leave runnable!)
            for old_tid, old_t in existing_tasks.items():
                if old_tid in updated_plan_ids:
                    continue
                if old_t["status"] == "COMPLETED" and old_tid not in affected_set:
                    preserved_completed_ids.append(old_tid)
                    continue
                tasks_needing_approval_invalidation.add(old_tid)
                new_rev = int(old_t["task_revision"]) + 1
                conn.execute(
                    """
                    UPDATE tasks
                    SET status = 'SUPERSEDED',
                        task_revision = ?,
                        updated_at_utc = ?
                    WHERE project_id = ? AND task_id = ?
                    """,
                    (new_rev, now, project_id, old_tid),
                )
                superseded_task_ids.append(old_tid)
                conn.execute(
                    """
                    UPDATE external_agent_handoffs
                    SET status = 'STALE_REJECTED',
                        rejection_reason = ?,
                        updated_at_utc = ?
                    WHERE project_id = ? AND task_id = ? AND status IN ('PENDING', 'CLAIMED')
                    """,
                    (
                        f"superseded by global hold {hold_id}: task removed from revised {ARCHITECT} plan",
                        now,
                        project_id,
                        old_tid,
                    ),
                )

            # Invalidate ALL prior PENDING/APPROVED decisions tied to affected, revised, or superseded tasks!
            invalidated_approvals: List[str] = []
            seen_inv_dec: set[str] = set()
            candidate_dec_ids = list(hold["affected_approvals"])
            if tasks_needing_approval_invalidation:
                placeholders = ",".join("?" for _ in tasks_needing_approval_invalidation)
                extra_rows = conn.execute(
                    f"""
                    SELECT decision_id FROM human_decisions
                    WHERE project_id = ? AND task_id IN ({placeholders})
                      AND status IN ('PENDING', 'APPROVED')
                    ORDER BY rowid ASC
                    """,
                    (project_id, *sorted(tasks_needing_approval_invalidation)),
                ).fetchall()
                for er in extra_rows:
                    if er["decision_id"] not in candidate_dec_ids:
                        candidate_dec_ids.append(er["decision_id"])

            for dec_id in candidate_dec_ids:
                if dec_id in seen_inv_dec:
                    continue
                drow = conn.execute(
                    "SELECT status, decision_note FROM human_decisions WHERE decision_id = ?", (dec_id,)
                ).fetchone()
                if drow and drow["status"] in ("PENDING", "APPROVED"):
                    prev_note = drow["decision_note"] or ""
                    conn.execute(
                        """
                        UPDATE human_decisions
                        SET status = 'STALE_REJECTED',
                            decision_note = ?,
                            resolved_at_utc = COALESCE(resolved_at_utc, ?)
                        WHERE decision_id = ?
                        """,
                        (f"{prev_note} | STALE_REJECTED: invalidated by global hold {hold_id}".strip(" |"), now, dec_id),
                    )
                    seen_inv_dec.add(dec_id)
                    invalidated_approvals.append(dec_id)

            # Release any remaining quiesced tasks still present in the revised plan cleanly back to PENDING
            conn.execute(
                """
                UPDATE tasks SET status = 'PENDING', updated_at_utc = ?
                WHERE project_id = ? AND status = 'QUIESCED_ON_GLOBAL_HOLD'
                """,
                (now, project_id),
            )
            conn.execute(
                """
                UPDATE global_rejection_holds
                SET status = 'AUTHORIZED_TO_RESUME',
                    resume_authorized_by = ?,
                    resume_authorized_at_utc = ?,
                    resume_note = ?,
                    updated_at_utc = ?
                WHERE hold_id = ?
                """,
                (actor, now, resume_note, now, hold_id),
            )
            all_after_rows = conn.execute(
                "SELECT * FROM tasks WHERE project_id = ? ORDER BY rowid ASC", (project_id,)
            ).fetchall()
            all_after_tasks = [self._decode_task(dict(r)) for r in all_after_rows]
            new_plan_hash = self.compute_plan_hash(all_after_tasks)
            conn.execute(
                """
                UPDATE projects
                SET status = 'RESUMED_AFTER_GLOBAL_REJECTION',
                    plan_revision = plan_revision + 1,
                    plan_hash = ?,
                    updated_at_utc = ?
                WHERE project_id = ?
                """,
                (new_plan_hash, now, project_id),
            )
            updated_hold = conn.execute(
                "SELECT * FROM global_rejection_holds WHERE hold_id = ?", (hold_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return {
                "hold": self._decode_global_hold(dict(updated_hold)),
                "revised_task_ids": revised_task_ids,
                "added_task_ids": added_task_ids,
                "superseded_task_ids": superseded_task_ids,
                "preserved_completed_task_ids": preserved_completed_ids,
                "invalidated_approval_ids": invalidated_approvals,
                "new_plan_hash": new_plan_hash,
            }
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Persistent Model Route State, Incidents & Recovery ----------------

    @staticmethod
    def _decode_route_state(row: Dict[str, Any]) -> Dict[str, Any]:
        row["attempt_history"] = json.loads(row.pop("attempt_history_json", "[]"))
        row["pending_primary_restore"] = bool(row["pending_primary_restore"])
        return row

    @staticmethod
    def _decode_incident(row: Dict[str, Any]) -> Dict[str, Any]:
        row["blocked_without_fallback"] = bool(row["blocked_without_fallback"])
        row["attempt_history"] = json.loads(row.pop("attempt_history_json", "[]"))
        row["support_report"] = json.loads(row.pop("support_report_json", "{}"))
        rv = row.pop("recovery_verification_json", None)
        row["recovery_verification"] = json.loads(rv) if rv else None
        return row

    def get_model_route_state(self, project_id: str, role: str, model_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM model_route_state WHERE project_id = ? AND role = ? AND model_id = ?",
                (project_id, role, model_id),
            ).fetchone()
            return self._decode_route_state(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_model_route_states(self, project_id: str, role: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if role is not None:
                rows = conn.execute(
                    "SELECT * FROM model_route_state WHERE project_id = ? AND role = ? ORDER BY quality_rank ASC",
                    (project_id, role),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM model_route_state WHERE project_id = ? ORDER BY role ASC, quality_rank ASC",
                    (project_id,),
                ).fetchall()
            return [self._decode_route_state(dict(r)) for r in rows]
        finally:
            conn.close()

    def record_model_attempt_state(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        quality_rank: int,
        availability_status: str,
        attempt_entry: Dict[str, Any],
        is_recoverable_failure: bool,
        reset_consecutive_on_success: bool = False,
    ) -> Dict[str, Any]:
        """Durably persists R3 attempt counters and attempt history across process restarts."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM model_route_state WHERE project_id = ? AND role = ? AND model_id = ?",
                (project_id, role, model_id),
            ).fetchone()
            if row is None:
                history = [attempt_entry]
                consec = 1 if is_recoverable_failure else 0
                total = 1
                conn.execute(
                    """
                    INSERT INTO model_route_state (
                        project_id, role, model_id, quality_rank, availability_status,
                        consecutive_recoverable_failures, total_attempts, attempt_history_json,
                        recovery_status, pending_primary_restore, updated_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'NONE', 0, ?)
                    """,
                    (
                        project_id,
                        role,
                        model_id,
                        int(quality_rank),
                        availability_status,
                        consec,
                        total,
                        json.dumps(history),
                        now,
                    ),
                )
            else:
                history = json.loads(row["attempt_history_json"] or "[]")
                history.append(attempt_entry)
                if reset_consecutive_on_success:
                    consec = 0
                elif is_recoverable_failure:
                    consec = int(row["consecutive_recoverable_failures"]) + 1
                else:
                    consec = int(row["consecutive_recoverable_failures"])
                total = int(row["total_attempts"]) + 1
                conn.execute(
                    """
                    UPDATE model_route_state
                    SET quality_rank = ?,
                        availability_status = ?,
                        consecutive_recoverable_failures = ?,
                        total_attempts = ?,
                        attempt_history_json = ?,
                        updated_at_utc = ?
                    WHERE project_id = ? AND role = ? AND model_id = ?
                    """,
                    (
                        int(quality_rank),
                        availability_status,
                        consec,
                        total,
                        json.dumps(history),
                        now,
                        project_id,
                        role,
                        model_id,
                    ),
                )
            updated = conn.execute(
                "SELECT * FROM model_route_state WHERE project_id = ? AND role = ? AND model_id = ?",
                (project_id, role, model_id),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_route_state(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def open_model_incident(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        availability_status: str,
        failover_model_id: Optional[str],
        blocked_without_fallback: bool,
        attempt_history: Sequence[Dict[str, Any]],
        support_report: Dict[str, Any],
        preserved_task_id: Optional[str],
        preserved_checkpoint_id: Optional[str],
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute(
                """
                SELECT * FROM model_incidents
                WHERE project_id = ? AND role = ? AND model_id = ? AND status != 'RESOLVED'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id, role, model_id),
            ).fetchone()
            if existing is not None:
                conn.execute("COMMIT;")
                return self._decode_incident(dict(existing))
            inc_id = f"inc_{uuid.uuid4().hex[:12]}"
            report_with_id = dict(support_report)
            report_with_id["incident_id"] = inc_id
            conn.execute(
                """
                INSERT INTO model_incidents (
                    incident_id, project_id, role, model_id, status, availability_status,
                    failover_model_id, blocked_without_fallback, attempt_count,
                    attempt_history_json, support_report_json,
                    preserved_task_id, preserved_checkpoint_id,
                    created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    inc_id,
                    project_id,
                    role,
                    model_id,
                    availability_status,
                    failover_model_id,
                    1 if blocked_without_fallback else 0,
                    len(attempt_history),
                    json.dumps(list(attempt_history)),
                    json.dumps(report_with_id),
                    preserved_task_id,
                    preserved_checkpoint_id,
                    now,
                    now,
                ),
            )
            conn.execute(
                """
                UPDATE model_route_state
                SET active_incident_id = ?, availability_status = ?, updated_at_utc = ?
                WHERE project_id = ? AND role = ? AND model_id = ?
                """,
                (inc_id, availability_status, now, project_id, role, model_id),
            )
            row = conn.execute(
                "SELECT * FROM model_incidents WHERE incident_id = ?", (inc_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_incident(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_open_model_incident(self, project_id: str, role: str, model_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                """
                SELECT * FROM model_incidents
                WHERE project_id = ? AND role = ? AND model_id = ? AND status != 'RESOLVED'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id, role, model_id),
            ).fetchone()
            return self._decode_incident(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_model_incidents(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM model_incidents WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_incident(dict(r)) for r in rows]
        finally:
            conn.close()

    def mark_incident_recovery_requested(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        reported_by: str,
        repair_note: str = "",
    ) -> Dict[str, Any]:
        actor = assert_human_actor(reported_by, "report_provider_repair")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                """
                SELECT * FROM model_incidents
                WHERE project_id = ? AND role = ? AND model_id = ? AND status != 'RESOLVED'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id, role, model_id),
            ).fetchone()
            if row is None:
                raise KeyError(
                    f"No open model incident found for project={project_id!r}, role={role!r}, model_id={model_id!r}"
                )
            conn.execute(
                """
                UPDATE model_incidents
                SET status = 'RECOVERY_REQUESTED',
                    recovery_requested_by = ?,
                    recovery_requested_at_utc = ?,
                    recovery_note = ?,
                    updated_at_utc = ?
                WHERE incident_id = ?
                """,
                (actor, now, repair_note, now, row["incident_id"]),
            )
            conn.execute(
                """
                UPDATE model_route_state
                SET recovery_status = 'RECOVERY_REQUESTED', updated_at_utc = ?
                WHERE project_id = ? AND role = ? AND model_id = ?
                """,
                (now, project_id, role, model_id),
            )
            updated = conn.execute(
                "SELECT * FROM model_incidents WHERE incident_id = ?", (row["incident_id"],)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_incident(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def mark_incident_recovery_verified(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        authorized_by: str,
        verification_report: Dict[str, Any],
    ) -> Dict[str, Any]:
        actor = assert_human_actor(authorized_by, "verify_primary_recovery")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                """
                SELECT * FROM model_incidents
                WHERE project_id = ? AND role = ? AND model_id = ? AND status = 'RECOVERY_REQUESTED'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id, role, model_id),
            ).fetchone()
            if row is None:
                raise RuntimeError(
                    f"Cannot verify recovery for {role}/{model_id}: incident must be in RECOVERY_REQUESTED state."
                )
            conn.execute(
                """
                UPDATE model_incidents
                SET status = 'RECOVERY_VERIFIED',
                    recovery_authorized_by = ?,
                    recovery_verification_json = ?,
                    updated_at_utc = ?
                WHERE incident_id = ?
                """,
                (actor, json.dumps(verification_report), now, row["incident_id"]),
            )
            conn.execute(
                """
                UPDATE model_route_state
                SET recovery_status = 'RECOVERY_VERIFIED',
                    pending_primary_restore = 1,
                    updated_at_utc = ?
                WHERE project_id = ? AND role = ? AND model_id = ?
                """,
                (now, project_id, role, model_id),
            )
            updated = conn.execute(
                "SELECT * FROM model_incidents WHERE incident_id = ?", (row["incident_id"],)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_incident(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def restore_primary_at_safe_boundary(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
    ) -> Dict[str, Any]:
        """Restores verified Primary ONLY when zero tasks for `role` are in-flight.

        Unblocks ROLE_UNAVAILABLE_BLOCKED tasks back to PENDING without touching
        COMPLETED tasks or UNRESOLVED_LIABILITY external outcomes.
        """
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            in_flight = [
                r["task_id"]
                for r in conn.execute(
                    """
                    SELECT task_id FROM tasks
                    WHERE project_id = ? AND assigned_role = ?
                      AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION')
                    """,
                    (project_id, role),
                ).fetchall()
            ]
            if in_flight:
                conn.execute("COMMIT;")
                return {
                    "restored": False,
                    "reason": "IN_FLIGHT_TASK_ACTIVE",
                    "in_flight_tasks": in_flight,
                }
            rs = conn.execute(
                "SELECT * FROM model_route_state WHERE project_id = ? AND role = ? AND model_id = ?",
                (project_id, role, model_id),
            ).fetchone()
            if rs is None or not bool(rs["pending_primary_restore"]) or rs["recovery_status"] != "RECOVERY_VERIFIED":
                conn.execute("COMMIT;")
                return {
                    "restored": False,
                    "reason": "RECOVERY_NOT_VERIFIED",
                    "in_flight_tasks": [],
                }
            inc_id = rs["active_incident_id"]
            if inc_id:
                conn.execute(
                    """
                    UPDATE model_incidents
                    SET status = 'RESOLVED', restored_at_utc = ?, updated_at_utc = ?
                    WHERE incident_id = ?
                    """,
                    (now, now, inc_id),
                )
            conn.execute(
                """
                UPDATE model_route_state
                SET availability_status = 'REACHABLE',
                    consecutive_recoverable_failures = 0,
                    active_incident_id = NULL,
                    recovery_status = 'RESTORED',
                    pending_primary_restore = 0,
                    updated_at_utc = ?
                WHERE project_id = ? AND role = ? AND model_id = ?
                """,
                (now, project_id, role, model_id),
            )
            unblocked = [
                r["task_id"]
                for r in conn.execute(
                    """
                    SELECT task_id FROM tasks
                    WHERE project_id = ? AND assigned_role = ? AND status = 'ROLE_UNAVAILABLE_BLOCKED'
                    """,
                    (project_id, role),
                ).fetchall()
            ]
            if unblocked:
                conn.execute(
                    """
                    UPDATE tasks
                    SET status = 'PENDING', updated_at_utc = ?
                    WHERE project_id = ? AND assigned_role = ? AND status = 'ROLE_UNAVAILABLE_BLOCKED'
                    """,
                    (now, project_id, role),
                )
            active_hold = conn.execute(
                "SELECT hold_id FROM global_rejection_holds WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME' LIMIT 1",
                (project_id,),
            ).fetchone()
            if active_hold is None:
                col_name = "active_luna_model" if role == "luna" else "active_sol_model"
                conn.execute(
                    f"UPDATE projects SET {col_name} = ?, status = 'PRIMARY_RESTORED', updated_at_utc = ? WHERE project_id = ?",
                    (model_id, now, project_id),
                )
            unresolved_liabilities = [
                r["outcome_id"]
                for r in conn.execute(
                    "SELECT outcome_id FROM external_outcomes WHERE project_id = ? AND outcome_status = 'UNRESOLVED_LIABILITY'",
                    (project_id,),
                ).fetchall()
            ]
            conn.execute("COMMIT;")
            return {
                "restored": True,
                "incident_id": inc_id,
                "role": role,
                "model_id": model_id,
                "unblocked_tasks": unblocked,
                "preserved_unresolved_liabilities": unresolved_liabilities,
            }
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- External / Financial Outcomes (Never Auto-Released) ----------------

    def record_external_outcome(
        self,
        *,
        project_id: str,
        task_id: Optional[str],
        role: str,
        model_id: str,
        attempt_id: str,
        outcome_status: str,
        provider_request_id: Optional[str] = None,
        reserved_micro_usd: int = 0,
        actual_billed_micro_usd: Optional[int] = None,
        details: Optional[Dict[str, Any]] = None,
    ) -> str:
        if outcome_status not in VALID_EXTERNAL_OUTCOME_STATUSES:
            raise ValueError(f"Invalid external outcome status: {outcome_status!r}")
        outcome_id = f"ext_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO external_outcomes (
                    outcome_id, project_id, task_id, role, model_id, attempt_id,
                    provider_request_id, outcome_status, reserved_micro_usd,
                    actual_billed_micro_usd, details_json, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    outcome_id,
                    project_id,
                    task_id,
                    role,
                    model_id,
                    attempt_id,
                    provider_request_id,
                    outcome_status,
                    int(reserved_micro_usd),
                    int(actual_billed_micro_usd) if actual_billed_micro_usd is not None else None,
                    json.dumps(details or {}),
                    now,
                    now,
                ),
            )
            conn.execute("COMMIT;")
            return outcome_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def record_provider_dispatch_pending(
        self,
        *,
        project_id: str,
        dispatch_key: str,
        task_id: Optional[str],
        role: str,
        model_id: str,
        attempt_id: str,
        details: Dict[str, Any],
    ) -> str:
        """Records a request that is about to be sent, unless the same request was already sent or is on its way.

        One transaction: if an outcome with the same `dispatch_key` exists that is pending, committed or of unknown
        cost, nothing is written and DuplicateProviderDispatch is raised. A request that certainly cost nothing
        (RECONCILED_ZERO_COST) may be sent again. Used by provider profiles that have no reservation database.
        """
        key = str(dispatch_key or "").strip()
        if not key:
            raise ValueError("dispatch_key is required")
        outcome_id = f"ext_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            dup = conn.execute(
                """
                SELECT outcome_id, outcome_status FROM external_outcomes
                WHERE project_id = ? AND json_extract(details_json, '$.dispatch_key') = ?
                  AND outcome_status IN ('DISPATCH_PENDING', 'COMMITTED', 'UNRESOLVED_LIABILITY', 'RECONCILED_COMMITTED')
                LIMIT 1
                """,
                (project_id, key),
            ).fetchone()
            if dup is not None:
                conn.execute("ROLLBACK;")
                raise DuplicateProviderDispatch(
                    f"request {key!r} was already sent (outcome {dup['outcome_id']}, {dup['outcome_status']})."
                )
            conn.execute(
                """
                INSERT INTO external_outcomes (
                    outcome_id, project_id, task_id, role, model_id, attempt_id,
                    provider_request_id, outcome_status, reserved_micro_usd,
                    actual_billed_micro_usd, details_json, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'DISPATCH_PENDING', 0, NULL, ?, ?, ?)
                """,
                (outcome_id, project_id, task_id, role, model_id, attempt_id,
                 json.dumps({**(details or {}), "dispatch_key": key, "dispatched_to_network": False}), now, now),
            )
            conn.execute("COMMIT;")
            return outcome_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_external_outcomes(
        self, project_id: str, *, only_unresolved: bool = False
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if only_unresolved:
                rows = conn.execute(
                    """
                    SELECT * FROM external_outcomes
                    WHERE project_id = ? AND outcome_status = 'UNRESOLVED_LIABILITY'
                    ORDER BY rowid ASC
                    """,
                    (project_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM external_outcomes WHERE project_id = ? ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["details"] = json.loads(d.pop("details_json", "{}"))
                out.append(d)
            return out
        finally:
            conn.close()

    def reconcile_external_outcome(
        self,
        *,
        outcome_id: str,
        reconciled_status: str,
        reconciled_by: str,
        actual_billed_micro_usd: Optional[int] = None,
        reconciliation_note: str = "",
    ) -> Dict[str, Any]:
        """Explicitly reconciles an UNRESOLVED_LIABILITY after authoritative provider/operator verification."""
        if reconciled_status not in ("RECONCILED_ZERO_COST", "RECONCILED_COMMITTED"):
            raise ValueError(f"Invalid reconciled_status: {reconciled_status!r}")
        actor = assert_human_actor(reconciled_by, "reconcile_external_outcome")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_outcomes WHERE outcome_id = ?", (outcome_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"External outcome {outcome_id!r} not found")
            details = json.loads(row["details_json"] or "{}")
            details["reconciled_by"] = actor
            details["reconciled_at_utc"] = now
            details["reconciliation_note"] = reconciliation_note
            conn.execute(
                """
                UPDATE external_outcomes
                SET outcome_status = ?, actual_billed_micro_usd = ?, details_json = ?, updated_at_utc = ?
                WHERE outcome_id = ?
                """,
                (
                    reconciled_status,
                    int(actual_billed_micro_usd) if actual_billed_micro_usd is not None else row["actual_billed_micro_usd"],
                    json.dumps(details),
                    now,
                    outcome_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM external_outcomes WHERE outcome_id = ?", (outcome_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            d = dict(updated)
            d["details"] = json.loads(d.pop("details_json", "{}"))
            return d
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Unsettled paid requests block the next one ----------------

    @staticmethod
    def _blocking_liabilities(
        conn: sqlite3.Connection, project_id: str, *, conversation_key: Optional[str], exclude_outcome_id: str = ""
    ) -> List[str]:
        out: List[str] = []
        for r in conn.execute(
            """
            SELECT outcome_id, outcome_status, reserved_micro_usd, actual_billed_micro_usd, details_json
            FROM external_outcomes
            WHERE project_id = ? AND outcome_status IN ('UNRESOLVED_LIABILITY', 'DISPATCH_PENDING') AND outcome_id != ?
            ORDER BY rowid ASC
            """,
            (project_id, exclude_outcome_id),
        ).fetchall():
            det = json.loads(r["details_json"] or "{}")
            sent = bool(det.get("dispatched_to_network"))
            if r["outcome_status"] == "DISPATCH_PENDING":
                # Sent, but its result was never recorded. A chat reply may simply still be streaming.
                blocks = sent and (conversation_key is not None or det.get("turn_type") != "conversation")
            else:
                # Offline fixtures reserve nothing and send nothing, so they cannot owe anything.
                blocks = sent or int(r["reserved_micro_usd"] or 0) > 0 or int(r["actual_billed_micro_usd"] or 0) > 0
            if blocks and (conversation_key is None or det.get("conversation_key") == conversation_key):
                out.append(r["outcome_id"])
        return out

    def list_blocking_liabilities(self, project_id: str, *, conversation_key: Optional[str] = None) -> List[str]:
        """Paid requests whose charge is unknown and which therefore forbid the next request.

        Automatic work is blocked by every such request in the project. A chat message the owner sends is a new
        decision of theirs, so it (`conversation_key`) is blocked only by an unsettled request for that same message.
        Only `reconcile_external_outcome`, by a person, clears a liability; time and restarts never do.
        """
        conn = self._connect()
        try:
            return self._blocking_liabilities(conn, project_id, conversation_key=conversation_key)
        finally:
            conn.close()

    def claim_network_dispatch(
        self, *, project_id: str, outcome_id: str, grant_id: str, conversation_key: Optional[str] = None
    ) -> List[str]:
        """The last step before a request is sent: one transaction that rechecks the grant and all liabilities.

        Returns [] once the pending outcome is marked as sent. Otherwise returns the blocking outcome ids and
        marks nothing, and the caller must not send.
        """
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            grant = conn.execute(
                "SELECT status FROM live_project_authorizations WHERE grant_id = ? AND project_id = ?", (grant_id, project_id)
            ).fetchone()
            if grant is None or grant["status"] != "ACTIVE":
                raise PermissionError(f"Live authorization grant {grant_id!r} is not ACTIVE.")
            row = conn.execute(
                "SELECT outcome_status, details_json FROM external_outcomes WHERE outcome_id = ? AND project_id = ?",
                (outcome_id, project_id),
            ).fetchone()
            if row is None or row["outcome_status"] != "DISPATCH_PENDING":
                raise PermissionError(f"External outcome {outcome_id!r} is not waiting to be sent.")
            blocking = self._blocking_liabilities(
                conn, project_id, conversation_key=conversation_key, exclude_outcome_id=outcome_id
            )
            if not blocking:
                now = utc_now_iso()
                det = {**json.loads(row["details_json"] or "{}"), "dispatched_to_network": True, "dispatched_at_utc": now}
                conn.execute(
                    "UPDATE external_outcomes SET details_json = ?, updated_at_utc = ? WHERE outcome_id = ?",
                    (json.dumps(det), now, outcome_id),
                )
            conn.execute("COMMIT;")
            return blocking
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_external_outcome(
        self,
        *,
        outcome_id: str,
        outcome_status: str,
        provider_request_id: Optional[str] = None,
        actual_billed_micro_usd: Optional[int] = None,
        details_update: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Updates an in-flight DISPATCH_PENDING outcome atomically (e.g. setting dispatched_to_network or settling)."""
        if outcome_status not in VALID_EXTERNAL_OUTCOME_STATUSES:
            raise ValueError(f"Invalid external outcome status: {outcome_status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_outcomes WHERE outcome_id = ?", (outcome_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"External outcome {outcome_id!r} not found")
            details = json.loads(row["details_json"] or "{}")
            if details_update:
                details.update(details_update)
            conn.execute(
                """
                UPDATE external_outcomes
                SET outcome_status = ?,
                    provider_request_id = COALESCE(?, provider_request_id),
                    actual_billed_micro_usd = COALESCE(?, actual_billed_micro_usd),
                    details_json = ?,
                    updated_at_utc = ?
                WHERE outcome_id = ?
                """,
                (
                    outcome_status,
                    provider_request_id,
                    int(actual_billed_micro_usd) if actual_billed_micro_usd is not None else None,
                    json.dumps(details),
                    now,
                    outcome_id,
                ),
            )
            updated = conn.execute(
                "SELECT * FROM external_outcomes WHERE outcome_id = ?", (outcome_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            d = dict(updated)
            d["details"] = json.loads(d.pop("details_json", "{}"))
            return d
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_effective_liability_micro_usd(self, project_id: str) -> int:
        """Conservative cumulative micro-USD liability across committed, pending, and unresolved outcomes."""
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT outcome_status, reserved_micro_usd, actual_billed_micro_usd FROM external_outcomes WHERE project_id = ?",
                (project_id,),
            ).fetchall()
            total = 0
            for r in rows:
                st = r["outcome_status"]
                if st in ("COMMITTED", "RECONCILED_COMMITTED"):
                    total += int(r["actual_billed_micro_usd"] if r["actual_billed_micro_usd"] is not None else r["reserved_micro_usd"])
                elif st in ("UNRESOLVED_LIABILITY", "DISPATCH_PENDING"):
                    total += int(r["reserved_micro_usd"])
                # RECONCILED_ZERO_COST contributes 0
            return total
        finally:
            conn.close()

    # ---------------- Promotion Journals (Multi-File Crash Recovery) ----------------

    @staticmethod
    def _decode_promotion_journal(row: Dict[str, Any]) -> Dict[str, Any]:
        row["file_manifest"] = json.loads(row.pop("file_manifest_json", "{}"))
        return row

    def create_promotion_journal(
        self,
        *,
        project_id: str,
        task_id: str,
        task_revision: int,
        scope_hash: str,
        artifact_id: str,
        artifact_sha256: str,
        verification_id: str,
        backup_dir: str,
        file_manifest: Dict[str, Dict[str, Any]],
        status: str = "APPLYING",
        review_artifact_id: Optional[str] = None,
        review_artifact_sha256: Optional[str] = None,
        failure_reason: Optional[str] = None,
    ) -> Dict[str, Any]:
        if status not in VALID_PROMOTION_JOURNAL_STATUSES:
            raise ValueError(f"Invalid promotion journal status: {status!r}")
        if (review_artifact_id is None) != (review_artifact_sha256 is None):
            raise ValueError(
                "SOL_REVIEW_BINDING_INCOMPLETE: review_artifact_id and review_artifact_sha256 must both be provided or both None."
            )
        if review_artifact_id is not None:
            rev_art = self.get_artifact_with_hash_check(review_artifact_id)
            if rev_art["content_sha256"] != review_artifact_sha256:
                raise RuntimeError(
                    f"SOL_REVIEW_HASH_MISMATCH: review_artifact_sha256 {review_artifact_sha256!r} != "
                    f"stored {rev_art['content_sha256']!r} for {review_artifact_id!r}."
                )
        journal_id = f"pjour_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO promotion_journals (
                    journal_id, project_id, task_id, task_revision, scope_hash,
                    artifact_id, artifact_sha256, verification_id,
                    review_artifact_id, review_artifact_sha256, failure_reason,
                    status, backup_dir, file_manifest_json, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    journal_id,
                    project_id,
                    task_id,
                    int(task_revision),
                    scope_hash,
                    artifact_id,
                    artifact_sha256,
                    verification_id,
                    review_artifact_id,
                    review_artifact_sha256,
                    failure_reason,
                    status,
                    str(backup_dir),
                    json.dumps(file_manifest),
                    now,
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM promotion_journals WHERE journal_id = ?", (journal_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_promotion_journal(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_promotion_journal_status(
        self,
        journal_id: str,
        status: str,
        *,
        failure_reason: Optional[str] = None,
    ) -> Dict[str, Any]:
        if status not in VALID_PROMOTION_JOURNAL_STATUSES:
            raise ValueError(f"Invalid promotion journal status: {status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            if failure_reason is not None:
                conn.execute(
                    "UPDATE promotion_journals SET status = ?, failure_reason = ?, updated_at_utc = ? WHERE journal_id = ?",
                    (status, str(failure_reason), now, journal_id),
                )
            else:
                conn.execute(
                    "UPDATE promotion_journals SET status = ?, updated_at_utc = ? WHERE journal_id = ?",
                    (status, now, journal_id),
                )
            row = conn.execute(
                "SELECT * FROM promotion_journals WHERE journal_id = ?", (journal_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Promotion journal {journal_id!r} not found")
            conn.execute("COMMIT;")
            return self._decode_promotion_journal(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_promotion_journals(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM promotion_journals WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_promotion_journal(dict(r)) for r in rows]
        finally:
            conn.close()

    # ---------------- Separate Live-Project Authorizations ----------------

    @staticmethod
    def _decode_live_grant(row: Dict[str, Any]) -> Dict[str, Any]:
        row["approved_actions"] = json.loads(row.pop("approved_actions_json", "[]"))
        row["approved_model_routes"] = json.loads(row.pop("approved_model_routes_json", "{}"))
        if not int(row.get("cumulative_max_dispatches") or 0):
            row["cumulative_max_dispatches"] = int(row["max_dispatch_count"])
        if not row.get("grant_category"):
            acts = {str(a).strip() for a in row["approved_actions"]}
            row["grant_category"] = "conversation" if acts == {"conversation"} else "workflow"
        return row

    def get_project_cumulative_dispatches(self, project_id: str) -> int:
        """Cumulative live dispatch count across ALL historical and active grants (workflow + conversation combined; never resets)."""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT COALESCE(SUM(dispatches_used), 0) AS total FROM live_project_authorizations WHERE project_id = ?",
                (project_id,),
            ).fetchone()
            return int(row["total"]) if row is not None else 0
        finally:
            conn.close()

    def save_live_project_authorization(self, grant: Dict[str, Any]) -> Dict[str, Any]:
        """Saves an owner-signed project-scoped live authorization grant.

        Mechanically enforces:
          - At most one ACTIVE grant per project per grant_category ('workflow' vs 'conversation').
          - Non-resetting project-wide cumulative dispatch & spend ceilings across BOTH categories
            checked atomically inside BEGIN IMMEDIATE so concurrency cannot bypass ceilings.
        """
        now = utc_now_iso()
        acts = [str(a).strip() for a in (grant.get("approved_actions") or ())]
        grant_category = str(
            grant.get("grant_category") or ("conversation" if set(acts) == {"conversation"} else "workflow")
        )
        if grant_category not in VALID_GRANT_CATEGORIES:
            raise ValueError(f"Invalid grant_category {grant_category!r}; expected one of {sorted(VALID_GRANT_CATEGORIES)}")
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            has_cat_col = self._column_exists(conn, "live_project_authorizations", "grant_category")
            if grant_category == "conversation" and not has_cat_col:
                raise RuntimeError(
                    "ORCHESTRATOR_V2_SCHEMA_REQUIRED: live_project_authorizations.grant_category not migrated on this database."
                )
            if has_cat_col:
                existing_active = conn.execute(
                    """
                    SELECT grant_id FROM live_project_authorizations
                    WHERE project_id = ? AND status = 'ACTIVE' AND grant_category = ?
                    LIMIT 1
                    """,
                    (grant["project_id"], grant_category),
                ).fetchone()
            else:
                existing_active = conn.execute(
                    "SELECT grant_id FROM live_project_authorizations WHERE project_id = ? AND status = 'ACTIVE' LIMIT 1",
                    (grant["project_id"],),
                ).fetchone()
            if existing_active is not None:
                raise PermissionError(
                    f"PRIOR_ACTIVE_GRANT_MUST_BE_REVOKED_FIRST: project {grant['project_id']!r} already has "
                    f"ACTIVE {grant_category!r} grant {existing_active['grant_id']!r}. "
                    "Explicitly revoke it via `auth revoke` before issuing a new grant in the same category."
                )

            # Historical dispatch and spend records remain preserved for informational accounting only.
            # Local monetary and dispatch ceilings are no longer enforced.
            cum_cap = int(grant.get("cumulative_max_dispatches", grant.get("max_dispatch_count", 0)))

            if has_cat_col:
                conn.execute(
                    """
                    INSERT INTO live_project_authorizations (
                        grant_id, project_id, workspace_path,
                        approved_actions_json, grant_category, approved_model_routes_json,
                        plan_revision, plan_hash,
                        max_spend_micro_usd, max_request_micro_usd, max_dispatch_count,
                        cumulative_max_dispatches, dispatches_used, issued_at_epoch, expires_at_epoch,
                        approved_by, owner_approval_nonce, owner_approval_hmac,
                        approval_note, grant_hmac_sha256, status,
                        created_at_utc, updated_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        grant["grant_id"],
                        grant["project_id"],
                        grant["workspace_path"],
                        json.dumps(list(grant["approved_actions"])),
                        grant_category,
                        json.dumps(grant["approved_model_routes"]),
                        int(grant["plan_revision"]),
                        str(grant["plan_hash"]),
                        int(grant["max_spend_micro_usd"]),
                        int(grant["max_request_micro_usd"]),
                        int(grant["max_dispatch_count"]),
                        cum_cap,
                        int(grant.get("dispatches_used", 0)),
                        float(grant["issued_at_epoch"]),
                        float(grant["expires_at_epoch"]),
                        str(grant["approved_by"]),
                        str(grant["owner_approval_nonce"]),
                        str(grant["owner_approval_hmac"]),
                        str(grant.get("approval_note") or ""),
                        str(grant["grant_hmac_sha256"]),
                        str(grant.get("status") or "ACTIVE"),
                        grant.get("created_at_utc") or now,
                        now,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO live_project_authorizations (
                        grant_id, project_id, workspace_path,
                        approved_actions_json, approved_model_routes_json,
                        plan_revision, plan_hash,
                        max_spend_micro_usd, max_request_micro_usd, max_dispatch_count,
                        cumulative_max_dispatches, dispatches_used, issued_at_epoch, expires_at_epoch,
                        approved_by, owner_approval_nonce, owner_approval_hmac,
                        approval_note, grant_hmac_sha256, status,
                        created_at_utc, updated_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        grant["grant_id"],
                        grant["project_id"],
                        grant["workspace_path"],
                        json.dumps(list(grant["approved_actions"])),
                        json.dumps(grant["approved_model_routes"]),
                        int(grant["plan_revision"]),
                        str(grant["plan_hash"]),
                        int(grant["max_spend_micro_usd"]),
                        int(grant["max_request_micro_usd"]),
                        int(grant["max_dispatch_count"]),
                        cum_cap,
                        int(grant.get("dispatches_used", 0)),
                        float(grant["issued_at_epoch"]),
                        float(grant["expires_at_epoch"]),
                        str(grant["approved_by"]),
                        str(grant["owner_approval_nonce"]),
                        str(grant["owner_approval_hmac"]),
                        str(grant.get("approval_note") or ""),
                        str(grant["grant_hmac_sha256"]),
                        str(grant.get("status") or "ACTIVE"),
                        grant.get("created_at_utc") or now,
                        now,
                    ),
                )
            row = conn.execute(
                "SELECT * FROM live_project_authorizations WHERE grant_id = ?", (grant["grant_id"],)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_live_grant(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_active_live_project_authorization(
        self,
        project_id: str,
        *,
        grant_category: str = "workflow",
    ) -> Optional[Dict[str, Any]]:
        if grant_category not in VALID_GRANT_CATEGORIES:
            raise ValueError(f"Invalid grant_category: {grant_category!r}")
        conn = self._connect()
        try:
            if self._column_exists(conn, "live_project_authorizations", "grant_category"):
                row = conn.execute(
                    """
                    SELECT * FROM live_project_authorizations
                    WHERE project_id = ? AND status = 'ACTIVE' AND grant_category = ?
                    ORDER BY rowid DESC LIMIT 1
                    """,
                    (project_id, grant_category),
                ).fetchone()
            else:
                if grant_category != "workflow":
                    return None
                row = conn.execute(
                    """
                    SELECT * FROM live_project_authorizations
                    WHERE project_id = ? AND status = 'ACTIVE'
                    ORDER BY rowid DESC LIMIT 1
                    """,
                    (project_id,),
                ).fetchone()
            return self._decode_live_grant(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_live_project_authorizations(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM live_project_authorizations WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_live_grant(dict(r)) for r in rows]
        finally:
            conn.close()

    def update_live_project_authorization_status(self, grant_id: str, status: str) -> Dict[str, Any]:
        if status not in ("ACTIVE", "REVOKED", "EXHAUSTED", "EXPIRED"):
            raise ValueError(f"Invalid grant status: {status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            cur = conn.execute(
                "SELECT status FROM live_project_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if cur is not None and cur["status"] in _TERMINAL_GRANT_STATUSES and status == "ACTIVE":
                raise PermissionError(
                    f"GRANT_IMMUTABLE_TERMINAL: cannot reactivate {cur['status']} live grant {grant_id!r}; "
                    "issue a fresh owner-signed grant."
                )
            conn.execute(
                "UPDATE live_project_authorizations SET status = ?, updated_at_utc = ? WHERE grant_id = ?",
                (status, now, grant_id),
            )
            row = conn.execute(
                "SELECT * FROM live_project_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Live authorization grant {grant_id!r} not found")
            conn.execute("COMMIT;")
            return self._decode_live_grant(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Unified Owner-Controlled Project Execution Policies ----------------

    @staticmethod
    def _decode_project_policy(row: Dict[str, Any]) -> Dict[str, Any]:
        row["approved_actions"] = json.loads(row.pop("approved_actions_json", "[]"))
        row["approved_external_agents"] = json.loads(row.pop("approved_external_agents_json", "[]"))
        row["max_total_spend_micro_usd"] = int(row["max_total_spend_micro_usd"])
        row["max_request_micro_usd"] = int(row["max_request_micro_usd"])
        row["max_total_dispatches"] = int(row["max_total_dispatches"])
        row["max_external_agent_runs"] = int(row["max_external_agent_runs"])
        row["external_agent_wall_time_seconds"] = int(row["external_agent_wall_time_seconds"])
        row["issued_at_epoch"] = float(row["issued_at_epoch"])
        row["expires_at_epoch"] = float(row["expires_at_epoch"])
        return row

    def save_project_execution_policy(self, policy: Dict[str, Any]) -> Dict[str, Any]:
        """Atomically saves a signed owner ProjectExecutionPolicy, revoking any superseded prior ACTIVE/PAUSED policy.

        Historical spending, dispatch, and external-run counters remain preserved for informational accounting only;
        local monetary and dispatch ceilings are not enforced.
        """
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            if not self._table_exists(conn, "project_execution_policies"):
                raise RuntimeError("ORCHESTRATOR_V2_SCHEMA_REQUIRED: project_execution_policies table missing.")

            pid = str(policy["project_id"])

            # Revoke any prior ACTIVE or PAUSED policies & their active sub-grants cleanly (history preserved!)
            conn.execute(
                "UPDATE project_execution_policies SET status = 'REVOKED', updated_at_utc = ? "
                "WHERE project_id = ? AND status IN ('ACTIVE', 'PAUSED')",
                (now, pid),
            )
            conn.execute(
                "UPDATE live_project_authorizations SET status = 'REVOKED', updated_at_utc = ? "
                "WHERE project_id = ? AND status = 'ACTIVE'",
                (now, pid),
            )
            conn.execute(
                "UPDATE external_agent_authorizations SET status = 'REVOKED', updated_at_utc = ? "
                "WHERE project_id = ? AND status = 'ACTIVE'",
                (now, pid),
            )

            conn.execute(
                """
                INSERT INTO project_execution_policies (
                    policy_id, project_id, workspace_path, verification_contract_sha256,
                    approved_actions_json, approved_external_agents_json,
                    max_total_spend_micro_usd, max_request_micro_usd,
                    max_total_dispatches, max_external_agent_runs, external_agent_wall_time_seconds,
                    issued_at_epoch, expires_at_epoch, approved_by,
                    owner_approval_nonce, owner_approval_hmac, approval_note,
                    status, policy_hmac_sha256, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(policy["policy_id"]),
                    pid,
                    str(policy["workspace_path"]),
                    str(policy.get("verification_contract_sha256") or ""),
                    json.dumps(list(policy.get("approved_actions") or ())),
                    json.dumps(list(policy.get("approved_external_agents") or ())),
                    int(policy["max_total_spend_micro_usd"]),
                    int(policy["max_request_micro_usd"]),
                    int(policy["max_total_dispatches"]),
                    int(policy.get("max_external_agent_runs") or 0),
                    int(policy.get("external_agent_wall_time_seconds") or 180),
                    float(policy["issued_at_epoch"]),
                    float(policy["expires_at_epoch"]),
                    str(policy["approved_by"]),
                    str(policy["owner_approval_nonce"]),
                    str(policy["owner_approval_hmac"]),
                    str(policy.get("approval_note") or ""),
                    str(policy.get("status") or "ACTIVE"),
                    str(policy["policy_hmac_sha256"]),
                    str(policy.get("created_at_utc") or now),
                    now,
                ),
            )
            saved = conn.execute(
                "SELECT * FROM project_execution_policies WHERE policy_id = ?", (policy["policy_id"],)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_project_policy(dict(saved))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_active_project_execution_policy(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "project_execution_policies"):
                return None
            row = conn.execute(
                """
                SELECT * FROM project_execution_policies
                WHERE project_id = ? AND status = 'ACTIVE'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id,),
            ).fetchone()
            return self._decode_project_policy(dict(row)) if row is not None else None
        finally:
            conn.close()

    def get_latest_project_execution_policy(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "project_execution_policies"):
                return None
            row = conn.execute(
                "SELECT * FROM project_execution_policies WHERE project_id = ? ORDER BY rowid DESC LIMIT 1",
                (project_id,),
            ).fetchone()
            return self._decode_project_policy(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_project_execution_policies(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "project_execution_policies"):
                return []
            rows = conn.execute(
                "SELECT * FROM project_execution_policies WHERE project_id = ? ORDER BY rowid DESC",
                (project_id,),
            ).fetchall()
            return [self._decode_project_policy(dict(r)) for r in rows]
        finally:
            conn.close()

    def update_project_execution_policy_status(self, policy_id: str, status: str) -> Dict[str, Any]:
        """Updates policy status atomically; PAUSED/REVOKED/EXPIRED immediately revokes active derived sub-grants."""
        if status not in ("ACTIVE", "PAUSED", "REVOKED", "EXPIRED"):
            raise ValueError(f"Invalid policy status: {status!r}")
        if status == "REVOKED":
            with self.approval_lock():  # never in the middle of writing files
                return self._set_project_execution_policy_status(policy_id, status)
        return self._set_project_execution_policy_status(policy_id, status)

    def _set_project_execution_policy_status(self, policy_id: str, status: str) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM project_execution_policies WHERE policy_id = ?", (policy_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Project execution policy {policy_id!r} not found")
            if row["status"] in ("REVOKED", "EXPIRED") and status == "ACTIVE":
                raise PermissionError(
                    f"POLICY_IMMUTABLE_TERMINAL: cannot reactivate {row['status']} policy {policy_id!r}; create a fresh policy."
                )
            conn.execute(
                "UPDATE project_execution_policies SET status = ?, updated_at_utc = ? WHERE policy_id = ?",
                (status, now, policy_id),
            )
            if status in ("PAUSED", "REVOKED", "EXPIRED"):
                conn.execute(
                    "UPDATE live_project_authorizations SET status = 'REVOKED', updated_at_utc = ? "
                    "WHERE project_id = ? AND status = 'ACTIVE'",
                    (now, row["project_id"]),
                )
                conn.execute(
                    "UPDATE external_agent_authorizations SET status = 'REVOKED', updated_at_utc = ? "
                    "WHERE project_id = ? AND status = 'ACTIVE'",
                    (now, row["project_id"]),
                )
            updated = conn.execute(
                "SELECT * FROM project_execution_policies WHERE policy_id = ?", (policy_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_project_policy(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def consume_live_grant_dispatch_slot(self, grant_id: str) -> Dict[str, Any]:
        """Atomically consumes 1 dispatch slot BEFORE socket write (fail-closed on grant OR cumulative cap)."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM live_project_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Live authorization grant {grant_id!r} not found")
            if row["status"] != "ACTIVE":
                raise PermissionError(f"Live authorization grant {grant_id!r} is not ACTIVE (status={row['status']!r}).")
            used = int(row["dispatches_used"])
            new_used = used + 1
            conn.execute(
                "UPDATE live_project_authorizations SET dispatches_used = ?, updated_at_utc = ? WHERE grant_id = ?",
                (new_used, now, grant_id),
            )
            updated = conn.execute(
                "SELECT * FROM live_project_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_live_grant(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Redacted Dispatch Telemetry ----------------

    def record_dispatch_telemetry(
        self,
        *,
        project_id: str,
        task_id: Optional[str],
        task_revision: Optional[int],
        role: str,
        model_id: str,
        endpoint: str,
        turn_type: str,
        attempt_index: int,
        grant_id: Optional[str],
        reservation_id: Optional[str],
        external_outcome_id: Optional[str],
        http_status: Optional[int],
        completed: bool,
        provider_request_id: Optional[str],
        settlement_status: str,
        reserved_micro_usd: int,
        actual_billed_micro_usd: Optional[int],
        redacted_diagnostics: Dict[str, Any],
    ) -> str:
        tel_id = f"tel_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO dispatch_telemetry (
                    telemetry_id, project_id, task_id, task_revision, role, model_id, endpoint,
                    turn_type, attempt_index, grant_id, reservation_id, external_outcome_id,
                    http_status, completed, provider_request_id, settlement_status,
                    reserved_micro_usd, actual_billed_micro_usd, redacted_diagnostics_json, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tel_id,
                    project_id,
                    task_id,
                    int(task_revision) if task_revision is not None else None,
                    role,
                    model_id,
                    endpoint,
                    turn_type,
                    int(attempt_index),
                    grant_id,
                    reservation_id,
                    external_outcome_id,
                    int(http_status) if http_status is not None else None,
                    1 if completed else 0,
                    provider_request_id,
                    settlement_status,
                    int(reserved_micro_usd),
                    int(actual_billed_micro_usd) if actual_billed_micro_usd is not None else None,
                    json.dumps(redacted_diagnostics),
                    now,
                ),
            )
            conn.execute("COMMIT;")
            return tel_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_dispatch_telemetry(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM dispatch_telemetry WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["completed"] = bool(d["completed"])
                d["redacted_diagnostics"] = json.loads(d.pop("redacted_diagnostics_json", "{}"))
                out.append(d)
            return out
        finally:
            conn.close()

    # ---------------- External Coding-Agent Authorizations, Runs, Events & Sessions (Phase 3A) ----------------

    @staticmethod
    def _decode_external_grant(row: Dict[str, Any]) -> Dict[str, Any]:
        row["approved_agent_kinds"] = json.loads(row.pop("approved_agent_kinds_json", "[]"))
        row["allow_dirty_git"] = bool(row.get("allow_dirty_git", 0))
        if not int(row.get("cumulative_max_runs") or 0):
            row["cumulative_max_runs"] = int(row["max_runs"])
        return row

    def get_project_cumulative_external_runs(self, project_id: str) -> int:
        """Cumulative external coding-agent run count across all historical and active grants (never resets)."""
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT COALESCE(SUM(runs_used), 0) AS total FROM external_agent_authorizations WHERE project_id = ?",
                (project_id,),
            ).fetchone()
            return int(row["total"]) if row is not None else 0
        finally:
            conn.close()

    def save_external_agent_authorization(self, grant: Dict[str, Any]) -> Dict[str, Any]:
        """Saves an owner-signed external coding-agent authorization grant (blocks overlapping ACTIVE grants)."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute(
                "SELECT grant_id FROM external_agent_authorizations WHERE project_id = ? AND status = 'ACTIVE' LIMIT 1",
                (grant["project_id"],),
            ).fetchone()
            if existing is not None:
                raise PermissionError(
                    f"PRIOR_ACTIVE_EXTERNAL_GRANT_MUST_BE_REVOKED_FIRST: project {grant['project_id']!r} already has "
                    f"ACTIVE external grant {existing['grant_id']!r}. Explicitly revoke it via `agents revoke` first."
                )
            cum_cap = int(grant.get("cumulative_max_runs", grant["max_runs"]))
            conn.execute(
                """
                INSERT INTO external_agent_authorizations (
                    grant_id, project_id, workspace_path, approved_agent_kinds_json,
                    plan_revision, plan_hash, max_runs, cumulative_max_runs, runs_used,
                    allow_dirty_git, issued_at_epoch, expires_at_epoch, approved_by,
                    owner_approval_nonce, owner_approval_hmac, approval_note,
                    grant_hmac_sha256, status, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    grant["grant_id"],
                    grant["project_id"],
                    grant["workspace_path"],
                    json.dumps(list(grant["approved_agent_kinds"])),
                    int(grant["plan_revision"]),
                    str(grant["plan_hash"]),
                    int(grant["max_runs"]),
                    cum_cap,
                    int(grant.get("runs_used", 0)),
                    1 if grant.get("allow_dirty_git") else 0,
                    float(grant["issued_at_epoch"]),
                    float(grant["expires_at_epoch"]),
                    str(grant["approved_by"]),
                    str(grant["owner_approval_nonce"]),
                    str(grant["owner_approval_hmac"]),
                    str(grant.get("approval_note") or ""),
                    str(grant["grant_hmac_sha256"]),
                    str(grant.get("status") or "ACTIVE"),
                    grant.get("created_at_utc") or now,
                    now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM external_agent_authorizations WHERE grant_id = ?", (grant["grant_id"],)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_grant(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_active_external_agent_authorization(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                """
                SELECT * FROM external_agent_authorizations
                WHERE project_id = ? AND status = 'ACTIVE'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id,),
            ).fetchone()
            return self._decode_external_grant(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_external_agent_authorizations(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM external_agent_authorizations WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_external_grant(dict(r)) for r in rows]
        finally:
            conn.close()

    def update_external_agent_authorization_status(self, grant_id: str, status: str) -> Dict[str, Any]:
        if status not in ("ACTIVE", "REVOKED", "EXHAUSTED", "EXPIRED"):
            raise ValueError(f"Invalid external grant status: {status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            cur = conn.execute(
                "SELECT status FROM external_agent_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if cur is not None and cur["status"] in _TERMINAL_GRANT_STATUSES and status == "ACTIVE":
                raise PermissionError(
                    f"GRANT_IMMUTABLE_TERMINAL: cannot reactivate {cur['status']} external grant {grant_id!r}; "
                    "issue a fresh owner-signed grant."
                )
            conn.execute(
                "UPDATE external_agent_authorizations SET status = ?, updated_at_utc = ? WHERE grant_id = ?",
                (status, now, grant_id),
            )
            row = conn.execute(
                "SELECT * FROM external_agent_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"External agent authorization grant {grant_id!r} not found")
            conn.execute("COMMIT;")
            return self._decode_external_grant(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def consume_external_agent_grant_slot(self, grant_id: str, *, project_id: str) -> Dict[str, Any]:
        """Atomically consumes 1 run slot BEFORE spawning an external coding-agent subprocess."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_authorizations WHERE grant_id = ? AND project_id = ?",
                (grant_id, project_id),
            ).fetchone()
            if row is None:
                raise KeyError(f"External agent authorization grant {grant_id!r} not found")
            if row["status"] != "ACTIVE":
                raise PermissionError(f"External agent grant {grant_id!r} is not ACTIVE (status={row['status']!r}).")
            used = int(row["runs_used"])
            # Explicit owner-stated run limits only (0 = none; owner decision 2026-12-07 removed automatic caps).
            max_r = int(row["max_runs"] or 0)
            cum_cap = int(row["cumulative_max_runs"] or 0)
            if max_r > 0 or cum_cap > 0:
                proj_cum_row = conn.execute(
                    "SELECT COALESCE(SUM(runs_used), 0) AS total FROM external_agent_authorizations WHERE project_id = ?",
                    (project_id,),
                ).fetchone()
                proj_cum = int(proj_cum_row["total"]) if proj_cum_row is not None else 0
                if (max_r > 0 and used + 1 > max_r) or (cum_cap > 0 and proj_cum + 1 > cum_cap):
                    conn.execute(
                        "UPDATE external_agent_authorizations SET status = 'EXHAUSTED', updated_at_utc = ? WHERE grant_id = ?",
                        (now, grant_id),
                    )
                    conn.execute("COMMIT;")
                    raise PermissionError(
                        f"EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED: grant={used}/{max_r}, cumulative={proj_cum}/{cum_cap} "
                        "(explicit owner-stated limits)."
                    )
            conn.execute(
                "UPDATE external_agent_authorizations SET runs_used = ?, updated_at_utc = ? WHERE grant_id = ?",
                (used + 1, now, grant_id),
            )
            updated = conn.execute(
                "SELECT * FROM external_agent_authorizations WHERE grant_id = ?", (grant_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_grant(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def create_external_agent_run(
        self,
        *,
        run_id: str,
        project_id: str,
        task_id: str,
        task_revision: int,
        agent_kind: str,
        grant_id: Optional[str],
        status: str,
        resume_session_id: Optional[str],
        git_head_before: Optional[str],
        command_argv: Sequence[str],
        handoff_id: Optional[str] = None,
        continuation_mode: str = "FRESH",
        staging_dir_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO external_agent_runs (
                    run_id, project_id, task_id, task_revision, agent_kind, grant_id,
                    status, session_id, resume_session_id, pid, exit_code,
                    usage_limit_detected, usage_limit_reset_hint, git_head_before, git_head_after,
                    command_argv_json, modified_files_json, unauthorized_paths_json,
                    error_message, handoff_id, continuation_mode, staging_dir_path,
                    started_at_utc, finished_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, 0, NULL, ?, NULL, ?, '[]', '[]', NULL, ?, ?, ?, ?, NULL, ?)
                """,
                (
                    run_id, project_id, task_id, int(task_revision), agent_kind, grant_id,
                    status, resume_session_id, git_head_before, json.dumps(list(command_argv)),
                    handoff_id, str(continuation_mode or "FRESH"), staging_dir_path, now, now,
                ),
            )
            row = conn.execute("SELECT * FROM external_agent_runs WHERE run_id = ?", (run_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_run(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    @staticmethod
    def _decode_external_run(row: Dict[str, Any]) -> Dict[str, Any]:
        row["usage_limit_detected"] = bool(row.get("usage_limit_detected", 0))
        row["command_argv"] = json.loads(row.pop("command_argv_json", "[]"))
        row["modified_files"] = json.loads(row.pop("modified_files_json", "[]"))
        row["unauthorized_paths"] = json.loads(row.pop("unauthorized_paths_json", "[]"))
        row["continuation_mode"] = row.get("continuation_mode") or "FRESH"
        usage_raw = row.pop("usage_json", None)
        try:
            row["usage"] = json.loads(usage_raw) if usage_raw else None
        except (TypeError, ValueError):
            row["usage"] = None
        return row

    def record_external_agent_run_provenance(
        self,
        run_id: str,
        *,
        requested_model_id: Optional[str],
        reported_model_id: Optional[str],
        provider_status: Optional[str],
        usage: Optional[Dict[str, Any]],
        billing_note: Optional[str],
        execution_origin: str,
        routing_decision_id: Optional[str],
    ) -> None:
        """Stores what was asked for and what the executor reported. Nothing is filled in for it."""
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """UPDATE external_agent_runs SET requested_model_id = ?, reported_model_id = ?, provider_status = ?,
                   usage_json = ?, billing_note = ?, execution_origin = ?, routing_decision_id = ?, updated_at_utc = ?
                   WHERE run_id = ?""",
                (requested_model_id, reported_model_id, provider_status, json.dumps(usage, sort_keys=True) if usage else None,
                 billing_note, execution_origin, routing_decision_id, utc_now_iso(), run_id),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Executor routing decisions ----------------

    @staticmethod
    def _decode_routing_decision(row: Dict[str, Any]) -> Dict[str, Any]:
        row["provisional"] = bool(row.get("provisional"))
        row["decision"] = json.loads(row.pop("decision_json", "{}") or "{}")
        return row

    def record_executor_routing_decision(self, *, project_id: str, decision: Dict[str, Any], trigger: str) -> Dict[str, Any]:
        """Saves one routing decision. Its id is derived from the task revision, attempt and inputs, so the same
        decision saved twice (a retry after a crash) is stored once."""
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            task_id = str(decision["task_id"])
            rev = int(decision["task_revision"])
            seq = int(conn.execute(
                "SELECT COUNT(*) FROM executor_routing_decisions WHERE project_id = ? AND task_id = ? AND task_revision = ?",
                (project_id, task_id, rev),
            ).fetchone()[0]) + 1
            decision_id = "route_" + hashlib.sha256(
                f"{project_id}|{task_id}|{rev}|{seq}|{decision['inputs_sha256']}".encode("utf-8")
            ).hexdigest()[:24]
            now = utc_now_iso()
            conn.execute(
                """INSERT INTO executor_routing_decisions (
                       decision_id, project_id, task_id, task_revision, attempt_seq, chosen_agent_kind, chosen_model_id,
                       model_basis, basis, provisional, category, complexity, explanation, decision_json, inputs_sha256,
                       trigger, run_id, outcome, outcome_detail, created_at_utc, updated_at_utc
                   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, '', ?, ?)""",
                (decision_id, project_id, task_id, rev, seq, decision.get("chosen_agent_kind"), decision.get("chosen_model_id"),
                 str(decision.get("model_basis") or ""), str(decision["basis"]), 1 if decision.get("provisional") else 0,
                 str(decision["category"]), str(decision["complexity"]), str(decision["explanation"]),
                 json.dumps(decision, sort_keys=True, default=str), str(decision["inputs_sha256"]), str(trigger),
                 "SELECTED" if decision.get("chosen_agent_kind") else "NO_ELIGIBLE_EXECUTOR", now, now),
            )
            row = conn.execute("SELECT * FROM executor_routing_decisions WHERE decision_id = ?", (decision_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_routing_decision(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_executor_routing_outcome(self, decision_id: str, *, outcome: str, detail: str = "", run_id: Optional[str] = None) -> None:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """UPDATE executor_routing_decisions SET outcome = ?, outcome_detail = ?, run_id = COALESCE(?, run_id),
                   updated_at_utc = ? WHERE decision_id = ?""",
                (str(outcome), str(detail)[:1000], run_id, utc_now_iso(), decision_id),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_executor_routing_decisions(self, project_id: str, *, task_id: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            try:
                if task_id:
                    rows = conn.execute(
                        "SELECT * FROM executor_routing_decisions WHERE project_id = ? AND task_id = ? ORDER BY rowid ASC",
                        (project_id, task_id),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        "SELECT * FROM executor_routing_decisions WHERE project_id = ? ORDER BY rowid ASC", (project_id,)
                    ).fetchall()
            except sqlite3.OperationalError:
                return []  # a read-only snapshot of a store created before this table existed
            return [self._decode_routing_decision(dict(r)) for r in rows]
        finally:
            conn.close()

    def update_external_agent_run(
        self,
        run_id: str,
        *,
        status: Optional[str] = None,
        session_id: Optional[str] = None,
        pid: Optional[int] = None,
        exit_code: Optional[int] = None,
        usage_limit_detected: Optional[bool] = None,
        usage_limit_reset_hint: Optional[str] = None,
        git_head_after: Optional[str] = None,
        modified_files: Optional[Sequence[str]] = None,
        unauthorized_paths: Optional[Sequence[str]] = None,
        error_message: Optional[str] = None,
        finished_at_utc: Optional[str] = None,
        clear_staging_dir_path: bool = False,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute("SELECT * FROM external_agent_runs WHERE run_id = ?", (run_id,)).fetchone()
            if row is None:
                raise KeyError(f"External agent run {run_id!r} not found")
            new_staging_path = None if clear_staging_dir_path else row["staging_dir_path"]
            conn.execute(
                """
                UPDATE external_agent_runs
                SET status = ?,
                    session_id = ?,
                    pid = ?,
                    exit_code = ?,
                    usage_limit_detected = ?,
                    usage_limit_reset_hint = ?,
                    git_head_after = ?,
                    modified_files_json = ?,
                    unauthorized_paths_json = ?,
                    error_message = ?,
                    staging_dir_path = ?,
                    finished_at_utc = ?,
                    updated_at_utc = ?
                WHERE run_id = ?
                """,
                (
                    status if status is not None else row["status"],
                    session_id if session_id is not None else row["session_id"],
                    int(pid) if pid is not None else row["pid"],
                    int(exit_code) if exit_code is not None else row["exit_code"],
                    (1 if usage_limit_detected else 0) if usage_limit_detected is not None else row["usage_limit_detected"],
                    usage_limit_reset_hint if usage_limit_reset_hint is not None else row["usage_limit_reset_hint"],
                    git_head_after if git_head_after is not None else row["git_head_after"],
                    json.dumps(list(modified_files)) if modified_files is not None else row["modified_files_json"],
                    json.dumps(list(unauthorized_paths)) if unauthorized_paths is not None else row["unauthorized_paths_json"],
                    error_message if error_message is not None else row["error_message"],
                    new_staging_path,
                    finished_at_utc if finished_at_utc is not None else row["finished_at_utc"],
                    now,
                    run_id,
                ),
            )
            updated = conn.execute("SELECT * FROM external_agent_runs WHERE run_id = ?", (run_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_run(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_external_agent_runs(self, project_id: str, *, task_id: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if task_id:
                rows = conn.execute(
                    "SELECT * FROM external_agent_runs WHERE project_id = ? AND task_id = ? ORDER BY rowid ASC",
                    (project_id, task_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM external_agent_runs WHERE project_id = ? ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            return [self._decode_external_run(dict(r)) for r in rows]
        finally:
            conn.close()

    def record_external_agent_event(
        self,
        *,
        run_id: str,
        project_id: str,
        seq: int,
        event_type: str,
        summary: str,
        raw_redacted: Dict[str, Any],
        session_id: Optional[str] = None,
    ) -> str:
        ev_id = f"extev_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO external_agent_events (
                    event_id, run_id, project_id, seq, event_type, summary, raw_redacted_json, session_id, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ev_id, run_id, project_id, int(seq), event_type, summary, json.dumps(raw_redacted), session_id, now),
            )
            conn.execute("COMMIT;")
            return ev_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_external_agent_events(self, run_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM external_agent_events WHERE run_id = ? ORDER BY seq ASC",
                (run_id,),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["raw_redacted"] = json.loads(d.pop("raw_redacted_json", "{}"))
                out.append(d)
            return out
        finally:
            conn.close()

    def upsert_external_agent_session(
        self,
        *,
        session_id: str,
        project_id: str,
        task_id: str,
        agent_kind: str,
        last_run_id: str,
        status: str,
        resumable: bool,
        checkpoint_id: Optional[str],
        usage_limit_reset_hint: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO external_agent_sessions (
                    session_id, project_id, task_id, agent_kind, last_run_id, status,
                    resumable, checkpoint_id, usage_limit_reset_hint, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_id) DO UPDATE SET
                    last_run_id = excluded.last_run_id,
                    status = excluded.status,
                    resumable = excluded.resumable,
                    checkpoint_id = excluded.checkpoint_id,
                    usage_limit_reset_hint = excluded.usage_limit_reset_hint,
                    updated_at_utc = excluded.updated_at_utc
                """,
                (
                    session_id, project_id, task_id, agent_kind, last_run_id, status,
                    1 if resumable else 0, checkpoint_id, usage_limit_reset_hint, now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM external_agent_sessions WHERE session_id = ?", (session_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            d = dict(row)
            d["resumable"] = bool(d["resumable"])
            return d
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_latest_external_agent_session(
        self, project_id: str, task_id: str, *, agent_kind: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if agent_kind:
                row = conn.execute(
                    """
                    SELECT * FROM external_agent_sessions
                    WHERE project_id = ? AND task_id = ? AND agent_kind = ?
                    ORDER BY updated_at_utc DESC LIMIT 1
                    """,
                    (project_id, task_id, agent_kind),
                ).fetchone()
            else:
                row = conn.execute(
                    """
                    SELECT * FROM external_agent_sessions
                    WHERE project_id = ? AND task_id = ?
                    ORDER BY updated_at_utc DESC LIMIT 1
                    """,
                    (project_id, task_id),
                ).fetchone()
            if row is None:
                return None
            d = dict(row)
            d["resumable"] = bool(d["resumable"])
            return d
        finally:
            conn.close()

    def get_external_agent_session_by_id(self, session_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM external_agent_sessions WHERE session_id = ?",
                (session_id,),
            ).fetchone()
            if row is None:
                return None
            d = dict(row)
            d["resumable"] = bool(d["resumable"])
            return d
        finally:
            conn.close()

    def list_external_agent_sessions(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM external_agent_sessions WHERE project_id = ? ORDER BY updated_at_utc ASC",
                (project_id,),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["resumable"] = bool(d["resumable"])
                out.append(d)
            return out
        finally:
            conn.close()

    # ---------------- Phase 3B: External Agent Availability & Persistent Handoffs ----------------

    @staticmethod
    def _decode_external_availability(row: Dict[str, Any]) -> Dict[str, Any]:
        row["pending_preferred_restore"] = bool(row.get("pending_preferred_restore", 0))
        rv = row.pop("recovery_verification_json", None)
        row["recovery_verification"] = json.loads(rv) if rv else None
        return row

    def upsert_external_agent_availability(
        self,
        *,
        project_id: str,
        agent_kind: str,
        status: str,
        preferred_rank: Optional[int] = None,
        reason: str = "",
        reset_hint: Optional[str] = None,
        reset_at_epoch: Optional[float] = None,
        last_run_id: Optional[str] = None,
        last_error: Optional[str] = None,
        pending_preferred_restore: Optional[bool] = None,
    ) -> Dict[str, Any]:
        if status not in VALID_EXTERNAL_AGENT_AVAILABILITY_STATUSES:
            raise ValueError(f"Invalid external agent availability status {status!r}.")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            existing = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            eff_rank = int(preferred_rank) if preferred_rank is not None else (
                int(existing["preferred_rank"]) if existing is not None else 1
            )
            unavail_since = (
                (existing["unavailable_since_utc"] or now)
                if (existing is not None and status in ("USAGE_LIMITED", "UNAVAILABLE"))
                else (now if status in ("USAGE_LIMITED", "UNAVAILABLE") else (existing["unavailable_since_utc"] if existing else None))
            )
            if status == "AVAILABLE":
                unavail_since = None
                eff_reset_hint = None
                eff_reset_epoch = None
                eff_pending_restore = 0
            else:
                eff_reset_hint = reset_hint if reset_hint is not None else (existing["reset_hint"] if existing else None)
                eff_reset_epoch = reset_at_epoch if reset_at_epoch is not None else (existing["reset_at_epoch"] if existing else None)
                eff_pending_restore = (
                    (1 if pending_preferred_restore else 0)
                    if pending_preferred_restore is not None
                    else (int(existing["pending_preferred_restore"]) if existing else 0)
                )

            if existing is None:
                conn.execute(
                    """
                    INSERT INTO external_agent_availability (
                        project_id, agent_kind, preferred_rank, status, reason,
                        reset_hint, reset_at_epoch, last_run_id, last_error,
                        unavailable_since_utc, pending_preferred_restore, restored_at_utc, updated_at_utc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        project_id, agent_kind, eff_rank, status, reason or "",
                        eff_reset_hint, eff_reset_epoch, last_run_id, last_error,
                        unavail_since, eff_pending_restore, (now if status == "AVAILABLE" else None), now,
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE external_agent_availability
                    SET preferred_rank = ?,
                        status = ?,
                        reason = ?,
                        reset_hint = ?,
                        reset_at_epoch = ?,
                        last_run_id = COALESCE(?, last_run_id),
                        last_error = COALESCE(?, last_error),
                        unavailable_since_utc = ?,
                        pending_preferred_restore = ?,
                        restored_at_utc = CASE WHEN ? = 'AVAILABLE' THEN ? ELSE restored_at_utc END,
                        updated_at_utc = ?
                    WHERE project_id = ? AND agent_kind = ?
                    """,
                    (
                        eff_rank, status, reason or "",
                        eff_reset_hint, eff_reset_epoch, last_run_id, last_error,
                        unavail_since, eff_pending_restore, status, now, now,
                        project_id, agent_kind,
                    ),
                )
            row = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_availability(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_external_agent_availability(self, project_id: str, agent_kind: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            return self._decode_external_availability(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_external_agent_availability(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? ORDER BY preferred_rank ASC, agent_kind ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_external_availability(dict(r)) for r in rows]
        finally:
            conn.close()

    def mark_external_agent_recovery_verified(
        self,
        *,
        project_id: str,
        agent_kind: str,
        verified_by: str,
        verification_evidence: Dict[str, Any],
        note: str = "",
        allow_reset_window_verified: bool = False,
    ) -> Dict[str, Any]:
        """Marks an unavailable external agent RECOVERY_VERIFIED with pending safe-boundary restoration."""
        if not allow_reset_window_verified:
            verified_by = assert_human_actor(verified_by, "mark_external_agent_recovery_verified")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            if row is None:
                conn.execute(
                    """
                    INSERT INTO external_agent_availability (
                        project_id, agent_kind, preferred_rank, status, reason,
                        recovery_verified_by, recovery_verified_at_utc, recovery_verification_json,
                        recovery_note, pending_preferred_restore, updated_at_utc
                    ) VALUES (?, ?, 1, 'RECOVERY_VERIFIED', ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        project_id, agent_kind, note or "availability verified",
                        verified_by, now, json.dumps(verification_evidence), note or "", now,
                    ),
                )
            else:
                conn.execute(
                    """
                    UPDATE external_agent_availability
                    SET status = 'RECOVERY_VERIFIED',
                        recovery_verified_by = ?,
                        recovery_verified_at_utc = ?,
                        recovery_verification_json = ?,
                        recovery_note = COALESCE(NULLIF(?, ''), recovery_note),
                        pending_preferred_restore = 1,
                        updated_at_utc = ?
                    WHERE project_id = ? AND agent_kind = ?
                    """,
                    (
                        verified_by, now, json.dumps(verification_evidence), note or "", now,
                        project_id, agent_kind,
                    ),
                )
            updated = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_external_availability(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def restore_external_agent_at_safe_boundary(self, project_id: str, agent_kind: str) -> Dict[str, Any]:
        """Restores a RECOVERY_VERIFIED external agent to AVAILABLE ONLY at a safe task boundary.

        Refuses to restore while any task is mid-flight (`IN_PROGRESS`, `AWAITING_VERIFICATION`, `NEEDS_CORRECTION`).
        Unblocks paused tasks (`USAGE_LIMITED_PAUSED`, `EXTERNAL_AGENT_UNAVAILABLE_PAUSED`) back to
        `HANDOFF_PENDING` (if a valid PENDING handoff exists) or `PENDING`.
        """
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            in_flight = conn.execute(
                """
                SELECT task_id FROM tasks
                WHERE project_id = ? AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION')
                """,
                (project_id,),
            ).fetchall()
            if in_flight:
                conn.execute("COMMIT;")
                return {
                    "restored": False,
                    "reason": "NOT_AT_SAFE_TASK_BOUNDARY",
                    "in_flight_tasks": [r["task_id"] for r in in_flight],
                    "agent_kind": agent_kind,
                    "unblocked_tasks": [],
                }
            row = conn.execute(
                "SELECT * FROM external_agent_availability WHERE project_id = ? AND agent_kind = ?",
                (project_id, agent_kind),
            ).fetchone()
            if row is None or row["status"] != "RECOVERY_VERIFIED" or not bool(row["pending_preferred_restore"]):
                conn.execute("COMMIT;")
                return {
                    "restored": False,
                    "reason": "RECOVERY_NOT_VERIFIED",
                    "agent_kind": agent_kind,
                    "unblocked_tasks": [],
                }
            conn.execute(
                """
                UPDATE external_agent_availability
                SET status = 'AVAILABLE',
                    reason = 'restored at safe task boundary',
                    reset_hint = NULL,
                    reset_at_epoch = NULL,
                    unavailable_since_utc = NULL,
                    pending_preferred_restore = 0,
                    restored_at_utc = ?,
                    updated_at_utc = ?
                WHERE project_id = ? AND agent_kind = ?
                """,
                (now, now, project_id, agent_kind),
            )
            paused_rows = conn.execute(
                """
                SELECT task_id FROM tasks
                WHERE project_id = ? AND status IN ('USAGE_LIMITED_PAUSED', 'EXTERNAL_AGENT_UNAVAILABLE_PAUSED')
                ORDER BY rowid ASC
                """,
                (project_id,),
            ).fetchall()
            unblocked: List[str] = []
            for pr in paused_rows:
                tid = pr["task_id"]
                has_pending_hoff = conn.execute(
                    """
                    SELECT handoff_id FROM external_agent_handoffs
                    WHERE project_id = ? AND task_id = ? AND status = 'PENDING'
                    LIMIT 1
                    """,
                    (project_id, tid),
                ).fetchone()
                new_status = "HANDOFF_PENDING" if has_pending_hoff is not None else "PENDING"
                conn.execute(
                    "UPDATE tasks SET status = ?, updated_at_utc = ? WHERE project_id = ? AND task_id = ?",
                    (new_status, now, project_id, tid),
                )
                unblocked.append(tid)
            conn.execute("COMMIT;")
            return {
                "restored": True,
                "agent_kind": agent_kind,
                "restored_at_utc": now,
                "unblocked_tasks": unblocked,
            }
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    @staticmethod
    def _decode_handoff(row: Dict[str, Any]) -> Dict[str, Any]:
        row["baseline_file_hashes"] = json.loads(row.pop("baseline_file_hashes_json", "{}") or "{}")
        row["partial_files"] = json.loads(row.pop("partial_files_json", "{}") or "{}")
        row["partial_file_hashes"] = json.loads(row.pop("partial_file_hashes_json", "{}") or "{}")
        row["recent_events"] = json.loads(row.pop("recent_events_json", "[]") or "[]")
        vs = row.pop("verification_summary_json", None)
        row["verification_summary"] = json.loads(vs) if vs else None
        return row

    @classmethod
    def _verify_handoff_integrity(cls, decoded: Dict[str, Any]) -> None:
        # 1. Verify every partial file matches its recorded SHA-256
        pfiles = decoded.get("partial_files") or {}
        phashes = decoded.get("partial_file_hashes") or {}
        if set(pfiles.keys()) != set(phashes.keys()):
            raise RuntimeError(
                f"HANDOFF_INTEGRITY_ERROR: handoff {decoded['handoff_id']!r} partial_files keys mismatch partial_file_hashes."
            )
        for rel, content in pfiles.items():
            actual_sha = hashlib.sha256(str(content).encode("utf-8")).hexdigest()
            if actual_sha != phashes.get(rel):
                raise RuntimeError(
                    f"HANDOFF_INTEGRITY_ERROR: handoff {decoded['handoff_id']!r} file {rel!r} SHA-256 mismatch."
                )
        # 2. Verify canonical package SHA-256
        expected = compute_handoff_package_sha256(
            project_id=decoded["project_id"],
            task_id=decoded["task_id"],
            task_revision=int(decoded["task_revision"]),
            scope_hash=decoded["scope_hash"],
            continuation_mode=decoded["continuation_mode"],
            source_agent_kind=decoded["source_agent_kind"],
            reason=decoded["reason"],
            reason_detail=decoded.get("reason_detail") or "",
            source_run_id=decoded.get("source_run_id"),
            source_session_id=decoded.get("source_session_id"),
            source_checkpoint_id=decoded.get("source_checkpoint_id"),
            git_head_baseline=decoded.get("git_head_baseline"),
            baseline_file_hashes=decoded.get("baseline_file_hashes") or {},
            partial_files=pfiles,
            partial_file_hashes=phashes,
            partial_diff_summary=decoded.get("partial_diff_summary") or "",
            source_final_message=decoded.get("source_final_message") or "",
            recent_events=decoded.get("recent_events") or [],
            verification_summary=decoded.get("verification_summary"),
            sol_review_feedback=decoded.get("sol_review_feedback"),
            human_decision_summary=decoded.get("human_decision_summary"),
        )
        if expected != decoded["package_sha256"]:
            raise RuntimeError(
                f"HANDOFF_PACKAGE_HASH_MISMATCH: handoff {decoded['handoff_id']!r} failed SHA-256 integrity verification."
            )

    def create_external_agent_handoff(
        self,
        *,
        project_id: str,
        task_id: str,
        task_revision: int,
        scope_hash: str,
        source_agent_kind: str,
        target_agent_kind: Optional[str],
        reason: str,
        reason_detail: str = "",
        source_run_id: Optional[str] = None,
        source_session_id: Optional[str] = None,
        source_checkpoint_id: Optional[str] = None,
        git_head_baseline: Optional[str] = None,
        baseline_file_hashes: Optional[Dict[str, str]] = None,
        partial_files: Optional[Dict[str, str]] = None,
        partial_diff_summary: str = "",
        source_final_message: str = "",
        recent_events: Sequence[str] = (),
        verification_summary: Optional[Dict[str, Any]] = None,
        sol_review_feedback: Optional[str] = None,
        human_decision_summary: Optional[str] = None,
        continuation_mode: str = "CROSS_PROVIDER_STRUCTURED_HANDOFF",
    ) -> Dict[str, Any]:
        """Durably persists a sanitized cross-provider handoff package, superseding any prior PENDING handoff for this task."""
        handoff_id = f"hoff_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        pfiles = {str(k): str(v) for k, v in sorted((partial_files or {}).items())}
        phashes = {rel: hashlib.sha256(content.encode("utf-8")).hexdigest() for rel, content in pfiles.items()}
        bhashes = {str(k): str(v) for k, v in sorted((baseline_file_hashes or {}).items())}
        rev_events = [str(e) for e in (recent_events or [])]
        pkg_sha = compute_handoff_package_sha256(
            project_id=project_id,
            task_id=task_id,
            task_revision=int(task_revision),
            scope_hash=scope_hash,
            continuation_mode=continuation_mode,
            source_agent_kind=source_agent_kind,
            reason=reason,
            reason_detail=reason_detail or "",
            source_run_id=source_run_id,
            source_session_id=source_session_id,
            source_checkpoint_id=source_checkpoint_id,
            git_head_baseline=git_head_baseline,
            baseline_file_hashes=bhashes,
            partial_files=pfiles,
            partial_file_hashes=phashes,
            partial_diff_summary=partial_diff_summary or "",
            source_final_message=source_final_message or "",
            recent_events=rev_events,
            verification_summary=verification_summary,
            sol_review_feedback=sol_review_feedback,
            human_decision_summary=human_decision_summary,
        )
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            # Supersede any prior PENDING or CLAIMED handoff for this task so only ONE active handoff exists per task
            conn.execute(
                """
                UPDATE external_agent_handoffs
                SET status = 'SUPERSEDED',
                    rejection_reason = ?,
                    updated_at_utc = ?
                WHERE project_id = ? AND task_id = ? AND status IN ('PENDING', 'CLAIMED')
                """,
                (f"superseded by {handoff_id}", now, project_id, task_id),
            )
            conn.execute(
                """
                INSERT INTO external_agent_handoffs (
                    handoff_id, project_id, task_id, task_revision, scope_hash,
                    continuation_mode, source_agent_kind, target_agent_kind, reason, reason_detail,
                    source_run_id, source_session_id, source_checkpoint_id, git_head_baseline,
                    baseline_file_hashes_json, partial_files_json, partial_file_hashes_json,
                    partial_diff_summary, source_final_message, recent_events_json,
                    verification_summary_json, sol_review_feedback, human_decision_summary,
                    package_sha256, status, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
                """,
                (
                    handoff_id, project_id, task_id, int(task_revision), scope_hash,
                    continuation_mode, source_agent_kind, target_agent_kind, reason, reason_detail or "",
                    source_run_id, source_session_id, source_checkpoint_id, git_head_baseline,
                    json.dumps(bhashes), json.dumps(pfiles), json.dumps(phashes),
                    partial_diff_summary or "", source_final_message or "", json.dumps(rev_events),
                    json.dumps(verification_summary) if verification_summary is not None else None,
                    sol_review_feedback, human_decision_summary,
                    pkg_sha, now, now,
                ),
            )
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_handoff(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_external_agent_handoff(self, handoff_id: str, *, verify_hash: bool = True) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            if row is None:
                return None
            decoded = self._decode_handoff(dict(row))
            if verify_hash:
                self._verify_handoff_integrity(decoded)
            return decoded
        finally:
            conn.close()

    def get_pending_handoff_for_task(
        self, project_id: str, task_id: str, *, verify_hash: bool = True
    ) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                """
                SELECT * FROM external_agent_handoffs
                WHERE project_id = ? AND task_id = ? AND status = 'PENDING'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id, task_id),
            ).fetchone()
            if row is None:
                return None
            decoded = self._decode_handoff(dict(row))
            if verify_hash:
                self._verify_handoff_integrity(decoded)
            return decoded
        finally:
            conn.close()

    def list_external_agent_handoffs(
        self,
        project_id: str,
        *,
        task_id: Optional[str] = None,
        status: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            clauses = ["project_id = ?"]
            params: List[Any] = [project_id]
            if task_id:
                clauses.append("task_id = ?")
                params.append(task_id)
            if status:
                clauses.append("status = ?")
                params.append(status)
            rows = conn.execute(
                f"SELECT * FROM external_agent_handoffs WHERE {' AND '.join(clauses)} ORDER BY rowid ASC",
                tuple(params),
            ).fetchall()
            return [self._decode_handoff(dict(r)) for r in rows]
        finally:
            conn.close()

    def claim_external_agent_handoff(
        self,
        handoff_id: str,
        *,
        target_agent_kind: str,
        claimed_by_run_id: str,
        expected_task_revision: int,
        expected_scope_hash: str,
    ) -> Dict[str, Any]:
        """Atomically claims a PENDING handoff, blocking duplicate claims, completed tasks, and stale revisions."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Handoff {handoff_id!r} not found.")
            decoded = self._decode_handoff(dict(row))
            if decoded["status"] != "PENDING":
                raise RuntimeError(
                    f"DUPLICATE_OR_INVALID_HANDOFF_CLAIM: handoff {handoff_id!r} is in status {decoded['status']!r}, not PENDING."
                )
            self._verify_handoff_integrity(decoded)

            trow = conn.execute(
                "SELECT status, task_revision, scope_hash FROM tasks WHERE project_id = ? AND task_id = ?",
                (decoded["project_id"], decoded["task_id"]),
            ).fetchone()
            if trow is not None:
                if trow["status"] == "COMPLETED":
                    conn.execute(
                        """
                        UPDATE external_agent_handoffs
                        SET status = 'SUPERSEDED', rejection_reason = 'task already COMPLETED', updated_at_utc = ?
                        WHERE handoff_id = ?
                        """,
                        (now, handoff_id),
                    )
                    conn.execute("COMMIT;")
                    raise RuntimeError(
                        f"DUPLICATE_EXECUTION_BLOCKED: task {decoded['task_id']!r} is already COMPLETED."
                    )
                if (
                    int(decoded["task_revision"]) != int(trow["task_revision"])
                    or str(decoded["scope_hash"]) != str(trow["scope_hash"])
                    or int(decoded["task_revision"]) != int(expected_task_revision)
                    or str(decoded["scope_hash"]) != str(expected_scope_hash)
                ):
                    reason = (
                        f"STALE_HANDOFF_REVISION: handoff bound to rev={decoded['task_revision']} "
                        f"scope={decoded['scope_hash'][:12]}, task is now rev={trow['task_revision']} "
                        f"scope={str(trow['scope_hash'])[:12]}"
                    )
                    conn.execute(
                        """
                        UPDATE external_agent_handoffs
                        SET status = 'STALE_REJECTED', rejection_reason = ?, updated_at_utc = ?
                        WHERE handoff_id = ?
                        """,
                        (reason, now, handoff_id),
                    )
                    conn.execute("COMMIT;")
                    raise RuntimeError(reason)

            conn.execute(
                """
                UPDATE external_agent_handoffs
                SET status = 'CLAIMED',
                    target_agent_kind = ?,
                    claimed_by_run_id = ?,
                    claimed_by_agent_kind = ?,
                    updated_at_utc = ?
                WHERE handoff_id = ?
                """,
                (target_agent_kind, claimed_by_run_id, target_agent_kind, now, handoff_id),
            )
            updated = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_handoff(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def complete_external_agent_handoff(self, handoff_id: str, *, completed_by_run_id: str) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Handoff {handoff_id!r} not found.")
            conn.execute(
                """
                UPDATE external_agent_handoffs
                SET status = 'COMPLETED', completed_by_run_id = ?, updated_at_utc = ?
                WHERE handoff_id = ?
                """,
                (completed_by_run_id, now, handoff_id),
            )
            updated = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_handoff(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def release_claimed_handoff_to_pending(self, handoff_id: str, *, reason: str = "") -> Optional[Dict[str, Any]]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            if row is None or row["status"] != "CLAIMED":
                conn.execute("COMMIT;")
                return self._decode_handoff(dict(row)) if row is not None else None
            conn.execute(
                """
                UPDATE external_agent_handoffs
                SET status = 'PENDING',
                    claimed_by_run_id = NULL,
                    claimed_by_agent_kind = NULL,
                    rejection_reason = CASE WHEN ? != '' THEN ? ELSE rejection_reason END,
                    updated_at_utc = ?
                WHERE handoff_id = ?
                """,
                (reason, reason, now, handoff_id),
            )
            updated = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_handoff(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def reject_external_agent_handoff(
        self, handoff_id: str, *, status: str = "STALE_REJECTED", reason: str
    ) -> Dict[str, Any]:
        if status not in ("SUPERSEDED", "STALE_REJECTED", "CONFLICT_BLOCKED", "CANCELLED"):
            raise ValueError(f"Invalid rejection handoff status {status!r}.")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Handoff {handoff_id!r} not found.")
            conn.execute(
                """
                UPDATE external_agent_handoffs
                SET status = ?, rejection_reason = ?, updated_at_utc = ?
                WHERE handoff_id = ?
                """,
                (status, reason, now, handoff_id),
            )
            updated = conn.execute(
                "SELECT * FROM external_agent_handoffs WHERE handoff_id = ?", (handoff_id,)
            ).fetchone()
            conn.execute("COMMIT;")
            return self._decode_handoff(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Phase 3C: Persistent Local Execution Service Workers & Events ----------------

    @staticmethod
    def _decode_service_worker(row: Dict[str, Any]) -> Dict[str, Any]:
        cfg_raw = row.pop("external_agent_config_json", "{}")
        row["external_agent_config"] = json.loads(cfg_raw) if cfg_raw else {}
        return row

    def register_service_worker(
        self,
        *,
        worker_id: str,
        project_id: str,
        pid: int,
        mode: str,
        external_agent_config: Optional[Dict[str, Any]] = None,
        status: str = "STARTING",
    ) -> Dict[str, Any]:
        if status not in VALID_SERVICE_WORKER_STATUSES:
            raise ValueError(f"Invalid service worker status {status!r}.")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO service_workers (
                    worker_id, project_id, pid, status, mode, external_agent_config_json,
                    current_task_id, idle_reason, cycles_completed, steps_executed,
                    last_action, last_error, started_at_utc, heartbeat_at_utc, stopped_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, NULL, NULL, ?, ?, NULL)
                """,
                (worker_id, project_id, int(pid), status, str(mode), json.dumps(external_agent_config or {}), now, now),
            )
            row = conn.execute("SELECT * FROM service_workers WHERE worker_id = ?", (worker_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_service_worker(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_service_worker(
        self,
        worker_id: str,
        *,
        status: Optional[str] = None,
        current_task_id: Optional[str] = None,
        clear_current_task: bool = False,
        idle_reason: Optional[str] = None,
        clear_idle_reason: bool = False,
        increment_cycles: int = 0,
        increment_steps: int = 0,
        last_action: Optional[str] = None,
        last_error: Optional[str] = None,
        stopped: bool = False,
    ) -> Dict[str, Any]:
        if status is not None and status not in VALID_SERVICE_WORKER_STATUSES:
            raise ValueError(f"Invalid service worker status {status!r}.")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            row = conn.execute("SELECT * FROM service_workers WHERE worker_id = ?", (worker_id,)).fetchone()
            if row is None:
                raise KeyError(f"Service worker {worker_id!r} not found.")
            new_task = None if clear_current_task else (current_task_id if current_task_id is not None else row["current_task_id"])
            new_idle = None if clear_idle_reason else (idle_reason if idle_reason is not None else row["idle_reason"])
            conn.execute(
                """
                UPDATE service_workers
                SET status = ?,
                    current_task_id = ?,
                    idle_reason = ?,
                    cycles_completed = ?,
                    steps_executed = ?,
                    last_action = ?,
                    last_error = ?,
                    heartbeat_at_utc = ?,
                    stopped_at_utc = CASE WHEN ? THEN COALESCE(stopped_at_utc, ?) ELSE stopped_at_utc END
                WHERE worker_id = ?
                """,
                (
                    status if status is not None else row["status"],
                    new_task,
                    new_idle,
                    int(row["cycles_completed"]) + int(increment_cycles),
                    int(row["steps_executed"]) + int(increment_steps),
                    last_action if last_action is not None else row["last_action"],
                    last_error if last_error is not None else row["last_error"],
                    now,
                    1 if stopped else 0,
                    now,
                    worker_id,
                ),
            )
            updated = conn.execute("SELECT * FROM service_workers WHERE worker_id = ?", (worker_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_service_worker(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def mark_stale_service_workers_crashed(self, project_id: str, *, exclude_worker_id: Optional[str] = None) -> List[str]:
        """Marks any non-stopped prior worker rows for `project_id` as CRASHED after restart."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            if exclude_worker_id:
                rows = conn.execute(
                    """
                    SELECT worker_id FROM service_workers
                    WHERE project_id = ? AND worker_id != ?
                      AND status NOT IN ('STOPPED', 'CRASHED')
                    """,
                    (project_id, exclude_worker_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT worker_id FROM service_workers
                    WHERE project_id = ? AND status NOT IN ('STOPPED', 'CRASHED')
                    """,
                    (project_id,),
                ).fetchall()
            crashed_ids = [r["worker_id"] for r in rows]
            for wid in crashed_ids:
                conn.execute(
                    """
                    UPDATE service_workers
                    SET status = 'CRASHED',
                        last_error = COALESCE(last_error, 'RECOVERED_STALE_WORKER_ON_RESTART'),
                        stopped_at_utc = COALESCE(stopped_at_utc, ?),
                        heartbeat_at_utc = ?
                    WHERE worker_id = ?
                    """,
                    (now, now, wid),
                )
            conn.execute("COMMIT;")
            return crashed_ids
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_service_workers(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                "SELECT * FROM service_workers WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall()
            return [self._decode_service_worker(dict(r)) for r in rows]
        finally:
            conn.close()

    def get_latest_service_worker(self, project_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute(
                "SELECT * FROM service_workers WHERE project_id = ? ORDER BY rowid DESC LIMIT 1",
                (project_id,),
            ).fetchone()
            return self._decode_service_worker(dict(row)) if row is not None else None
        finally:
            conn.close()

    def record_service_event(
        self,
        *,
        project_id: str,
        worker_id: Optional[str],
        event_type: str,
        severity: str,
        summary: str,
        details: Optional[Dict[str, Any]] = None,
    ) -> str:
        ev_id = f"svcev_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO service_events (
                    event_id, project_id, worker_id, event_type, severity, summary, details_json, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (ev_id, project_id, worker_id, str(event_type), str(severity), str(summary), json.dumps(details or {}), now),
            )
            conn.execute("COMMIT;")
            return ev_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_service_events(self, project_id: str, *, limit: int = 100) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            rows = conn.execute(
                # Newest first. (This used to sort a subquery by `rowid`, which a subquery does not have: older SQLite
                # sorted by the subquery's own row order, which is newest first; SQLite 3.47+ refuses the query.)
                """
                SELECT * FROM service_events
                WHERE project_id = ?
                ORDER BY rowid DESC
                LIMIT ?
                """,
                (project_id, max(1, int(limit))),
            ).fetchall()
            out: List[Dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["details"] = json.loads(d.pop("details_json", "{}") or "{}")
                out.append(d)
            return out
        finally:
            conn.close()

    # ---------------- Operator Alerts ----------------

    def record_operator_alert(
        self,
        *,
        project_id: str,
        task_id: Optional[str],
        alert_code: str,
        severity: str,
        summary: str,
        details: Dict[str, Any],
    ) -> str:
        alert_id = f"alert_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                """
                INSERT INTO operator_alerts (
                    alert_id, project_id, task_id, alert_code, severity, summary,
                    details_json, acknowledged, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (alert_id, project_id, task_id, alert_code, severity, summary, json.dumps(details), now),
            )
            conn.execute("COMMIT;")
            return alert_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    # ---------------- Checkpoints & Crash/Restart Recovery ----------------

    def record_checkpoint(
        self,
        *,
        project_id: str,
        phase: str,
        active_task_id: Optional[str],
        state_snapshot: Dict[str, Any],
    ) -> str:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            cp_id = self._insert_checkpoint(conn, project_id, phase, active_task_id, state_snapshot)
            conn.execute("COMMIT;")
            return cp_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_recovery_checkpoint(self, checkpoint_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            row = conn.execute("SELECT * FROM recovery_checkpoints WHERE checkpoint_id = ?", (checkpoint_id,)).fetchone()
            if row is None:
                return None
            d = dict(row)
            d["state_snapshot"] = json.loads(d.pop("state_snapshot_json") or "{}")
            return d
        finally:
            conn.close()

    @staticmethod
    def _insert_checkpoint(
        conn: sqlite3.Connection, project_id: str, phase: str, active_task_id: Optional[str], state_snapshot: Dict[str, Any]
    ) -> str:
        cp_id = f"cp_{uuid.uuid4().hex[:12]}"
        conn.execute(
            """
            INSERT INTO recovery_checkpoints (
                checkpoint_id, project_id, step_number, phase, active_task_id, state_snapshot_json, created_at_utc
            ) VALUES (?, ?, (SELECT COALESCE(MAX(step_number), 0) + 1 FROM recovery_checkpoints WHERE project_id = ?), ?, ?, ?, ?)
            """,
            (cp_id, project_id, project_id, phase, active_task_id, json.dumps(state_snapshot), utc_now_iso()),
        )
        return cp_id

    @staticmethod
    def _latest_checkpoint(
        conn: sqlite3.Connection, project_id: str, task_id: str, phases: Sequence[str]
    ) -> Optional[Tuple[str, int, Dict[str, Any]]]:
        row = conn.execute(
            f"""
            SELECT phase, step_number, state_snapshot_json FROM recovery_checkpoints
            WHERE project_id = ? AND active_task_id = ? AND phase IN ({",".join("?" * len(phases))})
            ORDER BY step_number DESC LIMIT 1
            """,
            (project_id, task_id, *phases),
        ).fetchone()
        return None if row is None else (row["phase"], int(row["step_number"]), json.loads(row["state_snapshot_json"] or "{}"))

    # ---- answers that were received and saved, but whose task was interrupted before it finished

    def submission_checkpoint_state(self, project_id: str, task_id: str) -> Dict[str, Any]:
        """Stored when a task is claimed: tells later which saved answers belong to that claim."""
        conn = self._connect()
        try:
            task = conn.execute("SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)).fetchone()
            return {
                "scope_hash": task["scope_hash"],
                "execution_count": int(task["execution_count"]),
                "correction_base": int(task["correction_count"]),
                "prior_artifact_ids": [
                    a["artifact_id"]
                    for a in conn.execute(
                        "SELECT artifact_id FROM model_artifacts WHERE project_id = ? AND task_id = ? ORDER BY rowid", (project_id, task_id)
                    ).fetchall()
                ],
            }
        finally:
            conn.close()

    def _mark_resumable(self, conn: sqlite3.Connection, project_id: str, task_id: str) -> Optional[str]:
        """Records the newest answer saved for the interrupted claim, so that it is checked instead of requested again."""
        task = conn.execute("SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)).fetchone()
        last = self._latest_checkpoint(conn, project_id, task_id, ("TASK_DISPATCHED", "TASK_RESUMABLE"))
        if task is None or last is None or last[0] == "TASK_RESUMABLE":
            return None
        claim = last[2]
        if (
            "prior_artifact_ids" not in claim
            or claim.get("task_revision") != int(task["task_revision"])
            or claim.get("scope_hash") != task["scope_hash"]
            or claim.get("execution_count") != int(task["execution_count"])
        ):
            return None
        new = [
            a for a in conn.execute(
                """
                SELECT artifact_id, turn_type FROM model_artifacts
                WHERE project_id = ? AND task_id = ? AND role = ? AND turn_type IN ('oneshot', 'correction', 'luna_relay')
                  AND response_origin != 'EXTERNAL_AGENT_GENERATED'
                ORDER BY rowid
                """,
                (project_id, task_id, task["assigned_role"]),
            ).fetchall()
            if a["artifact_id"] not in claim["prior_artifact_ids"]
        ]
        earlier = claim.get("resumed")
        if new:
            is_correction = new[-1]["turn_type"] == "correction" or (
                new[-1]["turn_type"] == "luna_relay" and len(new) + bool(earlier) > 1
            )
            saved = {"artifact_id": new[-1]["artifact_id"], "is_correction": is_correction, "correction_base": claim["correction_base"]}
        elif earlier:
            saved = earlier
        else:
            return None
        self._insert_checkpoint(conn, project_id, "TASK_RESUMABLE", task_id, {
            "task_revision": int(task["task_revision"]), "scope_hash": task["scope_hash"],
            "holds_seen": self._count_holds(conn, project_id), "resumed": saved,
        })
        return saved["artifact_id"]

    @staticmethod
    def _count_holds(conn: sqlite3.Connection, project_id: str) -> int:
        return int(conn.execute("SELECT COUNT(*) AS n FROM global_rejection_holds WHERE project_id = ?", (project_id,)).fetchone()["n"])

    def mark_task_resumable(self, project_id: str, task_id: str) -> Optional[str]:
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            artifact_id = self._mark_resumable(conn, project_id, task_id)
            conn.execute("COMMIT;")
            return artifact_id
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_resumable_submission(self, project_id: str, task_id: str) -> Optional[Dict[str, Any]]:
        """The saved answer to continue with, or None. A changed task or an owner rejection since then makes it unusable."""
        conn = self._connect()
        try:
            last = self._latest_checkpoint(conn, project_id, task_id, ("TASK_DISPATCHED", "TASK_RESUMABLE"))
            if last is None or last[0] != "TASK_RESUMABLE":
                return None
            task = conn.execute("SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, task_id)).fetchone()
            if (
                last[2]["task_revision"] != int(task["task_revision"])
                or last[2]["scope_hash"] != task["scope_hash"]
                or last[2]["holds_seen"] != self._count_holds(conn, project_id)
            ):
                return None
            return last[2]["resumed"]
        finally:
            conn.close()

    # ---- evaluations that are owed for a completed task

    def _pending_evaluations(self, conn: sqlite3.Connection, project_id: str) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for t in conn.execute(
            "SELECT task_id, latest_artifact_id FROM tasks WHERE project_id = ? AND status = 'COMPLETED' ORDER BY rowid", (project_id,)
        ).fetchall():
            last = self._latest_checkpoint(
                conn, project_id, t["task_id"], ("TASK_EVALUATION_REQUIRED", "TASK_POST_EXECUTION_EVALUATED", "TASK_EVALUATION_CANCELLED")
            )
            if last is None or last[0] != "TASK_EVALUATION_REQUIRED" or last[2].get("artifact_id") != t["latest_artifact_id"]:
                continue
            answer = next(
                (
                    a["artifact_id"]
                    for a in conn.execute(
                        """
                        SELECT artifact_id FROM model_artifacts
                        WHERE project_id = ? AND task_id = ? AND turn_type = 'post_execution_eval' ORDER BY rowid DESC
                        """,
                        (project_id, t["task_id"]),
                    ).fetchall()
                    if a["artifact_id"] not in last[2]["prior_evaluation_ids"]
                ),
                None,
            )
            out.append({**last[2], "task_id": t["task_id"], "saved_evaluation_artifact_id": answer})
        return out

    def list_pending_evaluations(self, project_id: str) -> List[Dict[str, Any]]:
        """Completed tasks whose evaluation was announced but never recorded (the process stopped in between)."""
        conn = self._connect()
        try:
            return self._pending_evaluations(conn, project_id)
        finally:
            conn.close()

    def latest_committed_promotions(self, project_id: str) -> Dict[str, Dict[str, Any]]:
        """For every file Deciplain wrote: the newest committed, verified version (path -> journal row and sha256)."""
        conn = self._connect()
        try:
            out: Dict[str, Dict[str, Any]] = {}
            for j in conn.execute(
                "SELECT * FROM promotion_journals WHERE project_id = ? AND status = 'COMMITTED' ORDER BY rowid", (project_id,)
            ).fetchall():
                for rel, entry in json.loads(j["file_manifest_json"] or "{}").items():
                    out[rel] = {
                        "sha256": entry.get("new_sha256"), "task_id": j["task_id"], "task_revision": int(j["task_revision"]),
                        "artifact_id": j["artifact_id"], "artifact_sha256": j["artifact_sha256"], "verification_id": j["verification_id"],
                    }
            return out
        finally:
            conn.close()

    def recover_on_restart(
        self, project_id: str, *, workspace_dir: Optional[str | Path] = None
    ) -> Dict[str, Any]:
        """Safely recovers interrupted workflow, multi-file promotion, and dispatch state on restart.

        Invariants:
          - COMPLETED tasks remain COMPLETED (never re-executed).
          - Partial multi-file promotions (`STAGING`/`APPLYING` journals) are rolled back
            from durable backup copies so no half-applied multi-file state survives crash.
          - Completed promotions interrupted before SQLite `COMPLETED` commit
            (`APPLIED_PENDING_DB_COMMIT` journals) are either cleanly finalized (if every
            promoted file matches its verified SHA-256, verification passed, and no global
            hold/stale gate intervened) OR rolled back cleanly without duplicate model calls.
          - Interrupted `DISPATCH_PENDING` external outcomes:
              * If `dispatched_to_network=True`: promoted conservatively to
                `UNRESOLVED_LIABILITY` (NEVER claims provider request was cancelled/unbilled).
              * If `dispatched_to_network=False`: reconciled `RECONCILED_ZERO_COST`.
          - Active GLOBAL_HUMAN_REJECTION_HOLD, PENDING human_decisions, persisted R3 counters,
            open model_incidents, task correction_count, and UNRESOLVED_LIABILITY outcomes
            remain preserved intact.
          - A promotion whose project approval ended before it was committed is rolled back, not finalized.
        """
        with self.approval_lock():  # never touches the journal of a promotion that is still running
            recovered = self._recover_on_restart(project_id, workspace_dir=workspace_dir)
            if self._confirm_requested_hold_locked(project_id):
                self._announce_hold_confirmed(project_id)
            return recovered

    def _journal_approval_ended(self, conn: sqlite3.Connection, project_id: str, task_id: str) -> bool:
        """True if the task relied on an owner project approval that is no longer the active one."""
        if not self._table_exists(conn, "work_items") or not self._table_exists(conn, "project_approvals"):
            return False
        for r in conn.execute(
            "SELECT status, approval_json, task_ids_json FROM work_items WHERE project_id = ? ORDER BY rowid DESC", (project_id,)
        ).fetchall():
            if task_id in json.loads(r["task_ids_json"] or "[]"):
                decision_id = json.loads(r["approval_json"] or "{}").get("decision_id")
                if not decision_id:
                    return False
                active = conn.execute(
                    "SELECT 1 FROM project_approvals WHERE project_id = ? AND decision_id = ? AND status = 'ACTIVE'",
                    (project_id, decision_id),
                ).fetchone()
                return r["status"] == "WITHDRAWN" or active is None
        return False

    def _recover_on_restart(
        self, project_id: str, *, workspace_dir: Optional[str | Path] = None
    ) -> Dict[str, Any]:
        from integration.project_verifier import (
            rollback_promoted_files,
            verify_workspace_matches_manifest,
        )

        now = utc_now_iso()
        proj_pre = self.get_project(project_id)
        eff_ws = Path(workspace_dir) if workspace_dir is not None else (
            Path(proj_pre["workspace_path"]) if proj_pre and proj_pre.get("workspace_path") else None
        )

        rolled_back_journals: List[str] = []
        finalized_pending_journals: List[str] = []
        promoted_crash_liabilities: List[str] = []
        released_pre_network_dispatches: List[str] = []
        resumable_submissions: Dict[str, str] = {}

        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            active_hold_row = conn.execute(
                """
                SELECT hold_id, status FROM global_rejection_holds
                WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id,),
            ).fetchone()
            active_hold_id = active_hold_row["hold_id"] if active_hold_row is not None else None

            # 1. Reconcile any interrupted DISPATCH_PENDING external outcomes conservatively
            pending_ext_rows = conn.execute(
                """
                SELECT * FROM external_outcomes
                WHERE project_id = ? AND outcome_status = 'DISPATCH_PENDING'
                ORDER BY rowid ASC
                """,
                (project_id,),
            ).fetchall()
            for erow in pending_ext_rows:
                det = json.loads(erow["details_json"] or "{}")
                oid = erow["outcome_id"]
                if det.get("dispatched_to_network"):
                    det["crash_recovery_action"] = "PROMOTED_TO_UNRESOLVED_LIABILITY_POST_SOCKET_WRITE"
                    conn.execute(
                        """
                        UPDATE external_outcomes
                        SET outcome_status = 'UNRESOLVED_LIABILITY', details_json = ?, updated_at_utc = ?
                        WHERE outcome_id = ?
                        """,
                        (json.dumps(det), now, oid),
                    )
                    promoted_crash_liabilities.append(oid)
                else:
                    det["crash_recovery_action"] = "RECONCILED_ZERO_COST_PRE_SOCKET_WRITE"
                    conn.execute(
                        """
                        UPDATE external_outcomes
                        SET outcome_status = 'RECONCILED_ZERO_COST',
                            actual_billed_micro_usd = 0,
                            details_json = ?,
                            updated_at_utc = ?
                        WHERE outcome_id = ?
                        """,
                        (json.dumps(det), now, oid),
                    )
                    released_pre_network_dispatches.append(oid)

            # 2. Recover any incomplete multi-file promotion journals BEFORE resetting interrupted tasks
            open_journals = conn.execute(
                """
                SELECT * FROM promotion_journals
                WHERE project_id = ? AND status IN ('STAGING', 'APPLYING', 'APPLIED_PENDING_DB_COMMIT')
                ORDER BY rowid ASC
                """,
                (project_id,),
            ).fetchall()
            for jrow in open_journals:
                jid = jrow["journal_id"]
                jstatus = jrow["status"]
                jtask_id = jrow["task_id"]
                manifest = json.loads(jrow["file_manifest_json"] or "{}")
                if jstatus in ("STAGING", "APPLYING"):
                    if eff_ws is not None and eff_ws.exists():
                        rollback_promoted_files(eff_ws, manifest)
                    conn.execute(
                        "UPDATE promotion_journals SET status = 'ROLLED_BACK', updated_at_utc = ? WHERE journal_id = ?",
                        (now, jid),
                    )
                    rolled_back_journals.append(jid)
                elif jstatus == "APPLIED_PENDING_DB_COMMIT":
                    # Check whether all files match verified manifest, verification passed, task revision unchanged,
                    # review evidence (when bound) is intact, freeze check (when enabled) passes, and no global hold intervened!
                    can_finalize = False
                    rollback_reason: Optional[str] = None
                    if self._completion_already_recorded(conn, project_id, jid):
                        can_finalize = True  # completion was recorded before the stop; only this journal entry was not
                    elif self._journal_approval_ended(conn, project_id, jtask_id):
                        rollback_reason = "RESTART_RECOVERY_PROJECT_APPROVAL_ENDED"
                    elif eff_ws is not None and eff_ws.exists() and active_hold_id is None:
                        ws_ok, _mismatches = verify_workspace_matches_manifest(eff_ws, manifest)
                        trow = conn.execute(
                            "SELECT * FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, jtask_id)
                        ).fetchone()
                        vrow = conn.execute(
                            "SELECT * FROM verification_results WHERE verification_id = ?",
                            (jrow["verification_id"],),
                        ).fetchone()
                        review_ok = True
                        if jrow["review_artifact_id"]:
                            rrow = conn.execute(
                                "SELECT * FROM model_artifacts WHERE artifact_id = ?",
                                (jrow["review_artifact_id"],),
                            ).fetchone()
                            if (
                                rrow is None
                                or rrow["content_sha256"] != jrow["review_artifact_sha256"]
                                or rrow["reviewed_artifact_id"] != jrow["artifact_id"]
                                or rrow["reviewed_artifact_sha256"] != jrow["artifact_sha256"]
                            ):
                                review_ok = False
                                rollback_reason = "RESTART_RECOVERY_REVIEW_BINDING_INVALID"
                        freeze_ok = True
                        cpath_rec = eff_ws / "verification_contract.json"
                        if review_ok and cpath_rec.exists():
                            try:
                                from integration.project_verifier import ProjectVerificationContract as _PVC
                                rec_contract = _PVC.from_json_file(cpath_rec)
                                if rec_contract.verify_freeze_manifest_on_promote:
                                    from integration.freeze_selection import verify_freeze_manifest as _vfm
                                    fres = _vfm(repo_dir=eff_ws)
                                    if not fres.get("ok"):
                                        freeze_ok = False
                                        rollback_reason = f"RESTART_RECOVERY_FREEZE_MANIFEST_FAILED: {json.dumps(fres, sort_keys=True)}"
                            except Exception as exc:
                                freeze_ok = False
                                rollback_reason = f"RESTART_RECOVERY_FREEZE_CHECK_ERROR: {exc}"
                        if (
                            ws_ok
                            and review_ok
                            and freeze_ok
                            and trow is not None
                            and int(trow["task_revision"]) == int(jrow["task_revision"])
                            and trow["scope_hash"] == jrow["scope_hash"]
                            and vrow is not None
                            and bool(vrow["passed"])
                            and vrow["artifact_sha256"] == jrow["artifact_sha256"]
                        ):
                            can_finalize = True
                    if can_finalize:
                        conn.execute(
                            """
                            UPDATE tasks
                            SET status = 'COMPLETED',
                                latest_artifact_id = ?,
                                completed_at_utc = COALESCE(completed_at_utc, ?),
                                updated_at_utc = ?
                            WHERE project_id = ? AND task_id = ?
                            """,
                            (jrow["artifact_id"], now, now, project_id, jtask_id),
                        )
                        conn.execute(
                            "UPDATE promotion_journals SET status = 'COMMITTED', updated_at_utc = ? WHERE journal_id = ?",
                            (now, jid),
                        )
                        # Close any open handoffs for finalized COMPLETED task to prevent duplicate execution
                        conn.execute(
                            """
                            UPDATE external_agent_handoffs
                            SET status = 'SUPERSEDED',
                                rejection_reason = 'task finalized COMPLETED during restart recovery',
                                updated_at_utc = ?
                            WHERE project_id = ? AND task_id = ? AND status IN ('PENDING', 'CLAIMED')
                            """,
                            (now, project_id, jtask_id),
                        )
                        finalized_pending_journals.append(jid)
                    else:
                        if eff_ws is not None and eff_ws.exists():
                            rollback_promoted_files(eff_ws, manifest)
                        conn.execute(
                            "UPDATE promotion_journals SET status = 'ROLLED_BACK', failure_reason = COALESCE(?, failure_reason), updated_at_utc = ? WHERE journal_id = ?",
                            (rollback_reason, now, jid),
                        )
                        rolled_back_journals.append(jid)

            interrupted = [
                r["task_id"]
                for r in conn.execute(
                    """
                    SELECT task_id FROM tasks
                    WHERE project_id = ?
                      AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION')
                    """,
                    (project_id,),
                ).fetchall()
            ]
            # Mark any interrupted RUNNING/QUEUED external coding-agent runs as CRASHED while preserving session_id!
            interrupted_ext_rows = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT run_id, task_id, task_revision, agent_kind, session_id, git_head_before,
                           handoff_id, staging_dir_path
                    FROM external_agent_runs
                    WHERE project_id = ? AND status IN ('QUEUED', 'RUNNING')
                    ORDER BY rowid ASC
                    """,
                    (project_id,),
                ).fetchall()
            ]
            interrupted_ext_runs = [r["run_id"] for r in interrupted_ext_rows]
            released_claimed_handoffs: List[str] = []
            if interrupted_ext_runs:
                conn.execute(
                    """
                    UPDATE external_agent_runs
                    SET status = 'CRASHED',
                        error_message = COALESCE(error_message, 'RECOVERED_INTERRUPTED_EXTERNAL_RUN_ON_RESTART'),
                        staging_dir_path = NULL,
                        finished_at_utc = COALESCE(finished_at_utc, ?),
                        updated_at_utc = ?
                    WHERE project_id = ? AND status IN ('QUEUED', 'RUNNING')
                    """,
                    (now, now, project_id),
                )
                # Release any CLAIMED handoffs bound to interrupted runs back to PENDING so no work is lost
                claimed_rows = conn.execute(
                    """
                    SELECT handoff_id FROM external_agent_handoffs
                    WHERE project_id = ? AND status = 'CLAIMED'
                    """,
                    (project_id,),
                ).fetchall()
                for cr in claimed_rows:
                    conn.execute(
                        """
                        UPDATE external_agent_handoffs
                        SET status = 'PENDING',
                            claimed_by_run_id = NULL,
                            claimed_by_agent_kind = NULL,
                            rejection_reason = 'released after interrupted run crash recovery',
                            updated_at_utc = ?
                        WHERE handoff_id = ?
                        """,
                        (now, cr["handoff_id"]),
                    )
                    released_claimed_handoffs.append(cr["handoff_id"])
                # The routing decisions behind those runs say what happened to them, instead of staying "SELECTED".
                try:
                    for er in interrupted_ext_rows:
                        conn.execute(
                            """
                            UPDATE executor_routing_decisions
                            SET outcome = 'RUN_INTERRUPTED_BY_RESTART',
                                outcome_detail = ?, run_id = COALESCE(run_id, ?), updated_at_utc = ?
                            WHERE project_id = ? AND task_id = ? AND outcome = 'SELECTED' AND chosen_agent_kind = ?
                            """,
                            (f"run {er['run_id']} was still running when Deciplain stopped; marked CRASHED on restart, nothing from it was applied",
                             er["run_id"], now, project_id, er["task_id"], er["agent_kind"]),
                        )
                except sqlite3.OperationalError:
                    pass  # store created before executor routing existed
            if interrupted:
                target_status = "QUIESCED_ON_GLOBAL_HOLD" if active_hold_id else "PENDING"
                conn.execute(
                    """
                    UPDATE tasks
                    SET status = ?, updated_at_utc = ?
                    WHERE project_id = ?
                      AND status IN ('IN_PROGRESS', 'AWAITING_VERIFICATION', 'NEEDS_CORRECTION')
                    """,
                    (target_status, now, project_id),
                )
                if not active_hold_id:  # an answer the owner put on hold is planned again, never reused
                    for tid in interrupted:
                        saved_id = self._mark_resumable(conn, project_id, tid)
                        if saved_id:
                            resumable_submissions[tid] = saved_id
            if active_hold_id:
                conn.execute(
                    "UPDATE projects SET status = 'GLOBAL_HUMAN_REJECTION_HOLD', updated_at_utc = ? WHERE project_id = ?",
                    (now, project_id),
                )
            completed = [
                r["task_id"]
                for r in conn.execute(
                    "SELECT task_id FROM tasks WHERE project_id = ? AND status = 'COMPLETED'",
                    (project_id,),
                ).fetchall()
            ]
            pending_decisions = [
                r["decision_id"]
                for r in conn.execute(
                    "SELECT decision_id FROM human_decisions WHERE project_id = ? AND status = 'PENDING'",
                    (project_id,),
                ).fetchall()
            ]
            open_incidents = [
                r["incident_id"]
                for r in conn.execute(
                    "SELECT incident_id FROM model_incidents WHERE project_id = ? AND status != 'RESOLVED'",
                    (project_id,),
                ).fetchall()
            ]
            unresolved_liabilities = [
                r["outcome_id"]
                for r in conn.execute(
                    "SELECT outcome_id FROM external_outcomes WHERE project_id = ? AND outcome_status = 'UNRESOLVED_LIABILITY'",
                    (project_id,),
                ).fetchall()
            ]
            preserved_pending_handoffs = [
                r["handoff_id"]
                for r in conn.execute(
                    "SELECT handoff_id FROM external_agent_handoffs WHERE project_id = ? AND status = 'PENDING'",
                    (project_id,),
                ).fetchall()
            ]
            # 3. Recover any surviving ACTIVE conversation streams on restart (preserve partial text & liabilities; never auto-replay!)
            interrupted_streams: List[Dict[str, Any]] = []
            if self._table_exists(conn, "stream_checkpoints"):
                active_streams = conn.execute(
                    """
                    SELECT * FROM stream_checkpoints
                    WHERE project_id = ? AND status = 'ACTIVE'
                    ORDER BY rowid ASC
                    """,
                    (project_id,),
                ).fetchall()
                for srow in active_streams:
                    sid = srow["stream_id"]
                    mid = srow["message_id"]
                    cid = srow["conversation_id"]
                    ext_oid = srow["external_outcome_id"]
                    partial_txt = srow["accumulated_text"] or ""
                    conn.execute(
                        """
                        UPDATE stream_checkpoints
                        SET status = 'INTERRUPTED',
                            upstream_confirmed_terminated = 0,
                            error_summary = COALESCE(error_summary, 'RECOVERED_INTERRUPTED_STREAM_ON_RESTART'),
                            updated_at_utc = ?
                        WHERE stream_id = ?
                        """,
                        (now, sid),
                    )
                    if self._table_exists(conn, "conversation_messages"):
                        conn.execute(
                            """
                            UPDATE conversation_messages
                            SET status = 'INTERRUPTED_PARTIAL',
                                content_text = CASE WHEN length(?) > length(content_text) THEN ? ELSE content_text END,
                                updated_at_utc = ?
                            WHERE message_id = ?
                            """,
                            (partial_txt, partial_txt, now, mid),
                        )
                    if ext_oid:
                        # Preserve any unresolved external liability (never downgrade an active stream to zero cost!)
                        conn.execute(
                            """
                            UPDATE external_outcomes
                            SET outcome_status = 'UNRESOLVED_LIABILITY',
                                updated_at_utc = ?
                            WHERE outcome_id = ? AND outcome_status = 'DISPATCH_PENDING'
                            """,
                            (now, ext_oid),
                        )
                    if self._table_exists(conn, "orchestrator_events"):
                        conn.execute(
                            """
                            INSERT INTO orchestrator_events (
                                event_id, project_id, conversation_id, message_id, task_id,
                                event_type, severity, payload_json, created_at_utc
                            ) VALUES (?, ?, ?, ?, NULL, 'STREAM_INTERRUPTED_ON_RESTART', 'WARNING', ?, ?)
                            """,
                            (
                                f"oevt_{uuid.uuid4().hex[:12]}",
                                project_id,
                                cid,
                                mid,
                                json.dumps({
                                    "stream_id": sid,
                                    "message_id": mid,
                                    "external_outcome_id": ext_oid,
                                    "provider_request_id": srow["provider_request_id"],
                                    "preserved_partial_bytes": len(partial_txt.encode("utf-8")),
                                    "upstream_confirmed_terminated": False,
                                    "auto_replayed": False,
                                }),
                                now,
                            ),
                        )
                    interrupted_streams.append({
                        "stream_id": sid,
                        "conversation_id": cid,
                        "message_id": mid,
                        "external_outcome_id": ext_oid,
                        "provider_request_id": srow["provider_request_id"],
                        "preserved_partial_bytes": len(partial_txt.encode("utf-8")),
                    })
                if interrupted_streams:
                    unresolved_liabilities = [
                        r["outcome_id"]
                        for r in conn.execute(
                            "SELECT outcome_id FROM external_outcomes WHERE project_id = ? AND outcome_status = 'UNRESOLVED_LIABILITY'",
                            (project_id,),
                        ).fetchall()
                    ]
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

        # Salvage strictly scoped, validated partial edits from surviving staging dirs of crashed runs
        salvaged_crash_handoffs: List[str] = []
        if interrupted_ext_rows and eff_ws is not None and eff_ws.exists():
            import shutil as _shutil
            from integration.external_agent_controller import (
                _hash_workspace_tree,
                collect_and_validate_staging_modifications,
                inspect_git_workspace_state,
                build_partial_diff_summary,
            )
            from integration.project_verifier import ProjectVerificationContract

            cpath = eff_ws / "verification_contract.json"
            contract_obj = ProjectVerificationContract.from_json_file(cpath) if cpath.exists() else None
            live_hashes = (
                _hash_workspace_tree(eff_ws, exclude_paths=contract_obj.exclude_paths)
                if contract_obj is not None
                else {}
            )
            live_git = inspect_git_workspace_state(eff_ws) if contract_obj is not None else {"head_commit": None}
            for er in interrupted_ext_rows:
                spath_str = er.get("staging_dir_path")
                if not spath_str:
                    continue
                spath = Path(spath_str)
                run_root_parent = spath.parent if spath.name == "workspace" else spath
                try:
                    if spath.exists() and contract_obj is not None:
                        t_row = self.get_task(project_id, er["task_id"])
                        if t_row is not None and t_row["status"] != "COMPLETED":
                            pfiles, unauth, _head_after, git_commit_det = collect_and_validate_staging_modifications(
                                staging_dir=spath,
                                baseline_hashes=live_hashes,
                                git_head_before=er.get("git_head_before") or live_git.get("head_commit"),
                                task_scope_paths=t_row["scope_paths"],
                                contract=contract_obj,
                            )
                            if git_commit_det:
                                unauth = sorted(set(unauth) | {".git/HEAD:UNAUTHORIZED_COMMIT"})
                            if unauth:
                                self.record_operator_alert(
                                    project_id=project_id,
                                    task_id=er["task_id"],
                                    alert_code="CRASH_RECOVERY_TAINTED_STAGING_DISCARDED",
                                    severity="HIGH",
                                    summary=(
                                        f"Discarded tainted staging directory for crashed run {er['run_id']!r}: "
                                        f"unauthorized modifications {unauth}."
                                    ),
                                    details={"run_id": er["run_id"], "unauthorized_paths": unauth},
                                )
                            elif pfiles:
                                scoped_base = {
                                    rel: live_hashes.get(rel, "")
                                    for rel in sorted(set(t_row["scope_paths"]) | set(pfiles.keys()))
                                    if rel in live_hashes
                                }
                                diff_txt = build_partial_diff_summary(eff_ws, pfiles)
                                hoff = self.create_external_agent_handoff(
                                    project_id=project_id,
                                    task_id=er["task_id"],
                                    task_revision=int(t_row["task_revision"]),
                                    scope_hash=str(t_row["scope_hash"]),
                                    source_agent_kind=str(er["agent_kind"]),
                                    target_agent_kind=None,
                                    reason="RESTART_RECOVERY_CRASHED",
                                    reason_detail=(
                                        f"Salvaged verified scoped partial modifications after interrupted "
                                        f"{er['agent_kind']} run {er['run_id']}."
                                    ),
                                    source_run_id=str(er["run_id"]),
                                    source_session_id=er.get("session_id"),
                                    source_checkpoint_id=None,
                                    git_head_baseline=live_git.get("head_commit"),
                                    baseline_file_hashes=scoped_base,
                                    partial_files=pfiles,
                                    partial_diff_summary=diff_txt,
                                    source_final_message="Recovered partial scoped edits from crashed external agent staging workspace.",
                                )
                                salvaged_crash_handoffs.append(hoff["handoff_id"])
                                if hoff["handoff_id"] not in preserved_pending_handoffs:
                                    preserved_pending_handoffs.append(hoff["handoff_id"])
                                if active_hold_id is None:
                                    self.update_task_state(project_id, er["task_id"], "HANDOFF_PENDING")
                finally:
                    if run_root_parent.exists() and "external_agent_staging" in str(run_root_parent):
                        _shutil.rmtree(run_root_parent, ignore_errors=True)

        # Ensure tasks with active PENDING handoffs (and not COMPLETED or held) are marked HANDOFF_PENDING
        if active_hold_id is None:
            for hoff in self.list_external_agent_handoffs(project_id, status="PENDING"):
                t_row = self.get_task(project_id, hoff["task_id"])
                if t_row is not None and t_row["status"] == "PENDING":
                    self.update_task_state(project_id, hoff["task_id"], "HANDOFF_PENDING")

        summary = {
            "recovered_interrupted_tasks": interrupted,
            "resumable_submissions": resumable_submissions,
            "preserved_completed_tasks": completed,
            "preserved_pending_human_decisions": pending_decisions,
            "preserved_global_rejection_hold_id": active_hold_id,
            "preserved_open_model_incidents": open_incidents,
            "preserved_unresolved_external_outcomes": unresolved_liabilities,
            "rolled_back_partial_promotions": rolled_back_journals,
            "finalized_pending_promotions": finalized_pending_journals,
            "promoted_crash_liabilities": promoted_crash_liabilities,
            "released_pre_network_dispatches": released_pre_network_dispatches,
            "recovered_interrupted_external_runs": interrupted_ext_runs,
            "released_claimed_handoffs": released_claimed_handoffs,
            "salvaged_crash_handoffs": salvaged_crash_handoffs,
            "preserved_pending_handoffs": preserved_pending_handoffs,
            "interrupted_streams": interrupted_streams,
        }
        self.record_checkpoint(
            project_id=project_id,
            phase="RESTART_RECOVERY",
            active_task_id=None,
            state_snapshot=summary,
        )
        return summary

    def export_project_snapshot(self, project_id: str) -> Dict[str, Any]:
        conn = self._connect()
        try:
            proj = self.get_project(project_id)
            tasks = self.list_tasks(project_id)
            artifacts = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT artifact_id, task_id, role, model_id, turn_type, response_origin,
                           source_reference, decision_summary, content_sha256, created_at_utc
                    FROM model_artifacts WHERE project_id = ? ORDER BY rowid ASC
                    """,
                    (project_id,),
                ).fetchall()
            ]
            verifications = []
            for r in conn.execute(
                "SELECT * FROM verification_results WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall():
                d = dict(r)
                d["passed"] = bool(d["passed"])
                d["security_checks_passed"] = bool(d["security_checks_passed"])
                d["blockers"] = json.loads(d.pop("blockers_json"))
                d["details"] = json.loads(d.pop("details_json"))
                verifications.append(d)
            corrections = []
            for r in conn.execute(
                "SELECT * FROM correction_history WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall():
                d = dict(r)
                d["resolved"] = bool(d["resolved"])
                corrections.append(d)
            decisions = [
                self._decode_decision(dict(r))
                for r in conn.execute(
                    "SELECT * FROM human_decisions WHERE project_id = ? ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            ]
            alerts = []
            for r in conn.execute(
                "SELECT * FROM operator_alerts WHERE project_id = ? ORDER BY rowid ASC",
                (project_id,),
            ).fetchall():
                d = dict(r)
                d["details"] = json.loads(d.pop("details_json"))
                d["acknowledged"] = bool(d["acknowledged"])
                alerts.append(d)
            checkpoints = []
            for r in conn.execute(
                "SELECT * FROM recovery_checkpoints WHERE project_id = ? ORDER BY step_number ASC",
                (project_id,),
            ).fetchall():
                d = dict(r)
                d["state_snapshot"] = json.loads(d.pop("state_snapshot_json"))
                checkpoints.append(d)
            global_holds = [
                self._decode_global_hold(dict(r))
                for r in conn.execute(
                    "SELECT * FROM global_rejection_holds WHERE project_id = ? ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            ]
            route_states = self.list_model_route_states(project_id)
            incidents = self.list_model_incidents(project_id)
            ext_outcomes = self.list_external_outcomes(project_id)
            journals = self.list_promotion_journals(project_id)
            live_grants = self.list_live_project_authorizations(project_id)
            telemetry = self.list_dispatch_telemetry(project_id)
            ext_grants = self.list_external_agent_authorizations(project_id)
            ext_runs = self.list_external_agent_runs(project_id)
            ext_sessions = self.list_external_agent_sessions(project_id)
            ext_availability = self.list_external_agent_availability(project_id)
            ext_handoffs = self.list_external_agent_handoffs(project_id)
            routing_decisions = self.list_executor_routing_decisions(project_id)
            svc_workers = self.list_service_workers(project_id)
            svc_events = self.list_service_events(project_id, limit=200)
            return {
                "project": proj,
                "tasks": tasks,
                "model_artifacts": artifacts,
                "verification_results": verifications,
                "correction_history": corrections,
                "human_decisions": decisions,
                "operator_alerts": alerts,
                "recovery_checkpoints": checkpoints,
                "global_rejection_holds": global_holds,
                "model_route_states": route_states,
                "model_incidents": incidents,
                "external_outcomes": ext_outcomes,
                "promotion_journals": journals,
                "live_project_authorizations": live_grants,
                "dispatch_telemetry": telemetry,
                "external_agent_authorizations": ext_grants,
                "external_agent_runs": ext_runs,
                "external_agent_sessions": ext_sessions,
                "external_agent_availability": ext_availability,
                "external_agent_handoffs": ext_handoffs,
                "executor_routing_decisions": routing_decisions,
                "service_workers": svc_workers,
                "service_events": svc_events,
                "effective_liability_micro_usd": self.get_effective_liability_micro_usd(project_id),
                "project_cumulative_dispatches": self.get_project_cumulative_dispatches(project_id),
                "project_cumulative_external_runs": self.get_project_cumulative_external_runs(project_id),
            }
        finally:
            conn.close()

    # ---------------- Gap 2B: Conversations, Messages, Stream Checkpoints & Monotonic Events ----------------

    def _require_v2_schema_conn(self, conn: sqlite3.Connection) -> None:
        if not self._table_exists(conn, "conversations") or not self._table_exists(conn, "stream_checkpoints"):
            raise RuntimeError(
                "ORCHESTRATOR_V2_SCHEMA_REQUIRED: Gap 2B conversation/stream tables are not enabled on this database. "
                "Use the dedicated orchestrator database or call migrate_orchestrator_v2_schema() explicitly."
            )

    @staticmethod
    def _decode_conversation_message(row: Dict[str, Any]) -> Dict[str, Any]:
        raw = row.pop("metadata_json", "{}")
        row["metadata"] = json.loads(raw) if raw else {}
        return row

    @staticmethod
    def _decode_stream_checkpoint(row: Dict[str, Any]) -> Dict[str, Any]:
        row["ui_stop_requested"] = bool(row.get("ui_stop_requested"))
        row["upstream_confirmed_terminated"] = bool(row.get("upstream_confirmed_terminated"))
        return row

    @staticmethod
    def _decode_orchestrator_event(row: Dict[str, Any]) -> Dict[str, Any]:
        raw = row.pop("payload_json", "{}")
        row["payload"] = json.loads(raw) if raw else {}
        return row

    def create_conversation(
        self,
        *,
        project_id: str,
        title: str,
        status: str = "ACTIVE",
        active_hold_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if status not in VALID_CONVERSATION_STATUSES:
            raise ValueError(f"Invalid conversation status {status!r}")
        cid = f"conv_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            conn.execute(
                """
                INSERT INTO conversations (
                    conversation_id, project_id, title, status, active_hold_id, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (cid, project_id, str(title or "Untitled Conversation")[:200], status, active_hold_id, now, now),
            )
            row = conn.execute("SELECT * FROM conversations WHERE conversation_id = ?", (cid,)).fetchone()
            conn.execute("COMMIT;")
            return dict(row)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_conversation(self, conversation_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "conversations"):
                return None
            row = conn.execute(
                "SELECT * FROM conversations WHERE conversation_id = ?", (conversation_id,)
            ).fetchone()
            return dict(row) if row is not None else None
        finally:
            conn.close()

    def list_conversations(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "conversations"):
                return []
            rows = conn.execute(
                "SELECT * FROM conversations WHERE project_id = ? ORDER BY updated_at_utc DESC, rowid DESC",
                (project_id,),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    def update_conversation(
        self,
        conversation_id: str,
        *,
        title: Optional[str] = None,
        status: Optional[str] = None,
        active_hold_id: Optional[str] = None,
        clear_active_hold: bool = False,
    ) -> Dict[str, Any]:
        if status is not None and status not in VALID_CONVERSATION_STATUSES:
            raise ValueError(f"Invalid conversation status {status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            existing = conn.execute(
                "SELECT * FROM conversations WHERE conversation_id = ?", (conversation_id,)
            ).fetchone()
            if existing is None:
                raise KeyError(f"Conversation {conversation_id!r} not found.")
            new_title = str(title)[:200] if title is not None else existing["title"]
            new_status = status if status is not None else existing["status"]
            new_hold = None if clear_active_hold else (active_hold_id if active_hold_id is not None else existing["active_hold_id"])
            conn.execute(
                """
                UPDATE conversations
                SET title = ?, status = ?, active_hold_id = ?, updated_at_utc = ?
                WHERE conversation_id = ?
                """,
                (new_title, new_status, new_hold, now, conversation_id),
            )
            row = conn.execute("SELECT * FROM conversations WHERE conversation_id = ?", (conversation_id,)).fetchone()
            conn.execute("COMMIT;")
            return dict(row)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def append_conversation_message(
        self,
        *,
        conversation_id: str,
        project_id: str,
        sender_role: str,
        sender_actor: str,
        content_text: str,
        status: str = "COMPLETED",
        model_id: Optional[str] = None,
        turn_type: Optional[str] = None,
        response_origin: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        linked_task_id: Optional[str] = None,
        linked_decision_id: Optional[str] = None,
        linked_hold_id: Optional[str] = None,
        linked_artifact_id: Optional[str] = None,
        external_outcome_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        role_norm = str(sender_role).strip().lower()
        if role_norm not in VALID_MESSAGE_SENDER_ROLES:
            raise ValueError(f"Invalid sender_role {sender_role!r}; allowed: {sorted(VALID_MESSAGE_SENDER_ROLES)}")
        if status not in VALID_MESSAGE_STATUSES:
            raise ValueError(f"Invalid message status {status!r}; allowed: {sorted(VALID_MESSAGE_STATUSES)}")
        if role_norm == "owner":
            sender_actor = assert_human_actor(sender_actor, "append_owner_conversation_message")
        mid = f"cmsg_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            conv = conn.execute(
                "SELECT project_id FROM conversations WHERE conversation_id = ?", (conversation_id,)
            ).fetchone()
            if conv is None:
                raise KeyError(f"Conversation {conversation_id!r} not found.")
            if conv["project_id"] != project_id:
                raise PermissionError(
                    f"CONVERSATION_PROJECT_MISMATCH: conversation {conversation_id!r} belongs to {conv['project_id']!r}, not {project_id!r}."
                )
            seq_row = conn.execute(
                "SELECT COALESCE(MAX(seq), 0) AS max_seq FROM conversation_messages WHERE conversation_id = ?",
                (conversation_id,),
            ).fetchone()
            next_seq = (int(seq_row["max_seq"]) if seq_row is not None else 0) + 1
            conn.execute(
                """
                INSERT INTO conversation_messages (
                    message_id, conversation_id, project_id, seq,
                    sender_role, sender_actor, model_id, turn_type, response_origin,
                    status, content_text, metadata_json,
                    linked_task_id, linked_decision_id, linked_hold_id,
                    linked_artifact_id, external_outcome_id,
                    created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mid,
                    conversation_id,
                    project_id,
                    next_seq,
                    role_norm,
                    str(sender_actor),
                    model_id,
                    turn_type,
                    response_origin,
                    status,
                    str(content_text),
                    json.dumps(metadata or {}),
                    linked_task_id,
                    linked_decision_id,
                    linked_hold_id,
                    linked_artifact_id,
                    external_outcome_id,
                    now,
                    now,
                ),
            )
            conn.execute(
                "UPDATE conversations SET updated_at_utc = ? WHERE conversation_id = ?",
                (now, conversation_id),
            )
            if linked_task_id:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO conversation_task_links (
                        conversation_id, project_id, task_id, message_id, link_reason, created_at_utc
                    ) VALUES (?, ?, ?, ?, 'message_reference', ?)
                    """,
                    (conversation_id, project_id, linked_task_id, mid, now),
                )
            row = conn.execute("SELECT * FROM conversation_messages WHERE message_id = ?", (mid,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_conversation_message(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_conversation_message(
        self,
        message_id: str,
        *,
        content_text: Optional[str] = None,
        status: Optional[str] = None,
        response_origin: Optional[str] = None,
        metadata_update: Optional[Dict[str, Any]] = None,
        external_outcome_id: Optional[str] = None,
        linked_artifact_id: Optional[str] = None,
        sender_role: Optional[str] = None,
        sender_actor: Optional[str] = None,
        model_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if status is not None and status not in VALID_MESSAGE_STATUSES:
            raise ValueError(f"Invalid message status {status!r}")
        if sender_role is not None:
            role_norm = str(sender_role).strip().lower()
            if role_norm not in VALID_MESSAGE_SENDER_ROLES:
                raise ValueError(f"Invalid sender_role {sender_role!r}; allowed: {sorted(VALID_MESSAGE_SENDER_ROLES)}")
        else:
            role_norm = None
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            existing = conn.execute(
                "SELECT * FROM conversation_messages WHERE message_id = ?", (message_id,)
            ).fetchone()
            if existing is None:
                raise KeyError(f"Conversation message {message_id!r} not found.")
            meta = json.loads(existing["metadata_json"] or "{}")
            if metadata_update:
                meta.update(metadata_update)
            new_text = existing["content_text"] if content_text is None else str(content_text)
            new_status = existing["status"] if status is None else status
            new_origin = existing["response_origin"] if response_origin is None else str(response_origin)
            new_ext = existing["external_outcome_id"] if external_outcome_id is None else external_outcome_id
            new_art = existing["linked_artifact_id"] if linked_artifact_id is None else linked_artifact_id
            new_role = existing["sender_role"] if role_norm is None else role_norm
            new_actor = existing["sender_actor"] if sender_actor is None else str(sender_actor)
            new_model = existing["model_id"] if model_id is None else str(model_id)
            conn.execute(
                """
                UPDATE conversation_messages
                SET content_text = ?, status = ?, response_origin = ?, metadata_json = ?,
                    external_outcome_id = ?, linked_artifact_id = ?,
                    sender_role = ?, sender_actor = ?, model_id = ?, updated_at_utc = ?
                WHERE message_id = ?
                """,
                (
                    new_text,
                    new_status,
                    new_origin,
                    json.dumps(meta),
                    new_ext,
                    new_art,
                    new_role,
                    new_actor,
                    new_model,
                    now,
                    message_id,
                ),
            )
            conn.execute(
                "UPDATE conversations SET updated_at_utc = ? WHERE conversation_id = ?",
                (now, existing["conversation_id"]),
            )
            row = conn.execute("SELECT * FROM conversation_messages WHERE message_id = ?", (message_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_conversation_message(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def mark_messages_superseded(
        self,
        *,
        project_id: str,
        conversation_id: str,
        message_ids: Sequence[str],
        superseded_by_group: str,
        reason: str = "edited_resubmit",
    ) -> List[Dict[str, Any]]:
        """Marks historical conversation messages as superseded WITHOUT deleting rows or altering provenance."""
        clean_ids = [str(m).strip() for m in message_ids if str(m).strip()]
        if not clean_ids:
            return []
        now = utc_now_iso()
        updated_rows: List[Dict[str, Any]] = []
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            for mid in clean_ids:
                existing = conn.execute(
                    "SELECT * FROM conversation_messages WHERE message_id = ? AND conversation_id = ? AND project_id = ?",
                    (mid, conversation_id, project_id),
                ).fetchone()
                if existing is None:
                    continue
                meta = json.loads(existing["metadata_json"] or "{}")
                meta["superseded"] = True
                meta["superseded_by_group"] = str(superseded_by_group)
                meta["superseded_reason"] = str(reason)
                meta["superseded_at_utc"] = now
                conn.execute(
                    "UPDATE conversation_messages SET metadata_json = ?, updated_at_utc = ? WHERE message_id = ?",
                    (json.dumps(meta), now, mid),
                )
                row = conn.execute("SELECT * FROM conversation_messages WHERE message_id = ?", (mid,)).fetchone()
                if row is not None:
                    updated_rows.append(self._decode_conversation_message(dict(row)))
            conn.execute("COMMIT;")
            return updated_rows
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_conversation_turn_state(
        self,
        project_id: str,
        conversation_id: str,
        *,
        recent_message_limit: int = 32,
    ) -> Dict[str, Any]:
        """Fast single-connection read of bounded state needed for a conversation turn.

        Avoids loading megabyte artifact blobs (`export_project_snapshot`) or opening
        dozens of sequential SQLite connections on the critical conversation path.
        """
        conn = self._connect()
        try:
            proj_row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            proj = self._decode_project(dict(proj_row)) if proj_row is not None else None
            conv = None
            has_v2 = self._table_exists(conn, "conversations")
            if has_v2:
                crow = conn.execute(
                    "SELECT * FROM conversations WHERE conversation_id = ?", (conversation_id,)
                ).fetchone()
                conv = dict(crow) if crow is not None else None

            hold_row = conn.execute(
                """
                SELECT * FROM global_rejection_holds
                WHERE project_id = ? AND status != 'AUTHORIZED_TO_RESUME'
                ORDER BY rowid DESC LIMIT 1
                """,
                (project_id,),
            ).fetchone()
            active_hold = self._decode_global_hold(dict(hold_row)) if hold_row is not None else None

            task_rows = conn.execute(
                """
                SELECT task_id, project_id, title, description, assigned_role,
                       recommended_execution_agent, dependencies_json, scope_paths_json,
                       prerequisites_json, requires_human_approval, approval_gate_type,
                       status, task_revision, scope_hash, execution_count, correction_count,
                       created_at_utc, updated_at_utc
                FROM tasks WHERE project_id = ? ORDER BY rowid ASC
                """,
                (project_id,),
            ).fetchall()
            tasks: List[Dict[str, Any]] = []
            for tr in task_rows:
                td = dict(tr)
                td["dependencies"] = json.loads(td.pop("dependencies_json", "[]") or "[]")
                td["scope_paths"] = json.loads(td.pop("scope_paths_json", "[]") or "[]")
                td["prerequisites"] = json.loads(td.pop("prerequisites_json", "[]") or "[]")
                td["requires_human_approval"] = bool(td.get("requires_human_approval"))
                tasks.append(td)

            dec_rows = conn.execute(
                """
                SELECT * FROM human_decisions
                WHERE project_id = ? AND (status = 'PENDING' OR status IN ('APPROVED', 'CLARIFIED'))
                ORDER BY rowid DESC LIMIT 40
                """,
                (project_id,),
            ).fetchall()
            decisions: List[Dict[str, Any]] = []
            for dr in reversed(dec_rows):
                dd = dict(dr)
                dd["timeout_alert_emitted"] = bool(dd.get("timeout_alert_emitted"))
                raw_q = dd.pop("question_context_json", None)
                dd["question_context"] = json.loads(raw_q) if raw_q else None
                decisions.append(dd)

            verif_rows = conn.execute(
                """
                SELECT verification_id, project_id, task_id, artifact_id, turn_index,
                       passed, security_checks_passed, blockers_json, details_json, created_at_utc
                FROM verification_results WHERE project_id = ? ORDER BY rowid DESC LIMIT 5
                """,
                (project_id,),
            ).fetchall()
            recent_verifs: List[Dict[str, Any]] = []
            for vr in reversed(verif_rows):
                vd = dict(vr)
                vd["passed"] = bool(vd.get("passed"))
                vd["security_checks_passed"] = bool(vd.get("security_checks_passed"))
                vd["blockers"] = json.loads(vd.pop("blockers_json", "[]") or "[]")
                det = json.loads(vd.pop("details_json", "{}") or "{}")
                vd["details"] = det
                if isinstance(det, dict):
                    vd["test_passed_count"] = det.get("test_passed_count")
                    vd["test_total_count"] = det.get("test_total_count")
                recent_verifs.append(vd)

            # Lightweight artifact headers ONLY (excludes large content_text blobs)
            art_rows = conn.execute(
                """
                SELECT artifact_id, task_id, decision_summary, created_at_utc
                FROM model_artifacts WHERE project_id = ? AND task_id IS NOT NULL
                ORDER BY rowid DESC LIMIT 60
                """,
                (project_id,),
            ).fetchall()
            artifacts_by_task: Dict[str, Dict[str, Any]] = {}
            for ar in art_rows:
                tid = str(ar["task_id"] or "")
                if tid and tid not in artifacts_by_task:
                    artifacts_by_task[tid] = dict(ar)

            wf_grant = None
            conv_grant = None
            if self._table_exists(conn, "live_project_authorizations"):
                for gcat in ("workflow", "conversation"):
                    grow = conn.execute(
                        """
                        SELECT * FROM live_project_authorizations
                        WHERE project_id = ? AND grant_category = ? AND status = 'ACTIVE'
                        ORDER BY rowid DESC LIMIT 1
                        """,
                        (project_id, gcat),
                    ).fetchone()
                    decoded = self._decode_live_grant(dict(grow)) if grow is not None else None
                    if gcat == "workflow":
                        wf_grant = decoded
                    else:
                        conv_grant = decoded

            recent_msgs: List[Dict[str, Any]] = []
            other_convs: List[Dict[str, Any]] = []
            if has_v2:
                m_rows = conn.execute(
                    """
                    SELECT * FROM (
                        SELECT * FROM conversation_messages
                        WHERE conversation_id = ? AND project_id = ?
                        ORDER BY seq DESC LIMIT ?
                    ) ORDER BY seq ASC
                    """,
                    (conversation_id, project_id, max(1, int(recent_message_limit))),
                ).fetchall()
                recent_msgs = [self._decode_conversation_message(dict(r)) for r in m_rows]

                oc_rows = conn.execute(
                    """
                    SELECT conversation_id, title, status, updated_at_utc
                    FROM conversations
                    WHERE project_id = ? AND conversation_id != ?
                    ORDER BY updated_at_utc DESC, rowid DESC LIMIT 8
                    """,
                    (project_id, conversation_id),
                ).fetchall()
                for ocr in oc_rows:
                    ocid = ocr["conversation_id"]
                    owner_ex = conn.execute(
                        """
                        SELECT content_text FROM conversation_messages
                        WHERE conversation_id = ? AND project_id = ? AND sender_role = 'owner'
                        ORDER BY seq DESC LIMIT 1
                        """,
                        (ocid, project_id),
                    ).fetchone()
                    excerpt = (
                        str(owner_ex["content_text"]).strip()[:180]
                        if owner_ex is not None and str(owner_ex["content_text"] or "").strip()
                        else None
                    )
                    other_convs.append({
                        "conversation_id": ocid,
                        "title": str(ocr["title"] or "")[:120],
                        "status": ocr["status"],
                        "updated_at_utc": ocr["updated_at_utc"],
                        "latest_owner_note_excerpt": excerpt,
                    })

            return {
                "project": proj,
                "conversation": conv,
                "active_hold": active_hold,
                "tasks": tasks,
                "human_decisions": decisions,
                "recent_verifications": recent_verifs,
                "artifacts_by_task": artifacts_by_task,
                "active_workflow_grant": wf_grant,
                "active_conversation_grant": conv_grant,
                "recent_messages": recent_msgs,
                "other_conversations": other_convs,
            }
        finally:
            conn.close()

    def get_conversation_message(self, message_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "conversation_messages"):
                return None
            row = conn.execute(
                "SELECT * FROM conversation_messages WHERE message_id = ?", (message_id,)
            ).fetchone()
            return self._decode_conversation_message(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_conversation_messages(
        self,
        conversation_id: str,
        *,
        project_id: Optional[str] = None,
        limit: int = 200,
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "conversation_messages"):
                return []
            if project_id is not None:
                rows = conn.execute(
                    """
                    SELECT * FROM conversation_messages
                    WHERE conversation_id = ? AND project_id = ?
                    ORDER BY seq ASC LIMIT ?
                    """,
                    (conversation_id, project_id, max(1, int(limit))),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM conversation_messages
                    WHERE conversation_id = ?
                    ORDER BY seq ASC LIMIT ?
                    """,
                    (conversation_id, max(1, int(limit))),
                ).fetchall()
            return [self._decode_conversation_message(dict(r)) for r in rows]
        finally:
            conn.close()

    def link_conversation_task(
        self,
        *,
        conversation_id: str,
        project_id: str,
        task_id: str,
        message_id: Optional[str] = None,
        link_reason: str = "referenced",
    ) -> Dict[str, Any]:
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            conv = conn.execute(
                "SELECT project_id FROM conversations WHERE conversation_id = ?", (conversation_id,)
            ).fetchone()
            if conv is None or conv["project_id"] != project_id:
                raise PermissionError(f"Conversation {conversation_id!r} not found in project {project_id!r}.")
            conn.execute(
                """
                INSERT OR REPLACE INTO conversation_task_links (
                    conversation_id, project_id, task_id, message_id, link_reason, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (conversation_id, project_id, task_id, message_id, str(link_reason or "referenced"), now),
            )
            row = conn.execute(
                """
                SELECT * FROM conversation_task_links
                WHERE conversation_id = ? AND task_id = ? AND link_reason = ?
                """,
                (conversation_id, task_id, str(link_reason or "referenced")),
            ).fetchone()
            conn.execute("COMMIT;")
            return dict(row)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_conversation_task_links(
        self,
        *,
        project_id: str,
        conversation_id: Optional[str] = None,
        task_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "conversation_task_links"):
                return []
            clauses = ["project_id = ?"]
            params: List[Any] = [project_id]
            if conversation_id is not None:
                clauses.append("conversation_id = ?")
                params.append(conversation_id)
            if task_id is not None:
                clauses.append("task_id = ?")
                params.append(task_id)
            rows = conn.execute(
                f"SELECT * FROM conversation_task_links WHERE {' AND '.join(clauses)} ORDER BY rowid ASC",
                tuple(params),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    def create_stream_checkpoint(
        self,
        *,
        conversation_id: str,
        message_id: str,
        project_id: str,
        model_id: Optional[str] = None,
        external_outcome_id: Optional[str] = None,
        provider_request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        sid = f"strm_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            conn.execute(
                """
                INSERT INTO stream_checkpoints (
                    stream_id, conversation_id, message_id, project_id,
                    external_outcome_id, provider_request_id, model_id,
                    status, last_event_seq, accumulated_text, accumulated_bytes,
                    ui_stop_requested, upstream_confirmed_terminated, error_summary,
                    created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0, '', 0, 0, 0, NULL, ?, ?)
                """,
                (sid, conversation_id, message_id, project_id, external_outcome_id, provider_request_id, model_id, now, now),
            )
            row = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (sid,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_stream_checkpoint(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def update_stream_checkpoint_model(self, stream_id: str, *, model_id: str) -> Dict[str, Any]:
        """Updates the active model_id on a streaming checkpoint (e.g., on Luna -> Sol escalation or R3 fallback)."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            srow = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            if srow is None:
                raise KeyError(f"Stream checkpoint {stream_id!r} not found.")
            conn.execute(
                "UPDATE stream_checkpoints SET model_id = ?, updated_at_utc = ? WHERE stream_id = ?",
                (str(model_id), now, stream_id),
            )
            updated = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            conn.execute("COMMIT;")
            return self._decode_stream_checkpoint(dict(updated))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def append_stream_checkpoint_delta(
        self,
        stream_id: str,
        delta_text: str,
        *,
        provider_request_id: Optional[str] = None,
        external_outcome_id: Optional[str] = None,
        emit_event: bool = True,
    ) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
        """Atomically appends a streaming text delta to stream_checkpoints, conversation_messages, and orchestrator_events."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            srow = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            if srow is None:
                raise KeyError(f"Stream checkpoint {stream_id!r} not found.")
            # Strict late-chunk guard: NEVER mutate a cancelled, detached, or finalized stream/message!
            if bool(srow["ui_stop_requested"]) or str(srow["status"]) != "ACTIVE":
                conn.execute("COMMIT;")
                return self._decode_stream_checkpoint(dict(srow)), None
            new_acc = (srow["accumulated_text"] or "") + str(delta_text)
            new_bytes = len(new_acc.encode("utf-8"))
            new_req = provider_request_id if provider_request_id is not None else srow["provider_request_id"]
            new_ext = external_outcome_id if external_outcome_id is not None else srow["external_outcome_id"]
            ev_dict: Optional[Dict[str, Any]] = None
            last_seq = int(srow["last_event_seq"])
            if emit_event:
                ev_id = f"oevt_{uuid.uuid4().hex[:12]}"
                cur = conn.execute(
                    """
                    INSERT INTO orchestrator_events (
                        event_id, project_id, conversation_id, message_id, task_id,
                        event_type, severity, payload_json, created_at_utc
                    ) VALUES (?, ?, ?, ?, NULL, 'STREAM_DELTA', 'INFO', ?, ?)
                    """,
                    (
                        ev_id,
                        srow["project_id"],
                        srow["conversation_id"],
                        srow["message_id"],
                        json.dumps({
                            "stream_id": stream_id,
                            "message_id": srow["message_id"],
                            "delta_text": str(delta_text),
                            "accumulated_bytes": new_bytes,
                            "model_id": srow["model_id"],
                        }),
                        now,
                    ),
                )
                last_seq = int(cur.lastrowid)
                ev_row = conn.execute("SELECT * FROM orchestrator_events WHERE event_seq = ?", (last_seq,)).fetchone()
                ev_dict = self._decode_orchestrator_event(dict(ev_row))
            conn.execute(
                """
                UPDATE stream_checkpoints
                SET accumulated_text = ?, accumulated_bytes = ?, last_event_seq = ?,
                    provider_request_id = ?, external_outcome_id = ?, updated_at_utc = ?
                WHERE stream_id = ?
                """,
                (new_acc, new_bytes, last_seq, new_req, new_ext, now, stream_id),
            )
            conn.execute(
                """
                UPDATE conversation_messages
                SET content_text = ?,
                    external_outcome_id = COALESCE(?, external_outcome_id),
                    updated_at_utc = ?
                WHERE message_id = ? AND status = 'STREAMING'
                """,
                (new_acc, new_ext, now, srow["message_id"]),
            )
            updated = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            conn.execute("COMMIT;")
            decoded_ckpt = self._decode_stream_checkpoint(dict(updated))
            if emit_event:
                _notify_project_event_listeners(self.db_path, str(srow["project_id"]))
            return decoded_ckpt, ev_dict
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def mark_stream_ui_detached(self, stream_id: str, *, reason: str = "owner_stopped_ui_stream") -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """Marks ONLY UI stream detachment without falsely claiming upstream provider termination or zero cost."""
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            srow = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            if srow is None:
                raise KeyError(f"Stream checkpoint {stream_id!r} not found.")
            # Idempotent repeated clicks / race after terminal completion: never clobber an already finished stream
            if str(srow["status"]) in ("COMPLETED", "FAILED", "INTERRUPTED") and not bool(srow["ui_stop_requested"]):
                ev_row = conn.execute(
                    "SELECT * FROM orchestrator_events WHERE event_seq = ?",
                    (int(srow["last_event_seq"] or 0),),
                ).fetchone()
                conn.execute("COMMIT;")
                return (
                    self._decode_stream_checkpoint(dict(srow)),
                    self._decode_orchestrator_event(dict(ev_row)) if ev_row is not None else {},
                )
            if bool(srow["ui_stop_requested"]) and str(srow["status"]) == "ABORTED_UI_DETACHED":
                ev_row = conn.execute(
                    "SELECT * FROM orchestrator_events WHERE event_seq = ?",
                    (int(srow["last_event_seq"] or 0),),
                ).fetchone()
                conn.execute("COMMIT;")
                return (
                    self._decode_stream_checkpoint(dict(srow)),
                    self._decode_orchestrator_event(dict(ev_row)) if ev_row is not None else {},
                )
            new_status = "ABORTED_UI_DETACHED" if srow["status"] == "ACTIVE" else srow["status"]
            conn.execute(
                """
                UPDATE stream_checkpoints
                SET ui_stop_requested = 1,
                    status = ?,
                    upstream_confirmed_terminated = 0,
                    error_summary = COALESCE(error_summary, ?),
                    updated_at_utc = ?
                WHERE stream_id = ?
                """,
                (new_status, str(reason), now, stream_id),
            )
            conn.execute(
                """
                UPDATE conversation_messages
                SET status = CASE WHEN status = 'STREAMING' THEN 'CANCELLED_UI_ONLY' ELSE status END,
                    updated_at_utc = ?
                WHERE message_id = ?
                """,
                (now, srow["message_id"]),
            )
            ev_id = f"oevt_{uuid.uuid4().hex[:12]}"
            cur = conn.execute(
                """
                INSERT INTO orchestrator_events (
                    event_id, project_id, conversation_id, message_id, task_id,
                    event_type, severity, payload_json, created_at_utc
                ) VALUES (?, ?, ?, ?, NULL, 'STREAM_UI_DETACHED', 'WARNING', ?, ?)
                """,
                (
                    ev_id,
                    srow["project_id"],
                    srow["conversation_id"],
                    srow["message_id"],
                    json.dumps({
                        "stream_id": stream_id,
                        "message_id": srow["message_id"],
                        "ui_stop_requested": True,
                        "upstream_confirmed_terminated": False,
                        "accumulated_bytes": int(srow["accumulated_bytes"] or 0),
                        "external_outcome_id": srow["external_outcome_id"],
                        "note": "Generation stopped by owner; local stream closed. Upstream provider termination is not confirmed unless reported by provider.",
                    }),
                    now,
                ),
            )
            ev_seq = int(cur.lastrowid)
            conn.execute("UPDATE stream_checkpoints SET last_event_seq = ? WHERE stream_id = ?", (ev_seq, stream_id))
            updated = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            ev_row = conn.execute("SELECT * FROM orchestrator_events WHERE event_seq = ?", (ev_seq,)).fetchone()
            conn.execute("COMMIT;")
            _notify_project_event_listeners(self.db_path, str(srow["project_id"]))
            return self._decode_stream_checkpoint(dict(updated)), self._decode_orchestrator_event(dict(ev_row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def finalize_stream_checkpoint(
        self,
        stream_id: str,
        *,
        status: str,
        final_text: Optional[str] = None,
        provider_request_id: Optional[str] = None,
        external_outcome_id: Optional[str] = None,
        upstream_confirmed_terminated: bool = False,
        error_summary: Optional[str] = None,
    ) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """Finalizes a stream checkpoint while NEVER discarding partial text on interruption/failure."""
        if status not in VALID_STREAM_CHECKPOINT_STATUSES:
            raise ValueError(f"Invalid stream checkpoint status {status!r}")
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            srow = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            if srow is None:
                raise KeyError(f"Stream checkpoint {stream_id!r} not found.")
            prev_acc = srow["accumulated_text"] or ""
            ui_detached = bool(srow["ui_stop_requested"])
            eff_text = prev_acc
            if final_text is not None and not ui_detached:
                if status == "COMPLETED" or len(final_text) >= len(prev_acc):
                    eff_text = str(final_text)
            eff_bytes = len(eff_text.encode("utf-8"))
            eff_req = provider_request_id if provider_request_id is not None else srow["provider_request_id"]
            eff_ext = external_outcome_id if external_outcome_id is not None else srow["external_outcome_id"]
            if ui_detached:
                eff_status = "ABORTED_UI_DETACHED"
                msg_status = "CANCELLED_UI_ONLY"
                ev_type = "STREAM_SETTLED_AFTER_UI_DETACH" if status == "COMPLETED" else "STREAM_UI_DETACHED"
                sev = "WARNING"
            elif status == "COMPLETED":
                eff_status = status
                msg_status = "COMPLETED"
                ev_type = "STREAM_COMPLETED"
                sev = "INFO"
            elif status == "INTERRUPTED":
                eff_status = status
                msg_status = "INTERRUPTED_PARTIAL"
                ev_type = "STREAM_INTERRUPTED"
                sev = "WARNING"
            else:
                eff_status = status
                msg_status = "INTERRUPTED_PARTIAL" if eff_bytes > 0 else "FAILED"
                ev_type = "STREAM_FAILED"
                sev = "ERROR"

            ev_id = f"oevt_{uuid.uuid4().hex[:12]}"
            cur = conn.execute(
                """
                INSERT INTO orchestrator_events (
                    event_id, project_id, conversation_id, message_id, task_id,
                    event_type, severity, payload_json, created_at_utc
                ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)
                """,
                (
                    ev_id,
                    srow["project_id"],
                    srow["conversation_id"],
                    srow["message_id"],
                    ev_type,
                    sev,
                    json.dumps({
                        "stream_id": stream_id,
                        "message_id": srow["message_id"],
                        "stream_status": eff_status,
                        "message_status": msg_status,
                        "accumulated_bytes": eff_bytes,
                        "provider_request_id": eff_req,
                        "external_outcome_id": eff_ext,
                        "ui_stop_requested": ui_detached,
                        "upstream_confirmed_terminated": bool(upstream_confirmed_terminated),
                        "error_summary": error_summary,
                    }),
                    now,
                ),
            )
            ev_seq = int(cur.lastrowid)
            conn.execute(
                """
                UPDATE stream_checkpoints
                SET status = ?, accumulated_text = ?, accumulated_bytes = ?, last_event_seq = ?,
                    provider_request_id = ?, external_outcome_id = ?,
                    upstream_confirmed_terminated = ?, error_summary = COALESCE(?, error_summary),
                    updated_at_utc = ?
                WHERE stream_id = ?
                """,
                (
                    eff_status,
                    eff_text,
                    eff_bytes,
                    ev_seq,
                    eff_req,
                    eff_ext,
                    1 if upstream_confirmed_terminated else 0,
                    error_summary,
                    now,
                    stream_id,
                ),
            )
            conn.execute(
                """
                UPDATE conversation_messages
                SET status = ?, content_text = ?,
                    external_outcome_id = COALESCE(?, external_outcome_id),
                    updated_at_utc = ?
                WHERE message_id = ?
                """,
                (msg_status, eff_text, eff_ext, now, srow["message_id"]),
            )
            updated = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            ev_row = conn.execute("SELECT * FROM orchestrator_events WHERE event_seq = ?", (ev_seq,)).fetchone()
            conn.execute("COMMIT;")
            _notify_project_event_listeners(self.db_path, str(srow["project_id"]))
            return self._decode_stream_checkpoint(dict(updated)), self._decode_orchestrator_event(dict(ev_row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def get_stream_checkpoint(self, stream_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "stream_checkpoints"):
                return None
            row = conn.execute("SELECT * FROM stream_checkpoints WHERE stream_id = ?", (stream_id,)).fetchone()
            return self._decode_stream_checkpoint(dict(row)) if row is not None else None
        finally:
            conn.close()

    def list_stream_checkpoints(
        self,
        project_id: str,
        *,
        conversation_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "stream_checkpoints"):
                return []
            if conversation_id is not None:
                rows = conn.execute(
                    "SELECT * FROM stream_checkpoints WHERE project_id = ? AND conversation_id = ? ORDER BY rowid ASC",
                    (project_id, conversation_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM stream_checkpoints WHERE project_id = ? ORDER BY rowid ASC",
                    (project_id,),
                ).fetchall()
            return [self._decode_stream_checkpoint(dict(r)) for r in rows]
        finally:
            conn.close()

    def record_orchestrator_event(
        self,
        *,
        project_id: str,
        event_type: str,
        severity: str = "INFO",
        payload: Optional[Dict[str, Any]] = None,
        conversation_id: Optional[str] = None,
        message_id: Optional[str] = None,
        task_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        ev_id = f"oevt_{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn = self._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            self._require_v2_schema_conn(conn)
            cur = conn.execute(
                """
                INSERT INTO orchestrator_events (
                    event_id, project_id, conversation_id, message_id, task_id,
                    event_type, severity, payload_json, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ev_id,
                    project_id,
                    conversation_id,
                    message_id,
                    task_id,
                    str(event_type),
                    str(severity),
                    json.dumps(payload or {}),
                    now,
                ),
            )
            seq = int(cur.lastrowid)
            row = conn.execute("SELECT * FROM orchestrator_events WHERE event_seq = ?", (seq,)).fetchone()
            conn.execute("COMMIT;")
            _notify_project_event_listeners(self.db_path, str(project_id))
            return self._decode_orchestrator_event(dict(row))
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def list_orchestrator_events(
        self,
        project_id: str,
        *,
        after_event_seq: int = 0,
        conversation_id: Optional[str] = None,
        limit: int = 200,
    ) -> List[Dict[str, Any]]:
        conn = self._connect()
        try:
            if not self._table_exists(conn, "orchestrator_events"):
                return []
            clauses = ["project_id = ?", "event_seq > ?"]
            params: List[Any] = [project_id, max(0, int(after_event_seq))]
            if conversation_id is not None:
                clauses.append("(conversation_id = ? OR conversation_id IS NULL)")
                params.append(conversation_id)
            params.append(max(1, int(limit)))
            rows = conn.execute(
                f"SELECT * FROM orchestrator_events WHERE {' AND '.join(clauses)} ORDER BY event_seq ASC LIMIT ?",
                tuple(params),
            ).fetchall()
            return [self._decode_orchestrator_event(dict(r)) for r in rows]
        finally:
            conn.close()
