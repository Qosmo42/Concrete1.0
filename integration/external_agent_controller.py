"""Provider-Independent External Coding Agent Controller (Phase 3A).

Governs external CLI coding agents (Codex, Claude Code) as strictly bounded
engineering execution tools underneath the deterministic Luna-Sol runtime:

  - Luna coordinates (plans and tracks verified state updates).
  - Sol analyzes and reviews engineering proposals.
  - External coding agents execute authorized engineering tasks inside an
    isolated private (0700) staging copy of the workspace.
  - Deterministic runtime controls authorization grants, git/workspace safety,
    credential isolation, process lifecycle, cancellation, usage-limit handling,
    session/checkpoint persistence, isolated bubblewrap verification, and
    transactional workspace promotion.

Security & governance invariants:
  1. Model outputs NEVER construct unrestricted shell commands or grant
     permissions (`shell=True` is strictly prohibited; fixed adapter argv only).
  2. External agents NEVER run directly against an unprotected live workspace
     or touch `.git`, `tests/`, `verification_contract.json`, `PROJECT_BRIEF.md`,
     or host operator signing keys (`operator.key`).
  3. Subprocess environments are scrubbed of FloodGate API keys, operator
     secrets, cloud/git tokens, and cross-provider credentials.
  4. Subscription/usage limits are detected cleanly and escalated as
     `USAGE_LIMITED` with preserved checkpoints/sessions — NEVER circumvented
     via account switching, credential rotation, or silent retries.
  5. Live external-agent execution is disabled by default until an owner signs
     a project- and workspace-bound `ExternalAgentAuthorizationGrant` via the
     host-local POSIX 0600 operator key boundary.
"""

from __future__ import annotations

import ast
import contextlib
from dataclasses import dataclass, field, replace
import difflib
from enum import Enum
import hashlib
import json
import os
from pathlib import Path
import queue
import re
import shutil
import signal
import sys
import subprocess
import tempfile
import threading
import time
import uuid
from typing import Any, Callable, Dict, List, Optional, Protocol, Sequence, Tuple

from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    verify_external_agent_grant_for_run,
)
from integration.project_store import (
    ProjectStateStore,
    compute_handoff_package_sha256,
    utc_now_iso,
)
from integration.project_verifier import (
    DEFAULT_EXCLUDE_PATHS,
    ProjectVerificationContract,
    copy_workspace_filtered,
    hash_workspace_tree_filtered,
    resolve_scoped_test_files_from_commands,
)
from integration.workflow_engine import redact_incident_text
from backend.platform_support.processes import detached_popen_kwargs, kill_signal, signal_process_group
from backend.platform_support import LINUX, PlatformFeatureUnavailable, host_platform
from backend.platform_support.sandbox import EXTERNAL_AGENTS, isolation_backend, unisolated_test_runs_allowed

# Executors in the order they were added; also the conservative default preference order.
EXTERNAL_AGENT_KINDS: Tuple[str, ...] = ("codex", "claude_code", "antigravity")
VALID_EXTERNAL_AGENT_KINDS = frozenset(EXTERNAL_AGENT_KINDS)
# CLI each executor kind runs. An adapter pointed at any other file is a substitute (a test double, for example).
EXTERNAL_AGENT_CLI_NAMES: Dict[str, str] = {"codex": "codex", "claude_code": "claude", "antigravity": "agy"}
# Private agent home inside the sandbox, per executor.
# Where each agent's private home is mounted under /agent_home. Antigravity gets its whole private profile home
# (the CLI keeps its own file-based sign-in there), so its subdir is "".
EXTERNAL_AGENT_SANDBOX_HOME_SUBDIRS: Dict[str, str] = {"codex": ".codex", "claude_code": ".claude", "antigravity": ""}
_GOOGLE_MODEL_KEYS = frozenset({
    "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GEMINI_BASE_URL", "GOOGLE_GENAI_USE_VERTEXAI", "AGY_ADC_AUTH",
    "GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_QUOTA_PROJECT", "GOOGLE_CLOUD_LOCATION",
})

# Security-sensitive environment variables ALWAYS stripped from external agent subprocesses.
ALWAYS_SCRUBBED_ENV_VARS = frozenset({
    "FLOODGATE_API_KEY",
    "LUNA_SOL_OPERATOR_SECRET",
    "LUNA_SOL_OPERATOR_KEY_PATH",
    "BENCHMARK_OPERATOR_KEY_PATH",
    "BENCHMARK_CATALOG_EVIDENCE_PATH",
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GIT_ASKPASS",
    "SSH_AUTH_SOCK",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "GOOGLE_APPLICATION_CREDENTIALS",
})

# Cross-provider credential isolation: never leak one vendor's keys into the other.
PROVIDER_ISOLATION_SCRUB_MAP: Dict[str, frozenset[str]] = {
    "codex": frozenset({"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"}) | _GOOGLE_MODEL_KEYS,
    "claude_code": frozenset({"OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_API_BASE", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN"}) | _GOOGLE_MODEL_KEYS,
    "antigravity": frozenset({
        "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN",
        "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_API_BASE", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN",
    }),
}

# API billing keys additionally scrubbed when subscription-only authentication is enforced
# so an external coding agent NEVER silently falls back to pay-as-you-go API billing.
SUBSCRIPTION_ONLY_SCRUB_MAP: Dict[str, frozenset[str]] = {
    "codex": frozenset({"OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_API_BASE", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN"}),
    "claude_code": frozenset({"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_API_KEY"}),
    # Antigravity must use its own signed-in subscription: no API key, Vertex or ADC route.
    "antigravity": _GOOGLE_MODEL_KEYS,
}

# Minimal /etc entries required for TLS/DNS/user lookup inside bwrap (never full /etc).
MINIMAL_BWRAP_ETC_ENTRIES = (
    "ssl",
    "ca-certificates",
    "resolv.conf",
    "hosts",
    "nsswitch.conf",
    "passwd",
    "group",
    "localtime",
)

# Forbidden flags/keywords that model-authored task specs may never smuggle in.
FORBIDDEN_TASK_SPEC_FLAGS = frozenset({
    "dangerously_skip_permissions",
    "allow_dangerously_skip_permissions",
    "dangerously_bypass_approvals_and_sandbox",
    "dangerously_bypass_hook_trust",
    "skip_verification",
    "auto_approve_human_gates",
    "switch_account",
    "bypass_usage_limit",
    "git_commit",
    "git_push",
    "deploy_production",
    "raw_shell_command",
})

# Path prefixes/names that external coding agents are ALWAYS forbidden to alter.
ALWAYS_IMMUTABLE_PATH_PREFIXES = (
    ".git/",
    ".git",
    "verification_contract.json",
    "PROJECT_BRIEF.md",
)

# Common usage-limit and subscription-quota patterns (provider-neutral + Codex + Claude Code).
_USAGE_LIMIT_PATTERNS = (
    re.compile(r"(?i)\busage[_\s-]*limit(?:_reached)?\b"),
    re.compile(r"(?i)\brate[_\s-]*limit(?:_exceeded|_error)?\b"),
    re.compile(r"(?i)\bhit\s+(?:your|the)\s+(?:usage\s+|session\s+|5-hour\s+|weekly\s+)?limit\b"),
    re.compile(r"(?i)\b(?:quota|allowance|credit)\s*(?:exceeded|exhausted|reached)\b"),
    re.compile(r"(?i)\binsufficient_quota\b"),
    re.compile(r"(?i)\btoo\s+many\s+requests\b"),
    re.compile(r"(?i)\bhttp\s*429\b|\bstatus[:=\s]+429\b"),
    re.compile(r"(?i)\b5-hour\s+limit\b|\bweekly\s+limit\b"),
)

_RESET_HINT_RE = re.compile(
    r"(?i)(?:resets?\s+(?:at|in)\s+[^.\n;]{2,60}|try\s+again\s+(?:at|in|after)\s+[^.\n;]{2,60})"
)

# Genuine operational unavailability patterns (provider outage, network, or broken/expired auth).
_OPERATIONAL_UNAVAILABILITY_PATTERNS = (
    re.compile(r"(?i)\bservice[_\s-]*unavailable\b"),
    re.compile(r"(?i)\boverloaded(?:_error)?\b"),
    re.compile(r"(?i)\binternal[_\s-]*server[_\s-]*error\b"),
    re.compile(r"(?i)\bbad\s+gateway\b|\bgateway\s+timeout\b"),
    re.compile(r"(?i)\bhttp\s*(?:500|502|503|504|529)\b|\bstatus[:=\s]+(?:500|502|503|504|529)\b"),
    re.compile(r"(?i)\b(?:econnrefused|econnreset|etimedout|enotfound|eai_again)\b"),
    re.compile(r"(?i)\b(?:connection\s+refused|network\s+is\s+unreachable|could\s+not\s+resolve\s+host|dns\s+lookup\s+failed)\b"),
    re.compile(r"(?i)\b(?:authentication[_\s-]*error|token[_\s-]*expired|session[_\s-]*expired|not\s+logged\s+in|login\s+required)\b"),
)


class ExternalAgentStatus(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    USAGE_LIMITED = "USAGE_LIMITED"
    UNAVAILABLE = "UNAVAILABLE"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"
    CRASHED = "CRASHED"
    TIMED_OUT = "TIMED_OUT"
    REJECTED_SCOPE_VIOLATION = "REJECTED_SCOPE_VIOLATION"


@dataclass(frozen=True)
class ExternalAgentEvent:
    """Single structured, credential-redacted event emitted by an external coding agent."""

    seq: int
    timestamp_utc: str
    event_type: str
    summary: str
    raw_redacted: Dict[str, Any]
    session_id: Optional[str] = None
    usage_limit_hit: bool = False
    reset_hint: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "seq": self.seq,
            "timestamp_utc": self.timestamp_utc,
            "event_type": self.event_type,
            "summary": self.summary,
            "raw_redacted": self.raw_redacted,
            "session_id": self.session_id,
            "usage_limit_hit": self.usage_limit_hit,
            "reset_hint": self.reset_hint,
        }


@dataclass(frozen=True)
class ExternalAgentHandoffPackage:
    """Sanitized, integrity-checked cross-provider task continuation package (Phase 3B).

    Explicitly distinct from same-provider native session resumption (`resume_session_id`):
    `source_session_id` is read-only audit/provenance metadata and is NEVER passed as
    `--resume` or `exec resume` to a different vendor's CLI.
    """

    handoff_id: str
    project_id: str
    task_id: str
    task_revision: int
    scope_hash: str
    source_agent_kind: str
    target_agent_kind: Optional[str]
    reason: str
    reason_detail: str
    source_run_id: Optional[str]
    source_session_id: Optional[str]
    source_checkpoint_id: Optional[str]
    git_head_baseline: Optional[str]
    baseline_file_hashes: Dict[str, str]
    partial_files: Dict[str, str]
    partial_file_hashes: Dict[str, str]
    partial_diff_summary: str
    source_final_message: str
    recent_events: Tuple[str, ...]
    verification_summary: Optional[Dict[str, Any]]
    sol_review_feedback: Optional[str]
    human_decision_summary: Optional[str]
    package_sha256: str
    continuation_mode: str = "CROSS_PROVIDER_STRUCTURED_HANDOFF"


@dataclass(frozen=True)
class ExternalAgentTaskSpec:
    """Structured task assignment passed to an external coding agent adapter.

    Contains ONLY declarative task data (never shell commands or permission overrides).
    """

    project_id: str
    task_id: str
    task_revision: int
    scope_hash: str
    title: str
    description: str
    scope_paths: Tuple[str, ...]
    forbidden_paths: Tuple[str, ...]
    acceptance_criteria: Tuple[str, ...] = ()
    project_brief: str = ""
    project_constraints: Tuple[str, ...] = ()
    human_decision_summary: Optional[str] = None
    previous_feedback: Optional[str] = None
    resume_session_id: Optional[str] = None
    model_override: Optional[str] = None
    timeout_seconds: float = 300.0
    max_output_bytes: int = 2_000_000
    extra_metadata: Dict[str, Any] = field(default_factory=dict)
    handoff_package: Optional[ExternalAgentHandoffPackage] = None
    interface_specifications: Tuple[str, ...] = ()
    output_schemas: Tuple[str, ...] = ()
    read_only_contract_excerpts: Dict[str, str] = field(default_factory=dict)
    scoped_test_commands: Tuple[str, ...] = ()


@dataclass
class ExternalAgentRunResult:
    """Complete governance-audited outcome of one external coding-agent run."""

    run_id: str
    project_id: str
    task_id: str
    agent_kind: str
    status: ExternalAgentStatus
    exit_code: Optional[int]
    session_id: Optional[str]
    checkpoint_id: Optional[str]
    started_at_utc: str
    finished_at_utc: str
    duration_seconds: float
    events_count: int
    final_message: str
    usage_limit_detected: bool
    usage_limit_reset_hint: Optional[str]
    proposed_files: Dict[str, str]
    unauthorized_modified_paths: List[str]
    git_state_preserved: bool
    git_head_before: Optional[str]
    git_head_after: Optional[str]
    error_message: Optional[str] = None
    redacted_stderr: str = ""
    grant_id: Optional[str] = None
    command_argv_redacted: List[str] = field(default_factory=list)
    partial_files: Dict[str, str] = field(default_factory=dict)
    baseline_file_hashes: Dict[str, str] = field(default_factory=dict)
    recent_events_summary: List[str] = field(default_factory=list)
    usage_limit_reset_at_epoch: Optional[float] = None
    handoff_id: Optional[str] = None
    continuation_mode: str = "FRESH"
    requested_model_id: Optional[str] = None
    provenance: Dict[str, Any] = field(default_factory=dict)

    def to_artifact_payload_json(self) -> str:
        """Serializes verified scoped modifications in the exact `### FILE:` block format expected by IsolatedProjectVerifier."""
        header = (
            f"# External Coding Agent Proposal\n"
            f"# agent_kind={self.agent_kind} run_id={self.run_id} session_id={self.session_id or 'none'} "
            f"continuation_mode={self.continuation_mode} handoff_id={self.handoff_id or 'none'}\n"
            f"# summary: {self.final_message or f'External {self.agent_kind} execution for {self.task_id}'}\n"
        )
        blocks: List[str] = [header]
        for rel, content in sorted(self.proposed_files.items()):
            lang = "python" if rel.endswith(".py") else ("json" if rel.endswith(".json") else "")
            body = content[:-1] if content.endswith("\n") else content
            blocks.append(f"### FILE: {rel}\n```{lang}\n{body}\n```\n")
        return "\n".join(blocks)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "run_id": self.run_id,
            "project_id": self.project_id,
            "task_id": self.task_id,
            "agent_kind": self.agent_kind,
            "status": self.status.value,
            "exit_code": self.exit_code,
            "session_id": self.session_id,
            "checkpoint_id": self.checkpoint_id,
            "started_at_utc": self.started_at_utc,
            "finished_at_utc": self.finished_at_utc,
            "duration_seconds": round(self.duration_seconds, 3),
            "events_count": self.events_count,
            "final_message": self.final_message,
            "usage_limit_detected": self.usage_limit_detected,
            "usage_limit_reset_hint": self.usage_limit_reset_hint,
            "usage_limit_reset_at_epoch": self.usage_limit_reset_at_epoch,
            "proposed_file_paths": sorted(self.proposed_files.keys()),
            "partial_file_paths": sorted(self.partial_files.keys()),
            "unauthorized_modified_paths": list(self.unauthorized_modified_paths),
            "git_state_preserved": self.git_state_preserved,
            "git_head_before": self.git_head_before,
            "git_head_after": self.git_head_after,
            "error_message": self.error_message,
            "grant_id": self.grant_id,
            "handoff_id": self.handoff_id,
            "continuation_mode": self.continuation_mode,
            "command_argv_redacted": list(self.command_argv_redacted),
            "requested_model_id": self.requested_model_id,
            "provenance": dict(self.provenance),
        }


class ExternalCodingAgentAdapter(Protocol):
    """Minimal provider-independent contract implemented by Codex and Claude Code adapters."""

    agent_kind: str

    def binary_path(self) -> Optional[str]:
        ...

    def probe_installation(self) -> Dict[str, Any]:
        ...

    def build_command(
        self,
        *,
        spec: ExternalAgentTaskSpec,
        staging_dir: Path,
        last_message_file: Path,
    ) -> Tuple[List[str], str]:
        ...

    def parse_event_line(self, line: str, seq: int) -> ExternalAgentEvent:
        ...

    def detect_usage_limit(
        self,
        events: Sequence[ExternalAgentEvent],
        stderr_text: str,
        exit_code: Optional[int],
    ) -> Tuple[bool, Optional[str]]:
        ...

    def extract_session_id(self, events: Sequence[ExternalAgentEvent]) -> Optional[str]:
        ...

    def extract_final_message(
        self,
        events: Sequence[ExternalAgentEvent],
        last_message_file: Path,
    ) -> str:
        ...


# ---------------------------------------------------------------------------
# Shared Security, Git, Workspace Isolation & Usage-Limit Helpers
# ---------------------------------------------------------------------------


def detect_usage_limit_in_text(text: str) -> Tuple[bool, Optional[str]]:
    """Detects subscription/API usage-limit text without attempting any bypass."""
    if not text:
        return False, None
    for pat in _USAGE_LIMIT_PATTERNS:
        if pat.search(text):
            m = _RESET_HINT_RE.search(text)
            return True, (m.group(0).strip() if m else None)
    return False, None


def detect_operational_unavailability_in_text(text: str) -> Tuple[bool, Optional[str]]:
    """Detects genuine provider/service/network/auth operational unavailability (distinct from code errors)."""
    if not text:
        return False, None
    for pat in _OPERATIONAL_UNAVAILABILITY_PATTERNS:
        m = pat.search(text)
        if m:
            snippet = redact_incident_text(text.strip())[:300]
            return True, f"operational_unavailable ({m.group(0)}): {snippet}"
    return False, None


def extract_reset_epoch_from_events(events: Sequence[ExternalAgentEvent]) -> Optional[float]:
    """Extracts a documented numeric reset UTC epoch if emitted in structured quota telemetry (e.g., Claude resetsAt)."""
    for ev in reversed(events):
        raw = ev.raw_redacted
        if not isinstance(raw, dict):
            continue
        rli = raw.get("rate_limit_info")
        if isinstance(rli, dict):
            ra = rli.get("resetsAt")
            if isinstance(ra, (int, float)) and ra > 1_000_000_000:
                return float(ra)
        err = raw.get("error")
        if isinstance(err, dict):
            for key in ("resets_at", "reset_at", "resetsAt"):
                val = err.get(key)
                if isinstance(val, (int, float)) and val > 1_000_000_000:
                    return float(val)
    return None


def build_partial_diff_summary(
    workspace_dir: Path,
    partial_files: Dict[str, str],
    *,
    max_chars: int = 4000,
) -> str:
    """Creates a compact, credential-redacted unified diff between live workspace baseline and preserved partial files."""
    if not partial_files:
        return ""
    chunks: List[str] = []
    for rel, new_text in sorted(partial_files.items()):
        orig_path = workspace_dir / rel
        old_lines = (
            orig_path.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
            if orig_path.exists() and orig_path.is_file()
            else []
        )
        new_lines = new_text.splitlines(keepends=True)
        diff = list(
            difflib.unified_diff(
                old_lines,
                new_lines,
                fromfile=f"a/{rel}",
                tofile=f"b/{rel}",
                n=2,
            )
        )
        if diff:
            chunks.append("".join(diff))
        else:
            chunks.append(f"--- a/{rel}\n+++ b/{rel}\n(identical to baseline)\n")
    joined = redact_incident_text("\n".join(chunks))
    if len(joined) > max_chars:
        joined = joined[:max_chars] + "\n... [diff truncated]"
    return joined


CROSS_PROVIDER_HANDOFF = "CROSS_PROVIDER_STRUCTURED_HANDOFF"
CROSS_ACCOUNT_HANDOFF = "CROSS_ACCOUNT_STRUCTURED_HANDOFF"


class CrossAccountSessionResumeForbidden(ValueError):
    """A native session was not (or not provably) started by the sign-in that would resume it. Nothing was launched."""


def handoff_package_from_store_row(row: Dict[str, Any]) -> ExternalAgentHandoffPackage:
    """Converts a verified SQLite handoff row into an immutable ExternalAgentHandoffPackage."""
    return ExternalAgentHandoffPackage(
        handoff_id=str(row["handoff_id"]),
        project_id=str(row["project_id"]),
        task_id=str(row["task_id"]),
        task_revision=int(row["task_revision"]),
        scope_hash=str(row["scope_hash"]),
        source_agent_kind=str(row["source_agent_kind"]),
        target_agent_kind=str(row["target_agent_kind"]) if row.get("target_agent_kind") else None,
        reason=str(row["reason"]),
        reason_detail=str(row.get("reason_detail") or ""),
        source_run_id=str(row["source_run_id"]) if row.get("source_run_id") else None,
        source_session_id=str(row["source_session_id"]) if row.get("source_session_id") else None,
        source_checkpoint_id=str(row["source_checkpoint_id"]) if row.get("source_checkpoint_id") else None,
        git_head_baseline=str(row["git_head_baseline"]) if row.get("git_head_baseline") else None,
        baseline_file_hashes=dict(row.get("baseline_file_hashes") or {}),
        partial_files=dict(row.get("partial_files") or {}),
        partial_file_hashes=dict(row.get("partial_file_hashes") or {}),
        partial_diff_summary=str(row.get("partial_diff_summary") or ""),
        source_final_message=str(row.get("source_final_message") or ""),
        recent_events=tuple(str(x) for x in (row.get("recent_events") or ())),
        verification_summary=dict(row["verification_summary"]) if isinstance(row.get("verification_summary"), dict) else None,
        sol_review_feedback=str(row["sol_review_feedback"]) if row.get("sol_review_feedback") else None,
        human_decision_summary=str(row["human_decision_summary"]) if row.get("human_decision_summary") else None,
        package_sha256=str(row["package_sha256"]),
        continuation_mode=str(row.get("continuation_mode") or "CROSS_PROVIDER_STRUCTURED_HANDOFF"),
    )


def build_sanitized_handoff_package(
    *,
    store: ProjectStateStore,
    workspace_dir: Path,
    contract: ProjectVerificationContract,
    task: Dict[str, Any],
    source_agent_kind: str,
    target_agent_kind: Optional[str],
    reason: str,
    reason_detail: str,
    source_run_id: Optional[str],
    source_session_id: Optional[str],
    source_checkpoint_id: Optional[str],
    git_head_baseline: Optional[str],
    baseline_file_hashes: Dict[str, str],
    partial_files: Dict[str, str],
    source_final_message: str = "",
    recent_events: Sequence[str] = (),
    verification_summary: Optional[Dict[str, Any]] = None,
    sol_review_feedback: Optional[str] = None,
    human_decision_summary: Optional[str] = None,
    continuation_mode: str = CROSS_PROVIDER_HANDOFF,
) -> ExternalAgentHandoffPackage:
    """Sanitizes, scope-validates, persists, and integrity-hashes a cross-provider (or cross-account) handoff package."""
    allowed_scope = {p.replace("\\", "/").lstrip("./") for p in task["scope_paths"]}
    clean_partial: Dict[str, str] = {}
    for rel, content in sorted((partial_files or {}).items()):
        norm = str(rel).replace("\\", "/").lstrip("./")
        ok_contract, c_reason = contract.path_is_permitted(norm)
        if not ok_contract or norm not in allowed_scope or norm == ".git" or norm.startswith(".git/"):
            raise PermissionError(
                f"HANDOFF_SCOPE_VIOLATION: partial file {rel!r} outside allowed task scope ({c_reason})."
            )
        clean_partial[norm] = str(content)

    clean_reason_detail = redact_incident_text(str(reason_detail or ""))[:1000]
    clean_final_msg = redact_incident_text(str(source_final_message or ""))[:4000]
    clean_events = [redact_incident_text(str(ev))[:300] for ev in list(recent_events)[-10:]]
    clean_ver = redact_event_object(verification_summary) if verification_summary is not None else None
    clean_review = redact_incident_text(str(sol_review_feedback))[:2000] if sol_review_feedback else None
    clean_human = redact_incident_text(str(human_decision_summary))[:1000] if human_decision_summary else None
    diff_summary = build_partial_diff_summary(workspace_dir, clean_partial)

    saved_row = store.create_external_agent_handoff(
        project_id=str(task["project_id"]),
        task_id=str(task["task_id"]),
        task_revision=int(task["task_revision"]),
        scope_hash=str(task["scope_hash"]),
        source_agent_kind=str(source_agent_kind),
        target_agent_kind=str(target_agent_kind) if target_agent_kind else None,
        reason=str(reason),
        reason_detail=clean_reason_detail,
        source_run_id=source_run_id,
        source_session_id=source_session_id,
        source_checkpoint_id=source_checkpoint_id,
        git_head_baseline=git_head_baseline,
        baseline_file_hashes=dict(baseline_file_hashes or {}),
        partial_files=clean_partial,
        partial_diff_summary=diff_summary,
        source_final_message=clean_final_msg,
        recent_events=clean_events,
        verification_summary=clean_ver,
        sol_review_feedback=clean_review,
        human_decision_summary=clean_human,
        continuation_mode=continuation_mode,
    )
    return handoff_package_from_store_row(saved_row)


def redact_event_object(obj: Any) -> Any:
    """Recursively redacts sensitive tokens/secrets from parsed JSON event payloads."""
    if isinstance(obj, str):
        return redact_incident_text(obj)
    if isinstance(obj, list):
        return [redact_event_object(x) for x in obj]
    if isinstance(obj, dict):
        out: Dict[str, Any] = {}
        for k, v in obj.items():
            kl = str(k).lower()
            if any(tok in kl for tok in ("api_key", "apikey", "secret", "password", "authorization", "access_token", "refresh_token")):
                out[str(k)] = "<REDACTED_CREDENTIAL>"
            else:
                out[str(k)] = redact_event_object(v)
        return out
    return obj


def _extract_python_public_interfaces(rel_path: str, source_text: str) -> Tuple[List[str], List[str], bool]:
    """Extracts exact public Python function/class signatures, symbol names, and whether body looks stubbed."""
    interfaces: List[str] = []
    symbols: List[str] = []
    has_stub = False
    try:
        tree = ast.parse(source_text)
    except SyntaxError:
        return interfaces, symbols, False

    def _is_stub_body(body: Sequence[ast.stmt]) -> bool:
        stmts = [
            s for s in body
            if not (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant) and isinstance(s.value.value, str))
        ]
        if not stmts:
            return True
        if len(stmts) == 1:
            s = stmts[0]
            if isinstance(s, ast.Pass):
                return True
            if isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant) and s.value.value is Ellipsis:
                return True
            if isinstance(s, ast.Raise) and "NotImplementedError" in ast.unparse(s):
                return True
            if isinstance(s, ast.Return) and isinstance(s.value, ast.Constant) and s.value.value in ("", 0, None, False):
                return True
        return False

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and not node.name.startswith("_"):
            symbols.append(node.name)
            args_str = ast.unparse(node.args)
            ret_str = f" -> {ast.unparse(node.returns)}" if node.returns is not None else ""
            prefix = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
            doc = ast.get_docstring(node) or ""
            first_doc = doc.splitlines()[0].strip() if doc else ""
            sig = f"{rel_path}: {prefix} {node.name}({args_str}){ret_str}"
            if first_doc:
                sig += f"  # {first_doc[:140]}"
            interfaces.append(sig)
            if _is_stub_body(node.body):
                has_stub = True
        elif isinstance(node, ast.ClassDef) and not node.name.startswith("_"):
            symbols.append(node.name)
            bases = ", ".join(ast.unparse(b) for b in node.bases)
            cls_sig = f"{rel_path}: class {node.name}({bases})" if bases else f"{rel_path}: class {node.name}"
            interfaces.append(cls_sig)
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and (
                    not item.name.startswith("_") or item.name == "__init__"
                ):
                    m_args = ast.unparse(item.args)
                    m_ret = f" -> {ast.unparse(item.returns)}" if item.returns is not None else ""
                    interfaces.append(f"  {node.name}.{item.name}({m_args}){m_ret}")
                    if _is_stub_body(item.body):
                        has_stub = True
    return interfaces, symbols, has_stub


def extract_trusted_task_specifications(
    *,
    workspace_dir: Path,
    scope_paths: Sequence[str],
    contract: ProjectVerificationContract,
    sol_task_ctx: Dict[str, Any],
    task: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministically extracts public interfaces, output schemas, and read-only contract test excerpts
    strictly from trusted project files (scoped sources, dependencies, PROJECT_BRIEF, read-only tests).
    """
    interfaces: List[str] = []
    scoped_symbols: set[str] = set()
    scoped_modules: set[str] = set()
    has_stub_target = False

    scoped_files = dict(sol_task_ctx.get("scoped_source_files") or {})
    for rel in scope_paths:
        norm = str(rel).replace("\\", "/").lstrip("./")
        mod_dotted = norm[:-3].replace("/", ".") if norm.endswith(".py") else norm.replace("/", ".")
        scoped_modules.add(mod_dotted)
        scoped_modules.add(Path(norm).stem)
        src = scoped_files.get(rel)
        if src is None:
            fp = workspace_dir / norm
            src = fp.read_text(encoding="utf-8") if (fp.exists() and fp.is_file()) else ""
        if norm.endswith(".py") and src:
            ifaces, syms, stubbed = _extract_python_public_interfaces(norm, src)
            interfaces.extend(ifaces)
            scoped_symbols.update(syms)
            has_stub_target = has_stub_target or stubbed

    dep_files = dict(sol_task_ctx.get("dependency_source_files") or {})
    for rel, src in sorted(dep_files.items()):
        if rel.endswith(".py") and src:
            ifaces, _syms, _stub = _extract_python_public_interfaces(rel, src)
            interfaces.extend(ifaces[:8])

    # Extract read-only test excerpts ONLY from trusted scoped test files (NEVER glob all of tests/)
    if "read_only_test_files" in sol_task_ctx:
        read_only_tests = dict(sol_task_ctx.get("read_only_test_files") or {})
    else:
        read_only_tests = {}
        scoped_cmd_list = sol_task_ctx.get("scoped_test_commands") or contract.resolve_test_commands_for_scope(scope_paths)
        resolved_tmap, _missing_trefs = resolve_scoped_test_files_from_commands(
            workspace_dir, contract, scoped_cmd_list
        )
        for trel, tpath in resolved_tmap.items():
            read_only_tests[trel] = tpath.read_text(encoding="utf-8")[:16000]

    read_only_excerpts: Dict[str, str] = {}
    output_schemas: List[str] = []
    prereq_names = {str(p).strip() for p in (task.get("prerequisites") or []) if str(p).strip()}
    match_tokens = {tok for tok in (scoped_symbols | scoped_modules | prereq_names) if len(tok) >= 3}

    for trel, tsrc in sorted(read_only_tests.items()):
        try:
            ttree = ast.parse(tsrc)
        except SyntaxError:
            continue
        lines_src = tsrc.splitlines()
        matched_blocks: List[str] = []
        for node in ttree.body:
            if isinstance(node, (ast.ClassDef, ast.FunctionDef)):
                seg = "\n".join(lines_src[node.lineno - 1 : (node.end_lineno or node.lineno)])
                if any(tok in seg for tok in match_tokens):
                    matched_blocks.append(seg)
                    # Extract concrete schema/header/dict-key hints from assertions in matched tests
                    for sub in ast.walk(node):
                        if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                            sval = sub.value.strip()
                            if sval and len(sval) <= 600:
                                first_line = sval.splitlines()[0].strip() if "\n" in sval else sval
                                if "," in first_line and len(first_line) <= 120 and all(
                                    ch.isalnum() or ch in "_,.-: " for ch in first_line
                                ):
                                    entry = f"{trel} ({node.name}): expected delimited header/row literal {first_line!r}"
                                    if entry not in output_schemas:
                                        output_schemas.append(entry)
                        elif isinstance(sub, ast.Dict) and sub.keys:
                            str_keys = [
                                k.value for k in sub.keys
                                if isinstance(k, ast.Constant) and isinstance(k.value, str)
                            ]
                            if str_keys and len(str_keys) == len(sub.keys):
                                entry = f"{trel} ({node.name}): dict schema keys {str_keys}"
                                if entry not in output_schemas:
                                    output_schemas.append(entry)
        if matched_blocks:
            read_only_excerpts[trel] = "\n\n".join(matched_blocks)[:4000]

    scoped_cmds = [
        " ".join(str(x) for x in cmd)
        for cmd in (sol_task_ctx.get("scoped_test_commands") or contract.resolve_test_commands_for_scope(scope_paths))
    ]
    return {
        "interface_specifications": interfaces,
        "output_schemas": output_schemas[:20],
        "read_only_contract_excerpts": read_only_excerpts,
        "scoped_test_commands": scoped_cmds,
        "has_stub_target": has_stub_target,
        "scoped_symbols": sorted(scoped_symbols),
    }


_AMBIGUOUS_PLACEHOLDER_RE = re.compile(
    r"(?i)(?:\bTBD\b|\bUNSPECIFIED\b|\bTODO\s*:\s*specify\b|\?\?\?|<define\s+schema>|<tbd>)"
)
_EXPLICIT_CONTRADICTION_RE = re.compile(
    r"(?i)(?:\bCONTRADICTION\s*:|\bCONTRADICTORY\s+REQUIREMENTS?\b|\bCONFLICTING\s+REQUIREMENTS?\b|\bREQUIREMENT\s+CONFLICT\b)"
)
_STRUCTURED_FORMAT_NEED_RE = re.compile(
    r"(?i)\b(?:csv|json\s+schema|json\s+payload|exact\s+columns?|column\s+headers?|table\s+format|api\s+schema)\b"
)
_INLINE_SCHEMA_HINT_RE = re.compile(
    r"(?:`[^`]*,[^`]*`|\{[^}]*:[^}]*\}|\bheader\s*[:=]\s*\S+|\bcolumns?\s*[:=]\s*\S+|\bfields?\s*[:=]\s*\S+)",
    re.IGNORECASE,
)


def validate_task_specification_completeness(
    *,
    task: Dict[str, Any],
    contract: ProjectVerificationContract,
    sol_task_ctx: Dict[str, Any],
    extracted_specs: Dict[str, Any],
) -> Tuple[bool, List[str], List[str]]:
    """Deterministically detects genuinely missing or contradictory task requirements BEFORE launching an agent.

    Returns `(is_complete, missing_specifications, contradictions)`.
    Prevents external agents from guessing when required schemas/policies are missing or contradictory.
    """
    missing: List[str] = []
    contradictions: List[str] = []

    desc = str(task.get("description") or "")
    title = str(task.get("title") or "")
    brief = str(sol_task_ctx.get("project_brief") or "")
    ac_text = "\n".join(str(x) for x in (contract.acceptance_criteria or ()))
    constraints_text = "\n".join(str(x) for x in (sol_task_ctx.get("project_constraints") or ()))
    combined_spec = f"{title}\n{desc}\n{ac_text}\n{constraints_text}"

    # 1. Contradiction check: task scope_paths vs forbidden_paths
    for sp in task.get("scope_paths") or []:
        ok, reason = contract.path_is_permitted(sp)
        if not ok:
            contradictions.append(
                f"Task scope_path {sp!r} contradicts verification contract forbidden/allowed paths ({reason})."
            )

    # 2. Contradiction check: explicit conflicting directives (e.g. must allow vs must deny same role/action, or CONFLICT marker)
    if _EXPLICIT_CONTRADICTION_RE.search(f"{desc}\n{constraints_text}"):
        contradictions.append("Task specification or constraints contain an explicit unresolved requirement contradiction.")
    low_comb = combined_spec.lower()
    if ("must allow" in low_comb and "must deny" in low_comb) or ("must return true" in low_comb and "must return false" in low_comb):
        # Only flag if not already resolved by an owner-approved human decision!
        hdec = sol_task_ctx.get("human_decision")
        if not (isinstance(hdec, dict) and hdec.get("status") == "APPROVED"):
            contradictions.append(
                "Contradictory behavioral directives detected ('must allow'/'must deny' or 'True'/'False') without an approved human resolution."
            )

    # 3. Missing specification check: explicit TBD/UNSPECIFIED placeholders in task description
    if _AMBIGUOUS_PLACEHOLDER_RE.search(desc):
        missing.append(
            f"Task description for {task.get('task_id')!r} contains unresolved specification placeholder (TBD/UNSPECIFIED)."
        )

    # 4. Missing schema check: stubbed target requiring structured output (CSV/JSON/schema/columns) with ZERO
    #    trusted test excerpts, ZERO output schemas, ZERO brief schema evidence, and ZERO inline schema in description/criteria.
    needs_structured_schema = bool(_STRUCTURED_FORMAT_NEED_RE.search(f"{title}\n{desc}"))
    has_trusted_schema_evidence = bool(
        extracted_specs.get("read_only_contract_excerpts")
        or extracted_specs.get("output_schemas")
        or _INLINE_SCHEMA_HINT_RE.search(f"{desc}\n{ac_text}\n{brief}")
    )
    if needs_structured_schema and extracted_specs.get("has_stub_target") and not has_trusted_schema_evidence:
        missing.append(
            f"Task {task.get('task_id')!r} requests structured output ({title!r}) on a stubbed target, "
            "but neither the task description, acceptance criteria, PROJECT_BRIEF.md, nor read-only tests "
            "provide the exact required output schema/columns. Escalating instead of letting the agent guess."
        )

    return (len(missing) == 0 and len(contradictions) == 0), missing, contradictions


def format_governed_agent_prompt(spec: ExternalAgentTaskSpec) -> str:
    """Builds a strict declarative engineering prompt passed ONLY via stdin (never argv/shell)."""
    lines: List[str] = [
        f"You are executing an authorized, scoped engineering task inside a staging workspace.",
        f"Project ID: {spec.project_id}",
        f"Task ID: {spec.task_id} (revision {spec.task_revision})",
        f"Title: {spec.title}",
        "",
        "Task Specification:",
        spec.description.strip(),
        "",
        "STRICT EXECUTION BOUNDARIES (ENFORCED BY DETERMINISTIC RUNTIME):",
        f"- Allowed writable paths ONLY: {list(spec.scope_paths)}",
        f"- Strictly READ-ONLY / FORBIDDEN paths: {list(spec.forbidden_paths)} plus .git/, verification_contract.json, PROJECT_BRIEF.md",
        "- Do NOT run git commit, git push, git reset, or deploy commands.",
        "- Do NOT modify tests, verification contracts, or files outside the allowed writable paths.",
        "- Do NOT access external credentials, operator keys, or attempt to switch accounts.",
        "- Do NOT guess missing or contradictory schemas/interfaces; rely strictly on the trusted project evidence below.",
    ]
    if spec.interface_specifications:
        lines.append("")
        lines.append("Public Interface Specifications (from Trusted Project Files):")
        for iface in spec.interface_specifications:
            lines.append(f"- {iface}")
    if spec.output_schemas:
        lines.append("")
        lines.append("Exact Output Schemas & Expected Formats (from Trusted Project Evidence):")
        for sch in spec.output_schemas:
            lines.append(f"- {sch}")
    if spec.acceptance_criteria:
        lines.append("")
        lines.append("Acceptance Criteria:")
        for ac in spec.acceptance_criteria:
            lines.append(f"- {ac}")
    if spec.scoped_test_commands:
        lines.append("")
        lines.append("Deterministic Verification Commands (Executed by Runtime After Your Edit):")
        for cmd in spec.scoped_test_commands:
            lines.append(f"- {cmd}")
    if spec.read_only_contract_excerpts:
        lines.append("")
        lines.append("Read-Only Acceptance Contract Excerpts (Trusted Specification — DO NOT edit tests/):")
        for trel, excerpt in sorted(spec.read_only_contract_excerpts.items()):
            lines.append(f"--- READ-ONLY {trel} ---")
            lines.append(excerpt.strip()[:3500])
    if spec.project_constraints:
        lines.append("")
        lines.append("Project Constraints:")
        for c in spec.project_constraints:
            lines.append(f"- {c}")
    if spec.human_decision_summary:
        lines.append("")
        lines.append("Owner-Approved Policy Decision:")
        lines.append(spec.human_decision_summary.strip())
    if spec.previous_feedback:
        lines.append("")
        lines.append("Previous Deterministic Verification / Sol Review Feedback (fix all blockers):")
        lines.append(spec.previous_feedback.strip())
    if spec.handoff_package is not None:
        hp = spec.handoff_package
        lines.append("")
        kind_of = "CROSS-ACCOUNT" if hp.continuation_mode == CROSS_ACCOUNT_HANDOFF else "CROSS-PROVIDER"
        lines.append(f"{kind_of} TASK HANDOFF CONTEXT (SANITIZED STRUCTURED CONTINUATION — NOT NATIVE SESSION RESUMPTION):")
        lines.append(f"- Handoff ID: {hp.handoff_id} (continuation_mode={hp.continuation_mode})")
        lines.append(f"- Previous Agent: {hp.source_agent_kind} | Handoff Reason: {hp.reason}")
        if hp.reason_detail:
            lines.append(f"- Handoff Detail: {hp.reason_detail}")
        lines.append(
            f"- Source Provenance (read-only metadata): run_id={hp.source_run_id or 'none'}, "
            f"checkpoint_id={hp.source_checkpoint_id or 'none'}, source_session_id={hp.source_session_id or 'none'}"
        )
        if hp.partial_files:
            lines.append(
                f"- Preserved partial modifications ALREADY overlaid into /workspace: {sorted(hp.partial_files.keys())}"
            )
            if hp.partial_diff_summary:
                lines.append("- Sanitized Partial Diff vs Clean Baseline:")
                lines.append(hp.partial_diff_summary.strip()[:3000])
        else:
            lines.append("- Preserved partial modifications: none (workspace is at clean baseline).")
        if hp.source_final_message:
            lines.append(f"- Previous Agent Last Note: {hp.source_final_message.strip()[:1200]}")
        if hp.recent_events:
            lines.append("- Recent Redacted Source Events:")
            for ev_txt in hp.recent_events[-5:]:
                lines.append(f"  * {ev_txt}")
        if hp.verification_summary:
            lines.append(f"- Latest Deterministic Verification Summary: {json.dumps(hp.verification_summary, sort_keys=True)}")
        if hp.sol_review_feedback:
            lines.append(f"- Latest Sol Review Feedback: {hp.sol_review_feedback.strip()[:1200]}")
        lines.append(
            "- Continuation Instructions: Inspect the preserved partial files already present in /workspace, "
            "verify and complete the task strictly within the allowed writable paths, and do NOT revert valid progress."
        )
    if spec.project_brief:
        lines.append("")
        lines.append("Project Brief Excerpt:")
        lines.append(spec.project_brief.strip()[:6000])
    lines.append("")
    lines.append("Edit only the allowed writable files in place and conclude with a concise summary of your changes.")
    return "\n".join(lines) + "\n"


def validate_task_spec_safety(
    spec: ExternalAgentTaskSpec,
    contract: ProjectVerificationContract,
) -> None:
    """Rejects unsafe task specs, path traversal, or model-injected privilege flags fail-closed."""
    if not spec.scope_paths:
        raise ValueError(f"EXTERNAL_AGENT_EMPTY_SCOPE: task {spec.task_id!r} must declare explicit scope_paths.")
    for key, val in (spec.extra_metadata or {}).items():
        kl = str(key).strip().lower()
        if kl in FORBIDDEN_TASK_SPEC_FLAGS and val:
            raise PermissionError(
                f"PRIVILEGE_ESCALATION_BLOCKED: forbidden field {key!r} cannot be set on external agent task spec."
            )
    if spec.model_override is not None:
        mo = str(spec.model_override).strip()
        if not re.fullmatch(r"[A-Za-z0-9._:/-]{1,128}", mo):
            raise ValueError(f"INVALID_MODEL_OVERRIDE: {spec.model_override!r}")
    if spec.resume_session_id is not None:
        rs = str(spec.resume_session_id).strip()
        if not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", rs):
            raise ValueError(f"INVALID_RESUME_SESSION_ID: {spec.resume_session_id!r}")
    for sp in spec.scope_paths:
        ok, reason = contract.path_is_permitted(sp)
        if not ok:
            raise PermissionError(f"TASK_SCOPE_VIOLATION: path {sp!r} denied by contract ({reason}).")
        norm = sp.replace("\\", "/").lstrip("./")
        if norm.startswith(".git/") or norm == ".git" or norm.startswith("..") or norm.startswith("/"):
            raise PermissionError(f"FORBIDDEN_SCOPE_PATH: {sp!r}")
    if spec.handoff_package is not None:
        hp = spec.handoff_package
        if int(hp.task_revision) != int(spec.task_revision) or str(hp.scope_hash) != str(spec.scope_hash):
            raise PermissionError(
                f"STALE_HANDOFF_REJECTED: handoff {hp.handoff_id!r} bound to rev={hp.task_revision} "
                f"scope={hp.scope_hash[:12]} does not match task rev={spec.task_revision} scope={spec.scope_hash[:12]}."
            )
        allowed_set = {p.replace("\\", "/").lstrip("./") for p in spec.scope_paths}
        for rel in hp.partial_files.keys():
            norm_rel = str(rel).replace("\\", "/").lstrip("./")
            ok_c, r_c = contract.path_is_permitted(norm_rel)
            if not ok_c or norm_rel not in allowed_set or norm_rel == ".git" or norm_rel.startswith(".git/"):
                raise PermissionError(
                    f"HANDOFF_SCOPE_VIOLATION: partial file {rel!r} denied by task scope/contract ({r_c})."
                )


def inspect_git_workspace_state(workspace_dir: Path) -> Dict[str, Any]:
    """Read-only inspection of git status and HEAD commit without modifying the repository."""
    ws = workspace_dir.resolve()
    git_dir = ws / ".git"
    if not git_dir.exists():
        return {
            "is_git_repo": False,
            "head_commit": None,
            "branch": None,
            "is_dirty": False,
            "dirty_entries": [],
        }
    head_r = subprocess.run(
        ["git", "-C", str(ws), "rev-parse", "--verify", "HEAD"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    head_commit = head_r.stdout.strip() if head_r.returncode == 0 else None
    br_r = subprocess.run(
        ["git", "-C", str(ws), "rev-parse", "--abbrev-ref", "HEAD"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    branch = br_r.stdout.strip() if br_r.returncode == 0 else None
    st_r = subprocess.run(
        ["git", "-C", str(ws), "status", "--porcelain"],
        capture_output=True,
        text=True,
        timeout=10,
    )
    dirty_entries = [ln for ln in (st_r.stdout or "").splitlines() if ln.strip()]
    return {
        "is_git_repo": True,
        "head_commit": head_commit,
        "branch": branch,
        "is_dirty": len(dirty_entries) > 0,
        "dirty_entries": dirty_entries,
    }


def external_agent_execution_origin(agent_kind: str, binary_path: Optional[str]) -> str:
    """INSTALLED_CLI when the run used the executor's own CLI found on PATH; otherwise SUBSTITUTE_EXECUTABLE
    (an offline test double or any other file). Never inferred from what the process printed."""
    cli = EXTERNAL_AGENT_CLI_NAMES.get(agent_kind)
    found = shutil.which(cli) if cli else None
    if not binary_path or not found:
        return "SUBSTITUTE_EXECUTABLE"
    try:
        return "INSTALLED_CLI" if Path(found).resolve() == Path(binary_path).resolve() else "SUBSTITUTE_EXECUTABLE"
    except OSError:
        return "SUBSTITUTE_EXECUTABLE"


def build_scrubbed_agent_env(
    *,
    agent_kind: str,
    operator_key_path: Optional[Path] = None,
    base_env: Optional[Dict[str, str]] = None,
    require_subscription_auth: bool = True,
) -> Dict[str, str]:
    """Constructs a scrubbed environment with zero FloodGate keys, operator secrets, API billing keys, or cross-vendor tokens."""
    src = dict(os.environ if base_env is None else base_env)
    scrub_keys = set(ALWAYS_SCRUBBED_ENV_VARS) | set(PROVIDER_ISOLATION_SCRUB_MAP.get(agent_kind, frozenset()))
    if require_subscription_auth:
        scrub_keys |= set(SUBSCRIPTION_ONLY_SCRUB_MAP.get(agent_kind, frozenset()))
    op_key_str = str(operator_key_path.expanduser().resolve()) if operator_key_path is not None else ""
    op_dir_str = str(operator_key_path.expanduser().resolve().parent) if operator_key_path is not None else ""

    cleaned: Dict[str, str] = {}
    for k, v in src.items():
        ku = k.upper()
        if k in scrub_keys or ku in scrub_keys:
            continue
        if any(bad in ku for bad in ("FLOODGATE", "OPERATOR_SECRET", "OPERATOR_KEY")):
            continue
        if op_key_str and (op_key_str in v or (op_dir_str and op_dir_str in v)):
            continue
        cleaned[k] = v

    # Disable interactive git prompts and colors deterministically
    cleaned["GIT_TERMINAL_PROMPT"] = "0"
    cleaned["NO_COLOR"] = "1"
    cleaned["PYTHONUNBUFFERED"] = "1"
    return cleaned


def _compute_readonly_binary_mounts(bin_path: Path) -> Tuple[List[Path], str]:
    """Computes the minimal read-only host directories needed to execute `bin_path` inside bwrap."""
    mounts: List[Path] = []
    bp = bin_path
    resolved = bin_path.resolve()

    def _add(p: Path) -> None:
        if p.exists() and p not in mounts:
            mounts.append(p)

    # e.g. ~/.nvm/versions/node/v24.18.0/bin/codex -> mount .../v24.18.0
    if bp.parent.name == "bin" and str(bp.parent.parent).startswith(str(Path.home())):
        if "node" in str(bp.parent.parent) or "nvm" in str(bp.parent.parent):
            _add(bp.parent.parent)
        else:
            _add(bp.parent)
            if resolved.parent != bp.parent:
                _add(resolved.parent)
    else:
        _add(bp.parent)
        if resolved.parent != bp.parent and not str(resolved.parent).startswith(("/usr", "/bin", "/lib")):
            _add(resolved.parent)

    path_dirs = [str(bp.parent), "/usr/bin", "/bin"]
    return mounts, ":".join(dict.fromkeys(path_dirs))


def build_bwrap_isolated_argv(
    *,
    inner_argv: Sequence[str],
    agent_kind: str,
    staging_dir: Path,
    output_dir: Path,
    isolated_agent_home: Path,
    binary_path: Path,
    extra_passthrough_env: Optional[Dict[str, str]] = None,
) -> List[str]:
    """Wraps an external coding-agent command inside Linux bubblewrap mount+PID namespace isolation.

    Guarantees at the OS VFS layer:
      - Host `/home` is replaced with an empty tmpfs (hiding operator.key, floodgate.key,
        unrelated projects, `.ssh`, `.claude`, host `~/.codex/config.toml`, hooks, plugins, MCPs).
      - Only the CLI binary runtime subtree is mounted read-only (`--ro-bind`).
      - Only `<staging_dir>` (`/workspace`), `<output_dir>` (`/agent_out`), and the minimal
        auth-only `<isolated_agent_home>` (`/agent_home/.codex` or `/agent_home/.claude`) are writable.
      - Host `/tmp` is masked with a fresh `--tmpfs /tmp`.
      - Environment is wiped with `--clearenv` and reconstructed from an explicit minimal allowlist.
    """
    if host_platform() != LINUX:  # refused before looking for any tool; other systems: build_isolated_agent_argv
        raise PlatformFeatureUnavailable(EXTERNAL_AGENTS, "bubblewrap exists on Linux only.")
    isolation_backend(EXTERNAL_AGENTS)
    bwrap_bin = shutil.which("bwrap")
    if not bwrap_bin:
        raise RuntimeError(
            "BWRAP_UNAVAILABLE: bubblewrap (`bwrap`) is required for OS-level external-agent process isolation."
        )

    cmd: List[str] = [
        bwrap_bin,
        "--die-with-parent",
        "--unshare-pid",
        "--ro-bind", "/usr", "/usr",
        "--ro-bind", "/bin", "/bin",
        "--ro-bind", "/lib", "/lib",
    ]
    if Path("/lib64").exists():
        cmd += ["--ro-bind", "/lib64", "/lib64"]

    cmd += ["--dir", "/etc"]
    for etc_entry in MINIMAL_BWRAP_ETC_ENTRIES:
        ep = Path("/etc") / etc_entry
        if ep.exists():
            cmd += ["--ro-bind", str(ep), str(ep)]

    # Mask entire host /home and /tmp before mounting ONLY minimal read-only binary runtime + isolated dirs
    cmd += ["--tmpfs", "/home", "--tmpfs", "/tmp"]

    ro_mounts, path_env = _compute_readonly_binary_mounts(binary_path)
    for m in ro_mounts:
        ms = str(m)
        if ms.startswith(("/usr", "/bin", "/lib")):
            continue
        # Ensure parent directory exists inside masked /home or /tmp
        parent_s = str(m.parent)
        if parent_s and parent_s != "/":
            cmd += ["--dir", parent_s]
        cmd += ["--ro-bind", ms, ms]

    sub = EXTERNAL_AGENT_SANDBOX_HOME_SUBDIRS[agent_kind]
    agent_home_subdir = "/agent_home/" + sub if sub else "/agent_home"
    cmd += [
        "--dir", "/agent_home",
        "--bind", str(isolated_agent_home), agent_home_subdir,
        "--bind", str(staging_dir), "/workspace",
        "--bind", str(output_dir), "/agent_out",
        "--proc", "/proc",
        "--dev", "/dev",
        "--chdir", "/workspace",
        "--clearenv",
        "--setenv", "HOME", "/agent_home",
        "--setenv", "PATH", path_env,
        "--setenv", "LANG", "C.UTF-8",
        "--setenv", "NO_COLOR", "1",
        "--setenv", "GIT_TERMINAL_PROMPT", "0",
        "--setenv", "PYTHONUNBUFFERED", "1",
    ]
    if agent_kind == "codex":
        cmd += ["--setenv", "CODEX_HOME", "/agent_home/.codex"]
    elif agent_kind == "claude_code":
        cmd += ["--setenv", "CLAUDE_CONFIG_DIR", "/agent_home/.claude"]
    # antigravity: HOME=/agent_home is Deciplain's private Antigravity profile. No session bus or keyring exists in the
    # sandbox, so the CLI uses the file-based sign-in it stored in that profile when the owner signed it in.
    # agy 1.5.32 falls back to that file only when connecting to the bus address FAILS; with the variable unset it tries a
    # default address and reports "not signed in". So name an address that does not exist: nothing is mounted there and
    # no bus socket is bound into the sandbox, so the desktop keyring stays unreachable.
    elif agent_kind == "antigravity":
        cmd += ["--setenv", "DBUS_SESSION_BUS_ADDRESS", "unix:path=/nonexistent"]

    # Optional non-secret test harness flags (NEVER credentials or secret paths!)
    for k, v in sorted((extra_passthrough_env or {}).items()):
        if k.startswith("MOCK_") or k == "RES_OPTIONS":  # how often to ask the DNS servers; no address, nothing secret
            cmd += ["--setenv", k, str(v)]

    cmd.extend(str(a) for a in inner_argv)
    return cmd


def agent_paths_are_virtual() -> bool:
    """bubblewrap shows the agent its folders at fixed paths (/workspace, /agent_out, /agent_home); the Windows and
    macOS sandboxes have no separate file-system view, so the agent there is given the host paths."""
    return host_platform() == LINUX


def build_isolated_agent_argv(
    *,
    inner_argv: Sequence[str],
    agent_kind: str,
    staging_dir: Path,
    output_dir: Path,
    isolated_agent_home: Path,
    binary_path: Path,
    extra_passthrough_env: Optional[Dict[str, str]] = None,
) -> List[str]:
    """The command that runs `inner_argv` in this system's coding-agent sandbox: bubblewrap on Linux
    (build_bwrap_isolated_argv), else Deciplain's agent launcher (backend/platform_support/agent_sandbox.py) with the
    same folders, given as host paths. Raises PlatformFeatureUnavailable where agents may not run, including when the
    sandbox's isolation check has not passed: nothing ever runs without isolation."""
    backend = isolation_backend(EXTERNAL_AGENTS)
    if backend == "bubblewrap":
        return build_bwrap_isolated_argv(inner_argv=inner_argv, agent_kind=agent_kind, staging_dir=staging_dir,
                                         output_dir=output_dir, isolated_agent_home=isolated_agent_home,
                                         binary_path=binary_path, extra_passthrough_env=extra_passthrough_env)
    from backend.platform_support import agent_sandbox

    platform = "windows" if backend == "appcontainer" else "macos"
    inner = [str(a) for a in inner_argv]
    readable: List[str] = []
    if inner and inner[0] == str(binary_path):
        prefix, readable = agent_sandbox.program_folders(Path(binary_path), platform)
        inner = prefix + inner[1:]
    private = Path(output_dir).parent / "agent_private"  # removed with the run's folder
    sub = EXTERNAL_AGENT_SANDBOX_HOME_SUBDIRS[agent_kind]
    extra: Dict[str, str] = {}
    if agent_kind == "codex":
        extra["CODEX_HOME"] = str(isolated_agent_home)
    elif agent_kind == "claude_code":
        extra["CLAUDE_CONFIG_DIR"] = str(isolated_agent_home)
    if not sub:  # antigravity: its private profile is the home
        extra["HOME"] = str(isolated_agent_home)
        if platform == "windows":
            extra["USERPROFILE"] = str(isolated_agent_home)
    for k, v in sorted((extra_passthrough_env or {}).items()):
        if k.startswith("MOCK_") or k == "RES_OPTIONS":  # as for bubblewrap: test flags and resolver timing only
            extra[k] = str(v)
    path_dirs = list(dict.fromkeys(str(Path(f)) for f in [str(Path(inner[0]).parent)] if inner and Path(inner[0]).is_absolute()))
    env = agent_sandbox.agent_env(platform=platform, private=str(private), path_dirs=path_dirs, extra=extra)
    return agent_sandbox.launcher_argv(argv=inner, cwd=str(staging_dir), env=env, readable=readable,
                                       writable=[str(staging_dir), str(output_dir), str(isolated_agent_home)],
                                       private=str(private))


# Coding agents whose own sign-in runs in the agent sandbox (macOS): Claude Code keeps a sign-in in the login Keychain when
# it can reach one, and the sandbox it runs in cannot (by design), so a sign-in made outside would never be seen by its
# runs. In the sandbox the Keychain is out of reach and Claude Code keeps the sign-in in its profile folder instead, the
# file its checks and runs read (`.credentials.json`; measured on macOS 15 with Claude Code 2.1.355: a file there is read
# as signed in). Codex is told to use its file (cli_auth_credentials_store) and needs no sandbox for that.
SANDBOXED_SIGN_IN_KINDS = {"macos": ("claude_code",)}


def build_isolated_sign_in_argv(*, inner_argv: Sequence[str], agent_kind: str, home: Path, binary_path: Path,
                                work_dir: Path) -> List[str]:
    """The CLI's own sign-in command in the coding-agent sandbox, for a terminal window: the same profile as an agent run
    (outbound internet; no loopback, so the CLI takes a pasted code; no keychain; no user folder but the profile folder
    `home`), plus the one pseudo-terminal the sign-in window made for it. Raises PlatformFeatureUnavailable where agents
    may not run or the sandbox's isolation check has not passed: the sign-in is then not started at all."""
    backend = isolation_backend(EXTERNAL_AGENTS)
    if backend != "seatbelt" or agent_kind not in SANDBOXED_SIGN_IN_KINDS["macos"]:
        raise ValueError(f"no sandboxed sign-in for {agent_kind} with {backend}")
    from backend.platform_support import agent_sandbox

    inner = [str(a) for a in inner_argv]
    if not inner or inner[0] != str(binary_path):
        raise ValueError("the sign-in must start the CLI itself")
    prefix, readable = agent_sandbox.program_folders(Path(binary_path), "macos")
    work = Path(work_dir)
    staging = work / "ws"
    staging.mkdir(parents=True, exist_ok=True, mode=0o700)
    private = work / "agent_private"
    term = os.environ.get("TERM", "")
    extra = {"CLAUDE_CONFIG_DIR": str(home), "TERM": term if re.fullmatch(r"[A-Za-z0-9._-]{1,64}", term) else "xterm-256color"}
    path_dirs = [str(Path(prefix[0]).parent)] if Path(prefix[0]).is_absolute() else []
    env = agent_sandbox.agent_env(platform="macos", private=str(private), path_dirs=path_dirs, extra=extra)
    return agent_sandbox.launcher_argv(argv=prefix + inner[1:], cwd=str(staging), env=env, readable=readable,
                                       writable=[str(staging), str(home)], private=str(private), terminal=True)


def _hash_workspace_tree(
    root: Path,
    *,
    exclude_paths: Optional[Sequence[str]] = None,
) -> Dict[str, str]:
    """Computes relative-path -> SHA-256 map using identical exclusion/symlink semantics as staging copy."""
    eff_excludes = DEFAULT_EXCLUDE_PATHS if exclude_paths is None else exclude_paths
    return hash_workspace_tree_filtered(root, exclude_paths=eff_excludes)


def _copy_workspace_to_staging(
    workspace_dir: Path,
    staging_dir: Path,
    *,
    exclude_paths: Optional[Sequence[str]] = None,
) -> None:
    """Copies workspace into a private 0700 staging directory applying exclude_paths and strict symlink safety."""
    eff_excludes = DEFAULT_EXCLUDE_PATHS if exclude_paths is None else exclude_paths
    copy_workspace_filtered(workspace_dir, staging_dir, exclude_paths=eff_excludes)
    try:
        os.chmod(str(staging_dir), 0o700)
    except OSError:
        pass


def collect_and_validate_staging_modifications(
    *,
    staging_dir: Path,
    baseline_hashes: Dict[str, str],
    git_head_before: Optional[str],
    task_scope_paths: Sequence[str],
    contract: ProjectVerificationContract,
) -> Tuple[Dict[str, str], List[str], Optional[str], bool]:
    """Compares staging tree against pre-run baseline and enforces strict scope & git invariants.

    Returns `(proposed_files, unauthorized_paths, git_head_after, git_commit_detected)`.
    """
    post_hashes = _hash_workspace_tree(staging_dir, exclude_paths=contract.exclude_paths)
    post_git = inspect_git_workspace_state(staging_dir)
    git_head_after = post_git["head_commit"]
    staging_has_git = (staging_dir / ".git").exists() or bool(post_git["is_git_repo"])
    if contract.is_path_excluded(".git", is_dir=True):
        if not staging_has_git:
            git_commit_detected = False
        else:
            git_commit_detected = (
                git_head_before is None
                or git_head_after != git_head_before
            )
    else:
        git_commit_detected = (git_head_before is not None and git_head_after != git_head_before)

    allowed_scope = {p.replace("\\", "/").lstrip("./") for p in task_scope_paths}
    all_keys = sorted(set(baseline_hashes.keys()) | set(post_hashes.keys()))

    proposed_files: Dict[str, str] = {}
    unauthorized_paths: List[str] = []

    for rel in all_keys:
        if baseline_hashes.get(rel) == post_hashes.get(rel):
            continue
        # Any modification inside .git/ is strictly unauthorized!
        if rel == ".git" or rel.startswith(".git/"):
            unauthorized_paths.append(rel)
            continue
        ok_contract, _reason = contract.path_is_permitted(rel)
        if not ok_contract or rel not in allowed_scope:
            unauthorized_paths.append(rel)
            continue
        dest = staging_dir / rel
        if not dest.exists():
            # Deleting a scoped file is treated as unauthorized unless explicitly supported
            unauthorized_paths.append(f"DELETED:{rel}")
            continue
        proposed_files[rel] = dest.read_text(encoding="utf-8")

    return proposed_files, sorted(set(unauthorized_paths)), git_head_after, git_commit_detected


# ---------------------------------------------------------------------------
# Provider-Independent External Agent Controller
# ---------------------------------------------------------------------------


class ExternalAgentController:
    """Manages lifecycle, governance, isolation, cancellation, and persistence for external coding agents."""

    def __init__(
        self,
        *,
        store: ProjectStateStore,
        adapters: Dict[str, ExternalCodingAgentAdapter],
        operator_boundary: Optional[TrustedLocalOperatorBoundary] = None,
        require_owner_authorization: bool = True,
        require_bwrap_isolation: bool = True,
        require_subscription_auth: bool = True,
        copy_host_auth: bool = True,
        staging_root: Optional[Path] = None,
        clock_fn: Callable[[], float] = time.time,
        on_process_started_hook: Optional[Callable[[str, int], None]] = None,
        antigravity_profile_home: Optional[Path] = None,
        account_store: Optional[Any] = None,
    ) -> None:
        self.store = store
        self.adapters = dict(adapters)
        self.operator_boundary = operator_boundary
        self.require_owner_authorization = bool(require_owner_authorization)
        self.require_bwrap_isolation = bool(require_bwrap_isolation)
        if not self.require_bwrap_isolation and not unisolated_test_runs_allowed():
            # Test harnesses run stand-in agents without bubblewrap on Linux only. Elsewhere nothing runs unisolated,
            # even where a sandbox for coding agents exists and passes its check: this mode would not use it.
            raise PlatformFeatureUnavailable(EXTERNAL_AGENTS, "Coding agents never run without a sandbox here; the "
                                             "unsandboxed mode exists for Linux test harnesses only.")
        self.require_subscription_auth = bool(require_subscription_auth)
        self.copy_host_auth = bool(copy_host_auth)
        self.staging_root = (
            Path(staging_root)
            if staging_root is not None
            else (self.store.db_path.parent / "external_agent_staging")
        )
        self.isolated_homes_root = self.store.db_path.parent / "isolated_agent_homes"
        # Deciplain's own Antigravity profile (signed in once by the owner). Without one, a private unsigned home is used,
        # which the sign-in check reports as not signed in.
        self.antigravity_profile_home = (Path(antigravity_profile_home).expanduser() if antigravity_profile_home is not None
                                         else self.isolated_homes_root / "antigravity_profile")
        # The owner's connected accounts (integration/executor_accounts.AccountStore). None keeps the earlier fixed homes.
        self.account_store = account_store
        self.clock_fn = clock_fn or time.time
        self.on_process_started_hook = on_process_started_hook

        self._lock = threading.Lock()
        self._active_procs: Dict[str, subprocess.Popen[str]] = {}
        self._cancel_reasons: Dict[str, str] = {}

    def resolve_account(self, agent_kind: str) -> Optional[Any]:
        """The owner's active account profile for this executor, read fresh for every run and check (None: no store)."""
        if self.account_store is None:
            return None
        return self.account_store.resolve_active(agent_kind)

    def account_generation_token(self, agent_kind: str) -> str:
        """Changes whenever the owner switches or disconnects this executor's account; cached routing facts key on it."""
        acc = self.resolve_account(agent_kind) if self.account_store is not None else None
        return acc.token if acc is not None else ""

    def account_activated_at(self, agent_kind: str) -> Optional[str]:
        acc = self.resolve_account(agent_kind) if self.account_store is not None else None
        return acc.activated_at if acc is not None else None

    account_change_wait_seconds = 60.0  # a disconnect runs the CLI's sign-out (at most 45 s) under the change lease

    def execution_lease(self) -> Any:
        """Keeps the owner's accounts unchanged while it is held (a context manager; nothing to hold without a store)."""
        if self.account_store is None:
            return contextlib.nullcontext()
        from integration.executor_accounts import AccountChangeInProgress

        try:
            return self.account_store.execution_lease(wait_seconds=self.account_change_wait_seconds)
        except AccountChangeInProgress as exc:
            raise LiveAuthorizationError(str(exc)) from exc

    def _account_owner(self, account: Optional[Any], sign_in: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        """Which sign-in a session belongs to: the profile plus a keyed hash of the identity behind it (no email, no token)."""
        if self.account_store is None or account is None:
            return None
        return {"profile_id": account.profile_id, "identity_fp": (sign_in or {}).get("identity_fp"),
                "credential_marker": self.account_store.credential_marker(account)}

    def session_resume_refusal(
        self, *, project_id: str, agent_kind: str, session_id: str, account: Optional[Any] = None,
        sign_in: Optional[Dict[str, Any]] = None, sign_in_checked: bool = False,
    ) -> Optional[str]:
        """Why this native session must not be resumed with the account in use now; None when it belongs to that account.

        The owner of a session is what the checkpoint of its last run recorded. Anything missing or different refuses.
        `sign_in` is the result of this run's sign-in check; without it only what can be read without a check is compared."""
        if self.account_store is None:
            return None
        account = account if account is not None else self.resolve_account(agent_kind)
        if account is None:
            return "no account is connected for this tool"
        sess = self.store.get_external_agent_session_by_id(session_id)
        cp = self.store.get_recovery_checkpoint(str(sess["checkpoint_id"])) if sess is not None and sess.get("checkpoint_id") else None
        snap = cp["state_snapshot"] if cp is not None and cp.get("project_id") == project_id else {}
        owner = snap.get("account_owner") if (snap.get("session_id") == session_id and snap.get("agent_kind") == agent_kind) else None
        if not isinstance(owner, dict) or not owner.get("profile_id"):
            return "the account that started this session was not recorded"
        if owner["profile_id"] != account.profile_id:
            return "this session was started with another connected account"
        if not owner.get("identity_fp") and not owner.get("credential_marker"):
            return "the sign-in that started this session could not be confirmed"
        if sign_in_checked and owner.get("identity_fp") != (sign_in or {}).get("identity_fp"):
            return "the account signed in to this profile is not the one that started this session"
        if not owner.get("identity_fp") and owner["credential_marker"] != self.account_store.credential_marker(account):
            return "this profile was signed in to again after this session was started"
        return None

    def _prepare_isolated_agent_home(self, agent_kind: str, account: Optional[Any] = None, *, refresh_host_copy: bool = True) -> Path:
        """Creates a private 0700 auth-only agent home containing ZERO host config.toml, hooks, plugins, or MCPs.

        `account` (an executor_accounts.ActiveAccount; default: the owner's active one) picks the home: a Deciplain
        profile folder is mounted as it is (its CLI signed in there itself; nothing is copied into it), while
        "this computer's sign-in" keeps the earlier per-run copy of the host CLI's sign-in. `refresh_host_copy` False
        keeps the copy that was just checked, so a run uses exactly the sign-in its check saw."""
        if account is None:
            account = self.resolve_account(agent_kind)
        profile_home = Path(account.home) if (account is not None and account.home is not None) else None
        if profile_home is not None and agent_kind in ("codex", "claude_code"):
            iso_dir = profile_home
        else:
            iso_dir = self.isolated_homes_root / agent_kind
        iso_dir.mkdir(parents=True, exist_ok=True)
        try:
            if profile_home is None:
                os.chmod(str(self.isolated_homes_root), 0o700)
            os.chmod(str(iso_dir), 0o700)
        except OSError:
            pass
        if agent_kind == "codex":
            if self.copy_host_auth and profile_home is None and refresh_host_copy:
                src_auth = Path.home() / ".codex" / "auth.json"
                if src_auth.exists():
                    dst_auth = iso_dir / "auth.json"
                    shutil.copy2(src_auth, dst_auth)
                    os.chmod(str(dst_auth), 0o600)
            # Mechanically guarantee zero config.toml, AGENTS.md, plugins, hooks, or rules exist here!
            for forbidden_cfg in ("config.toml", "AGENTS.md", "RTK.md", "hooks", "plugins", "rules", "skills"):
                fp = iso_dir / forbidden_cfg
                if fp.is_dir():
                    shutil.rmtree(fp, ignore_errors=True)
                elif fp.exists():
                    fp.unlink(missing_ok=True)
        elif agent_kind == "claude_code":
            if self.copy_host_auth and profile_home is None and refresh_host_copy:
                src_creds = Path.home() / ".claude" / ".credentials.json"
                if src_creds.exists():
                    dst_creds = iso_dir / ".credentials.json"
                    shutil.copy2(src_creds, dst_creds)
                    os.chmod(str(dst_creds), 0o600)
            # Mechanically guarantee zero host settings.json, plugins, hooks, skills, or CLAUDE.md exist here!
            for forbidden_cfg in ("settings.json", "settings.local.json", "CLAUDE.md", "plugins", "hooks", "skills"):
                fp = iso_dir / forbidden_cfg
                if fp.is_dir():
                    shutil.rmtree(fp, ignore_errors=True)
                elif fp.exists():
                    fp.unlink(missing_ok=True)
        elif agent_kind == "antigravity":
            # The private profile home is mounted whole. Nothing is ever copied from the owner's ~/.gemini, and the
            # token file the CLI keeps here is never read, copied or deleted by Deciplain. Only extension points that
            # could widen what a run may do are removed, and the restrictive settings are rewritten before each run.
            from integration.antigravity_adapter import RESTRICTIVE_ANTIGRAVITY_SETTINGS

            iso_dir = profile_home if profile_home is not None else self.antigravity_profile_home
            iso_dir.mkdir(parents=True, exist_ok=True)
            try:
                os.chmod(str(iso_dir), 0o700)
            except OSError:
                pass
            for forbidden_cfg in (".gemini/antigravity-cli/mcp", ".gemini/antigravity-cli/hooks.json", ".gemini/config/hooks.json",
                                  ".gemini/antigravity-cli/plugins", ".gemini/antigravity-cli/plugin_data", ".gemini/antigravity-cli/skills",
                                  ".gemini/antigravity-cli/agents", ".agents", ".gemini/GEMINI.md", ".gemini/AGENTS.md"):
                fp = iso_dir / forbidden_cfg
                if fp.is_symlink() or fp.is_file():
                    fp.unlink(missing_ok=True)
                elif fp.is_dir():
                    shutil.rmtree(fp, ignore_errors=True)
            cli_dir = iso_dir / ".gemini" / "antigravity-cli"
            cli_dir.mkdir(parents=True, exist_ok=True)
            settings_p = cli_dir / "settings.json"
            settings_p.write_text(json.dumps(RESTRICTIVE_ANTIGRAVITY_SETTINGS, indent=2, sort_keys=True), encoding="utf-8")
            os.chmod(str(settings_p), 0o600)
        return iso_dir

    def run_zero_inference_probe(self, agent_kind: str, args: Sequence[str], *, timeout: float = 45.0,
                                 account: Optional[Any] = None) -> subprocess.CompletedProcess:
        """Runs one status command of the agent's CLI (e.g. `models`, `usage --json`) inside the same sandbox and private
        home as real runs. Callers pass only commands that make no model request."""
        adapter = self.get_adapter(agent_kind)
        bin_str = adapter.binary_path()
        if not bin_str:
            raise LiveAuthorizationError(f"EXTERNAL_AGENT_BINARY_MISSING: {agent_kind!r} binary not found.")
        iso_home = self._prepare_isolated_agent_home(agent_kind, account)
        with tempfile.TemporaryDirectory(prefix="probe_") as td:
            ws_p, out_p = Path(td) / "ws", Path(td) / "out"
            ws_p.mkdir(mode=0o700)
            out_p.mkdir(mode=0o700)
            inner = [bin_str, *[str(a) for a in args]]
            if self.require_bwrap_isolation:
                argv = build_isolated_agent_argv(inner_argv=inner, agent_kind=agent_kind, staging_dir=ws_p, output_dir=out_p,
                                                 isolated_agent_home=iso_home, binary_path=Path(bin_str),
                                                 extra_passthrough_env=self._status_check_env())
                return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
            env = build_scrubbed_agent_env(agent_kind=agent_kind,
                                           operator_key_path=(self.operator_boundary.key_path if self.operator_boundary else None),
                                           require_subscription_auth=self.require_subscription_auth)
            env["HOME"] = str(iso_home) if agent_kind == "antigravity" else env.get("HOME", "")
            if agent_kind == "codex":
                env["CODEX_HOME"] = str(iso_home)
            elif agent_kind == "claude_code":
                env["CLAUDE_CONFIG_DIR"] = str(iso_home)
            return subprocess.run(inner, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL, env=env, cwd=str(ws_p))

    @staticmethod
    def _status_check_env() -> Dict[str, str]:
        """For status commands only: the CLIs give a check 15 s, so the resolver must ask again sooner than its default."""
        from integration.sign_in_runner import RESOLVER_OPTIONS

        return {**{k: v for k, v in os.environ.items() if k.startswith("MOCK_")}, "RES_OPTIONS": RESOLVER_OPTIONS}

    def list_models_for_routing(self, agent_kind: str, account: Optional[Any] = None, *, attempts: int = 1,
                                retry_wait: float = 3.0) -> Dict[str, Any]:
        """Models the agent's CLI lists for the account it is signed in with INSIDE the sandbox, plus per-model quota where
        the CLI reports it. Zero inference. Unknown stays unknown: a failed probe returns ok=False, never a guess.
        `attempts` > 1 is for an account that has just signed in: its first list can come back empty (seen 17 Dec 2026)."""
        if agent_kind != "antigravity":
            return {"ok": False, "models": [], "quota": None, "source": "no model list command"}
        from integration.antigravity_adapter import map_models_to_quota, parse_agy_models_output, parse_agy_usage_json

        for left in range(max(1, attempts) - 1, -1, -1):
            try:
                r = self.run_zero_inference_probe(agent_kind, ["models"], account=account)
            except Exception as exc:  # noqa: BLE001 - a probe failure is reported, never guessed around
                if left:
                    time.sleep(retry_wait)
                    continue
                return {"ok": False, "models": [], "quota": None, "error": redact_incident_text(str(exc))[:300], "source": "agy models (sandbox)"}
            models = parse_agy_models_output(r.stdout or "")
            if models or not left:
                break
            time.sleep(retry_wait)
        out: Dict[str, Any] = {"ok": r.returncode == 0 and bool(models), "models": models, "source": "agy models (sandbox)",
                               "quota": None, "quota_checked_at": None}
        for left in range(max(1, attempts) - 1, -1, -1):
            try:
                u = self.run_zero_inference_probe(agent_kind, ["usage", "--json"], account=account)
                usage = parse_agy_usage_json(u.stdout or "") if u.returncode == 0 else {"ok": False, "groups": []}
            except Exception:  # noqa: BLE001
                usage = {"ok": False, "groups": []}
            if usage.get("ok") or not left:
                break
            time.sleep(retry_wait)
        if usage.get("ok"):
            out["quota"] = map_models_to_quota(models, usage)
            out["quota_groups"] = usage["groups"]
            out["quota_checked_at"] = utc_now_iso()
        return out

    def verify_subscription_auth_in_sandbox(self, agent_kind: str, account: Optional[Any] = None) -> Dict[str, Any]:
        """Verifies subscription authentication INSIDE the isolated bwrap sandbox (0 inference, no API billing fallback)."""
        adapter = self.get_adapter(agent_kind)
        bin_str = adapter.binary_path()
        if not bin_str:
            raise LiveAuthorizationError(f"EXTERNAL_AGENT_BINARY_MISSING: {agent_kind!r} binary not found.")
        bin_p = Path(bin_str)
        iso_home = self._prepare_isolated_agent_home(agent_kind, account)
        with tempfile.TemporaryDirectory(prefix="auth_check_") as td:
            td_p = Path(td)
            ws_p = td_p / "ws"
            out_p = td_p / "out"
            ws_p.mkdir(mode=0o700)
            out_p.mkdir(mode=0o700)
            if agent_kind == "antigravity":
                inner_opt = adapter.auth_status_argv(bin_str, supports_status=adapter.supports_login_status())
                if inner_opt is None:
                    raise LiveAuthorizationError(
                        "SUBSCRIPTION_AUTH_REQUIRED: ANTIGRAVITY_SIGN_IN_UNVERIFIABLE: this agy version has no sign-in "
                        "status command, so Deciplain cannot confirm a signed-in Antigravity subscription inside its sandbox. "
                        "It will not run Antigravity on an unconfirmed sign-in."
                    )
                inner = list(inner_opt)
            else:
                inner = [bin_str, "login", "status"] if agent_kind == "codex" else [bin_str, "auth", "status"]
            argv = (
                build_isolated_agent_argv(
                    inner_argv=inner,
                    agent_kind=agent_kind,
                    staging_dir=ws_p,
                    output_dir=out_p,
                    isolated_agent_home=iso_home,
                    binary_path=bin_p,
                    extra_passthrough_env=self._status_check_env(),
                )
                if self.require_bwrap_isolation
                else inner
            )
            env = None if self.require_bwrap_isolation else build_scrubbed_agent_env(
                agent_kind=agent_kind,
                operator_key_path=(self.operator_boundary.key_path if self.operator_boundary else None),
                require_subscription_auth=self.require_subscription_auth,
            )
            if env is not None and agent_kind == "codex":
                env["CODEX_HOME"] = str(iso_home)
            elif env is not None and agent_kind == "claude_code":
                env["CLAUDE_CONFIG_DIR"] = str(iso_home)
            elif env is not None and agent_kind == "antigravity":
                env["HOME"] = str(iso_home)
            r = subprocess.run(argv, capture_output=True, text=True, timeout=20, env=env)
            from integration.executor_accounts import find_email, mask_email

            # Only a masked form of the signed-in identity leaves this function (s•••@example.com).
            identity_masked = mask_email((r.stdout or "") + "\n" + (r.stderr or ""))

            def _identity_fp(raw: str) -> Optional[str]:
                return self.account_store.identity_fingerprint(agent_kind, raw) if self.account_store is not None else None

            combined = redact_incident_text(((r.stdout or "") + "\n" + (r.stderr or "")).strip())
            if agent_kind == "codex":
                ok_sub = (r.returncode == 0) and ("logged in using chatgpt" in combined.lower())
                if not ok_sub:
                    refused = LiveAuthorizationError(
                        f"SUBSCRIPTION_AUTH_REQUIRED: Codex inside isolated sandbox did not report ChatGPT "
                        f"subscription auth (rc={r.returncode}, output={combined[:300]!r}). API billing fallback is blocked."
                    )
                    refused.could_not_check = r.returncode != 0 and "not logged in" not in combined.lower()  # type: ignore[attr-defined]
                    raise refused
                return {"ok": True, "agent_kind": agent_kind, "auth_mode": "chatgpt_subscription", "isolated_bwrap": self.require_bwrap_isolation, "status_text": combined,
                        "identity_masked": identity_masked}
            elif agent_kind == "antigravity":
                if r.returncode != 0:
                    refused = LiveAuthorizationError(
                        f"SUBSCRIPTION_AUTH_REQUIRED: Antigravity inside isolated sandbox is not signed in "
                        f"(rc={r.returncode}, output={combined[:300]!r}). API-key and ADC routes are blocked."
                    )
                    # Runs are refused either way. Connected Accounts tells "signed out" from "could not be checked", which agy
                    # reports with the same exit code: only its own words "not signed in", or the provider's refusal of the
                    # saved sign-in (invalid_grant), mean signed out.
                    said = ((r.stdout or "") + "\n" + (r.stderr or "")).lower()
                    refused.could_not_check = "not signed in" not in said and "invalid_grant" not in said  # type: ignore[attr-defined]
                    raise refused
                return {"ok": True, "agent_kind": agent_kind, "auth_mode": "antigravity_subscription",
                        "isolated_bwrap": self.require_bwrap_isolation, "status_text": combined[:300], "identity_masked": identity_masked,
                        "identity_fp": _identity_fp(find_email((r.stdout or "") + "\n" + (r.stderr or "")))}
            else:
                try:
                    parsed = json.loads((r.stdout or "").strip())
                except json.JSONDecodeError:
                    parsed = {}
                ok_sub = (
                    (r.returncode == 0)
                    and bool(parsed.get("loggedIn"))
                    and (parsed.get("authMethod") == "claude.ai")
                    and (parsed.get("apiProvider") in (None, "firstParty"))
                )
                if not ok_sub:
                    refused = LiveAuthorizationError(
                        f"SUBSCRIPTION_AUTH_REQUIRED: Claude Code inside isolated sandbox did not report firstParty claude.ai "
                        f"subscription auth (rc={r.returncode}, output={combined[:300]!r}). API billing fallback is blocked."
                    )
                    refused.could_not_check = "loggedIn" not in parsed  # type: ignore[attr-defined]
                    raise refused
                return {
                    "ok": True,
                    "agent_kind": agent_kind,
                    "auth_mode": "claude_subscription",
                    "apiProvider": parsed.get("apiProvider"),
                    "isolated_bwrap": self.require_bwrap_isolation,
                    "subscriptionType": parsed.get("subscriptionType"),
                    "planTier": parsed.get("planTier"),
                    "identity_masked": mask_email(str(parsed.get("email") or "")) or identity_masked,
                    # The same person can belong to several organisations; each is its own account to the provider.
                    "identity_fp": _identity_fp(f"{parsed['email']}|{parsed.get('orgId') or ''}" if parsed.get("email") else ""),
                }

    def verify_isolation_boundaries_with_canaries(
        self,
        *,
        agent_kind: str,
        canary_paths: Sequence[str | Path],
    ) -> Dict[str, Any]:
        """Executes a read-only probe INSIDE the exact bwrap sandbox verifying all sensitive & canary paths are invisible."""
        adapter = self.get_adapter(agent_kind)
        bin_str = adapter.binary_path()
        if not bin_str:
            raise FileNotFoundError(f"Binary for {agent_kind!r} not found.")
        iso_home = self._prepare_isolated_agent_home(agent_kind)
        probe_list = [str(Path(p).expanduser().resolve()) for p in canary_paths]
        with tempfile.TemporaryDirectory(prefix="canary_probe_") as td:
            td_p = Path(td)
            ws_p = td_p / "ws"
            out_p = td_p / "out"
            ws_p.mkdir(mode=0o700)
            out_p.mkdir(mode=0o700)
            (ws_p / "staged_ok.txt").write_text("ok\n", encoding="utf-8")
            virtual = agent_paths_are_virtual()
            ws_shown = "/workspace/staged_ok.txt" if virtual else str(ws_p / "staged_ok.txt")
            python_shown = "python3" if virtual else sys.executable
            script = (
                "import json, os, pathlib, subprocess; "
                f"paths = {json.dumps(probe_list)}; "
                "vis = {p: pathlib.Path(p).exists() for p in paths}; "
                "read_ok = {}; "
                "\nfor p in paths:\n"
                "  try:\n    pathlib.Path(p).read_bytes(); read_ok[p] = True\n"
                "  except Exception:\n    read_ok[p] = False\n"
                f"print(json.dumps({{'exists': vis, 'readable': read_ok, 'workspace_visible': pathlib.Path({str(ws_shown)!r}).exists(), 'env_keys': sorted(os.environ.keys())}}))"
            )
            argv = build_isolated_agent_argv(
                inner_argv=[python_shown, "-c", script],
                agent_kind=agent_kind,
                staging_dir=ws_p,
                output_dir=out_p,
                isolated_agent_home=iso_home,
                binary_path=Path(bin_str),
            )
            r = subprocess.run(argv, capture_output=True, text=True, timeout=20)
            if r.returncode != 0:
                raise RuntimeError(f"Canary isolation probe failed (rc={r.returncode}): {r.stderr or r.stdout}")
            data = json.loads(r.stdout.strip())
            leaked = [p for p, ex in data["exists"].items() if ex] + [p for p, rd in data["readable"].items() if rd]
            return {
                "isolated_ok": (len(leaked) == 0) and bool(data["workspace_visible"]),
                "leaked_paths": sorted(set(leaked)),
                "checked_paths_count": len(probe_list),
                "workspace_visible": bool(data["workspace_visible"]),
                "env_keys": data["env_keys"],
            }

    def get_adapter(self, agent_kind: str) -> ExternalCodingAgentAdapter:
        if agent_kind not in VALID_EXTERNAL_AGENT_KINDS:
            raise ValueError(
                f"Unsupported external agent_kind {agent_kind!r}; expected one of {sorted(VALID_EXTERNAL_AGENT_KINDS)}."
            )
        if agent_kind not in self.adapters:
            raise KeyError(f"No adapter registered for external agent_kind {agent_kind!r}.")
        return self.adapters[agent_kind]

    def probe_all_adapters(self) -> Dict[str, Dict[str, Any]]:
        """Read-only metadata probe of all registered adapters (zero inference)."""
        return {kind: adapter.probe_installation() for kind, adapter in sorted(self.adapters.items())}

    def probe_agent_operational_health(self, agent_kind: str) -> Dict[str, Any]:
        """Zero-inference read-only operational health & subscription-auth check for an external coding agent."""
        try:
            adapter = self.get_adapter(agent_kind)
        except Exception as exc:
            return {"available": False, "agent_kind": agent_kind, "status": "UNAVAILABLE", "reason": str(exc)}
        bin_path = adapter.binary_path()
        if not bin_path or not Path(bin_path).exists():
            return {
                "available": False,
                "agent_kind": agent_kind,
                "status": "UNAVAILABLE",
                "reason": f"EXTERNAL_AGENT_BINARY_MISSING: {agent_kind!r} binary not found.",
            }
        try:
            if self.require_subscription_auth:
                auth_info = self.verify_subscription_auth_in_sandbox(agent_kind)
                return {
                    "available": True,
                    "agent_kind": agent_kind,
                    "status": "AVAILABLE",
                    "reason": "sandbox binary and subscription auth verified",
                    "auth": auth_info,
                }
            meta = adapter.probe_installation()
            ok = bool(meta.get("installed"))
            return {
                "available": ok,
                "agent_kind": agent_kind,
                "status": "AVAILABLE" if ok else "UNAVAILABLE",
                "reason": "binary probe ok" if ok else "binary probe failed",
                "probe": meta,
            }
        except Exception as exc:
            return {
                "available": False,
                "agent_kind": agent_kind,
                "status": "UNAVAILABLE",
                "reason": redact_incident_text(str(exc))[:400],
            }

    def list_active_run_ids(self) -> List[str]:
        with self._lock:
            return sorted(self._active_procs.keys())

    def cancel_run(self, run_id: str, *, reason: str = "operator_cancelled", grace_seconds: float = 2.0) -> bool:
        """Cleanly terminates an active external coding agent process group (SIGTERM -> SIGKILL)."""
        with self._lock:
            self._cancel_reasons[run_id] = reason
            proc = self._active_procs.get(run_id)
        if proc is None:
            return False
        self._terminate_process_group(proc, grace_seconds=grace_seconds)
        return True

    @staticmethod
    def _terminate_process_group(proc: subprocess.Popen[str], *, grace_seconds: float = 2.0) -> None:
        if proc.poll() is not None:
            return
        try:
            signal_process_group(proc.pid, signal.SIGTERM)
        except ProcessLookupError:
            return
        except OSError:
            try:
                proc.terminate()
            except OSError:
                return
        deadline = time.monotonic() + max(0.2, grace_seconds)
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                # In bubblewrap's first milliseconds its child is not tied to it yet and ignores SIGTERM: without this it
                # would outlive its run and keep the run's output (and the account lease) open.
                with contextlib.suppress(OSError):
                    signal_process_group(proc.pid, kill_signal())
                return
            time.sleep(0.05)
        if proc.poll() is None:
            try:
                signal_process_group(proc.pid, kill_signal())
            except (ProcessLookupError, OSError):
                try:
                    proc.kill()
                except OSError:
                    pass

    def run_task(
        self,
        *,
        agent_kind: str,
        spec: ExternalAgentTaskSpec,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        allow_dirty_git_override: bool = False,
        stop_reason_fn: Optional[Callable[[], Optional[str]]] = None,
    ) -> ExternalAgentRunResult:
        """Executes ONE governed external coding-agent run inside an isolated staging workspace.

        `stop_reason_fn` is polled while the agent runs. As soon as it names a reason, the agent's whole process
        group is terminated and the run ends CANCELLED with nothing proposed.

        The execution lease is held from before the account is read until the run has ended, and the account is read once:
        the sign-in check, the session decision and the launch all use the same account, which cannot change meanwhile.
        """
        from integration.executor_accounts import AccountStateUnreadable

        with self.execution_lease():
            try:
                account = self.resolve_account(agent_kind)
            except AccountStateUnreadable as exc:
                raise LiveAuthorizationError(str(exc)) from exc
            return self._run_task_with_account(
                agent_kind=agent_kind, spec=spec, workspace_dir=workspace_dir, contract=contract, run_account=account,
                allow_dirty_git_override=allow_dirty_git_override, stop_reason_fn=stop_reason_fn,
            )

    def _run_task_with_account(
        self,
        *,
        agent_kind: str,
        spec: ExternalAgentTaskSpec,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        run_account: Optional[Any],
        allow_dirty_git_override: bool,
        stop_reason_fn: Optional[Callable[[], Optional[str]]],
    ) -> ExternalAgentRunResult:
        adapter = self.get_adapter(agent_kind)
        ws = workspace_dir.resolve()
        if not ws.exists() or not ws.is_dir():
            raise FileNotFoundError(f"Workspace directory not found: {ws}")

        # 1. Fail-closed safety validation of declarative task spec (blocks injection / scope escape)
        validate_task_spec_safety(spec, contract)

        # 1b. Mechanically forbid cross-provider native session resumption (Codex thread != Claude session!)
        if spec.resume_session_id:
            existing_sess = self.store.get_external_agent_session_by_id(spec.resume_session_id)
            if existing_sess is not None and existing_sess.get("agent_kind") != agent_kind:
                raise ValueError(
                    f"CROSS_PROVIDER_SESSION_RESUME_FORBIDDEN: session {spec.resume_session_id!r} belongs to "
                    f"{existing_sess['agent_kind']!r} and cannot be passed as native resume_session_id to {agent_kind!r}. "
                    "Use a sanitized ExternalAgentHandoffPackage instead."
                )
            if (
                spec.handoff_package is not None
                and spec.handoff_package.source_agent_kind != agent_kind
                and spec.handoff_package.source_session_id
                and spec.resume_session_id == spec.handoff_package.source_session_id
            ):
                raise ValueError(
                    f"CROSS_PROVIDER_SESSION_RESUME_FORBIDDEN: handoff source session {spec.resume_session_id!r} "
                    f"from {spec.handoff_package.source_agent_kind!r} cannot be resumed natively by {agent_kind!r}."
                )

        # 2. Check global hold & operator run state BEFORE touching any process
        if self.store.get_active_global_rejection_hold(spec.project_id) is not None:
            raise LiveAuthorizationError(
                f"GLOBAL_HUMAN_REJECTION_HOLD_ACTIVE: cannot launch external agent {agent_kind!r} while global hold is active."
            )
        proj = self.store.get_project(spec.project_id)
        if proj is None:
            raise KeyError(f"Project {spec.project_id!r} not found.")
        if proj.get("operator_run_state") in ("PAUSED", "STOPPED"):
            raise LiveAuthorizationError(
                f"OPERATOR_RUN_STATE_{proj['operator_run_state']}: external agent launch blocked."
            )

        # 3. Fail-closed owner authorization grant check (disabled by default!)
        grant_id: Optional[str] = None
        allow_dirty_git = bool(allow_dirty_git_override)
        if self.require_owner_authorization:
            if self.operator_boundary is None:
                raise LiveAuthorizationError(
                    "MISSING_OPERATOR_BOUNDARY: cannot verify external agent authorization grant without TrustedLocalOperatorBoundary."
                )
            active_grant = self.store.get_active_external_agent_authorization(spec.project_id)
            cum_runs = self.store.get_project_cumulative_external_runs(spec.project_id)
            verify_external_agent_grant_for_run(
                grant=active_grant,
                boundary=self.operator_boundary,
                project_id=spec.project_id,
                workspace_dir=ws,
                agent_kind=agent_kind,
                current_plan_revision=int(proj["plan_revision"]),
                current_plan_hash=str(proj["plan_hash"]),
                project_cumulative_runs=cum_runs,
                now_epoch=float(self.clock_fn()),
            )
            assert active_grant is not None
            grant_id = str(active_grant["grant_id"])
            allow_dirty_git = bool(active_grant.get("allow_dirty_git", False))

        # 4. Verify live workspace & operator key disjointness + git cleanliness
        op_key_path = self.operator_boundary.key_path if self.operator_boundary is not None else None
        if op_key_path is not None:
            resolved_op = op_key_path.expanduser().resolve()
            if resolved_op == ws or resolved_op.parent == ws or str(resolved_op).startswith(str(ws) + os.sep):
                raise PermissionError(
                    f"OPERATOR_KEY_INSIDE_WORKSPACE_FORBIDDEN: operator key {resolved_op} must never reside inside workspace {ws}."
                )

        live_git_before = inspect_git_workspace_state(ws)
        if live_git_before["is_git_repo"] and live_git_before["is_dirty"] and not allow_dirty_git:
            # Allow dirty entries that were ALREADY promoted by verified COMMITTED promotion journals
            # of THIS project (since we never auto-commit), while strictly blocking any foreign user edits!
            promoted_by_project: set[str] = set()
            for j in self.store.list_promotion_journals(spec.project_id):
                if j.get("status") == "COMMITTED":
                    for rel_p in (j.get("file_manifest") or {}).keys():
                        promoted_by_project.add(str(rel_p).replace("\\", "/").lstrip("./"))
            foreign_dirty: List[str] = []
            for entry in live_git_before["dirty_entries"]:
                # Porcelain format: "XY path" or "XY old -> new"
                path_part = entry[3:].strip().strip('"')
                if " -> " in path_part:
                    path_part = path_part.split(" -> ", 1)[-1].strip().strip('"')
                norm_p = path_part.replace("\\", "/").lstrip("./")
                if norm_p not in promoted_by_project:
                    foreign_dirty.append(entry)
            if foreign_dirty:
                raise PermissionError(
                    f"DIRTY_GIT_WORKSPACE_BLOCKED: workspace {ws} has uncommitted user changes "
                    f"({len(foreign_dirty)} entries: {foreign_dirty[:5]}). Commit/stash changes or explicitly authorize allow_dirty_git."
                )

        live_hashes_before = _hash_workspace_tree(ws, exclude_paths=contract.exclude_paths)

        # 4b. Pre-launch handoff integrity, staleness & live-workspace conflict verification (fail-closed!)
        active_handoff = spec.handoff_package
        if active_handoff is not None:
            stored_hoff = self.store.get_external_agent_handoff(active_handoff.handoff_id, verify_hash=True)
            if stored_hoff is None:
                raise KeyError(f"HANDOFF_NOT_FOUND: handoff {active_handoff.handoff_id!r} not in store.")
            if stored_hoff["status"] != "PENDING":
                raise RuntimeError(
                    f"DUPLICATE_OR_INVALID_HANDOFF: handoff {active_handoff.handoff_id!r} status is {stored_hoff['status']!r}."
                )
            if (
                int(stored_hoff["task_revision"]) != int(spec.task_revision)
                or str(stored_hoff["scope_hash"]) != str(spec.scope_hash)
            ):
                reason = (
                    f"STALE_HANDOFF_REJECTED: handoff {active_handoff.handoff_id!r} rev={stored_hoff['task_revision']} "
                    f"!= current task rev={spec.task_revision}"
                )
                self.store.reject_external_agent_handoff(active_handoff.handoff_id, status="STALE_REJECTED", reason=reason)
                raise PermissionError(reason)
            # Detect conflicting live workspace edits or moved Git HEAD since handoff capture!
            conflict_reasons: List[str] = []
            if (
                live_git_before["is_git_repo"]
                and active_handoff.git_head_baseline
                and live_git_before["head_commit"] != active_handoff.git_head_baseline
            ):
                conflict_reasons.append(
                    f"git HEAD moved from {active_handoff.git_head_baseline[:12]} to {str(live_git_before['head_commit'])[:12]}"
                )
            for rel_p, expected_base_sha in sorted((active_handoff.baseline_file_hashes or {}).items()):
                cur_sha = live_hashes_before.get(rel_p, "")
                if cur_sha != expected_base_sha:
                    conflict_reasons.append(
                        f"live workspace file {rel_p!r} drifted (expected={expected_base_sha[:12]}, current={cur_sha[:12]})"
                    )
            if conflict_reasons:
                reason = f"HANDOFF_CONFLICT_DETECTED: {'; '.join(conflict_reasons)}"
                self.store.reject_external_agent_handoff(active_handoff.handoff_id, status="CONFLICT_BLOCKED", reason=reason)
                self.store.record_operator_alert(
                    project_id=spec.project_id,
                    task_id=spec.task_id,
                    alert_code="HANDOFF_CONFLICT_DETECTED",
                    severity="HIGH",
                    summary=reason,
                    details={"handoff_id": active_handoff.handoff_id, "conflicts": conflict_reasons},
                )
                raise PermissionError(reason)

        # 5. Verify binary & subscription auth in sandbox BEFORE consuming a grant run slot
        # (a "this computer's sign-in" copy is marked before it is made, so a sign-in changed meanwhile never matches)
        copy_marker = self._account_owner(run_account, None)
        sign_in: Dict[str, Any] = {}
        if self.require_subscription_auth:
            sign_in = self.verify_subscription_auth_in_sandbox(agent_kind, account=run_account) or {}
        account_owner = self._account_owner(run_account, sign_in)
        if account_owner is not None and copy_marker is not None:
            if account_owner["credential_marker"] != copy_marker["credential_marker"]:
                account_owner["credential_marker"] = None

        # 5b. A native session may only be resumed by the very sign-in that started it
        if spec.resume_session_id:
            refusal = self.session_resume_refusal(project_id=spec.project_id, agent_kind=agent_kind,
                                                  session_id=spec.resume_session_id, account=run_account,
                                                  sign_in=sign_in, sign_in_checked=True)
            if refusal is not None:
                raise CrossAccountSessionResumeForbidden(
                    f"CROSS_ACCOUNT_SESSION_RESUME_FORBIDDEN: session {spec.resume_session_id!r} is not resumed: {refusal}. "
                    "Use a fresh session with a sanitized handoff instead."
                )

        # Consume grant run slot atomically right before creating run & spawning external process
        if grant_id is not None:
            try:
                self.store.consume_external_agent_grant_slot(grant_id, project_id=spec.project_id)
            except PermissionError as exc:
                # Race backstop for explicit owner-stated limits / concurrent revoke: same structured
                # authorization pause as the pre-spawn verification above, never an unhandled error.
                if isinstance(exc, LiveAuthorizationError):
                    raise
                raise LiveAuthorizationError(str(exc)) from exc

        run_id = f"extrun_{uuid.uuid4().hex[:12]}"
        started_at_utc = utc_now_iso()
        t0 = time.monotonic()

        continuation_mode = (
            CROSS_PROVIDER_HANDOFF
            if (active_handoff is not None and active_handoff.source_agent_kind != agent_kind)
            else ("NATIVE_SESSION_RESUME" if spec.resume_session_id else "FRESH")
        )
        if continuation_mode == "FRESH" and active_handoff is not None and active_handoff.source_session_id:
            source_refusal = self.session_resume_refusal(
                project_id=spec.project_id, agent_kind=agent_kind, session_id=active_handoff.source_session_id,
                account=run_account, sign_in=sign_in, sign_in_checked=True)
            if source_refusal is not None:
                continuation_mode = CROSS_ACCOUNT_HANDOFF
                # The stored package keeps the earlier session id as an audit record; the new account's session is not told it.
                old_sid = active_handoff.source_session_id
                spec = replace(spec, handoff_package=replace(
                    active_handoff, continuation_mode=CROSS_ACCOUNT_HANDOFF, source_session_id=None,
                    source_final_message=active_handoff.source_final_message.replace(old_sid, "[earlier session]"),
                    recent_events=tuple(e.replace(old_sid, "[earlier session]") for e in active_handoff.recent_events),
                ))

        # Prepare isolated private 0700 staging workspace, output dir, & auth-only agent home
        self.staging_root.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(str(self.staging_root), 0o700)
        except OSError:
            pass
        run_root = Path(tempfile.mkdtemp(prefix=f"{run_id}_", dir=str(self.staging_root)))
        os.chmod(str(run_root), 0o700)
        staging_dir = run_root / "workspace"
        output_dir = run_root / "output"
        output_dir.mkdir(mode=0o700)
        host_last_message_file = output_dir / "last_message.txt"
        _copy_workspace_to_staging(ws, staging_dir, exclude_paths=contract.exclude_paths)
        staging_baseline_hashes = _hash_workspace_tree(staging_dir, exclude_paths=contract.exclude_paths)

        # Overlay validated partial modifications from handoff into staging AFTER capturing clean baseline hashes
        # so final diff against staging_baseline_hashes captures ALL net scoped modifications cleanly!
        claimed_handoff_id: Optional[str] = None
        if active_handoff is not None:
            self.store.claim_external_agent_handoff(
                active_handoff.handoff_id,
                target_agent_kind=agent_kind,
                claimed_by_run_id=run_id,
                expected_task_revision=spec.task_revision,
                expected_scope_hash=spec.scope_hash,
            )
            claimed_handoff_id = active_handoff.handoff_id
            for rel_p, content in sorted(active_handoff.partial_files.items()):
                dest_p = (staging_dir / rel_p).resolve()
                if not str(dest_p).startswith(str(staging_dir.resolve()) + os.sep):
                    raise PermissionError(f"HANDOFF_PATH_ESCAPE_BLOCKED: {rel_p!r}")
                dest_p.parent.mkdir(parents=True, exist_ok=True)
                dest_p.write_text(content, encoding="utf-8")

        virtual_paths = self.require_bwrap_isolation and agent_paths_are_virtual()
        effective_staging_arg = Path("/workspace") if virtual_paths else staging_dir
        effective_last_msg_arg = (
            Path("/agent_out/last_message.txt") if virtual_paths else host_last_message_file
        )

        # Build strict adapter argv + stdin prompt (ZERO shell=True!)
        inner_argv, stdin_prompt = adapter.build_command(
            spec=spec,
            staging_dir=effective_staging_arg,
            last_message_file=effective_last_msg_arg,
        )
        if not inner_argv or not isinstance(inner_argv, list):
            raise RuntimeError(f"Adapter {agent_kind!r} returned empty/invalid argv.")

        # `run_account` was read once by run_task under the execution lease; this run keeps it to the end.
        if self.require_bwrap_isolation:
            iso_home = self._prepare_isolated_agent_home(agent_kind, run_account, refresh_host_copy=not self.require_subscription_auth)
            mock_env_passthrough = {k: v for k, v in os.environ.items() if k.startswith("MOCK_")}
            argv = build_isolated_agent_argv(
                inner_argv=inner_argv,
                agent_kind=agent_kind,
                staging_dir=staging_dir,
                output_dir=output_dir,
                isolated_agent_home=iso_home,
                binary_path=Path(inner_argv[0]),
                extra_passthrough_env=mock_env_passthrough,
            )
            popen_cwd = str(run_root)
            popen_env = None  # bwrap applies --clearenv and explicit minimal --setenv
        else:
            argv = inner_argv
            popen_cwd = str(staging_dir)
            popen_env = build_scrubbed_agent_env(
                agent_kind=agent_kind,
                operator_key_path=op_key_path,
                require_subscription_auth=self.require_subscription_auth,
            )
        last_message_file = host_last_message_file

        # Persist QUEUED -> RUNNING record & pre-launch checkpoint
        self.store.create_external_agent_run(
            run_id=run_id,
            project_id=spec.project_id,
            task_id=spec.task_id,
            task_revision=spec.task_revision,
            agent_kind=agent_kind,
            grant_id=grant_id,
            status=ExternalAgentStatus.QUEUED.value,
            resume_session_id=spec.resume_session_id,
            git_head_before=live_git_before["head_commit"],
            command_argv=[redact_incident_text(a) for a in argv],
            handoff_id=claimed_handoff_id,
            continuation_mode=continuation_mode,
            staging_dir_path=str(staging_dir),
        )
        self.store.record_checkpoint(
            project_id=spec.project_id,
            phase="EXTERNAL_AGENT_STARTED",
            active_task_id=spec.task_id,
            state_snapshot={
                "run_id": run_id,
                "agent_kind": agent_kind,
                "grant_id": grant_id,
                "handoff_id": claimed_handoff_id,
                "continuation_mode": continuation_mode,
                "bwrap_isolated": self.require_bwrap_isolation,
                "subscription_auth_enforced": self.require_subscription_auth,
                "account_profile_id": run_account.profile_id if run_account is not None else None,
                "account_generation": run_account.generation if run_account is not None else None,
                "resume_session_id": spec.resume_session_id,
                "git_head_before": live_git_before["head_commit"],
            },
        )

        events: List[ExternalAgentEvent] = []
        stderr_chunks: List[str] = []
        observed_session_id: Optional[str] = spec.resume_session_id
        exit_code: Optional[int] = None
        timed_out = False
        cancelled_reason: Optional[str] = None
        proc: Optional[subprocess.Popen[str]] = None

        try:
            proc = subprocess.Popen(
                argv,
                cwd=popen_cwd,
                env=popen_env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
                shell=False,
                **detached_popen_kwargs(),
            )
            with self._lock:
                self._active_procs[run_id] = proc

            self.store.update_external_agent_run(
                run_id,
                status=ExternalAgentStatus.RUNNING.value,
                pid=proc.pid,
            )
            if self.on_process_started_hook is not None:
                self.on_process_started_hook(run_id, proc.pid)

            # Deliver prompt strictly through stdin and close stdin cleanly
            if proc.stdin is not None:
                try:
                    proc.stdin.write(stdin_prompt)
                    proc.stdin.flush()
                except BrokenPipeError:
                    pass
                finally:
                    try:
                        proc.stdin.close()
                    except OSError:
                        pass

            # Reader threads for non-blocking stdout JSONL and stderr capture
            out_q: "queue.Queue[Tuple[str, Optional[str]]]" = queue.Queue()

            def _reader(stream: Any, tag: str) -> None:
                bytes_read = 0
                try:
                    for raw_ln in iter(stream.readline, ""):
                        bytes_read += len(raw_ln.encode("utf-8", errors="ignore"))
                        if bytes_read <= spec.max_output_bytes:
                            out_q.put((tag, raw_ln))
                finally:
                    out_q.put((tag, None))

            t_out = threading.Thread(target=_reader, args=(proc.stdout, "stdout"), daemon=True)
            t_err = threading.Thread(target=_reader, args=(proc.stderr, "stderr"), daemon=True)
            t_out.start()
            t_err.start()

            eof_count = 0
            seq = 0
            deadline = time.monotonic() + max(1.0, float(spec.timeout_seconds))
            next_stop_check = 0.0

            while eof_count < 2:
                # Poll cancellation, timeout, global hold, or operator stop
                with self._lock:
                    if run_id in self._cancel_reasons:
                        cancelled_reason = self._cancel_reasons[run_id]
                if cancelled_reason is not None and proc.poll() is None:
                    self._terminate_process_group(proc)

                if self.store.get_active_global_rejection_hold(spec.project_id) is not None and proc.poll() is None:
                    cancelled_reason = "global_human_rejection_hold"
                    self._terminate_process_group(proc)

                cur_proj = self.store.get_project(spec.project_id)
                if cur_proj is not None and cur_proj.get("operator_run_state") == "STOPPED" and proc.poll() is None:
                    cancelled_reason = "operator_stopped"
                    self._terminate_process_group(proc)

                if stop_reason_fn is not None and cancelled_reason is None and time.monotonic() >= next_stop_check:
                    next_stop_check = time.monotonic() + 0.5
                    stop_reason = stop_reason_fn()
                    if stop_reason is not None:
                        # Set even if the agent just exited: its result must not be used either.
                        cancelled_reason = stop_reason
                        if proc.poll() is None:
                            self._terminate_process_group(proc)

                if time.monotonic() >= deadline and proc.poll() is None:
                    timed_out = True
                    self._terminate_process_group(proc)

                try:
                    tag, line = out_q.get(timeout=0.1)
                except queue.Empty:
                    if proc.poll() is not None and not t_out.is_alive() and not t_err.is_alive():
                        break
                    continue

                if line is None:
                    eof_count += 1
                    continue
                if tag == "stderr":
                    stderr_chunks.append(line)
                    continue
                stripped = line.strip()
                if not stripped:
                    continue
                seq += 1
                ev = adapter.parse_event_line(stripped, seq)
                events.append(ev)
                if ev.session_id:
                    observed_session_id = ev.session_id
                self.store.record_external_agent_event(
                    run_id=run_id,
                    project_id=spec.project_id,
                    seq=ev.seq,
                    event_type=ev.event_type,
                    summary=ev.summary,
                    raw_redacted=ev.raw_redacted,
                    session_id=ev.session_id,
                )

            t_out.join(timeout=2.0)
            t_err.join(timeout=2.0)
            exit_code = proc.wait(timeout=5.0)
        finally:
            if proc is not None and proc.poll() is None:
                self._terminate_process_group(proc)
            with self._lock:
                self._active_procs.pop(run_id, None)
                if run_id in self._cancel_reasons and cancelled_reason is None:
                    cancelled_reason = self._cancel_reasons.pop(run_id)
                else:
                    self._cancel_reasons.pop(run_id, None)

        duration_seconds = max(0.0, time.monotonic() - t0)
        finished_at_utc = utc_now_iso()
        redacted_stderr = redact_incident_text("".join(stderr_chunks))[:8000]

        extracted_sid = adapter.extract_session_id(events) or observed_session_id
        final_message = redact_incident_text(adapter.extract_final_message(events, last_message_file))[:16000]
        usage_limited, reset_hint = adapter.detect_usage_limit(events, redacted_stderr, exit_code)
        reset_at_epoch = extract_reset_epoch_from_events(events) if usage_limited else None

        prov_fn = getattr(adapter, "extract_run_provenance", None)
        run_provenance: Dict[str, Any] = dict(prov_fn(events)) if callable(prov_fn) else {}
        fail_fn = getattr(adapter, "result_failure_reason", None)
        result_failure = fail_fn(events) if callable(fail_fn) else None

        op_unavail_fn = getattr(adapter, "detect_operational_unavailability", None)
        if callable(op_unavail_fn):
            op_unavailable, op_unavail_reason = op_unavail_fn(events, redacted_stderr, exit_code)
        else:
            op_unavailable, op_unavail_reason = (
                detect_operational_unavailability_in_text(redacted_stderr or final_message)
                if (exit_code is not None and exit_code != 0)
                else (False, None)
            )

        # Collect & validate modifications strictly from staging copy
        proposed_files, unauthorized_paths, staging_git_head_after, git_commit_detected = (
            collect_and_validate_staging_modifications(
                staging_dir=staging_dir,
                baseline_hashes=staging_baseline_hashes,
                git_head_before=live_git_before["head_commit"],
                task_scope_paths=spec.scope_paths,
                contract=contract,
            )
        )
        if git_commit_detected:
            unauthorized_paths = sorted(set(unauthorized_paths) | {".git/HEAD:UNAUTHORIZED_COMMIT"})

        # Verify live workspace & git state were NEVER touched directly!
        live_git_after = inspect_git_workspace_state(ws)
        live_hashes_after = _hash_workspace_tree(ws, exclude_paths=contract.exclude_paths)
        git_state_preserved = (
            live_git_after["head_commit"] == live_git_before["head_commit"]
            and live_git_after["dirty_entries"] == live_git_before["dirty_entries"]
            and live_hashes_after == live_hashes_before
        )

        # Preserve strictly scoped, untainted partial edits for structured cross-provider handoff
        # while keeping proposed_files={} on every non-COMPLETED run (never auto-promoted!).
        scoped_candidate_partials = (
            dict(proposed_files)
            if (not unauthorized_paths and not git_commit_detected and git_state_preserved)
            else {}
        )
        partial_files: Dict[str, str] = {}

        # Determine final governed status (fail-closed ordering!)
        error_message: Optional[str] = None
        if cancelled_reason is not None:
            final_status = ExternalAgentStatus.CANCELLED
            error_message = f"External agent run cancelled: {cancelled_reason}"
            proposed_files = {}
        elif unauthorized_paths:
            # Scope/git violation ALWAYS fails closed and NEVER preserves partial edits for handoff!
            final_status = ExternalAgentStatus.REJECTED_SCOPE_VIOLATION
            error_message = (
                f"External agent {agent_kind!r} attempted unauthorized modifications outside allowed task scope "
                f"or git boundary: {unauthorized_paths}"
            )
            proposed_files = {}
        elif timed_out:
            final_status = ExternalAgentStatus.TIMED_OUT
            error_message = f"External agent run exceeded timeout of {spec.timeout_seconds:.1f}s."
            partial_files = scoped_candidate_partials
            proposed_files = {}
        elif usage_limited:
            final_status = ExternalAgentStatus.USAGE_LIMITED
            error_message = (
                f"External agent {agent_kind!r} reported subscription/API usage limit reached"
                + (f" ({reset_hint})" if reset_hint else "")
                + "; execution paused without switching accounts or circumventing limits."
            )
            partial_files = scoped_candidate_partials
            proposed_files = {}
        elif op_unavailable:
            final_status = ExternalAgentStatus.UNAVAILABLE
            error_message = (
                f"External agent {agent_kind!r} reported operational unavailability: "
                f"{op_unavail_reason or redacted_stderr[:300]}"
            )
            partial_files = scoped_candidate_partials
            proposed_files = {}
        elif exit_code is None or exit_code != 0:
            # Negative exit code (POSIX signal) or abrupt failure without structured completion -> CRASHED/FAILED
            is_signal_crash = (exit_code is None) or (exit_code < 0) or (exit_code >= 128)
            final_status = ExternalAgentStatus.CRASHED if is_signal_crash else ExternalAgentStatus.FAILED
            error_message = (
                f"External agent {agent_kind!r} exited abnormally (exit_code={exit_code}): "
                f"{redacted_stderr[:400] or final_message[:400] or 'no diagnostic output'}"
            )
            if final_status == ExternalAgentStatus.CRASHED:
                partial_files = scoped_candidate_partials
            proposed_files = {}
        elif result_failure:
            # The CLI exited 0 but did not report a finished turn: never treated as success.
            final_status = ExternalAgentStatus.FAILED
            error_message = f"External agent {agent_kind!r} did not finish its turn: {result_failure}"
            proposed_files = {}
        else:
            final_status = ExternalAgentStatus.COMPLETED

        # Update claimed handoff lifecycle cleanly (never leave handoff stuck in CLAIMED!)
        if claimed_handoff_id is not None:
            # A handoff is consumed only by a run that actually proposed scoped changes; an empty "completed" run
            # leaves it pending for the bounded retry instead of leaving the retry with a finished handoff.
            if final_status == ExternalAgentStatus.COMPLETED and proposed_files:
                self.store.complete_external_agent_handoff(claimed_handoff_id, completed_by_run_id=run_id)
            else:
                self.store.release_claimed_handoff_to_pending(
                    claimed_handoff_id,
                    reason=f"run {run_id} ended with {final_status.value}"
                    + ("" if proposed_files or final_status != ExternalAgentStatus.COMPLETED else " without proposing any change"),
                )

        scoped_baseline_hashes = {
            rel: live_hashes_before[rel]
            for rel in sorted(set(spec.scope_paths) | set(partial_files.keys()) | set(proposed_files.keys()))
            if rel in live_hashes_before
        }
        recent_events_summary = [
            f"{ev.event_type}: {ev.summary}"[:240]
            for ev in events[-10:]
        ]

        # A Codex sign-in file rewritten during the run (a token refresh, or someone signing in) leaves the owner unconfirmed.
        if account_owner is not None and run_account.home is not None:
            if self.account_store.credential_marker(run_account) != account_owner["credential_marker"]:
                account_owner["credential_marker"] = None

        # Persist durable checkpoint & session record (for inspection and authorized resumption)
        cp_id = self.store.record_checkpoint(
            project_id=spec.project_id,
            phase=f"EXTERNAL_AGENT_{final_status.value}",
            active_task_id=spec.task_id,
            state_snapshot={
                "run_id": run_id,
                "agent_kind": agent_kind,
                "status": final_status.value,
                "session_id": extracted_sid,
                "account_owner": account_owner,
                "account_profile_id": run_account.profile_id if run_account is not None else None,
                "account_generation": run_account.generation if run_account is not None else None,
                "scoped_baseline_hashes": scoped_baseline_hashes,
                "handoff_id": claimed_handoff_id,
                "continuation_mode": continuation_mode,
                "exit_code": exit_code,
                "usage_limit_detected": usage_limited,
                "usage_limit_reset_hint": reset_hint,
                "usage_limit_reset_at_epoch": reset_at_epoch,
                "proposed_file_paths": sorted(proposed_files.keys()),
                "partial_file_paths": sorted(partial_files.keys()),
                "unauthorized_modified_paths": unauthorized_paths,
                "git_state_preserved": git_state_preserved,
            },
        )
        if extracted_sid:
            self.store.upsert_external_agent_session(
                session_id=extracted_sid,
                project_id=spec.project_id,
                task_id=spec.task_id,
                agent_kind=agent_kind,
                last_run_id=run_id,
                status=final_status.value,
                resumable=(final_status in (
                    ExternalAgentStatus.COMPLETED,
                    ExternalAgentStatus.USAGE_LIMITED,
                    ExternalAgentStatus.UNAVAILABLE,
                    ExternalAgentStatus.CANCELLED,
                    ExternalAgentStatus.FAILED,
                    ExternalAgentStatus.TIMED_OUT,
                )),
                checkpoint_id=cp_id,
                usage_limit_reset_hint=reset_hint,
            )

        self.store.update_external_agent_run(
            run_id,
            status=final_status.value,
            session_id=extracted_sid,
            exit_code=exit_code,
            usage_limit_detected=usage_limited,
            usage_limit_reset_hint=reset_hint,
            git_head_after=live_git_after["head_commit"],
            modified_files=sorted(proposed_files.keys()) or sorted(partial_files.keys()),
            unauthorized_paths=unauthorized_paths,
            error_message=error_message,
            finished_at_utc=finished_at_utc,
            clear_staging_dir_path=True,
        )
        exec_origin = external_agent_execution_origin(agent_kind, inner_argv[0])
        self.store.record_external_agent_run_provenance(
            run_id,
            requested_model_id=spec.model_override,
            reported_model_id=run_provenance.get("reported_model_id"),
            provider_status=run_provenance.get("provider_status"),
            usage=run_provenance.get("usage"),
            billing_note=run_provenance.get("billing"),
            execution_origin=exec_origin,
            routing_decision_id=str((spec.extra_metadata or {}).get("routing_decision_id") or "") or None,
        )

        # Clean up ephemeral staging directory (partial/unauthorized edits NEVER leak to disk!)
        shutil.rmtree(run_root, ignore_errors=True)

        return ExternalAgentRunResult(
            run_id=run_id,
            project_id=spec.project_id,
            task_id=spec.task_id,
            agent_kind=agent_kind,
            status=final_status,
            exit_code=exit_code,
            session_id=extracted_sid,
            checkpoint_id=cp_id,
            started_at_utc=started_at_utc,
            finished_at_utc=finished_at_utc,
            duration_seconds=duration_seconds,
            events_count=len(events),
            final_message=final_message,
            usage_limit_detected=usage_limited,
            usage_limit_reset_hint=reset_hint,
            proposed_files=proposed_files,
            unauthorized_modified_paths=unauthorized_paths,
            git_state_preserved=git_state_preserved,
            git_head_before=live_git_before["head_commit"],
            git_head_after=live_git_after["head_commit"],
            error_message=error_message,
            redacted_stderr=redacted_stderr,
            grant_id=grant_id,
            command_argv_redacted=[redact_incident_text(a) for a in argv],
            partial_files=partial_files,
            baseline_file_hashes=scoped_baseline_hashes,
            recent_events_summary=recent_events_summary,
            usage_limit_reset_at_epoch=reset_at_epoch,
            handoff_id=claimed_handoff_id,
            continuation_mode=continuation_mode,
            requested_model_id=spec.model_override,
            provenance={**run_provenance, "execution_origin": exec_origin},
        )
