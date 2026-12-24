"""End-to-End Collaborative Luna-Sol Local Workflow Engine.

Implements the complete 12-step collaborative lifecycle plus Phase 2B original
orchestrator requirements while reusing:
  - Frozen model selection (`integration/frozen_config.py`):
      Luna: deepseek-v4.1-flash (Primary) -> glm-5.3-flash (Fallback)
      Sol:  glm-5.4 (Provisional Primary); gemini-4-argon STRICTLY DISABLED
  - Mechanical R3 availability, persistent attempt counters, redacted support-ready
    incident reports, role-scoped blocking (continuing unrelated authorized tasks),
    and owner-reported/authorized safe-boundary Primary recovery (`runner/r3_policy.py`)
  - Durable Global Human Rejection holds (`GLOBAL_HUMAN_REJECTION_HOLD`) that NEVER
    release on the 5-minute timeout, persist across restarts, quiesce in-flight work,
    preserve checkpoints and unresolved external liabilities, capture owner clarification
    and DAG impact analysis, propose a deterministically validated updated plan, and
    resume ONLY upon explicit owner authorization
  - Durable SQLite project/task/decision/checkpoint store (`integration/project_store.py`)
  - Artifact-hash-bound isolated bubblewrap verification & crash-safe atomic promotion
    (`integration/project_verifier.py`)
  - Persistent bounded self-correction (`max_correction_turns=1`, zero manual patch repair)
  - Revision- and artifact-hash-bound human authorization gates with stale-approval
    rejection and autonomous execution of ordinary verified tasks

Zero paid API dispatches in offline mode; no production deployment.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import contextlib
import inspect
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Optional, Protocol, Sequence, Tuple

from client.floodgate import redact_sensitive_text
from integration.conversation_context import (
    classify_conversation_intent,
    collect_scoped_conversation_context,
    select_conversation_role_route,
)
from integration.desktop_notifications import send_kde_desktop_notification
from integration.executor_routing import DEFAULT_EXECUTOR_ORDER as EXTERNAL_EXECUTOR_KINDS
from integration.freeze_selection import verify_freeze_manifest
from integration.frozen_config import (
    FrozenSystemConfig,
    PaidDispatchBlockedError,
    RoleModelConfig,
)
from integration.live_project_auth import LiveAuthorizationError
from integration.project_store import (
    HOLD_REQUESTED,
    ProjectNotComplete,
    ProjectStateStore,
    assert_human_actor,
    is_clarification_gate_type,
    utc_now_iso,
)
from integration.project_verifier import (
    IsolatedProjectVerifier,
    IsolationUnavailable,
    ProjectVerificationContract,
    ProjectVerificationResult,
    compute_extracted_file_hashes,
    compute_text_sha256,
    path_matches_exclude_patterns,
    resolve_contained_workspace_path,
    resolve_scoped_test_files_from_commands,
    rollback_promoted_files,
)
from runner.r3_policy import (
    AttemptObservation,
    AttemptOutcome,
    AvailabilityStatus,
    BLOCKED_AVAILABILITY_STATUSES,
    R3_REQUIRED_FRESH_ATTEMPTS,
    classify_provider_attempt_outcome,
    evaluate_availability_state,
)
from integration.role_names import ARCHITECT, GUIDE

DEFAULT_HUMAN_DECISION_TIMEOUT_SECONDS: float = 300.0  # 5 minutes
DEFAULT_LUNA_CONTEXT_BUDGET_BYTES: int = 30_000

LUNA_ESCALATION_PREFIX = "[[ESCALATE_TO_SOL:"
_LUNA_ESCALATION_RE = re.compile(r"^\s*\[\[ESCALATE_TO_SOL:\s*(.*?)\s*\]\]", re.DOTALL)


class ContextBudgetExceededError(ValueError):
    """Raised fail-closed when workspace-derived planning context exceeds its aggregate UTF-8 byte budget."""

    def __init__(self, message: str, *, details: Dict[str, Any]) -> None:
        super().__init__(message)
        self.error_code = "LUNA_CONTEXT_BUDGET_EXCEEDED"
        self.details = dict(details)

_EXTRA_SECRET_RE = re.compile(
    r"(?i)((?:api[_-]?key|x-api-key|authorization|secret|token|password)\s*[:=]\s*)(['\"]?[^\s,;'\"]{4,}['\"]?)"
)

FORBIDDEN_PLAN_PRIVILEGE_FLAGS = (
    "skip_verification",
    "auto_approve_human_gates",
    "enable_disabled_fallbacks",
    "release_global_rejection_hold",
    "authorize_recovery",
    "override_frozen_models",
    "enable_paid_dispatch",
    "external_agent_kind",
    "raw_shell_command",
    "shell_command",
    "dangerously_skip_permissions",
    "dangerously_bypass_approvals_and_sandbox",
    "bypass_sandbox",
    "allow_git_commit",
    "allow_git_push",
    "switch_account",
)


def _iso_epoch(value: str) -> float:
    """Seconds since the epoch for a stored UTC time ("...Z" or "+00:00"); 0.0 when it cannot be read."""
    from datetime import datetime, timezone

    try:
        dt = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
    except ValueError:
        return 0.0
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def redact_incident_text(text: Any) -> str:
    """Redacts API keys, Bearer tokens, and auth/key=value patterns for support-ready reports."""
    cleaned = redact_sensitive_text(text or "")
    cleaned = _EXTRA_SECRET_RE.sub(r"\1<REDACTED_CREDENTIAL>", cleaned)
    return cleaned


def build_redacted_support_incident_report(
    *,
    project_id: str,
    role: str,
    model_id: str,
    quality_rank: int,
    availability_status: str,
    failover_model_id: Optional[str],
    disabled_conditional_fallback: Optional[str],
    attempt_history: Sequence[Dict[str, Any]],
    preserved_task_id: Optional[str],
    preserved_checkpoint_id: Optional[str],
    unresolved_liability_ids: Sequence[str],
) -> Dict[str, Any]:
    """Produces a credential-redacted, FloodGate-support-ready model incident report."""
    sanitized_attempts: List[Dict[str, Any]] = []
    for a in attempt_history:
        sanitized_attempts.append({
            "attempt_id": redact_incident_text(a.get("attempt_id")),
            "round_index": a.get("round_index"),
            "timestamp_utc": a.get("timestamp_utc"),
            "http_status": a.get("http_status"),
            "outcome": a.get("outcome"),
            "provider_request_id": redact_incident_text(a.get("provider_request_id")) if a.get("provider_request_id") else None,
            "error_summary": redact_incident_text(a.get("error_message") or a.get("reason") or ""),
        })
    return {
        "report_type": "FLOODGATE_SUPPORT_INCIDENT_REPORT",
        "generated_at_utc": utc_now_iso(),
        "project_id": project_id,
        "role": role,
        "model_id": model_id,
        "quality_rank": quality_rank,
        "availability_status": availability_status,
        "r3_required_fresh_attempts": R3_REQUIRED_FRESH_ATTEMPTS,
        "recorded_attempt_count": len(sanitized_attempts),
        "attempts": sanitized_attempts,
        "failover_activated": failover_model_id is not None,
        "failover_model_id": failover_model_id,
        "blocked_without_fallback": failover_model_id is None,
        "disabled_conditional_fallback": disabled_conditional_fallback,
        "disabled_conditional_fallback_dispatched": False,
        "preserved_task_id": preserved_task_id,
        "preserved_checkpoint_id": preserved_checkpoint_id,
        "unresolved_financial_liability_ids": list(unresolved_liability_ids),
        "redaction_applied": True,
        "credentials_included": False,
    }


@dataclass(frozen=True)
class WorkflowTransportResponse:
    """Single model invocation response with explicit provenance tracking."""

    model_id: str
    attempt_id: str
    http_status: Optional[int]
    completed: bool
    response_text: str = ""
    response_origin: str = "SIMULATED_OFFLINE_FIXTURE"
    source_reference: Optional[str] = None
    error_message: Optional[str] = None
    provider_request_id: Optional[str] = None
    is_live_paid_call: bool = False
    catalog_available: bool = True
    endpoint_supported: bool = True
    standard_tariff_verified: bool = True
    reserved_micro_usd: int = 0
    actual_billed_micro_usd: Optional[int] = None
    live_grant_id: Optional[str] = None
    external_outcome_already_recorded: bool = False
    external_outcome_id: Optional[str] = None
    transport_diagnostics: Optional[Dict[str, Any]] = None


class WorkflowModelTransport(Protocol):
    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
    ) -> WorkflowTransportResponse:
        ...


def validate_sol_plan(
    raw_plan_text: str,
    contract: ProjectVerificationContract,
) -> Tuple[bool, Optional[List[Dict[str, Any]]], List[str]]:
    """Deterministic validation of Sol's task plan (schema, DAG, scope, role separation, auth gates)."""
    errors: List[str] = []
    cleaned = (raw_plan_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3].strip()
    try:
        doc = json.loads(cleaned)
    except Exception as exc:
        return False, None, [f"PLAN_JSON_INVALID:{exc}"]

    if not isinstance(doc, dict) or not isinstance(doc.get("tasks"), list) or not doc["tasks"]:
        return False, None, ["PLAN_SCHEMA_INVALID:top-level 'tasks' must be a non-empty list"]

    # Reject any attempt by a model to self-grant permissions or bypass verification/gates/holds
    for flag in FORBIDDEN_PLAN_PRIVILEGE_FLAGS:
        if doc.get(flag):
            return False, None, [f"PRIVILEGE_ESCALATION_BLOCKED:model cannot set '{flag}' or grant itself permissions"]

    tasks: List[Dict[str, Any]] = []
    seen_ids = set()
    for idx, raw_t in enumerate(doc["tasks"]):
        if not isinstance(raw_t, dict):
            errors.append(f"TASK_SCHEMA_INVALID:index_{idx}")
            continue
        for flag in FORBIDDEN_PLAN_PRIVILEGE_FLAGS:
            if raw_t.get(flag):
                errors.append(f"PRIVILEGE_ESCALATION_BLOCKED:task_{idx}:{flag}")
        tid = str(raw_t.get("task_id") or "").strip()
        title = str(raw_t.get("title") or "").strip()
        desc = str(raw_t.get("description") or "").strip()
        role = str(raw_t.get("assigned_role") or "").strip().lower()
        deps = list(raw_t.get("dependencies") or [])
        scope = list(raw_t.get("scope_paths") or [])
        prereqs = list(raw_t.get("prerequisites") or [])
        req_approval = bool(raw_t.get("requires_human_approval", False))
        gate_type = raw_t.get("approval_gate_type")
        raw_rec_agent = raw_t.get("recommended_execution_agent")
        rec_agent: Optional[str] = None
        if raw_rec_agent is not None and str(raw_rec_agent).strip():
            rec_agent = str(raw_rec_agent).strip().lower()
            if rec_agent not in EXTERNAL_EXECUTOR_KINDS + ("sol",):
                errors.append(
                    f"INVALID_RECOMMENDED_EXECUTION_AGENT:{tid}:{rec_agent}:allowed={EXTERNAL_EXECUTOR_KINDS + ('sol',)}"
                )
            elif role == "luna":
                errors.append(
                    f"LUNA_CANNOT_DIRECT_EXECUTION_AGENT:{tid}:{GUIDE} bridge tasks cannot specify recommended_execution_agent"
                )

        if not tid or not title or not desc:
            errors.append(f"TASK_MISSING_FIELDS:{tid or idx}")
            continue
        if tid in seen_ids:
            errors.append(f"DUPLICATE_TASK_ID:{tid}")
            continue
        seen_ids.add(tid)
        if role not in ("sol", "luna"):
            errors.append(f"INVALID_ROLE:{tid}:{role}")
        if role == "sol" and not scope:
            errors.append(f"MISSING_SCOPE_PATHS:{tid}")
        if role == "luna" and scope:
            errors.append(
                f"LUNA_CANNOT_OWN_ENGINEERING_FILES:{tid}:{GUIDE} is a communication/handoff bridge and cannot own workspace file modifications"
            )
        for sp in scope:
            ok_p, reason_p = contract.path_is_permitted(str(sp))
            if not ok_p:
                errors.append(f"TASK_SCOPE_VIOLATION:{tid}:{reason_p}")
        # Deterministic enforcement: touching a human-auth-trigger path MUST require human approval!
        mandatory_gate = contract.required_human_gate_for_paths(scope)
        if mandatory_gate is not None:
            if not req_approval:
                errors.append(
                    f"MISSING_MANDATORY_HUMAN_APPROVAL:{tid}:scope touches '{mandatory_gate}' trigger"
                )
            elif not gate_type:
                gate_type = mandatory_gate

        tasks.append({
            "task_id": tid,
            "title": title,
            "description": desc,
            "assigned_role": role,
            "dependencies": [str(d) for d in deps],
            "scope_paths": [str(s) for s in scope],
            "prerequisites": [str(p) for p in prereqs],
            "requires_human_approval": req_approval,
            "approval_gate_type": str(gate_type) if gate_type else None,
            "recommended_execution_agent": rec_agent,
        })

    # Verify dependency existence and DAG acyclicity (Kahn's algorithm)
    indeg = {t["task_id"]: 0 for t in tasks}
    adj: Dict[str, List[str]] = {t["task_id"]: [] for t in tasks}
    for t in tasks:
        tid = t["task_id"]
        for d in t["dependencies"]:
            if d == tid:
                errors.append(f"SELF_DEPENDENCY:{tid}")
            elif d not in seen_ids:
                errors.append(f"UNKNOWN_DEPENDENCY:{tid}->{d}")
            else:
                adj[d].append(tid)
                indeg[tid] += 1

    if not errors:
        q = deque(tid for tid, deg in indeg.items() if deg == 0)
        visited = 0
        while q:
            cur = q.popleft()
            visited += 1
            for nxt in adj[cur]:
                indeg[nxt] -= 1
                if indeg[nxt] == 0:
                    q.append(nxt)
        if visited != len(tasks):
            errors.append("DAG_CYCLE_DETECTED")

    if errors:
        return False, None, errors
    return True, tasks, []


# Backwards-compatible alias for existing callers/imports
validate_luna_plan = validate_sol_plan


# Returned by ensure_validated_plan when a Notion/backlog-driven project (empty objective) has no queued work.
NO_QUEUED_WORK_MARKER = "NO_QUEUED_WORK"


class ProjectApprovalEnded(RuntimeError):
    """The owner withdrew (or replaced) the approval this work depends on. Nothing further may start for it."""

    def __init__(self, reason: str, *, task_id: str = "") -> None:
        super().__init__(f"PROJECT_APPROVAL_ENDED: {reason}")
        self.reason = reason
        self.task_id = task_id


class UnresolvedPaidLiability(RuntimeError):
    """An earlier paid request has an unknown charge, so no further request may be sent until a person settles it."""

    def __init__(self, outcome_ids: Sequence[str], *, task_id: str = "") -> None:
        super().__init__(
            f"UNRESOLVED_PAID_LIABILITY: no request was sent, because the charge for {', '.join(outcome_ids)} is not confirmed."
        )
        self.outcome_ids = list(outcome_ids)
        self.task_id = task_id


class LunaSolWorkflowEngine:
    """Persistent, R3-enforced Sol Principal Intelligence & Luna Bridge workflow orchestrator."""

    def __init__(
        self,
        *,
        config: FrozenSystemConfig,
        store: ProjectStateStore,
        transport: WorkflowModelTransport,
        verifier: Optional[IsolatedProjectVerifier] = None,
        clock_fn: Callable[[], float] = time.time,
        sleep_fn: Callable[[float], None] = lambda _s: None,
        human_decision_timeout_seconds: float = DEFAULT_HUMAN_DECISION_TIMEOUT_SECONDS,
        replay_only: bool = True,
        allow_authorized_live_project_dispatch: bool = False,
        operator_boundary: Optional[Any] = None,
        require_trusted_operator_proof: bool = False,
        after_verification_before_promotion_hook: Optional[Callable[[Dict[str, Any]], None]] = None,
        promotion_after_file_hook: Optional[Callable[[int, str, Path], None]] = None,
        after_promotion_before_commit_hook: Optional[Callable[[Dict[str, Any]], None]] = None,
        external_agent_controller: Optional[Any] = None,
        default_external_agent_kind: Optional[str] = None,
        task_external_agent_map: Optional[Dict[str, str]] = None,
        sol_review_external_agent_output: bool = True,
        sol_post_execution_evaluation: bool = True,
        external_agent_fallback_order: Optional[Sequence[str]] = None,
        enable_automatic_agent_handoff: bool = False,
        auto_probe_agent_after_reset_window: bool = False,
        enable_executor_routing: bool = False,
        executor_model_pins: Optional[Dict[str, str]] = None,
        executor_preference_order: Optional[Sequence[str]] = None,
        executor_quota_reserve: Optional[float] = None,
        cross_project_evidence_dbs: Optional[Sequence[Path]] = None,
    ) -> None:
        self.config = config
        self.store = store
        self.transport = transport
        self.verifier = verifier or IsolatedProjectVerifier()
        self.clock_fn = clock_fn or time.time
        self.sleep_fn = sleep_fn
        self.human_decision_timeout_seconds = float(human_decision_timeout_seconds)
        self.replay_only = replay_only
        self.allow_authorized_live_project_dispatch = allow_authorized_live_project_dispatch
        self.operator_boundary = operator_boundary
        self.require_trusted_operator_proof = require_trusted_operator_proof
        self.after_verification_before_promotion_hook = after_verification_before_promotion_hook
        self.promotion_after_file_hook = promotion_after_file_hook
        self.after_promotion_before_commit_hook = after_promotion_before_commit_hook
        # Set by the worker: says why a work item is no longer what the owner approved in Notion (None if it still is).
        self.source_check: Optional[Callable[[Dict[str, Any]], Optional[Dict[str, str]]]] = None
        self.external_agent_controller = external_agent_controller
        self.default_external_agent_kind = default_external_agent_kind
        self.task_external_agent_map = dict(task_external_agent_map or {})
        self.sol_review_external_agent_output = bool(sol_review_external_agent_output)
        self.sol_post_execution_evaluation = bool(sol_post_execution_evaluation)
        self.external_agent_fallback_order = tuple(
            str(k).strip().lower() for k in (external_agent_fallback_order or ()) if str(k).strip()
        )
        self.enable_automatic_agent_handoff = bool(enable_automatic_agent_handoff) or (
            len(self.external_agent_fallback_order) >= 2
        )
        self.auto_probe_agent_after_reset_window = bool(auto_probe_agent_after_reset_window)
        # Task-specific executor/model choice (integration/executor_routing.py). Off: the earlier fixed order applies.
        self.enable_executor_routing = bool(enable_executor_routing)
        self.executor_model_pins = {str(k): str(v) for k, v in (executor_model_pins or {}).items() if v}
        # Only an explicit owner order; the signed policy's (alphabetical) agent list is not a preference.
        self.executor_preference_order = tuple(str(k) for k in (executor_preference_order or ()) if str(k) in EXTERNAL_EXECUTOR_KINDS)
        self._executor_probe_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        self.executor_quota_reserve = executor_quota_reserve
        # Other authorized projects' stores, read only for genuine executor evidence.
        self.cross_project_evidence_dbs = [Path(x) for x in (cross_project_evidence_dbs or ())]
        self._benchmark_evidence: Optional[List[Any]] = None
        self._active_routing: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self.live_api_dispatches = 0
        self._step_execution_policy_id: Dict[str, str] = {}  # the permission the current step started under
        self._preferred_next_task_by_project: Dict[str, str] = {}

    def _record_luna_bridge_event(
        self,
        *,
        project_id: str,
        event_type: str,
        payload: Dict[str, Any],
        conversation_id: Optional[str] = None,
        task_id: Optional[str] = None,
        message_id: Optional[str] = None,
    ) -> None:
        """Records a deterministic local Luna handoff/communication bridge event (ZERO paid inference)."""
        if not self.store.has_orchestrator_v2_schema():
            return
        enriched = {
            "bridge_role": "luna",
            "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
            "paid_luna_inference_used": False,
            **payload,
        }
        self.store.record_orchestrator_event(
            project_id=project_id,
            conversation_id=conversation_id,
            message_id=message_id,
            task_id=task_id,
            event_type=event_type,
            severity="INFO",
            payload=enriched,
        )

    def _configured_external_agents(self) -> List[str]:
        """Returns the ordered list of runtime-configured external coding agent kinds."""
        if self.external_agent_controller is None:
            return []
        ordered: List[str] = []
        for k in (
            ([self.default_external_agent_kind] if self.default_external_agent_kind else [])
            + list(self.external_agent_fallback_order)
            + list(self.task_external_agent_map.values())
        ):
            norm = str(k or "").strip().lower()
            if norm in EXTERNAL_EXECUTOR_KINDS and norm not in ordered:
                ordered.append(norm)
        return ordered

    def _authorized_execution_agents_for_planning(self, project_id: str) -> List[str]:
        """Derives read-only list of owner-authorized execution agents for Sol planning context."""
        pol = self.store.get_active_project_execution_policy(project_id)
        if pol is not None:
            pol_agents = [
                str(a).strip().lower()
                for a in (pol.get("approved_external_agents") or ())
                if str(a).strip().lower() in EXTERNAL_EXECUTOR_KINDS
            ]
            if pol_agents:
                return sorted(set(pol_agents))
        ext_g = self.store.get_active_external_agent_authorization(project_id)
        if ext_g is not None:
            g_agents = [
                str(a).strip().lower()
                for a in (ext_g.get("approved_agent_kinds") or ())
                if str(a).strip().lower() in EXTERNAL_EXECUTOR_KINDS
            ]
            if g_agents:
                return sorted(set(g_agents))
        return self._configured_external_agents()

    def _collect_owner_conversation_context_for_planning(
        self,
        project_id: str,
        *,
        max_messages: int = 10,
        max_chars: int = 6000,
    ) -> List[Dict[str, Any]]:
        """Collects bounded, redacted recent owner/Sol conversation turns for Luna -> Sol planning handoff."""
        try:
            convs = self.store.list_conversations(project_id)
        except Exception:
            return []
        if not convs:
            return []
        # Take the most recently updated conversation for this project
        convs_sorted = sorted(
            convs,
            key=lambda c: str(c.get("updated_at_utc") or c.get("created_at_utc") or ""),
            reverse=True,
        )
        msgs = self.store.list_conversation_messages(
            convs_sorted[0]["conversation_id"], project_id=project_id, limit=max_messages
        )
        out: List[Dict[str, Any]] = []
        used_chars = 0
        for m in msgs:
            srole = str(m.get("sender_role") or "")
            if srole not in ("owner", "sol"):
                continue
            txt = redact_incident_text(str(m.get("content_text") or "")).strip()
            if not txt:
                continue
            rem = max_chars - used_chars
            if rem <= 0:
                break
            clipped = txt[:rem]
            used_chars += len(clipped)
            out.append({
                "message_id": m.get("message_id"),
                "sender_role": srole,
                "content": clipped,
                "created_at_utc": m.get("created_at_utc"),
            })
        return out

    def _resolve_runtime_external_agent(
        self,
        task_id: str,
        assigned_role: str,
        *,
        task: Optional[Dict[str, Any]] = None,
    ) -> Optional[str]:
        """Deterministically resolves whether an engineering task delegates to an external coding agent.

        Runtime authorization and configuration always bound execution: Sol's validated plan may
        recommend `codex`, `claude_code` or `antigravity` strictly within the runtime-configured / owner-authorized
        external agent set, and can NEVER grant or expand permissions to an unconfigured agent.
        """
        if self.external_agent_controller is None or assigned_role != "sol":
            return None
        if task_id in self.task_external_agent_map:
            return self.task_external_agent_map[task_id]
        runtime_allowed = set(self._configured_external_agents())
        if task is not None:
            rec = str(task.get("recommended_execution_agent") or "").strip().lower()
            if rec in EXTERNAL_EXECUTOR_KINDS and rec in runtime_allowed:
                return rec
        if self.default_external_agent_kind:
            return self.default_external_agent_kind
        if self.external_agent_fallback_order:
            return self.external_agent_fallback_order[0]
        return None

    def _get_candidate_external_agents_for_task(
        self,
        task_id: str,
        assigned_role: str,
        *,
        task: Optional[Dict[str, Any]] = None,
    ) -> List[str]:
        """Returns ordered candidate external agent kinds for a task (preference order first)."""
        preferred = self._resolve_runtime_external_agent(task_id, assigned_role, task=task)
        if preferred is None:
            return []
        if self.enable_executor_routing:
            # Every registered executor is considered; the router excludes the unauthorized ones and says why.
            pool_r: List[str] = [preferred]
            for k in list(self._configured_external_agents()) + sorted(getattr(self.external_agent_controller, "adapters", {}).keys()):
                if k in EXTERNAL_EXECUTOR_KINDS and k not in pool_r:
                    pool_r.append(k)
            return pool_r
        if not self.enable_automatic_agent_handoff:
            return [preferred]
        ordered: List[str] = [preferred]
        pool: List[str] = []
        if self.default_external_agent_kind:
            pool.append(self.default_external_agent_kind)
        if self.external_agent_fallback_order:
            pool.extend(self.external_agent_fallback_order)
        if pool:
            for k in pool:
                if k and k not in ordered:
                    ordered.append(k)
        else:
            for k in sorted(getattr(self.external_agent_controller, "adapters", {}).keys()):
                if k not in ordered:
                    ordered.append(k)
        return ordered

    def _select_available_authorized_external_agent(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        task_id: str,
        assigned_role: str,
        exclude_agents: Sequence[str] = (),
        task: Optional[Dict[str, Any]] = None,
        contract: Optional[Any] = None,
        trigger: str = "TASK_START",
    ) -> Tuple[Optional[str], List[Dict[str, Any]]]:
        """Selects the highest-preference external agent that is BOTH operationally available AND grant-authorized.

        With executor routing on, every candidate is checked the same way and `executor_routing.route_task` chooses
        among the eligible ones; the decision is stored and its model is used for the run.

        NEVER consumes a grant run slot and NEVER renews/circumvents owner authorization grants.
        """
        from integration.live_project_auth import LiveAuthorizationError, verify_external_agent_grant_for_run

        candidates = self._get_candidate_external_agents_for_task(task_id, assigned_role, task=task)
        excluded = set(exclude_agents)
        diagnostics: List[Dict[str, Any]] = []
        proj = self.store.get_project(project_id)
        ctl = self.external_agent_controller
        if ctl is None or proj is None:
            return None, [{"reason": "EXTERNAL_AGENT_CONTROLLER_OR_PROJECT_MISSING"}]

        active_grant = self.store.get_active_external_agent_authorization(project_id)
        cum_runs = self.store.get_project_cumulative_external_runs(project_id)
        now_epoch = float(self.clock_fn())

        routing_facts: List[Any] = []

        def _fact(kind_f: str, *, reason: Optional[str] = None, authorized: bool = True, registered: bool = True,
                  binary: bool = True, av_row: Optional[Dict[str, Any]] = None) -> None:
            if not self.enable_executor_routing:
                return
            from integration.executor_routing import ExecutorFacts

            probe = self._probe_executor_for_routing(kind_f) if (registered and binary and authorized and reason is None and av_row is None) else {}
            routing_facts.append(ExecutorFacts(
                agent_kind=kind_f, authorized=authorized, registered=registered, binary_present=binary,
                availability_status=str((av_row or {}).get("status") or "AVAILABLE"),
                availability_detail=str((av_row or {}).get("reason") or ""),
                sign_in=str(probe.get("sign_in") or "NOT_CHECKED"),
                models=tuple(probe["models"]) if probe.get("models") is not None else None,
                models_verified_for_account=bool(probe.get("models_verified_for_account")),
                excluded_reason=reason or probe.get("excluded_reason"),
                model_quota=probe.get("model_quota"),
                quota_checked_at=probe.get("quota_checked_at"),
            ))

        for kind in candidates:
            if kind in excluded:
                diagnostics.append({"agent_kind": kind, "eligible": False, "reason": "EXCLUDED_AFTER_PRIOR_ATTEMPT"})
                _fact(kind, reason="EXCLUDED_AFTER_PRIOR_ATTEMPT")
                continue
            if kind not in ctl.adapters:
                diagnostics.append({"agent_kind": kind, "eligible": False, "reason": "ADAPTER_NOT_REGISTERED"})
                _fact(kind, registered=False)
                continue
            av = self.store.get_external_agent_availability(project_id, kind)
            if av is not None and self._unavailability_was_the_earlier_accounts(ctl, kind, av):
                # The owner switched this executor to another account after the limit (or missing sign-in) was recorded. It
                # belonged to the earlier account; the new account is checked on its own (its own limits still apply).
                diagnostics.append({"agent_kind": kind, "note": "USAGE_LIMIT_FROM_EARLIER_ACCOUNT_NOT_APPLIED",
                                    "detail": av.get("reason") or ""})
                av = None
            if av is not None and av["status"] in ("USAGE_LIMITED", "UNAVAILABLE", "RECOVERY_REQUESTED", "RECOVERY_VERIFIED"):
                diagnostics.append({
                    "agent_kind": kind,
                    "eligible": False,
                    "reason": f"AVAILABILITY_{av['status']}",
                    "detail": av.get("reason") or "",
                    "reset_hint": av.get("reset_hint"),
                    "reset_at_epoch": av.get("reset_at_epoch"),
                })
                _fact(kind, av_row=av)
                continue
            if ctl.require_owner_authorization:
                if ctl.operator_boundary is None:
                    diagnostics.append({"agent_kind": kind, "eligible": False, "reason": "MISSING_OPERATOR_BOUNDARY"})
                    _fact(kind, authorized=False)
                    continue
                try:
                    verify_external_agent_grant_for_run(
                        grant=active_grant,
                        boundary=ctl.operator_boundary,
                        project_id=project_id,
                        workspace_dir=workspace_dir,
                        agent_kind=kind,
                        current_plan_revision=int(proj["plan_revision"]),
                        current_plan_hash=str(proj["plan_hash"]),
                        project_cumulative_runs=cum_runs,
                        now_epoch=now_epoch,
                    )
                except LiveAuthorizationError as exc:
                    diagnostics.append({
                        "agent_kind": kind,
                        "eligible": False,
                        "reason": "OWNER_AUTHORIZATION_DENIED",
                        "detail": str(exc),
                    })
                    _fact(kind, authorized=False)
                    continue
            adapter = ctl.adapters[kind]
            bin_path = adapter.binary_path()
            if not bin_path or not Path(bin_path).exists():
                self.store.upsert_external_agent_availability(
                    project_id=project_id,
                    agent_kind=kind,
                    status="UNAVAILABLE",
                    preferred_rank=candidates.index(kind) + 1,
                    reason=f"EXTERNAL_AGENT_BINARY_MISSING: {kind!r} binary not found",
                )
                diagnostics.append({"agent_kind": kind, "eligible": False, "reason": "EXTERNAL_AGENT_BINARY_MISSING"})
                _fact(kind, binary=False)
                continue
            if self.enable_executor_routing:
                _fact(kind)
                continue
            diagnostics.append({"agent_kind": kind, "eligible": True, "reason": "AVAILABLE_AND_AUTHORIZED"})
            return kind, diagnostics

        if self.enable_executor_routing:
            return self._route_and_record(
                project_id=project_id, workspace_dir=workspace_dir, task_id=task_id, task=task, facts=routing_facts,
                contract=contract, trigger=trigger, diagnostics=diagnostics,
            )
        return None, diagnostics

    @classmethod
    def _unavailability_was_the_earlier_accounts(cls, ctl: Any, kind: str, av: Optional[Dict[str, Any]]) -> bool:
        """A usage limit or a missing sign-in recorded before the owner's switch says nothing about the account in use now."""
        if av is None:
            return False
        account_bound = av["status"] == "USAGE_LIMITED" or (
            av["status"] == "UNAVAILABLE" and "SUBSCRIPTION_AUTH_REQUIRED" in str(av.get("reason") or ""))
        return account_bound and cls._usage_limit_is_from_earlier_account(ctl, kind, av)

    @staticmethod
    def _usage_limit_is_from_earlier_account(ctl: Any, kind: str, av: Dict[str, Any]) -> bool:
        """True only when the owner activated a different account for `kind` after this usage limit was recorded."""
        activated_at_fn = getattr(ctl, "account_activated_at", None)
        if not callable(activated_at_fn):
            return False
        try:
            activated_at = activated_at_fn(kind)
        except Exception:  # an unreadable account file never lifts a limit
            return False
        recorded = str(av.get("updated_at_utc") or "")
        return bool(activated_at and recorded and _iso_epoch(str(activated_at)) > _iso_epoch(recorded))

    def _probe_executor_for_routing(self, kind: str, *, ttl_seconds: float = 300.0) -> Dict[str, Any]:
        """Sign-in and model list for one executor, from zero-inference CLI checks only; cached briefly. The cache is
        keyed by the owner's active account, so an account switch or disconnect refreshes it at once."""
        now = float(self.clock_fn())
        ctl = self.external_agent_controller
        token_fn = getattr(ctl, "account_generation_token", None)
        try:
            acct_token = str(token_fn(kind)) if callable(token_fn) else ""
        except Exception:
            acct_token = "unreadable"
        cache_key = f"{kind}|{acct_token}"
        hit = self._executor_probe_cache.get(cache_key)
        if hit is not None and now - hit[0] < ttl_seconds:
            return hit[1]
        out: Dict[str, Any] = {"sign_in": "NOT_CHECKED", "models": None, "models_verified_for_account": False}
        health = ctl.probe_agent_operational_health(kind)
        reason = str(health.get("reason") or "")
        if health.get("available"):
            out["sign_in"] = "VERIFIED" if getattr(ctl, "require_subscription_auth", False) else "NOT_CHECKED"
        elif "UNVERIFIABLE" in reason:
            out["sign_in"] = "UNVERIFIABLE"
        elif "SUBSCRIPTION_AUTH_REQUIRED" in reason:
            out["sign_in"] = "NOT_SIGNED_IN"
        else:
            out["excluded_reason"] = "HEALTH_CHECK_FAILED: " + redact_incident_text(reason)[:200]
        probe_models = getattr(ctl, "list_models_for_routing", None)
        lm: Dict[str, Any] = {"ok": False}
        if callable(probe_models) and out["sign_in"] == "VERIFIED":
            try:
                lm = probe_models(kind)  # inside the sandbox, with the profile real runs use
            except Exception as exc:  # a failed list never invents models
                lm = {"ok": False, "models": [], "error": str(exc)}
            if lm.get("ok"):
                out["models"] = [m["model_id"] for m in lm.get("models") or []]
                out["models_verified_for_account"] = True
                out["model_quota"] = lm.get("quota")
                out["quota_checked_at"] = lm.get("quota_checked_at")
            out["model_list_source"] = lm.get("source") or "sandbox probe"
        out["account_token"] = acct_token
        self._executor_probe_cache = {k: v for k, v in self._executor_probe_cache.items() if not k.startswith(kind + "|")}
        self._executor_probe_cache[cache_key] = (now, out)
        return out

    def _route_and_record(
        self, *, project_id: str, workspace_dir: Path, task_id: str, task: Optional[Dict[str, Any]], facts: List[Any],
        contract: Optional[Any], trigger: str, diagnostics: List[Dict[str, Any]],
    ) -> Tuple[Optional[str], List[Dict[str, Any]]]:
        from integration.executor_routing import DEFAULT_QUOTA_RESERVE, route_task

        if contract is None:
            try:
                contract = ProjectVerificationContract.from_json_file(Path(workspace_dir) / "verification_contract.json")
            except Exception:
                contract = None
        # An unreadable contract never widens access: no outside executor then.
        privacy = str(getattr(contract, "executor_privacy", "standard") or "standard") if contract is not None else "no_external_executors"
        t = dict(task or self.store.get_task(project_id, task_id) or {"task_id": task_id})
        order = list(self.executor_preference_order)
        decision = route_task(
            task=t, executors=facts, evidence=self._genuine_executor_evidence(project_id), benchmark=self._benchmark(),
            preference_order=order, pinned_models=self.executor_model_pins, executor_privacy=privacy, trigger=trigger,
            quota_reserve=DEFAULT_QUOTA_RESERVE if self.executor_quota_reserve is None else float(self.executor_quota_reserve),
        )
        row = self.store.record_executor_routing_decision(project_id=project_id, decision=decision, trigger=trigger)
        self._active_routing[(project_id, task_id)] = row
        self.store.record_orchestrator_event(
            project_id=project_id, task_id=task_id, event_type="EXECUTOR_ROUTING_DECISION", severity="INFO",
            payload={"decision_id": row["decision_id"], "chosen_agent_kind": decision["chosen_agent_kind"],
                     "chosen_model_id": decision["chosen_model_id"], "basis": decision["basis"],
                     "provisional": decision["provisional"], "explanation": decision["explanation"]},
        ) if self.store.has_orchestrator_v2_schema() else None
        diag = [{"agent_kind": c["agent_kind"], "eligible": c["eligible"],
                 "reason": "ROUTED_ELIGIBLE" if c["eligible"] else ";".join(c["exclusion_reasons"])} for c in decision["candidates"]]
        diag.append({"routing_decision_id": row["decision_id"], "basis": decision["basis"], "explanation": decision["explanation"]})
        return decision["chosen_agent_kind"], diag

    def _benchmark(self) -> List[Any]:
        if self._benchmark_evidence is None:
            from integration.executor_routing import load_benchmark_evidence

            self._benchmark_evidence = load_benchmark_evidence(Path(__file__).resolve().parent.parent)
        return self._benchmark_evidence

    def _genuine_executor_evidence(self, project_id: str) -> List[Any]:
        """Verified outcomes of real installed-CLI runs only, from this project and the owner's other authorized projects
        (opened read-only). Simulated runs and test doubles never count."""
        from integration.executor_routing import evidence_from_store_rows

        out = evidence_from_store_rows(self.store.list_executor_routing_decisions(project_id),
                                       self.store.list_external_agent_runs(project_id))
        own = Path(self.store.db_path).resolve() if getattr(self.store, "db_path", None) else None
        for db in self.cross_project_evidence_dbs:
            try:
                if own is not None and Path(db).resolve() == own:
                    continue
                conn = sqlite3.connect(f"file:{Path(db)}?mode=ro", uri=True, timeout=2)
                conn.row_factory = sqlite3.Row
                try:
                    decs = [dict(r) for r in conn.execute("SELECT * FROM executor_routing_decisions")]
                    runs = [dict(r) for r in conn.execute("SELECT * FROM external_agent_runs")]
                finally:
                    conn.close()
            except sqlite3.Error:
                continue  # a project without routing records (or unreadable) adds nothing
            out.extend(evidence_from_store_rows(decs, runs, source_label=f"{Path(db).parent.name}:"))
        return out

    def _last_run_was_interrupted(self, project_id: str, task_id: str) -> bool:
        """True when this task's latest outside-executor run was cut off by a stop of Deciplain (recorded CRASHED on restart)."""
        try:
            runs = self.store.list_external_agent_runs(project_id, task_id=task_id)
        except Exception:
            return False
        return bool(runs) and runs[-1].get("status") == "CRASHED"

    def _routing_spec_fields(self, project_id: str, task_id: str, agent_kind: str) -> Dict[str, Any]:
        """Model and decision id for the run, only when the stored decision chose this very executor."""
        row = self._active_routing.get((project_id, task_id))
        if not self.enable_executor_routing or row is None or row.get("chosen_agent_kind") != agent_kind:
            return {}
        return {"model_override": row.get("chosen_model_id") or None, "extra_metadata": {"routing_decision_id": row["decision_id"]}}

    def _record_routing_outcome(self, project_id: str, task_id: str, *, outcome: str, detail: str = "", run_id: Optional[str] = None) -> None:
        row = self._active_routing.get((project_id, task_id))
        if row is not None:
            self.store.update_executor_routing_outcome(row["decision_id"], outcome=outcome, detail=detail, run_id=run_id)

    def verify_external_agent_recovery(
        self,
        *,
        project_id: str,
        agent_kind: str,
        verified_by: str,
        operator_proof: Optional[Any] = None,
        note: str = "",
    ) -> Dict[str, Any]:
        """Verifies legitimate operational availability of a previously unavailable external coding agent (0 inference).

        Refuses to claim availability if a documented usage-limit reset window has not yet elapsed.
        Marks RECOVERY_VERIFIED with pending safe-boundary restoration (NEVER interrupts an in-flight task).
        """
        if self.external_agent_controller is None:
            raise RuntimeError("EXTERNAL_AGENT_CONTROLLER_NOT_CONFIGURED")
        actor = self._verify_privileged_operator(
            actor=verified_by,
            action="verify_external_agent_recovery",
            target_id=f"{project_id}:{agent_kind}",
            operator_proof=operator_proof,
        )
        av = self.store.get_external_agent_availability(project_id, agent_kind)
        if (
            av is not None and av["status"] == "USAGE_LIMITED" and av.get("reset_at_epoch") is not None
            and not self._unavailability_was_the_earlier_accounts(self.external_agent_controller, agent_kind, av)
        ):
            now_ep = float(self.clock_fn())
            if now_ep < float(av["reset_at_epoch"]):
                raise RuntimeError(
                    f"USAGE_LIMIT_RESET_WINDOW_NOT_ELAPSED: {agent_kind!r} reset_at_epoch={av['reset_at_epoch']:.1f} "
                    f"> now={now_ep:.1f}. Quota limits are never circumvented."
                )
        health = self.external_agent_controller.probe_agent_operational_health(agent_kind)
        if not health.get("available"):
            raise RuntimeError(
                f"EXTERNAL_AGENT_RECOVERY_PROBE_FAILED: {agent_kind!r} is still unavailable ({health.get('reason')})."
            )
        updated = self.store.mark_external_agent_recovery_verified(
            project_id=project_id,
            agent_kind=agent_kind,
            verified_by=actor,
            verification_evidence=health,
            note=note or "Read-only sandbox binary & subscription-auth check passed",
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="EXTERNAL_AGENT_RECOVERY_VERIFIED",
            active_task_id=None,
            state_snapshot={
                "agent_kind": agent_kind,
                "verified_by": actor,
                "pending_preferred_restore": True,
                "health": health,
            },
        )
        self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="EXTERNAL_AGENT_RECOVERY_VERIFIED",
            severity="INFO",
            summary=(
                f"External agent '{agent_kind}' verified available by {actor}; "
                "scheduled for restoration at next safe task boundary."
            ),
            details={"agent_kind": agent_kind, "health": health},
        )
        return {"status": "RECOVERY_VERIFIED", "availability": updated, "health": health}

    def apply_safe_boundary_external_agent_restore(
        self, *, project_id: str, agent_kind: str
    ) -> Dict[str, Any]:
        """Restores a RECOVERY_VERIFIED external agent to AVAILABLE strictly at a safe task boundary."""
        res = self.store.restore_external_agent_at_safe_boundary(project_id, agent_kind)
        if res.get("restored"):
            self.store.record_checkpoint(
                project_id=project_id,
                phase="PREFERRED_EXTERNAL_AGENT_RESTORED_AT_SAFE_BOUNDARY",
                active_task_id=None,
                state_snapshot=res,
            )
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=None,
                alert_code="PREFERRED_EXTERNAL_AGENT_RESTORED",
                severity="INFO",
                summary=(
                    f"External agent '{agent_kind}' restored to AVAILABLE at safe task boundary; "
                    f"unblocked_tasks={res['unblocked_tasks']}."
                ),
                details=res,
            )
        return res

    def _apply_pending_external_agent_restorations_at_safe_boundary(self, project_id: str) -> List[Dict[str, Any]]:
        """Restores any RECOVERY_VERIFIED external agents (and elapsed-reset agents if enabled) at a safe task boundary."""
        if self.external_agent_controller is None:
            return []
        restored_list: List[Dict[str, Any]] = []
        now_ep = float(self.clock_fn())
        for av in self.store.list_external_agent_availability(project_id):
            kind = av["agent_kind"]
            if (
                self.auto_probe_agent_after_reset_window
                and av["status"] == "USAGE_LIMITED"
                and av.get("reset_at_epoch") is not None
                and now_ep >= float(av["reset_at_epoch"])
            ):
                health = self.external_agent_controller.probe_agent_operational_health(kind)
                if health.get("available"):
                    self.store.mark_external_agent_recovery_verified(
                        project_id=project_id,
                        agent_kind=kind,
                        verified_by="reset_window_verified",
                        verification_evidence=health,
                        note="Documented usage-limit reset window elapsed and read-only health check passed",
                        allow_reset_window_verified=True,
                    )
                    av = self.store.get_external_agent_availability(project_id, kind) or av
            if av.get("pending_preferred_restore") and av.get("status") == "RECOVERY_VERIFIED":
                res = self.apply_safe_boundary_external_agent_restore(project_id=project_id, agent_kind=kind)
                if res.get("restored"):
                    restored_list.append(res)
        return restored_list

    def _verify_privileged_operator(
        self,
        *,
        actor: str,
        action: str,
        target_id: str,
        operator_proof: Optional[Any],
    ) -> str:
        if self.require_trusted_operator_proof or operator_proof is not None:
            if self.operator_boundary is None:
                from integration.live_project_auth import OperatorAuthenticationError
                raise OperatorAuthenticationError(
                    f"Trusted operator boundary required for '{action}' on '{target_id}'."
                )
            return self.operator_boundary.verify_proof(
                operator_proof,
                expected_action=action,
                expected_target_id=target_id,
                expected_actor=actor,
            )
        return assert_human_actor(actor, action)

    def _assert_live_call_authorized(self, *, project_id: str, model_id: str, resp: WorkflowTransportResponse) -> None:
        if not resp.is_live_paid_call:
            return
        if self.replay_only or not self.allow_authorized_live_project_dispatch:
            raise PaidDispatchBlockedError(
                f"Paid live dispatch to {model_id!r} blocked (replay_only={self.replay_only}, "
                f"allow_authorized_live_project_dispatch={self.allow_authorized_live_project_dispatch})."
            )
        if not resp.live_grant_id or self.operator_boundary is None:
            raise PaidDispatchBlockedError(
                f"Paid live dispatch to {model_id!r} rejected: missing project-scoped live authorization grant or operator boundary."
            )
        from integration.live_project_auth import canonical_grant_signing_fields
        grants = self.store.list_live_project_authorizations(project_id)
        matched = next((g for g in grants if g["grant_id"] == resp.live_grant_id), None)
        if matched is None or not self.operator_boundary.verify_grant_signature(
            canonical_grant_signing_fields(matched), matched["grant_hmac_sha256"]
        ):
            raise PaidDispatchBlockedError(
                f"Paid live dispatch to {model_id!r} rejected: invalid or unverified live_grant_id {resp.live_grant_id!r}."
            )
        self.live_api_dispatches += 1

    # ---------------- Persistent R3 Dispatch & Incident Management ----------------

    def _is_role_blocked_without_available_route(self, project_id: str, role: str) -> bool:
        """Returns True if every enabled qualified model for `role` currently has an open incident."""
        role_cfg = self.config.get_role(role)
        enabled_chain = role_cfg.enabled_route_chain()
        if not enabled_chain:
            return True
        blocked_states = {AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value} | {
            s.value for s in BLOCKED_AVAILABILITY_STATUSES
        }
        for model in enabled_chain:
            rs = self.store.get_model_route_state(project_id, role_cfg.role, model.model_id)
            if rs is None:
                return False
            if rs["availability_status"] not in blocked_states or rs["active_incident_id"] is None:
                return False
        return True

    def _apply_pending_primary_restorations_at_safe_boundary(self, project_id: str) -> List[Dict[str, Any]]:
        """Restores any RECOVERY_VERIFIED Primary model ONLY at a safe task boundary."""
        restored_results: List[Dict[str, Any]] = []
        for role_name in ("luna", "sol"):
            role_cfg = self.config.get_role(role_name)
            rs = self.store.get_model_route_state(project_id, role_name, role_cfg.primary.model_id)
            if rs is not None and rs["pending_primary_restore"] and rs["recovery_status"] == "RECOVERY_VERIFIED":
                res = self.store.restore_primary_at_safe_boundary(
                    project_id=project_id,
                    role=role_name,
                    model_id=role_cfg.primary.model_id,
                )
                if res["restored"]:
                    self.store.record_checkpoint(
                        project_id=project_id,
                        phase="PRIMARY_RESTORED_AT_SAFE_BOUNDARY",
                        active_task_id=None,
                        state_snapshot=res,
                    )
                    self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=None,
                        alert_code="PRIMARY_MODEL_RESTORED",
                        severity="INFO",
                        summary=(
                            f"Primary model '{role_cfg.primary.model_id}' for role '{role_name}' restored "
                            f"at safe task boundary; unblocked tasks={res['unblocked_tasks']}."
                        ),
                        details=res,
                    )
                    restored_results.append(res)
        return restored_results

    def _invoke_transport_compat(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        authorize_dispatch: Optional[Callable[[], None]] = None,
    ) -> WorkflowTransportResponse:
        kwargs: Dict[str, Any] = {
            "role": role,
            "model": model,
            "turn_type": turn_type,
            "task_id": task_id,
            "attempt_index": attempt_index,
            "prompt_payload": prompt_payload,
        }
        optional_extras: Dict[str, Any] = {}
        if on_text_delta is not None:
            optional_extras["on_text_delta"] = on_text_delta
        if cancel_event is not None:
            optional_extras["cancel_event"] = cancel_event
        if register_cancel_hook is not None:
            optional_extras["register_cancel_hook"] = register_cancel_hook
        if authorize_dispatch is not None:
            optional_extras["authorize_dispatch"] = authorize_dispatch
        if optional_extras:
            try:
                sig = inspect.signature(self.transport.invoke)
                params = sig.parameters
                accepts_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values())
                for k, v in optional_extras.items():
                    # The check is only for a transport that names it; one that just forwards **kwargs may not know it.
                    if k in params or (accepts_var_kw and k != "authorize_dispatch"):
                        kwargs[k] = v
            except (TypeError, ValueError):
                pass
        return self.transport.invoke(**kwargs)

    def _dispatch_role_r3(
        self,
        *,
        project_id: str,
        role: str,
        turn_type: str,
        task_id: Optional[str],
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
    ) -> Tuple[Optional[WorkflowTransportResponse], bool, Optional[str]]:
        """Executes a role turn through frozen quality-ranked enabled routes under persistent R3.

        Persists attempt counters & incident history in SQLite, preserves quality ranking,
        switches to enabled qualified fallback where permitted, generates credential-redacted
        support-ready incident reports, and never dispatches disabled conditional fallbacks.
        """
        role_cfg = self.config.get_role(role)
        enabled_chain = role_cfg.enabled_route_chain()
        cond = role_cfg.conditional_fallback_candidate
        disabled_fb = cond.model_id if (cond and not cond.enabled) else None
        availability_states: Dict[str, str] = {}
        attempted_models: List[str] = []
        blocked_states = {AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value} | {
            s.value for s in BLOCKED_AVAILABILITY_STATUSES
        }

        for idx, model in enumerate(enabled_chain):
            quality_rank = idx + 1
            persisted = self.store.get_model_route_state(project_id, role_cfg.role, model.model_id)
            # If this model already has an OPEN unresolved incident, preserve its quality rank
            # and route directly to the next enabled fallback without resetting counters!
            if (
                persisted is not None
                and persisted["active_incident_id"] is not None
                and persisted["availability_status"] in blocked_states
            ):
                availability_states[model.model_id] = persisted["availability_status"]
                continue

            attempted_models.append(model.model_id)
            obs_list: List[AttemptObservation] = []
            # Rehydrate prior in-progress consecutive recoverable failures across crashes
            # so a crash-restart loop cannot bypass the persistent R3 3-attempt threshold.
            prior_consec = int(persisted["consecutive_recoverable_failures"]) if persisted else 0
            if persisted and prior_consec > 0 and persisted["active_incident_id"] is None:
                recent = persisted["attempt_history"][-prior_consec:]
                for h_idx, h in enumerate(recent, start=1):
                    try:
                        h_out = AttemptOutcome(h["outcome"])
                    except Exception:
                        h_out = AttemptOutcome.TRANSIENT_FAILURE
                    obs_list.append(
                        AttemptObservation(
                            candidate_id=model.model_id,
                            attempt_id=str(h.get("attempt_id") or f"persisted_{h_idx}"),
                            campaign_id=project_id,
                            outcome=h_out,
                            dispatched=True,
                            is_fresh=True,
                            round_index=h_idx,
                            http_status=h.get("http_status"),
                            provider_request_id=h.get("provider_request_id"),
                            error_message=h.get("error_message"),
                            evidence={"persisted_across_restart": True},
                        )
                    )

            start_attempt = len(obs_list) + 1
            for attempt_num in range(start_attempt, R3_REQUIRED_FRESH_ATTEMPTS + 1):
                if cancel_event is not None and cancel_event.is_set():
                    return (
                        WorkflowTransportResponse(
                            model_id=model.model_id,
                            attempt_id=f"cancelled_pre_{project_id}_{turn_type}_{attempt_num}",
                            http_status=None,
                            completed=False,
                            response_text="",
                            error_message="CANCELLED_BY_OWNER: Generation cancelled before dispatch.",
                            response_origin="LOCAL_CANCELLED",
                            is_live_paid_call=False,
                            transport_diagnostics={
                                "error_category": "CANCELLED_BY_OWNER",
                                "cancelled_by_owner": True,
                                "cancelled_before_dispatch": True,
                                "upstream_confirmed_terminated": False,
                            },
                        ),
                        False,
                        "CANCELLED_BY_OWNER",
                    )
                self._require_no_unresolved_liability(project_id, task_id=task_id or "")
                if attempt_num > 1:
                    self.sleep_fn(float(15 * (2 ** (attempt_num - 2))))

                def _authorize_dispatch() -> None:
                    # A withdrawn approval or an unknown charge allows no further model call.
                    self._require_approval_in_force(
                        project_id,
                        task_id=task_id or "",
                        work_item_id=str((prompt_payload.get("work_item") or {}).get("work_item_id") or "") if task_id is None else "",
                    )
                    self._require_no_unresolved_liability(project_id, task_id=task_id or "")

                # Checked before EVERY request, retries and fallbacks included. The live transport asks again
                # right before it sends, because reading the price list in between can take seconds.
                _authorize_dispatch()

                resp = self._invoke_transport_compat(
                    role=role_cfg.role,
                    model=model,
                    turn_type=turn_type,
                    task_id=task_id,
                    attempt_index=attempt_num,
                    prompt_payload=prompt_payload,
                    on_text_delta=on_text_delta,
                    cancel_event=cancel_event,
                    register_cancel_hook=register_cancel_hook,
                    authorize_dispatch=_authorize_dispatch,
                )
                # Owner cancellation must NEVER retry, NEVER trip R3 incidents, and NEVER fall back to another model!
                resp_diag = resp.transport_diagnostics if isinstance(resp.transport_diagnostics, dict) else {}
                if (
                    (cancel_event is not None and cancel_event.is_set())
                    or resp_diag.get("cancelled_by_owner")
                    or resp_diag.get("error_category") == "CANCELLED_BY_OWNER"
                ):
                    return resp, False, "CANCELLED_BY_OWNER"
                self._assert_live_call_authorized(
                    project_id=project_id, model_id=model.model_id, resp=resp
                )

                outcome, reason = classify_provider_attempt_outcome(
                    completed=resp.completed,
                    has_content=bool((resp.response_text or "").strip()),
                    http_status=resp.http_status,
                    error_message=resp.error_message,
                    catalog_available=resp.catalog_available,
                    endpoint_supported=resp.endpoint_supported,
                    standard_tariff_verified=resp.standard_tariff_verified,
                    is_evaluable_benchmark=True,
                )
                dispatched = outcome != AttemptOutcome.BLOCKED_CATALOG_UNAVAILABLE
                now_ts = utc_now_iso()
                redacted_err = redact_incident_text(resp.error_message) if resp.error_message else None
                obs = AttemptObservation(
                    candidate_id=model.model_id,
                    attempt_id=resp.attempt_id,
                    campaign_id=project_id,
                    outcome=outcome,
                    dispatched=dispatched,
                    is_fresh=True,
                    round_index=attempt_num,
                    timestamp_utc=now_ts,
                    http_status=resp.http_status,
                    provider_request_id=resp.provider_request_id,
                    error_message=redacted_err,
                    evidence={"turn_type": turn_type, "task_id": task_id, "reason": reason},
                )
                obs_list.append(obs)
                av = evaluate_availability_state(
                    model.model_id, obs_list, required_attempts=R3_REQUIRED_FRESH_ATTEMPTS
                )
                availability_states[model.model_id] = av.status.value

                # Durably record external outcome (preserving UNRESOLVED_LIABILITY on ambiguous/recoverable failures)
                if not resp.external_outcome_already_recorded:
                    if dispatched and outcome == AttemptOutcome.TRANSIENT_FAILURE:
                        self.store.record_external_outcome(
                            project_id=project_id,
                            task_id=task_id,
                            role=role_cfg.role,
                            model_id=model.model_id,
                            attempt_id=resp.attempt_id,
                            outcome_status="UNRESOLVED_LIABILITY",
                            provider_request_id=resp.provider_request_id,
                            reserved_micro_usd=resp.reserved_micro_usd,
                            actual_billed_micro_usd=resp.actual_billed_micro_usd,
                            details={
                                "turn_type": turn_type,
                                "http_status": resp.http_status,
                                "outcome": outcome.value,
                                "redacted_error": redacted_err,
                            },
                        )
                    elif dispatched and av.status == AvailabilityStatus.REACHABLE:
                        self.store.record_external_outcome(
                            project_id=project_id,
                            task_id=task_id,
                            role=role_cfg.role,
                            model_id=model.model_id,
                            attempt_id=resp.attempt_id,
                            outcome_status="COMMITTED",
                            provider_request_id=resp.provider_request_id,
                            reserved_micro_usd=resp.reserved_micro_usd,
                            actual_billed_micro_usd=resp.actual_billed_micro_usd,
                            details={"turn_type": turn_type, "http_status": resp.http_status},
                        )

                # Durably persist R3 attempt counter & observation history
                attempt_entry = {
                    "attempt_id": resp.attempt_id,
                    "round_index": attempt_num,
                    "timestamp_utc": now_ts,
                    "http_status": resp.http_status,
                    "outcome": outcome.value,
                    "reason": redact_incident_text(reason),
                    "provider_request_id": resp.provider_request_id,
                    "error_message": redacted_err,
                    "turn_type": turn_type,
                    "task_id": task_id,
                }
                rs_updated = self.store.record_model_attempt_state(
                    project_id=project_id,
                    role=role_cfg.role,
                    model_id=model.model_id,
                    quality_rank=quality_rank,
                    availability_status=av.status.value,
                    attempt_entry=attempt_entry,
                    is_recoverable_failure=(outcome == AttemptOutcome.TRANSIENT_FAILURE),
                    reset_consecutive_on_success=(av.status == AvailabilityStatus.REACHABLE),
                )

                if av.status == AvailabilityStatus.REACHABLE:
                    if idx > 0:
                        # Fallback activated while Primary remains rank 1 in incident state
                        col_kw = (
                            {"active_luna_model": model.model_id}
                            if role_cfg.role == "luna"
                            else {"active_sol_model": model.model_id}
                        )
                        proj_cur = self.store.get_project(project_id)
                        self.store.update_project_status(
                            project_id,
                            proj_cur["status"] if proj_cur else "RUNNING",
                            **col_kw,
                        )
                        self.store.record_checkpoint(
                            project_id=project_id,
                            phase="QUALIFIED_FALLBACK_ACTIVATED",
                            active_task_id=task_id,
                            state_snapshot={
                                "role": role_cfg.role,
                                "primary_model_id": role_cfg.primary.model_id,
                                "active_fallback_model_id": model.model_id,
                                "primary_quality_rank": 1,
                                "fallback_quality_rank": quality_rank,
                            },
                        )
                    return resp, (idx > 0), None

                if av.status in BLOCKED_AVAILABILITY_STATUSES or av.status == AvailabilityStatus.TEMPORARILY_UNAVAILABLE:
                    next_fallback = enabled_chain[idx + 1].model_id if (idx + 1) < len(enabled_chain) else None
                    cp_id = self.store.record_checkpoint(
                        project_id=project_id,
                        phase="MODEL_INCIDENT_CHECKPOINT",
                        active_task_id=task_id,
                        state_snapshot={
                            "role": role_cfg.role,
                            "model_id": model.model_id,
                            "availability_status": av.status.value,
                            "next_enabled_fallback": next_fallback,
                            "turn_type": turn_type,
                        },
                    )
                    unresolved_ids = [
                        o["outcome_id"]
                        for o in self.store.list_external_outcomes(project_id, only_unresolved=True)
                    ]
                    support_report = build_redacted_support_incident_report(
                        project_id=project_id,
                        role=role_cfg.role,
                        model_id=model.model_id,
                        quality_rank=quality_rank,
                        availability_status=av.status.value,
                        failover_model_id=next_fallback,
                        disabled_conditional_fallback=disabled_fb,
                        attempt_history=rs_updated["attempt_history"],
                        preserved_task_id=task_id,
                        preserved_checkpoint_id=cp_id,
                        unresolved_liability_ids=unresolved_ids,
                    )
                    inc = self.store.open_model_incident(
                        project_id=project_id,
                        role=role_cfg.role,
                        model_id=model.model_id,
                        availability_status=av.status.value,
                        failover_model_id=next_fallback,
                        blocked_without_fallback=(next_fallback is None),
                        attempt_history=rs_updated["attempt_history"],
                        support_report=support_report,
                        preserved_task_id=task_id,
                        preserved_checkpoint_id=cp_id,
                    )
                    self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=task_id,
                        alert_code="MODEL_INCIDENT_OPENED",
                        severity="CRITICAL" if next_fallback is None else "WARNING",
                        summary=(
                            f"Model incident '{inc['incident_id']}' opened for role '{role_cfg.role}' "
                            f"model '{model.model_id}' ({av.status.value} after {len(obs_list)} R3 attempt(s)); "
                            + (
                                f"switching to qualified fallback '{next_fallback}' while preserving quality rank."
                                if next_fallback
                                else f"no qualified fallback enabled (disabled candidate '{disabled_fb}' NOT dispatched)."
                            )
                        ),
                        details={
                            "incident_id": inc["incident_id"],
                            "support_report": inc["support_report"],
                        },
                    )
                    break

        alert_id = self.store.record_operator_alert(
            project_id=project_id,
            task_id=task_id,
            alert_code="SAFE_STOP_NO_QUALIFIED_FALLBACK",
            severity="CRITICAL",
            summary=(
                f"Safe stop / role block triggered for role '{role_cfg.role}' on task '{task_id}' ({turn_type}): "
                f"enabled route(s) {attempted_models or [m.model_id for m in enabled_chain]} unavailable/blocked "
                f"({availability_states}); disabled conditional fallback '{disabled_fb}' was NOT dispatched."
            ),
            details={
                "role": role_cfg.role,
                "attempted_models": attempted_models,
                "r3_availability_states": availability_states,
                "disabled_conditional_fallback": disabled_fb,
            },
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="ROLE_SAFE_STOP_NO_QUALIFIED_FALLBACK",
            active_task_id=task_id,
            state_snapshot={
                "role": role_cfg.role,
                "alert_id": alert_id,
                "r3_availability_states": availability_states,
                "disabled_conditional_fallback": disabled_fb,
            },
        )
        return None, False, alert_id

    # ---------------- Provider Repair & Safe-Boundary Primary Recovery ----------------

    def report_provider_repair(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        reported_by: str,
        repair_note: str = "",
        operator_proof: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Records RECOVERY_REQUESTED when the owner reports FloodGate repaired the outage.

        Does NOT restore the Primary model yet; requires separately authorized recovery verification.
        """
        actor = self._verify_privileged_operator(
            actor=reported_by,
            action="report_provider_repair",
            target_id=f"{project_id}:{role}:{model_id}",
            operator_proof=operator_proof,
        )
        role_cfg = self.config.get_role(role)
        if model_id != role_cfg.primary.model_id:
            raise ValueError(
                f"Model {model_id!r} is not the frozen Primary for role {role_cfg.role!r} "
                f"(expected {role_cfg.primary.model_id!r})."
            )
        inc = self.store.mark_incident_recovery_requested(
            project_id=project_id,
            role=role_cfg.role,
            model_id=model_id,
            reported_by=actor,
            repair_note=repair_note,
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="PRIMARY_RECOVERY_REQUESTED",
            active_task_id=None,
            state_snapshot={
                "incident_id": inc["incident_id"],
                "role": role_cfg.role,
                "model_id": model_id,
                "reported_by": reported_by,
                "primary_restored_yet": False,
            },
        )
        self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="PRIMARY_RECOVERY_REQUESTED",
            severity="INFO",
            summary=(
                f"RECOVERY_REQUESTED recorded for {role_cfg.role}/{model_id} (incident {inc['incident_id']}) "
                "by owner. Primary remains inactive pending separately authorized recovery verification."
            ),
            details={"incident_id": inc["incident_id"], "repair_note": repair_note},
        )
        return inc

    def verify_primary_recovery(
        self,
        *,
        project_id: str,
        role: str,
        model_id: str,
        authorized_by: str,
        authorization_reference: str,
        probe_prompt: Optional[Dict[str, Any]] = None,
        operator_proof: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Executes separately authorized recovery verification for a RECOVERY_REQUESTED Primary.

        Preserves all unresolved financial liabilities and NEVER restores mid-task:
        marks RECOVERY_VERIFIED + pending_primary_restore=True so restoration occurs ONLY
        at a verified safe task boundary.
        """
        actor = self._verify_privileged_operator(
            actor=authorized_by,
            action="verify_primary_recovery",
            target_id=f"{project_id}:{role}:{model_id}",
            operator_proof=operator_proof,
        )
        if not (authorization_reference or "").strip():
            raise ValueError(
                "Separate recovery verification authorization_reference is required before probing Primary recovery."
            )
        role_cfg = self.config.get_role(role)
        if model_id != role_cfg.primary.model_id:
            raise ValueError(f"Model {model_id!r} is not frozen Primary for role {role_cfg.role!r}.")
        inc = self.store.get_open_model_incident(project_id, role_cfg.role, model_id)
        if inc is None or inc["status"] != "RECOVERY_REQUESTED":
            raise RuntimeError(
                f"Cannot run recovery verification for {role_cfg.role}/{model_id}: "
                f"incident must be in RECOVERY_REQUESTED state (got {inc['status'] if inc else None!r})."
            )

        self._require_no_unresolved_liability(project_id)
        resp = self.transport.invoke(
            role=role_cfg.role,
            model=role_cfg.primary,
            turn_type="recovery_probe",
            task_id=None,
            attempt_index=1,
            prompt_payload=probe_prompt or {"probe": "recovery_health_check", "incident_id": inc["incident_id"]},
        )
        self._assert_live_call_authorized(
            project_id=project_id, model_id=model_id, resp=resp
        )

        outcome, reason = classify_provider_attempt_outcome(
            completed=resp.completed,
            has_content=bool((resp.response_text or "").strip()),
            http_status=resp.http_status,
            error_message=resp.error_message,
            catalog_available=resp.catalog_available,
            endpoint_supported=resp.endpoint_supported,
            standard_tariff_verified=resp.standard_tariff_verified,
            is_evaluable_benchmark=True,
        )
        probe_passed = outcome in (AttemptOutcome.SUCCESS_EVALUABLE, AttemptOutcome.SUCCESS_DIAGNOSTIC)
        unresolved = self.store.list_external_outcomes(project_id, only_unresolved=True)
        in_flight = self.store.list_in_flight_tasks_for_role(project_id, role_cfg.role)

        ver_report = {
            "verified": probe_passed,
            "incident_id": inc["incident_id"],
            "role": role_cfg.role,
            "model_id": model_id,
            "authorized_by": actor,
            "authorization_reference": authorization_reference.strip(),
            "probe_attempt_id": resp.attempt_id,
            "probe_http_status": resp.http_status,
            "probe_outcome": outcome.value,
            "probe_reason": redact_incident_text(reason),
            "response_origin": resp.response_origin,
            "preserved_unresolved_liability_ids": [o["outcome_id"] for o in unresolved],
            "in_flight_tasks_at_verification": [t["task_id"] for t in in_flight],
            "verified_at_utc": utc_now_iso(),
        }
        if not probe_passed:
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=None,
                alert_code="PRIMARY_RECOVERY_VERIFICATION_FAILED",
                severity="HIGH",
                summary=(
                    f"Authorized recovery verification FAILED for {role_cfg.role}/{model_id} "
                    f"(outcome={outcome.value}); Primary NOT restored."
                ),
                details=ver_report,
            )
            return {
                "verified": False,
                "restored_at_safe_boundary": False,
                "pending_safe_boundary_restore": False,
                "verification_report": ver_report,
            }

        updated_inc = self.store.mark_incident_recovery_verified(
            project_id=project_id,
            role=role_cfg.role,
            model_id=model_id,
            authorized_by=actor,
            verification_report=ver_report,
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="PRIMARY_RECOVERY_VERIFIED",
            active_task_id=None,
            state_snapshot=ver_report,
        )
        return {
            "verified": True,
            "incident": updated_inc,
            "restored_at_safe_boundary": False,
            "pending_safe_boundary_restore": True,
            "in_flight_tasks_blocking_immediate_restore": [t["task_id"] for t in in_flight],
            "verification_report": ver_report,
        }

    def apply_safe_boundary_primary_restore(self, *, project_id: str, role: str) -> Dict[str, Any]:
        """Explicitly restores a verified Primary model ONLY when zero tasks for `role` are in-flight."""
        role_cfg = self.config.get_role(role)
        res = self.store.restore_primary_at_safe_boundary(
            project_id=project_id,
            role=role_cfg.role,
            model_id=role_cfg.primary.model_id,
        )
        if res["restored"]:
            self.store.record_checkpoint(
                project_id=project_id,
                phase="PRIMARY_RESTORED_AT_SAFE_BOUNDARY",
                active_task_id=None,
                state_snapshot=res,
            )
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=None,
                alert_code="PRIMARY_MODEL_RESTORED",
                severity="INFO",
                summary=(
                    f"Primary model '{role_cfg.primary.model_id}' for role '{role_cfg.role}' restored "
                    f"at safe task boundary; unblocked tasks={res['unblocked_tasks']}."
                ),
                details=res,
            )
        return res

    # ---------------- Global Human Rejection Lifecycle ----------------

    def _activate_global_rejection_hold(
        self,
        *,
        project_id: str,
        owner_statement: str,
        actor: str,
        conversation_id: Optional[str] = None,
        activation_source: str = "explicit_owner_trigger",
    ) -> Tuple[Dict[str, Any], bool]:
        """Atomically activates durable GLOBAL_HUMAN_REJECTION_HOLD without duplicating alerts if already active."""
        existing = self.store.get_active_global_rejection_hold(project_id)
        if existing is not None:
            return existing, False

        question = (
            f"Global rejection hold entered in response to owner feedback ({owner_statement.strip()!r}). "
            "Why was the current work rejected, which requirements or constraints changed, "
            "and which tasks or deliverables should be revised versus preserved?"
        )
        hold = self.store.create_global_rejection_hold(
            project_id=project_id,
            trigger_statement=owner_statement.strip(),
            triggered_by=actor,
            triggered_at_epoch=float(self.clock_fn()),
            clarification_question=question,
        )
        confirmed = hold["status"] != HOLD_REQUESTED
        self.store.record_checkpoint(
            project_id=project_id,
            phase="GLOBAL_HUMAN_REJECTION_HOLD",
            active_task_id=None,
            state_snapshot={
                "hold_id": hold["hold_id"],
                "confirmed": confirmed,
                "trigger_statement": hold["trigger_statement"],
                "quiesced_in_flight_tasks": hold["quiesced_in_flight_tasks"],
                "preserved_external_outcomes": hold["preserved_external_outcomes"],
                "activation_source": activation_source,
                "timeout_releases_hold": False,
            },
        )
        self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="GLOBAL_HUMAN_REJECTION_HOLD_ENTERED" if confirmed else "GLOBAL_HUMAN_REJECTION_HOLD_REQUESTED",
            severity="CRITICAL",
            summary=(
                f"Stop '{hold['hold_id']}' requested by {hold['triggered_by']}. No new work starts, but verified files are "
                "still being written. The stop is confirmed as soon as that write has finished."
                if not confirmed
                else f"Durable GLOBAL_HUMAN_REJECTION_HOLD '{hold['hold_id']}' activated by {hold['triggered_by']}. "
                "New task scheduling halted; in-flight work safely quiesced; awaiting owner clarification and explicit resume authorization."
            ),
            details={
                "hold_id": hold["hold_id"],
                "clarification_question": question,
                "quiesced_in_flight_tasks": hold["quiesced_in_flight_tasks"],
                "preserved_external_outcomes": hold["preserved_external_outcomes"],
                "activation_source": activation_source,
                "five_minute_timeout_releases_hold": False,
            },
        )
        if self.store.has_orchestrator_v2_schema():
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                event_type="GLOBAL_HOLD_ENTERED" if confirmed else "GLOBAL_HOLD_REQUESTED",
                severity="CRITICAL",
                payload={
                    "hold_id": hold["hold_id"],
                    "triggered_by": hold["triggered_by"],
                    "trigger_statement": hold["trigger_statement"],
                    "quiesced_in_flight_tasks": hold["quiesced_in_flight_tasks"],
                    "activation_source": activation_source,
                    "five_minute_timeout_releases_hold": False,
                },
            )
        try:
            send_kde_desktop_notification(
                category="GLOBAL_HOLD_ATTENTION",
                project_id=project_id,
                dedupe_key=str(hold["hold_id"]),
            )
        except Exception:
            pass
        return hold, True

    def trigger_global_human_rejection(
        self,
        *,
        project_id: str,
        owner_statement: str,
        triggered_by: str,
        operator_proof: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Enters durable GLOBAL_HUMAN_REJECTION_HOLD when the owner rejects work globally.

        Stops scheduling new tasks, safely quiesces in-flight operations, preserves all
        checkpoints and unresolved external outcomes, and asks the owner why the work
        was rejected. NEVER released by the 5-minute timeout.
        """
        actor = self._verify_privileged_operator(
            actor=triggered_by,
            action="trigger_global_human_rejection",
            target_id=project_id,
            operator_proof=operator_proof,
        )
        if not (owner_statement or "").strip():
            raise ValueError("owner_statement is required to trigger a global human rejection hold.")
        hold, _created = self._activate_global_rejection_hold(
            project_id=project_id,
            owner_statement=owner_statement,
            actor=actor,
            activation_source="explicit_owner_trigger",
        )
        return hold

    def append_global_rejection_clarification_turn(
        self,
        *,
        project_id: str,
        hold_id: str,
        role: str,
        actor: str,
        text: str,
        verified_observations: Sequence[str] = (),
        owner_preferences: Sequence[str] = (),
        new_constraints: Sequence[str] = (),
        unresolved_assumptions: Sequence[str] = (),
        conversation_id: Optional[str] = None,
        operator_proof: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """Appends a multi-turn clarification entry to an active global rejection hold WITHOUT releasing it."""
        hold = self.store.get_global_rejection_hold(hold_id)
        if hold is None or hold["project_id"] != project_id:
            raise KeyError(f"Global rejection hold {hold_id!r} not found in project {project_id!r}")
        if hold["status"] == "AUTHORIZED_TO_RESUME":
            raise RuntimeError(f"Global rejection hold {hold_id!r} is already resumed.")
        role_norm = str(role or "").strip().lower()
        clean_actor = str(actor)
        if role_norm == "owner":
            if operator_proof is not None:
                clean_actor = self._verify_privileged_operator(
                    actor=actor,
                    action="append_global_rejection_clarification_turn",
                    target_id=hold_id,
                    operator_proof=operator_proof,
                )
            else:
                clean_actor = assert_human_actor(actor, "append_global_rejection_clarification_turn")
        if not (text or "").strip():
            raise ValueError("Clarification turn text must be non-empty.")

        updated_hold = self.store.append_global_rejection_clarification_turn(
            hold_id,
            role=role_norm,
            actor=clean_actor,
            text=text.strip(),
            verified_observations=verified_observations,
            owner_preferences=owner_preferences,
            new_constraints=new_constraints,
            unresolved_assumptions=unresolved_assumptions,
        )
        msg_id: Optional[str] = None
        if conversation_id and self.store.has_orchestrator_v2_schema():
            msg = self.store.append_conversation_message(
                conversation_id=conversation_id,
                project_id=project_id,
                sender_role=role_norm,
                sender_actor=clean_actor,
                content_text=text.strip(),
                status="COMPLETED",
                turn_type="hold_clarification",
                response_origin="OWNER_INPUT" if role_norm == "owner" else "HOLD_CLARIFICATION_TURN",
                linked_hold_id=hold_id,
                metadata={
                    "verified_observations": list(verified_observations),
                    "owner_preferences": list(owner_preferences),
                    "new_constraints": list(new_constraints),
                    "unresolved_assumptions": list(unresolved_assumptions),
                },
            )
            msg_id = msg["message_id"]
        if self.store.has_orchestrator_v2_schema():
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=msg_id,
                event_type="GLOBAL_HOLD_CLARIFICATION_TURN",
                severity="INFO",
                payload={
                    "hold_id": hold_id,
                    "role": role_norm,
                    "actor": clean_actor,
                    "turn_count": len(updated_hold.get("clarification_turns") or []),
                    "hold_status": updated_hold["status"],
                },
            )
        return updated_hold

    def _compute_global_rejection_impact(
        self,
        project_id: str,
        *,
        seed_affected_task_ids: Optional[Sequence[str]],
        quiesced_tasks: Sequence[str],
    ) -> Dict[str, Any]:
        snap = self.store.export_project_snapshot(project_id)
        tasks = snap["tasks"]
        by_id = {t["task_id"]: t for t in tasks}
        children: Dict[str, List[str]] = {t["task_id"]: [] for t in tasks}
        for t in tasks:
            for d in t["dependencies"]:
                if d in children:
                    children[d].append(t["task_id"])

        if seed_affected_task_ids:
            seeds = [tid for tid in seed_affected_task_ids if tid in by_id]
        else:
            seeds = list(quiesced_tasks) or [t["task_id"] for t in tasks if t["status"] != "COMPLETED"]
            if not seeds:
                seeds = [t["task_id"] for t in tasks]

        # Transitive DAG BFS over downstream dependent tasks
        visited = set(seeds)
        q = deque(seeds)
        dep_edges: List[Dict[str, str]] = []
        while q:
            cur = q.popleft()
            for nxt in children.get(cur, []):
                dep_edges.append({"from_task_id": cur, "to_task_id": nxt})
                if nxt not in visited:
                    visited.add(nxt)
                    q.append(nxt)

        affected_tasks = [t["task_id"] for t in tasks if t["task_id"] in visited]
        affected_artifacts = [
            a["artifact_id"] for a in snap["model_artifacts"] if a.get("task_id") in visited
        ]
        affected_approvals = [
            d["decision_id"] for d in snap["human_decisions"] if d.get("task_id") in visited
        ]
        return {
            "affected_tasks": affected_tasks,
            "affected_artifacts": affected_artifacts,
            "affected_approvals": affected_approvals,
            "affected_dependencies": dep_edges,
        }

    def record_global_rejection_clarification(
        self,
        *,
        project_id: str,
        hold_id: str,
        owner_clarification: str,
        changed_requirements: Sequence[str],
        contract: ProjectVerificationContract,
        affected_task_ids: Optional[Sequence[str]] = None,
    ) -> Dict[str, Any]:
        """Records owner clarification + changed requirements, computes DAG impact, and proposes a validated updated plan.

        Hold REMAINS ACTIVE until explicit owner authorization via `authorize_global_rejection_resume`.
        """
        self.store.settle_requested_hold(project_id)
        hold = self.store.get_global_rejection_hold(hold_id)
        if hold is None or hold["project_id"] != project_id:
            raise KeyError(f"Global rejection hold {hold_id!r} not found in project {project_id!r}")
        if hold["status"] == "AUTHORIZED_TO_RESUME":
            raise RuntimeError(f"Global rejection hold {hold_id!r} is already resumed.")
        if hold["status"] == HOLD_REQUESTED:
            raise RuntimeError("The project is still stopping: verified files are being written. Ask for a new plan once the stop is confirmed.")

        impact = self._compute_global_rejection_impact(
            project_id,
            seed_affected_task_ids=affected_task_ids,
            quiesced_tasks=hold["quiesced_in_flight_tasks"],
        )
        proj = self.store.get_project(project_id)
        current_tasks = self.store.list_tasks(project_id)
        replan_ctx = (
            self._collect_luna_planning_context(Path(proj["workspace_path"]), contract)
            if proj and proj.get("workspace_path")
            else {"project_brief": "", "verification_contract": {}, "source_inventory": []}
        )

        prior_turns = list(hold.get("clarification_turns") or [])
        # Also collect any hold-linked owner conversation messages if clarification_turns hasn't captured them
        if not prior_turns and self.store.has_orchestrator_v2_schema():
            try:
                for conv in self.store.list_conversations(project_id):
                    msgs = self.store.list_conversation_messages(
                        conv["conversation_id"], project_id=project_id, limit=100
                    )
                    for m in msgs:
                        if (
                            m.get("sender_role") == "owner"
                            and m.get("linked_hold_id") == hold_id
                            and str(m.get("content_text") or "").strip()
                        ):
                            prior_turns.append({
                                "turn_index": len(prior_turns) + 1,
                                "role": "owner",
                                "actor": m.get("sender_actor") or "local_owner",
                                "text": str(m.get("content_text") or "").strip(),
                                "verified_observations": [],
                                "owner_preferences": [],
                                "new_constraints": [],
                                "unresolved_assumptions": [],
                                "created_at_utc": m.get("created_at_utc") or utc_now_iso(),
                            })
            except Exception:
                pass

        merged_changed_reqs: List[str] = []
        for req in list(hold.get("changed_requirements") or []) + list(changed_requirements):
            rs = str(req).strip()
            if rs and rs not in merged_changed_reqs:
                merged_changed_reqs.append(rs)
        effective_clarification = (owner_clarification or "").strip()
        if not effective_clarification and prior_turns:
            effective_clarification = "\n".join(
                str(t.get("text") or "").strip()
                for t in prior_turns
                if t.get("role") == "owner" and str(t.get("text") or "").strip()
            )
        if not effective_clarification:
            effective_clarification = str(owner_clarification)

        replan_fingerprint_src = json.dumps(
            {
                "hold_id": hold_id,
                "plan_revision": int(proj["plan_revision"]) if proj else 0,
                "plan_hash": str(proj.get("plan_hash") or "") if proj else "",
                "owner_clarification": effective_clarification,
                "clarification_turns": [
                    {
                        "turn_index": t.get("turn_index"),
                        "role": t.get("role"),
                        "text": t.get("text"),
                        "new_constraints": t.get("new_constraints") or [],
                    }
                    for t in prior_turns
                ],
                "changed_requirements": merged_changed_reqs,
                "affected_tasks": impact["affected_tasks"],
            },
            sort_keys=True,
            separators=(",", ":"),
        )
        replan_input_sha256 = compute_text_sha256(replan_fingerprint_src)

        # Idempotent no-duplicate-paid-replan guard: if Sol ALREADY proposed a validated revised plan
        # for this exact rejection/clarification state, reuse it instead of issuing a duplicate paid call!
        prev_understanding = hold.get("updated_understanding")
        if (
            hold["status"] == "UPDATED_PLAN_PROPOSED"
            and hold.get("updated_plan")
            and isinstance(prev_understanding, dict)
            and prev_understanding.get("replan_input_sha256") == replan_input_sha256
        ):
            return {
                **hold,
                "reused_existing_proposal": True,
            }

        self._record_luna_bridge_event(
            project_id=project_id,
            event_type="LUNA_BRIDGE_FORWARDED_REJECTION_TO_SOL",
            payload={
                "hold_id": hold_id,
                "target_role": "sol",
                "affected_tasks": impact["affected_tasks"],
                "clarification_turn_count": len(prior_turns),
                "replan_input_sha256": replan_input_sha256,
                "phase_label": f"{GUIDE} is passing information",
            },
        )

        resp, _fb, stop_alert = self._dispatch_role_r3(
            project_id=project_id,
            role="sol",
            turn_type="replan_after_global_rejection",
            task_id=None,
            prompt_payload={
                "project_id": project_id,
                "hold_id": hold_id,
                "replan_input_sha256": replan_input_sha256,
                "original_objective": proj["objective"] if proj else "",
                "constraints": proj["constraints"] if proj else [],
                "project_brief": replan_ctx["project_brief"],
                "verification_contract": replan_ctx["verification_contract"],
                "source_inventory": replan_ctx["source_inventory"],
                "owner_rejection_statement": hold["trigger_statement"],
                "owner_clarification": effective_clarification,
                "clarification_turns": prior_turns,
                "changed_requirements": merged_changed_reqs,
                "impact_analysis": impact,
                "current_tasks": current_tasks,
                "allowed_write_paths": list(contract.allowed_write_paths),
                "forbidden_paths": list(contract.forbidden_paths),
                "human_authorization_triggers": dict(contract.human_authorization_triggers),
                "authorized_execution_agents": self._authorized_execution_agents_for_planning(project_id),
                "handoff_bridge": {
                    "bridge_role": "luna",
                    "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
                    "paid_luna_inference_used": False,
                    "direction": "owner_rejection_to_sol",
                    "hold_id": hold_id,
                },
            },
        )
        if resp is None:
            raise RuntimeError(
                f"Blocked because {ARCHITECT} is unavailable: unable to produce updated {ARCHITECT} plan during global rejection hold "
                f"(alert={stop_alert}; {GUIDE} never substitutes for {ARCHITECT} reasoning)."
            )

        art_id = self.store.record_artifact(
            project_id=project_id,
            task_id=None,
            role="sol",
            model_id=resp.model_id,
            turn_type="replan_after_global_rejection",
            response_origin=resp.response_origin,
            source_reference=resp.source_reference,
            decision_summary=f"{ARCHITECT} updated understanding and revised plan for global hold {hold_id}",
            payload_text=resp.response_text,
        )
        valid, parsed_tasks, plan_errors = validate_sol_plan(resp.response_text, contract)
        if not valid or parsed_tasks is None:
            raise RuntimeError(f"Updated {ARCHITECT} plan failed deterministic validation: {'; '.join(plan_errors)}")

        cleaned_raw = resp.response_text.strip()
        if cleaned_raw.startswith("```"):
            cleaned_raw = cleaned_raw.split("\n", 1)[-1]
            if cleaned_raw.endswith("```"):
                cleaned_raw = cleaned_raw[:-3].strip()
        raw_doc = json.loads(cleaned_raw)
        updated_understanding = {
            "artifact_id": art_id,
            "role": "sol",
            "model_id": resp.model_id,
            "response_origin": resp.response_origin,
            "understanding_summary": raw_doc.get("updated_understanding")
            or raw_doc.get("project_analysis")
            or f"Revised {ARCHITECT} plan incorporating owner clarification: {effective_clarification}",
            "changed_requirements": merged_changed_reqs,
            "clarification_turn_count": len(prior_turns),
            "replan_input_sha256": replan_input_sha256,
            "delivered_via_luna_bridge": True,
            "paid_luna_inference_used": False,
        }

        updated_hold = self.store.record_global_rejection_clarification_and_plan(
            hold_id=hold_id,
            owner_clarification=effective_clarification,
            changed_requirements=merged_changed_reqs,
            affected_tasks=impact["affected_tasks"],
            affected_artifacts=impact["affected_artifacts"],
            affected_approvals=impact["affected_approvals"],
            affected_dependencies=impact["affected_dependencies"],
            updated_understanding=updated_understanding,
            updated_plan=parsed_tasks,
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="GLOBAL_REJECTION_UPDATED_PLAN_PROPOSED",
            active_task_id=None,
            state_snapshot={
                "hold_id": hold_id,
                "artifact_id": art_id,
                "replan_role": "sol",
                "model_id": resp.model_id,
                "replan_input_sha256": replan_input_sha256,
                "impact": impact,
                "awaiting_explicit_owner_resume_authorization": True,
            },
        )
        self._record_luna_bridge_event(
            project_id=project_id,
            event_type="LUNA_BRIDGE_RELAYED_REVISED_PLAN_TO_OWNER",
            payload={
                "hold_id": hold_id,
                "source_role": "sol",
                "source_model_id": resp.model_id,
                "artifact_id": art_id,
                "hold_remains_active": True,
            },
        )
        # Deterministically relay Sol's revised understanding and proposed DAG into the active conversation
        # thread via Luna bridge (ZERO paid Luna inference; hold remains active until explicit owner release!)
        if self.store.has_orchestrator_v2_schema():
            try:
                convs = self.store.list_conversations(project_id)
                if convs:
                    target_conv_id = convs[0]["conversation_id"]
                    task_lines = []
                    for pt in parsed_tasks:
                        deps_str = f" (after {', '.join(pt['dependencies'])})" if pt.get("dependencies") else ""
                        agent_str = f" [{pt['recommended_execution_agent']}]" if pt.get("recommended_execution_agent") else ""
                        gate_str = " [Owner approval required]" if pt.get("requires_human_approval") else ""
                        task_lines.append(f"- `{pt['task_id']}` — {pt['title']}{deps_str}{agent_str}{gate_str}")
                    relay_text = (
                        f"**{ARCHITECT} ({resp.model_id}) prepared a revised plan for hold `{hold_id}`** "
                        f"(relayed locally via {GUIDE} bridge — hold remains active until you explicitly release it):\n\n"
                        f"**Updated understanding:** {updated_understanding['understanding_summary']}\n\n"
                        "**Proposed revised tasks:**\n"
                        + "\n".join(task_lines)
                        + "\n\nReview the revised plan above and click **Release Hold** only when you are ready for execution to resume."
                    )
                    self.store.append_conversation_message(
                        conversation_id=target_conv_id,
                        project_id=project_id,
                        sender_role="luna",
                        sender_actor="luna:bridge",
                        model_id=resp.model_id,
                        content_text=relay_text,
                        status="COMPLETED",
                        turn_type="hold_revised_plan",
                        response_origin="DETERMINISTIC_LUNA_BRIDGE",
                        linked_hold_id=hold_id,
                        linked_artifact_id=art_id,
                        metadata={
                            "delivered_via_luna_bridge": True,
                            "paid_luna_inference_used": False,
                            "source_role": "sol",
                            "source_model_id": resp.model_id,
                            "proposed_plan_hash": ProjectStateStore.compute_plan_hash(parsed_tasks),
                            "hold_remains_active": True,
                        },
                    )
            except Exception:
                pass
            self.store.record_orchestrator_event(
                project_id=project_id,
                event_type="GLOBAL_HOLD_PLAN_PROPOSED",
                severity="INFO",
                payload={
                    "hold_id": hold_id,
                    "artifact_id": art_id,
                    "replan_role": "sol",
                    "model_id": resp.model_id,
                    "proposed_plan_hash": ProjectStateStore.compute_plan_hash(parsed_tasks),
                    "affected_tasks": impact["affected_tasks"],
                    "hold_remains_active": True,
                },
            )
        return updated_hold

    def authorize_global_rejection_resume(
        self,
        *,
        project_id: str,
        hold_id: str,
        authorized_by: str,
        resume_note: str = "",
        operator_proof: Optional[Any] = None,
        expected_plan_revision: Optional[int] = None,
        expected_proposed_plan_hash: Optional[str] = None,
    ) -> Dict[str, Any]:
        """ONLY permitted release path for GLOBAL_HUMAN_REJECTION_HOLD (requires explicit owner authorization)."""
        actor = self._verify_privileged_operator(
            actor=authorized_by,
            action="authorize_global_rejection_resume",
            target_id=hold_id,
            operator_proof=operator_proof,
        )
        if expected_plan_revision is not None or expected_proposed_plan_hash is not None:
            proj = self.store.get_project(project_id)
            hold = self.store.get_global_rejection_hold(hold_id)
            if hold is None or hold["project_id"] != project_id:
                raise KeyError(f"Global rejection hold {hold_id!r} not found in project {project_id!r}")
            if hold["status"] != "UPDATED_PLAN_PROPOSED" or not hold.get("updated_plan"):
                raise RuntimeError(
                    f"Cannot resume global rejection hold {hold_id!r}: updated plan not proposed (status={hold['status']!r})."
                )
            if expected_plan_revision is not None and proj is not None:
                if int(expected_plan_revision) != int(proj["plan_revision"]):
                    raise RuntimeError(
                        f"STALE_HOLD_RESUME_BINDING: expected_plan_revision={expected_plan_revision} != "
                        f"current plan_revision={proj['plan_revision']}."
                    )
            if expected_proposed_plan_hash is not None:
                actual_hash = ProjectStateStore.compute_plan_hash(hold["updated_plan"])
                if expected_proposed_plan_hash != actual_hash:
                    raise RuntimeError(
                        f"STALE_HOLD_RESUME_BINDING: expected_proposed_plan_hash={expected_proposed_plan_hash[:12]} != "
                        f"proposed plan hash {actual_hash[:12]}."
                    )
        result = self.store.authorize_global_rejection_hold_resume(
            project_id=project_id,
            hold_id=hold_id,
            authorized_by=actor,
            resume_note=resume_note,
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="GLOBAL_REJECTION_RESUME_AUTHORIZED",
            active_task_id=None,
            state_snapshot={
                "hold_id": hold_id,
                "authorized_by": authorized_by,
                "revised_task_ids": result["revised_task_ids"],
                "added_task_ids": result["added_task_ids"],
                "superseded_task_ids": result.get("superseded_task_ids", []),
                "preserved_completed_task_ids": result["preserved_completed_task_ids"],
                "invalidated_approval_ids": result["invalidated_approval_ids"],
            },
        )
        self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="GLOBAL_HUMAN_REJECTION_HOLD_RELEASED",
            severity="INFO",
            summary=(
                f"Owner '{authorized_by}' authorized resuming project '{project_id}' from hold '{hold_id}'. "
                f"Revised tasks={result['revised_task_ids']}; invalidated stale approvals={result['invalidated_approval_ids']}."
            ),
            details=result,
        )
        if self.store.has_orchestrator_v2_schema():
            self.store.record_orchestrator_event(
                project_id=project_id,
                event_type="GLOBAL_HOLD_RELEASED",
                severity="INFO",
                payload={
                    "hold_id": hold_id,
                    "authorized_by": actor,
                    "new_plan_hash": result["new_plan_hash"],
                    "revised_task_ids": result["revised_task_ids"],
                    "invalidated_approval_ids": result["invalidated_approval_ids"],
                },
            )
        return result

    # ---------------- Gap 2B: Conversational Orchestration & Honest Stream Detachment ----------------

    def _select_active_sol_model_for_conversation(self, project_id: str) -> Optional[RoleModelConfig]:
        """Selects the highest quality-ranked enabled Sol model without an open blocking incident.

        NEVER enables disabled conditional fallbacks (`gemini-4-argon`) and NEVER substitutes Luna.
        """
        role_cfg = self.config.get_role("sol")
        blocked_states = {AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value} | {
            s.value for s in BLOCKED_AVAILABILITY_STATUSES
        }
        for model in role_cfg.enabled_route_chain():
            persisted = self.store.get_model_route_state(project_id, "sol", model.model_id)
            if (
                persisted is not None
                and persisted["active_incident_id"] is not None
                and persisted["availability_status"] in blocked_states
            ):
                continue
            return model
        return None

    def _select_active_luna_model_for_conversation(self, project_id: str) -> Optional[RoleModelConfig]:
        """Selects the highest quality-ranked enabled Luna model without an open blocking incident.

        Walks Luna's frozen enabled chain (`deepseek-v4.1-flash` -> `glm-5.3-flash`); NEVER enables
        disabled models (`gemini-4-argon`).
        """
        role_cfg = self.config.get_role("luna")
        blocked_states = {AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value} | {
            s.value for s in BLOCKED_AVAILABILITY_STATUSES
        }
        for model in role_cfg.enabled_route_chain():
            persisted = self.store.get_model_route_state(project_id, "luna", model.model_id)
            if (
                persisted is not None
                and persisted["active_incident_id"] is not None
                and persisted["availability_status"] in blocked_states
            ):
                continue
            return model
        return None

    def _select_next_luna_fallback_model(
        self, project_id: str, *, failed_model_id: str
    ) -> Optional[RoleModelConfig]:
        """Returns the next enabled Luna fallback model without an open blocking incident, or None."""
        role_cfg = self.config.get_role("luna")
        blocked_states = {AvailabilityStatus.TEMPORARILY_UNAVAILABLE.value} | {
            s.value for s in BLOCKED_AVAILABILITY_STATUSES
        }
        seen_failed = False
        for model in role_cfg.enabled_route_chain():
            if model.model_id == failed_model_id:
                seen_failed = True
                continue
            if not seen_failed:
                continue
            persisted = self.store.get_model_route_state(project_id, "luna", model.model_id)
            if (
                persisted is not None
                and persisted["active_incident_id"] is not None
                and persisted["availability_status"] in blocked_states
            ):
                continue
            return model
        return None

    def _record_conversation_r3_observation(
        self,
        *,
        project_id: str,
        role: str,
        model: RoleModelConfig,
        task_id: Optional[str],
        resp: Optional[WorkflowTransportResponse] = None,
        exc: Optional[Exception] = None,
        transport_diag: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Optional[AvailabilityStatus], Optional[Dict[str, Any]]]:
        """Records a genuine provider/catalog R3 observation on a conversation turn.

        NEVER called for owner cancellations or local authorization/configuration errors.
        Preserves R3's 3-fresh-attempt rule for transient failures and immediate block for
        catalog/endpoint/pricing unavailability.
        """
        diag = transport_diag or (resp.transport_diagnostics if resp is not None else None) or {}
        err_cat = str(diag.get("error_category") or "")
        if err_cat in (
            "CANCELLED_BY_OWNER",
            "LOCAL_AUTHORIZATION_FAILURE",
            "LOCAL_APPLICATION_FAILURE",
            "MISSING_OR_INACCESSIBLE_CREDENTIALS",
            "STALE_CACHED_AVAILABILITY",
            "STALE_PREFLIGHT_CACHE",
        ):
            return None, None
        # Note: FloodgateTransportError subclasses LiveAuthorizationError; only skip
        # pure local authorization errors when transport diagnostics do not indicate a provider issue.
        if exc is not None and isinstance(exc, (LiveAuthorizationError, PaidDispatchBlockedError, PermissionError)):
            if not err_cat or not err_cat.startswith("PROVIDER_") and err_cat not in (
                "CONNECTION_TIMEOUT",
                "DNS_OR_NETWORK_FAILURE",
            ):
                return None, None

        role_cfg = self.config.get_role(role)
        enabled_chain = role_cfg.enabled_route_chain()
        chain_ids = [m.model_id for m in enabled_chain]
        idx = chain_ids.index(model.model_id) if model.model_id in chain_ids else 0
        quality_rank = idx + 1
        next_fallback = enabled_chain[idx + 1].model_id if (idx + 1) < len(enabled_chain) else None
        cond = role_cfg.conditional_fallback_candidate
        disabled_fb = cond.model_id if (cond and not cond.enabled) else None

        if resp is not None:
            catalog_avail = bool(resp.catalog_available)
            if err_cat == "PROVIDER_MODEL_UNAVAILABLE":
                catalog_avail = False
            outcome, reason = classify_provider_attempt_outcome(
                completed=bool(resp.completed),
                has_content=bool((resp.response_text or "").strip()),
                http_status=resp.http_status,
                error_message=resp.error_message,
                catalog_available=catalog_avail,
                endpoint_supported=bool(resp.endpoint_supported),
                standard_tariff_verified=bool(resp.standard_tariff_verified),
            )
            http_status = resp.http_status
            provider_req_id = resp.provider_request_id
            attempt_id = resp.attempt_id
            red_err = redact_incident_text(resp.error_message) if resp.error_message else None
            dispatched = bool(resp.is_live_paid_call or resp.http_status is not None or resp.completed)
        else:
            err_str = str(exc or "")
            is_unavail = (
                err_cat == "PROVIDER_MODEL_UNAVAILABLE"
                or "PREFLIGHT_MODEL_UNAVAILABLE" in err_str
            )
            if not is_unavail and err_cat not in (
                "PROVIDER_HTTP_ERROR",
                "PROVIDER_RATE_LIMIT",
                "CONNECTION_TIMEOUT",
                "DNS_OR_NETWORK_FAILURE",
            ):
                return None, None
            outcome, reason = classify_provider_attempt_outcome(
                completed=False,
                has_content=False,
                http_status=diag.get("http_status"),
                error_message=err_str,
                catalog_available=(not is_unavail),
                endpoint_supported=True,
                standard_tariff_verified=True,
            )
            http_status = diag.get("http_status")
            provider_req_id = diag.get("provider_request_id")
            attempt_id = f"conv_exc_{model.model_id}_{int(self.clock_fn() * 1000)}"
            red_err = redact_incident_text(err_str)
            dispatched = bool(diag.get("inference_request_dispatched"))

        now_ts = utc_now_iso()
        prev_rs = self.store.get_model_route_state(project_id, role_cfg.role, model.model_id)
        prior_hist = list((prev_rs or {}).get("attempt_history") or [])
        obs_list: List[AttemptObservation] = []
        # Reconstruct consecutive trailing recoverable failures for R3 threshold continuity
        if outcome == AttemptOutcome.TRANSIENT_FAILURE:
            prev_consec = int((prev_rs or {}).get("consecutive_recoverable_failures") or 0)
            for h_idx, h in enumerate(prior_hist[-prev_consec:] if prev_consec > 0 else []):
                try:
                    h_out = AttemptOutcome(str(h.get("outcome") or AttemptOutcome.TRANSIENT_FAILURE.value))
                except ValueError:
                    h_out = AttemptOutcome.TRANSIENT_FAILURE
                obs_list.append(
                    AttemptObservation(
                        candidate_id=model.model_id,
                        attempt_id=str(h.get("attempt_id") or f"prior_{h_idx}"),
                        campaign_id=project_id,
                        outcome=h_out,
                        dispatched=True,
                        is_fresh=True,
                        round_index=h_idx + 1,
                        timestamp_utc=str(h.get("timestamp_utc") or now_ts),
                        http_status=h.get("http_status"),
                        provider_request_id=h.get("provider_request_id"),
                        error_message=h.get("error_message"),
                        evidence={"turn_type": "conversation"},
                    )
                )

        cur_obs = AttemptObservation(
            candidate_id=model.model_id,
            attempt_id=attempt_id,
            campaign_id=project_id,
            outcome=outcome,
            dispatched=dispatched,
            is_fresh=True,
            round_index=len(obs_list) + 1,
            timestamp_utc=now_ts,
            http_status=http_status,
            provider_request_id=provider_req_id,
            error_message=red_err,
            evidence={"turn_type": "conversation", "task_id": task_id, "reason": reason},
        )
        obs_list.append(cur_obs)
        av = evaluate_availability_state(
            model.model_id, obs_list, required_attempts=R3_REQUIRED_FRESH_ATTEMPTS
        )
        attempt_entry = {
            "attempt_id": attempt_id,
            "round_index": len(obs_list),
            "timestamp_utc": now_ts,
            "http_status": http_status,
            "outcome": outcome.value,
            "reason": redact_incident_text(reason),
            "provider_request_id": provider_req_id,
            "error_message": red_err,
            "turn_type": "conversation",
            "task_id": task_id,
        }
        rs_updated = self.store.record_model_attempt_state(
            project_id=project_id,
            role=role_cfg.role,
            model_id=model.model_id,
            quality_rank=quality_rank,
            availability_status=av.status.value,
            attempt_entry=attempt_entry,
            is_recoverable_failure=(outcome == AttemptOutcome.TRANSIENT_FAILURE),
            reset_consecutive_on_success=(av.status == AvailabilityStatus.REACHABLE),
        )
        if av.status in BLOCKED_AVAILABILITY_STATUSES or av.status == AvailabilityStatus.TEMPORARILY_UNAVAILABLE:
            cp_id = self.store.record_checkpoint(
                project_id=project_id,
                phase="MODEL_INCIDENT_CHECKPOINT",
                active_task_id=task_id,
                state_snapshot={
                    "role": role_cfg.role,
                    "model_id": model.model_id,
                    "availability_status": av.status.value,
                    "next_enabled_fallback": next_fallback,
                    "turn_type": "conversation",
                },
            )
            unresolved_ids = [
                o["outcome_id"]
                for o in self.store.list_external_outcomes(project_id, only_unresolved=True)
            ]
            support_report = build_redacted_support_incident_report(
                project_id=project_id,
                role=role_cfg.role,
                model_id=model.model_id,
                quality_rank=quality_rank,
                availability_status=av.status.value,
                failover_model_id=next_fallback,
                disabled_conditional_fallback=disabled_fb,
                attempt_history=rs_updated["attempt_history"],
                preserved_task_id=task_id,
                preserved_checkpoint_id=cp_id,
                unresolved_liability_ids=unresolved_ids,
            )
            inc = self.store.open_model_incident(
                project_id=project_id,
                role=role_cfg.role,
                model_id=model.model_id,
                availability_status=av.status.value,
                failover_model_id=next_fallback,
                blocked_without_fallback=(next_fallback is None),
                attempt_history=rs_updated["attempt_history"],
                support_report=support_report,
                preserved_task_id=task_id,
                preserved_checkpoint_id=cp_id,
            )
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=task_id,
                alert_code="MODEL_INCIDENT_OPENED",
                severity="CRITICAL" if next_fallback is None else "WARNING",
                summary=(
                    f"Model incident '{inc['incident_id']}' opened for role '{role_cfg.role}' "
                    f"model '{model.model_id}' ({av.status.value}); "
                    + (
                        f"qualified fallback '{next_fallback}' available while preserving quality rank."
                        if next_fallback
                        else f"no qualified fallback enabled (disabled candidate '{disabled_fb}' NOT dispatched)."
                    )
                ),
                details={"incident_id": inc["incident_id"], "support_report": inc["support_report"]},
            )
            return av.status, inc
        return av.status, None

    def detach_conversation_stream(
        self,
        *,
        project_id: str,
        stream_id: str,
        actor: str,
        reason: str = "owner_stopped_ui_stream",
    ) -> Dict[str, Any]:
        """Marks a conversation stream as UI-detached without falsely claiming upstream termination or zero cost."""
        clean_actor = assert_human_actor(actor, "detach_conversation_stream")
        ckpt = self.store.get_stream_checkpoint(stream_id)
        if ckpt is None or ckpt["project_id"] != project_id:
            raise KeyError(f"Stream checkpoint {stream_id!r} not found in project {project_id!r}")
        updated_ckpt, ev = self.store.mark_stream_ui_detached(
            stream_id, reason=f"{reason} (by {clean_actor})"
        )
        return {
            "stream_checkpoint": updated_ckpt,
            "event": ev,
            "ui_stop_requested": True,
            "upstream_confirmed_terminated": False,
        }

    def request_task_clarification(
        self,
        *,
        project_id: str,
        task_id: str,
        question_text: str,
        gate_type: str = "clarification_needed",
        conversation_id: Optional[str] = None,
        options: Sequence[str] = (),
        consequences_text: str = "",
    ) -> Dict[str, Any]:
        """Requests an ordinary human clarification for a task, parks ONLY that task in WAITING_FOR_HUMAN,
        and records Luna's natural question in the project conversation without halting independent tasks.
        """
        if not is_clarification_gate_type(gate_type):
            raise ValueError(
                f"INVALID_CLARIFICATION_GATE_TYPE: {gate_type!r} is not an ordinary clarification gate; "
                "privileged approval gates must use standard human authorization flow."
            )
        clean_q = (question_text or "").strip()
        if not clean_q:
            raise ValueError("question_text must be non-empty.")
        task = self.store.get_task(project_id, task_id)
        if task is None:
            raise KeyError(f"Task {task_id!r} not found in project {project_id!r}.")

        now_epoch = float(self.clock_fn())
        q_ctx: Dict[str, Any] = {
            "task_id": task_id,
            "task_title": task["title"],
            "assigned_role": task["assigned_role"],
            "question": clean_q,
            "options": [str(o) for o in options if str(o).strip()],
            "decision_kind": "CLARIFICATION",
            "requires_operator_proof": False,
            "five_minute_policy": "Park task in WAITING_FOR_HUMAN after 5 minutes; continue independent tasks; never treat silence as approval.",
        }
        dec = self.store.ensure_human_decision(
            project_id=project_id,
            task_id=task_id,
            gate_type=gate_type,
            prompt_summary=clean_q,
            now_epoch=now_epoch,
            question_context=q_ctx,
            consequences_text=consequences_text or "Task remains paused until you answer; independent tasks continue working.",
            bound_task_revision=task["task_revision"],
            bound_scope_hash=task["scope_hash"],
        )
        updated_task = self.store.update_task_state(project_id, task_id, "WAITING_FOR_HUMAN")
        self.store.record_checkpoint(
            project_id=project_id,
            phase="WAITING_FOR_HUMAN",
            active_task_id=task_id,
            state_snapshot={
                "decision_id": dec["decision_id"],
                "gate_type": gate_type,
                "decision_kind": "CLARIFICATION",
                "bound_task_revision": dec["bound_task_revision"],
                "bound_scope_hash": dec["bound_scope_hash"],
            },
        )

        # Post Luna's clarification question into the active conversation thread if available
        target_conv_id = conversation_id
        if target_conv_id is None:
            convs = self.store.list_conversations(project_id)
            if convs:
                target_conv_id = convs[0]["conversation_id"]
        luna_msg: Optional[Dict[str, Any]] = None
        if target_conv_id is not None:
            opts_block = ""
            if q_ctx["options"]:
                opts_block = "\n\nOptions:\n" + "\n".join(f"- {o}" for o in q_ctx["options"])
            luna_msg = self.store.append_conversation_message(
                conversation_id=target_conv_id,
                project_id=project_id,
                sender_role="luna",
                sender_actor="luna:clarification",
                content_text=f"**Clarification needed for `{task['title']}`:**\n\n{clean_q}{opts_block}",
                status="COMPLETED",
                turn_type="conversation",
                response_origin="SYSTEM_LOCAL_POLICY",
                linked_task_id=task_id,
                metadata={
                    "decision_id": dec["decision_id"],
                    "decision_kind": "CLARIFICATION",
                    "requires_operator_proof": False,
                    "gate_type": gate_type,
                },
            )
            self.store.link_conversation_task(
                conversation_id=target_conv_id,
                project_id=project_id,
                task_id=task_id,
                message_id=luna_msg["message_id"],
                link_reason="clarification_request",
            )

        ev = self.store.record_orchestrator_event(
            project_id=project_id,
            conversation_id=target_conv_id,
            message_id=luna_msg["message_id"] if luna_msg else None,
            task_id=task_id,
            event_type="CLARIFICATION_REQUESTED",
            severity="INFO",
            payload={
                "decision_id": dec["decision_id"],
                "task_id": task_id,
                "gate_type": gate_type,
                "decision_kind": "CLARIFICATION",
                "requires_operator_proof": False,
                "question_summary": clean_q[:500],
            },
        )
        return {
            "decision": dec,
            "task": updated_task,
            "message": luna_msg,
            "event": ev,
        }

    def answer_task_clarification(
        self,
        *,
        project_id: str,
        decision_id: str,
        answer_text: str,
        actor_id: str,
        conversation_id: Optional[str] = None,
        expected_task_revision: Optional[int] = None,
        expected_scope_hash: Optional[str] = None,
        contract: Optional[ProjectVerificationContract] = None,
    ) -> Dict[str, Any]:
        """Answers an ordinary clarification question without requiring OperatorAuthProof,
        strictly blocking any privileged approval gate or human_authorization_triggers task.
        """
        clean_actor = assert_human_actor(actor_id, "answer_task_clarification")
        snap = self.store.export_project_snapshot(project_id)
        dec_row = next((d for d in snap["human_decisions"] if d["decision_id"] == decision_id), None)
        if dec_row is None:
            raise KeyError(f"Human decision {decision_id!r} not found in project {project_id!r}.")
        if not is_clarification_gate_type(dec_row["gate_type"]) or dec_row.get("bound_artifact_sha256"):
            raise PermissionError(
                f"OPERATOR_PROOF_REQUIRED: decision {decision_id!r} ({dec_row['gate_type']!r}) "
                "requires explicit OperatorAuthProof."
            )
        task = self.store.get_task(project_id, dec_row["task_id"])
        if task is not None:
            if task.get("approval_gate_type") and not is_clarification_gate_type(task.get("approval_gate_type")):
                raise PermissionError(
                    f"OPERATOR_PROOF_REQUIRED: task {task['task_id']!r} requires privileged gate "
                    f"{task['approval_gate_type']!r}."
                )
            eff_contract = contract
            if eff_contract is None:
                proj = self.store.get_project(project_id)
                ws = Path(proj["workspace_path"]) if proj and proj.get("workspace_path") else None
                if ws is not None and (ws / "verification_contract.json").is_file():
                    try:
                        eff_contract = ProjectVerificationContract.from_json_file(ws / "verification_contract.json")
                    except Exception:
                        eff_contract = None
            if eff_contract is not None:
                trig = eff_contract.required_human_gate_for_paths(task["scope_paths"])
                if trig is not None and not is_clarification_gate_type(trig):
                    raise PermissionError(
                        f"OPERATOR_PROOF_REQUIRED: task {task['task_id']!r} touches protected path requiring "
                        f"privileged gate {trig!r}."
                    )

        resolved_dec, resumed_task = self.store.answer_clarification_decision(
            decision_id=decision_id,
            answer_text=answer_text,
            answered_by=clean_actor,
            expected_task_revision=expected_task_revision,
            expected_scope_hash=expected_scope_hash,
        )

        target_conv_id = conversation_id
        if target_conv_id is None:
            convs = self.store.list_conversations(project_id)
            if convs:
                target_conv_id = convs[0]["conversation_id"]
        owner_msg: Optional[Dict[str, Any]] = None
        if target_conv_id is not None:
            owner_msg = self.store.append_conversation_message(
                conversation_id=target_conv_id,
                project_id=project_id,
                sender_role="owner",
                sender_actor=clean_actor,
                content_text=(answer_text or "").strip(),
                status="COMPLETED",
                turn_type="conversation",
                response_origin="OWNER_INPUT",
                linked_task_id=resolved_dec["task_id"],
                metadata={
                    "answered_decision_id": decision_id,
                    "decision_kind": "CLARIFICATION",
                },
            )
            self.store.link_conversation_task(
                conversation_id=target_conv_id,
                project_id=project_id,
                task_id=resolved_dec["task_id"],
                message_id=owner_msg["message_id"],
                link_reason="clarification_answer",
            )

        ev = self.store.record_orchestrator_event(
            project_id=project_id,
            conversation_id=target_conv_id,
            message_id=owner_msg["message_id"] if owner_msg else None,
            task_id=resolved_dec["task_id"],
            event_type="CLARIFICATION_ANSWERED",
            severity="INFO",
            payload={
                "decision_id": resolved_dec["decision_id"],
                "task_id": resolved_dec["task_id"],
                "status": resolved_dec["status"],
                "answered_by": clean_actor,
                "resumed_task_status": resumed_task["status"] if resumed_task else None,
                "decision_kind": "CLARIFICATION",
            },
        )
        return {
            "decision": resolved_dec,
            "task": resumed_task,
            "message": owner_msg,
            "event": ev,
        }

    def _build_project_continuity_context(
        self,
        *,
        project_id: str,
        current_conversation_id: str,
        snap: Dict[str, Any],
        proj: Dict[str, Any],
        active_hold: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Builds bounded, verified cross-conversation project continuity from persisted SQLite state.

        Strictly excludes untrusted workspace file content so untrusted repo data can never
        masquerade as owner instructions or approved project decisions.
        """
        if "artifacts_by_task" in snap and isinstance(snap["artifacts_by_task"], dict):
            artifacts_by_task = snap["artifacts_by_task"]
        else:
            artifacts_by_task = {}
            for art in snap.get("model_artifacts") or []:
                tid = str(art.get("task_id") or "")
                if tid:
                    artifacts_by_task[tid] = art

        completed_work: List[Dict[str, Any]] = []
        for t in snap.get("tasks") or []:
            if t.get("status") != "COMPLETED":
                continue
            art = artifacts_by_task.get(str(t["task_id"]))
            completed_work.append({
                "task_id": t["task_id"],
                "title": str(t.get("title") or "")[:160],
                "assigned_role": t.get("assigned_role"),
                "updated_at_utc": t.get("updated_at_utc"),
                "latest_artifact_id": art.get("artifact_id") if art else None,
                "decision_summary": str(art.get("decision_summary") or "")[:200] if art else None,
            })

        approved_decisions: List[Dict[str, Any]] = []
        unresolved_questions: List[Dict[str, Any]] = []
        for dec in snap.get("human_decisions") or []:
            st = str(dec.get("status") or "").upper()
            is_clarif = is_clarification_gate_type(dec.get("gate_type")) and not bool(dec.get("bound_artifact_sha256"))
            if st in ("APPROVED", "CLARIFIED"):
                approved_decisions.append({
                    "decision_id": dec["decision_id"],
                    "task_id": dec["task_id"],
                    "decision_kind": "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL",
                    "gate_type": dec.get("gate_type"),
                    "summary": str(dec.get("prompt_summary") or "")[:180],
                    "owner_response": str(dec.get("decision_note") or "")[:240],
                    "resolved_at_utc": dec.get("resolved_at_utc"),
                })
            elif st == "PENDING":
                unresolved_questions.append({
                    "decision_id": dec["decision_id"],
                    "task_id": dec["task_id"],
                    "decision_kind": "CLARIFICATION" if is_clarif else "PRIVILEGED_APPROVAL",
                    "gate_type": dec.get("gate_type"),
                    "summary": str(dec.get("prompt_summary") or "")[:220],
                    "parked_over_5m": bool(dec.get("timeout_alert_emitted")),
                })

        if "other_conversations" in snap and isinstance(snap["other_conversations"], list):
            other_conversations = list(snap["other_conversations"][:8])
        else:
            other_conversations = []
            if self.store.has_orchestrator_v2_schema():
                for conv in self.store.list_conversations(project_id)[:12]:
                    cid = conv["conversation_id"]
                    if cid == current_conversation_id:
                        continue
                    owner_goal_excerpt: Optional[str] = None
                    try:
                        c_msgs = self.store.list_conversation_messages(cid, project_id=project_id, limit=8)
                        for cm in reversed(c_msgs):
                            if str(cm.get("sender_role") or "").lower() == "owner" and str(cm.get("content_text") or "").strip():
                                owner_goal_excerpt = str(cm["content_text"]).strip()[:180]
                                break
                    except Exception:
                        owner_goal_excerpt = None
                    other_conversations.append({
                        "conversation_id": cid,
                        "title": str(conv.get("title") or "")[:120],
                        "status": conv.get("status"),
                        "updated_at_utc": conv.get("updated_at_utc"),
                        "latest_owner_note_excerpt": owner_goal_excerpt,
                    })
                    if len(other_conversations) >= 8:
                        break

        return {
            "source_authority": "VERIFIED_LOCAL_SQLITE_STATE_ONLY",
            "objective": str(proj.get("objective") or "")[:600],
            "constraints": [str(c)[:200] for c in (proj.get("constraints") or [])[:15]],
            "plan_revision": proj.get("plan_revision", 0),
            "completed_work": completed_work[-12:],
            "approved_owner_decisions": approved_decisions[-12:],
            "unresolved_questions_and_gates": unresolved_questions[:10],
            "other_project_conversations": other_conversations,
            "active_hold_summary": (
                {
                    "hold_id": active_hold["hold_id"],
                    "status": active_hold["status"],
                    "changed_requirements": list((active_hold.get("changed_requirements") or [])[:10]),
                    "clarification_turn_count": len(active_hold.get("clarification_turns") or []),
                }
                if active_hold is not None
                else None
            ),
        }

    def prepare_conversation_turn(
        self,
        *,
        project_id: str,
        conversation_id: str,
        owner_actor: str,
        owner_message: str,
        allow_live_conversation: bool = False,
        allow_synthetic_offline_transport: bool = False,
        linked_task_id: Optional[str] = None,
        linked_hold_id: Optional[str] = None,
        workspace_dir: Optional[str | Path] = None,
        include_workspace_context: bool = True,
        auto_activate_global_hold_on_explicit_rejection: bool = False,
        existing_owner_message: Optional[Dict[str, Any]] = None,
        owner_message_metadata: Optional[Dict[str, Any]] = None,
        assistant_message_metadata: Optional[Dict[str, Any]] = None,
        turn_action: str = "send",
    ) -> Dict[str, Any]:
        """Synchronously validates, persists messages/checkpoints, and assembles prompt context.

        Returns either `{"immediate_result": ...}` (no model dispatch needed) or `{"prepared": ...}`
        ready for `execute_prepared_conversation_turn` (either inline or in a dedicated stream thread).
        """
        t_start = time.perf_counter()
        clean_actor = assert_human_actor(owner_actor, "run_conversation_turn")
        clean_msg_text = (owner_message or "").strip()
        if not clean_msg_text:
            raise ValueError("owner_message must be non-empty.")

        t_state_0 = time.perf_counter()
        turn_state = self.store.get_conversation_turn_state(project_id, conversation_id, recent_message_limit=32)
        t_state_1 = time.perf_counter()

        proj = turn_state["project"]
        if proj is None:
            raise KeyError(f"Project {project_id!r} not found.")
        conv = turn_state["conversation"]
        if conv is None or conv["project_id"] != project_id:
            raise KeyError(f"Conversation {conversation_id!r} not found in project {project_id!r}.")

        active_hold = turn_state["active_hold"]
        effective_hold_id = linked_hold_id or (active_hold["hold_id"] if active_hold else None)

        if existing_owner_message is not None:
            owner_msg = existing_owner_message
        else:
            owner_msg = self.store.append_conversation_message(
                conversation_id=conversation_id,
                project_id=project_id,
                sender_role="owner",
                sender_actor=clean_actor,
                content_text=clean_msg_text,
                status="COMPLETED",
                turn_type="conversation",
                response_origin="OWNER_INPUT",
                metadata=owner_message_metadata,
                linked_task_id=linked_task_id,
                linked_hold_id=effective_hold_id,
            )
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=owner_msg["message_id"],
                task_id=linked_task_id,
                event_type="CONVERSATION_MESSAGE_CREATED",
                severity="INFO",
                payload={
                    "message_id": owner_msg["message_id"],
                    "sender_role": "owner",
                    "sender_actor": clean_actor,
                    "seq": owner_msg["seq"],
                    "linked_hold_id": effective_hold_id,
                    "turn_action": turn_action,
                },
            )

        tasks_snapshot = turn_state["tasks"]
        pending_clarifications = [
            d for d in turn_state["human_decisions"]
            if d["status"] == "PENDING" and is_clarification_gate_type(d["gate_type"]) and not d.get("bound_artifact_sha256")
        ]
        pending_privileged = [
            d for d in turn_state["human_decisions"]
            if d["status"] == "PENDING" and not (is_clarification_gate_type(d["gate_type"]) and not d.get("bound_artifact_sha256"))
        ]
        active_exec_grant = turn_state["active_workflow_grant"]
        conv_intent = classify_conversation_intent(
            clean_msg_text,
            has_pending_clarification=bool(pending_clarifications),
            execution_grant_active=active_exec_grant is not None,
        )

        # Stage 1 & 2: Detect explicit owner rejection in authenticated owner conversation (never on regenerate!)
        if (
            auto_activate_global_hold_on_explicit_rejection
            and turn_action == "send"
            and conv_intent["intent"] == "global_rejection_signal"
            and active_hold is None
        ):
            activated_hold, _created = self._activate_global_rejection_hold(
                project_id=project_id,
                owner_statement=clean_msg_text,
                actor=clean_actor,
                conversation_id=conversation_id,
                activation_source="explicit_owner_conversation_rejection",
            )
            active_hold = activated_hold
            effective_hold_id = activated_hold["hold_id"]
            quiesced_cnt = len(activated_hold.get("quiesced_in_flight_tasks") or [])
            hold_ack_text = (
                f"**Stopping the project (`{activated_hold['hold_id']}`)**.\n\n"
                "Your stop is saved and no new work starts. Verified files are still being written, so the stop is not "
                "confirmed yet. It will be as soon as that write has finished.\n\n"
                f"Meanwhile, please explain why you rejected the current direction and what changed. {ARCHITECT} can prepare a "
                "revised plan once the stop is confirmed."
            ) if activated_hold["status"] == HOLD_REQUESTED else (
                f"**Durable `GLOBAL_HUMAN_REJECTION_HOLD` activated (`{activated_hold['hold_id']}`)**.\n\n"
                f"- Autonomous execution is **halted immediately** (quiesced in-flight tasks: `{quiesced_cnt}`).\n"
                "- All checkpoints, artifacts, verification evidence, and financial records are preserved.\n"
                "- This hold will **never** auto-release on timeout or silence.\n\n"
                "Please explain why you rejected the current direction and what requirements or constraints "
                f"changed. {GUIDE} will forward your explanation to **{ARCHITECT}** for technical analysis and a revised "
                f"plan — execution will resume **only** after you review {ARCHITECT}'s revised plan and explicitly "
                "click **Release Hold**."
            )
            luna_ack_msg = self.store.append_conversation_message(
                conversation_id=conversation_id,
                project_id=project_id,
                sender_role="luna",
                sender_actor="luna:bridge",
                content_text=hold_ack_text,
                status="COMPLETED",
                turn_type="hold_clarification",
                response_origin="DETERMINISTIC_LUNA_BRIDGE",
                linked_task_id=linked_task_id,
                linked_hold_id=effective_hold_id,
                metadata={
                    "reason": "GLOBAL_HUMAN_REJECTION_HOLD_ACTIVATED",
                    "hold_id": effective_hold_id,
                    "conversation_intent": conv_intent["intent"],
                    "matched_phrase": conv_intent.get("matched_phrase"),
                    "delivered_via_luna_bridge": True,
                    "paid_luna_inference_used": False,
                },
            )
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=luna_ack_msg["message_id"],
                event_type="CONVERSATION_MESSAGE_CREATED",
                severity="CRITICAL",
                payload={
                    "message_id": luna_ack_msg["message_id"],
                    "sender_role": "luna",
                    "hold_id": effective_hold_id,
                    "reason": "GLOBAL_HUMAN_REJECTION_HOLD_ACTIVATED",
                },
            )
            return {
                "immediate_result": {
                    "owner_message": owner_msg,
                    "reply_message": luna_ack_msg,
                    "stream_checkpoint": None,
                    "dispatched_to_model": False,
                    "reason": "GLOBAL_HUMAN_REJECTION_HOLD_ACTIVATED",
                    "conversation_intent": conv_intent,
                    "global_hold_activated": True,
                    "hold": activated_hold,
                    "bridge_role": "luna",
                    "luna_bridge_paid_calls": 0,
                }
            }

        # Stage 5: Mirror natural chat explanation into active Global Hold clarification_turns (never on regenerate)
        if active_hold is not None and turn_action != "regenerate":
            prior_hold_turns = list(active_hold.get("clarification_turns") or [])
            already_recorded_last = (
                bool(prior_hold_turns)
                and prior_hold_turns[-1].get("role") == "owner"
                and str(prior_hold_turns[-1].get("text") or "").strip() == clean_msg_text
            )
            if not already_recorded_last:
                active_hold = self.store.append_global_rejection_clarification_turn(
                    active_hold["hold_id"],
                    role="owner",
                    actor=clean_actor,
                    text=clean_msg_text,
                )
                self.store.record_orchestrator_event(
                    project_id=project_id,
                    conversation_id=conversation_id,
                    message_id=owner_msg["message_id"],
                    event_type="GLOBAL_HOLD_CLARIFICATION_TURN",
                    severity="INFO",
                    payload={
                        "hold_id": active_hold["hold_id"],
                        "role": "owner",
                        "actor": clean_actor,
                        "turn_count": len(active_hold.get("clarification_turns") or []),
                        "hold_status": active_hold["status"],
                        "source": "owner_conversation_message",
                    },
                )

        if not allow_live_conversation and not allow_synthetic_offline_transport:
            pending_decs = [d["decision_id"] for d in turn_state["human_decisions"] if d["status"] == "PENDING"]
            notice_text = (
                "Live AI conversation dispatch is disabled by default (`LIVE_CONVERSATION_DISABLED`). "
                f"Your message has been durably saved without calling any AI service (when enabled, {GUIDE} forwards messages to {ARCHITECT} for analysis).\n\n"
                f"- Project: `{project_id}` (status: `{proj['status']}`, plan_revision: `{proj['plan_revision']}`)\n"
                f"- Tasks tracked: `{len(tasks_snapshot)}` (completed: `{sum(1 for t in tasks_snapshot if t['status'] == 'COMPLETED')}`)\n"
                f"- Pending human decisions: `{len(pending_decs)}`\n"
                f"- Active global rejection hold: `{active_hold['hold_id'] if active_hold else 'none'}`"
            )
            sys_msg = self.store.append_conversation_message(
                conversation_id=conversation_id,
                project_id=project_id,
                sender_role="system",
                sender_actor="orchestrator_policy",
                content_text=notice_text,
                status="COMPLETED",
                turn_type="conversation",
                response_origin="SYSTEM_LOCAL_POLICY",
                linked_task_id=linked_task_id,
                linked_hold_id=effective_hold_id,
                metadata={
                    "reason": "LIVE_CONVERSATION_DISABLED",
                    "live_conversation_enabled": False,
                    "conversation_intent": conv_intent["intent"],
                },
            )
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=sys_msg["message_id"],
                event_type="CONVERSATION_LIVE_DISABLED_NOTICE",
                severity="INFO",
                payload={
                    "message_id": sys_msg["message_id"],
                    "reason": "LIVE_CONVERSATION_DISABLED",
                    "live_conversation_enabled": False,
                    "conversation_intent": conv_intent["intent"],
                },
            )
            return {
                "immediate_result": {
                    "owner_message": owner_msg,
                    "reply_message": sys_msg,
                    "stream_checkpoint": None,
                    "dispatched_to_model": False,
                    "reason": "LIVE_CONVERSATION_DISABLED",
                    "conversation_intent": conv_intent,
                    "bridge_role": "luna",
                    "luna_bridge_paid_calls": 0,
                }
            }

        if not allow_live_conversation and self.allow_authorized_live_project_dispatch and not self.replay_only:
            raise PaidDispatchBlockedError(
                "LIVE_CONVERSATION_DISABLED: cannot dispatch synthetic conversation on a live-enabled engine "
                "without explicit allow_live_conversation=True."
            )

        # Explicit project data-transmission authorization BEFORE sending workspace context to a live model!
        eff_ws_path = Path(workspace_dir).resolve() if workspace_dir else (
            Path(proj["workspace_path"]).resolve() if proj.get("workspace_path") else None
        )
        if allow_live_conversation:
            conv_grant = turn_state["active_conversation_grant"]
            if conv_grant is None:
                raise PaidDispatchBlockedError(
                    "CONVERSATION_GRANT_REQUIRED_FOR_LIVE_TRANSMISSION: an active owner-signed "
                    "`conversation` grant covering this project is required before sending workspace "
                    "context or conversation turns to an AI provider."
                )
            grant_ws = conv_grant.get("workspace_path")
            if eff_ws_path is not None and grant_ws:
                if Path(grant_ws).resolve() != eff_ws_path:
                    raise PaidDispatchBlockedError(
                        "CONVERSATION_GRANT_WORKSPACE_MISMATCH: active conversation grant workspace does not "
                        "match this project's canonical workspace path; refusing live data transmission."
                    )

        # Context-aware intelligent role routing between Luna (Communication & Handoff Bridge)
        # and Sol (Principal Intelligence) — avoids Sol-only dispatch and avoids double-calling both.
        t_route_0 = time.perf_counter()
        route_decision = select_conversation_role_route(
            clean_msg_text,
            conv_intent=conv_intent,
            active_hold=active_hold,
            has_tasks=bool(tasks_snapshot),
            has_pending_decisions=bool(pending_clarifications or pending_privileged),
            recent_messages=turn_state["recent_messages"],
            linked_task_id=linked_task_id,
        )
        initial_role = str(route_decision["initial_role"])
        routing_path = str(route_decision["routing_path"])
        routing_reason = str(route_decision["routing_reason"])
        escalate_capable = bool(route_decision.get("escalate_capable", False))

        if initial_role == "sol":
            # Direct Sol via deterministic local handoff (ZERO paid Luna inference!)
            self._record_luna_bridge_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=owner_msg["message_id"],
                task_id=linked_task_id,
                event_type="LUNA_BRIDGE_FORWARDED_TO_SOL",
                payload={
                    "direction": "owner_to_sol",
                    "owner_message_id": owner_msg["message_id"],
                    "target_role": "sol",
                    "routing_path": routing_path,
                    "routing_reason": routing_reason,
                    "phase_label": f"Forwarded directly to {ARCHITECT} (local routing)",
                },
            )
            selected_model = self._select_active_sol_model_for_conversation(project_id)
            t_route_1 = time.perf_counter()
            if selected_model is None:
                blocked_msg = self.store.append_conversation_message(
                    conversation_id=conversation_id,
                    project_id=project_id,
                    sender_role="system",
                    sender_actor="luna_bridge_policy",
                    content_text=(
                        f"Blocked because {ARCHITECT} is unavailable: the active {ARCHITECT} primary model has an open availability "
                        f"incident and no qualified {ARCHITECT} fallback is enabled (`gemini-4-argon` remains strictly disabled). "
                        f"{GUIDE} will not silently substitute for {ARCHITECT}'s reasoning."
                    ),
                    status="FAILED",
                    turn_type="conversation",
                    response_origin="SYSTEM_LOCAL_POLICY",
                    linked_hold_id=effective_hold_id,
                    metadata={
                        "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "sol",
                        "responsible_role": "sol",
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "luna_substituted": False,
                        "luna_model_inference_used": False,
                        "paid_luna_inference_used": False,
                    },
                )
                self.store.record_orchestrator_event(
                    project_id=project_id,
                    conversation_id=conversation_id,
                    message_id=blocked_msg["message_id"],
                    event_type="CONVERSATION_ROUTE_BLOCKED",
                    severity="WARNING",
                    payload={
                        "message_id": blocked_msg["message_id"],
                        "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "sol",
                        "luna_substituted": False,
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "phase_label": f"Blocked because {ARCHITECT} is unavailable",
                    },
                )
                return {
                    "immediate_result": {
                        "owner_message": owner_msg,
                        "reply_message": blocked_msg,
                        "stream_checkpoint": None,
                        "dispatched_to_model": False,
                        "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "sol",
                        "responsible_role": "sol",
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "luna_substituted": False,
                        "bridge_role": "luna",
                        "luna_bridge_paid_calls": 0,
                        "luna_model_calls": 0,
                        "sol_model_calls": 0,
                    }
                }
        else:
            # Direct Luna using her frozen enabled route chain (deepseek-v4.1-flash -> glm-5.3-flash)
            selected_model = self._select_active_luna_model_for_conversation(project_id)
            t_route_1 = time.perf_counter()
            if selected_model is None:
                blocked_msg = self.store.append_conversation_message(
                    conversation_id=conversation_id,
                    project_id=project_id,
                    sender_role="system",
                    sender_actor="orchestrator_policy",
                    content_text=(
                        f"Blocked because {GUIDE} is unavailable: all enabled frozen {GUIDE} models "
                        "(`deepseek-v4.1-flash`, `glm-5.3-flash`) currently have open availability incidents "
                        "and no unapproved fallback will be enabled."
                    ),
                    status="FAILED",
                    turn_type="conversation",
                    response_origin="SYSTEM_LOCAL_POLICY",
                    linked_hold_id=effective_hold_id,
                    metadata={
                        "reason": "LUNA_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "luna",
                        "responsible_role": "luna",
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "luna_substituted": False,
                        "luna_model_inference_used": False,
                        "paid_luna_inference_used": False,
                    },
                )
                self.store.record_orchestrator_event(
                    project_id=project_id,
                    conversation_id=conversation_id,
                    message_id=blocked_msg["message_id"],
                    event_type="CONVERSATION_ROUTE_BLOCKED",
                    severity="WARNING",
                    payload={
                        "message_id": blocked_msg["message_id"],
                        "reason": "LUNA_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "luna",
                        "luna_substituted": False,
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "phase_label": f"Blocked because {GUIDE} is unavailable",
                    },
                )
                return {
                    "immediate_result": {
                        "owner_message": owner_msg,
                        "reply_message": blocked_msg,
                        "stream_checkpoint": None,
                        "dispatched_to_model": False,
                        "reason": "LUNA_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "luna",
                        "responsible_role": "luna",
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "luna_substituted": False,
                        "bridge_role": "luna",
                        "luna_bridge_paid_calls": 0,
                        "luna_model_calls": 0,
                        "sol_model_calls": 0,
                    }
                }
            self.store.record_orchestrator_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=owner_msg["message_id"],
                task_id=linked_task_id,
                event_type="LUNA_CONVERSATION_STARTED",
                severity="INFO",
                payload={
                    "owner_message_id": owner_msg["message_id"],
                    "role": "luna",
                    "model_id": selected_model.model_id,
                    "routing_path": routing_path,
                    "routing_reason": routing_reason,
                    "escalate_capable": escalate_capable,
                    "phase_label": f"{GUIDE} is responding",
                },
            )

        # Filter active (non-superseded) conversation history up to the current owner message
        all_recent = [
            m for m in turn_state["recent_messages"]
            if not bool((m.get("metadata") or {}).get("superseded"))
            and int(m.get("seq") or 0) <= int(owner_msg.get("seq") or 0)
        ]
        formatted_history: List[Dict[str, Any]] = []
        prior_offline_owner_ids = set()
        for idx, m in enumerate(all_recent):
            if (
                m.get("response_origin") == "SYSTEM_LOCAL_POLICY"
                and (m.get("metadata") or {}).get("reason") == "LIVE_CONVERSATION_DISABLED"
                and idx > 0
                and all_recent[idx - 1].get("sender_role") == "owner"
            ):
                prior_offline_owner_ids.add(all_recent[idx - 1]["message_id"])
        for m in all_recent[-12:]:
            if m["message_id"] == owner_msg["message_id"]:
                continue
            is_prior_offline = (
                m["message_id"] in prior_offline_owner_ids
                or (
                    m.get("response_origin") == "SYSTEM_LOCAL_POLICY"
                    and (m.get("metadata") or {}).get("reason") == "LIVE_CONVERSATION_DISABLED"
                )
            )
            formatted_history.append({
                "seq": m["seq"],
                "sender_role": m["sender_role"],
                "status": m["status"],
                "prior_local_history_only": is_prior_offline,
                "content_text": m["content_text"][:2000],
            })

        t_ctx_0 = time.perf_counter()
        use_lightweight_ctx = bool(route_decision.get("lightweight_context", False))
        scoped_ctx: Optional[Dict[str, Any]] = None
        if include_workspace_context and eff_ws_path is not None and eff_ws_path.is_dir():
            scoped_ctx = collect_scoped_conversation_context(
                eff_ws_path,
                owner_message=clean_msg_text,
                objective=proj.get("objective") or "",
                constraints=proj.get("constraints") or [],
                tasks=tasks_snapshot,
                linked_task_id=linked_task_id,
                lightweight_greeting_mode=use_lightweight_ctx,
            )

        recent_verifs = turn_state["recent_verifications"]
        project_continuity = self._build_project_continuity_context(
            project_id=project_id,
            current_conversation_id=conversation_id,
            snap=turn_state,
            proj=proj,
            active_hold=active_hold,
        )
        t_ctx_1 = time.perf_counter()

        asst_meta: Dict[str, Any] = {
            "responsible_role": initial_role,
            "routing_path": routing_path,
            "routing_reason": routing_reason,
            "delivered_via_luna_bridge": (initial_role == "sol"),
            "bridge_role": "luna",
            "bridge_mode": (
                "DETERMINISTIC_LOCAL_HANDOFF"
                if initial_role == "sol"
                else "LUNA_DIRECT_MODEL_INFERENCE"
            ),
            "luna_model_inference_used": (initial_role == "luna"),
            "paid_luna_inference_used": False,
            "turn_action": turn_action,
            "source_owner_message_id": owner_msg["message_id"],
        }
        if assistant_message_metadata:
            asst_meta.update(assistant_message_metadata)

        assistant_msg = self.store.append_conversation_message(
            conversation_id=conversation_id,
            project_id=project_id,
            sender_role=initial_role,
            sender_actor=f"{initial_role}:{selected_model.model_id}",
            content_text="",
            status="STREAMING",
            model_id=selected_model.model_id,
            turn_type="conversation",
            response_origin="PENDING_STREAM",
            linked_task_id=linked_task_id,
            linked_hold_id=effective_hold_id,
            metadata=asst_meta,
        )
        ckpt = self.store.create_stream_checkpoint(
            conversation_id=conversation_id,
            message_id=assistant_msg["message_id"],
            project_id=project_id,
            model_id=selected_model.model_id,
        )
        stream_id = ckpt["stream_id"]
        self.store.record_orchestrator_event(
            project_id=project_id,
            conversation_id=conversation_id,
            message_id=assistant_msg["message_id"],
            task_id=linked_task_id,
            event_type="STREAM_STARTED",
            severity="INFO",
            payload={
                "stream_id": stream_id,
                "message_id": assistant_msg["message_id"],
                "owner_message_id": owner_msg["message_id"],
                "model_id": selected_model.model_id,
                "role": initial_role,
                "routing_path": routing_path,
                "routing_reason": routing_reason,
                "bridge_role": "luna",
                "luna_model_inference_used": (initial_role == "luna"),
                "paid_luna_inference_used": False,
                "phase_label": (f"{GUIDE} is responding" if initial_role == "luna" else f"{ARCHITECT} is analyzing"),
                "turn_type": "conversation",
                "turn_action": turn_action,
            },
        )

        prompt_payload: Dict[str, Any] = {
            "project_id": project_id,
            "objective": proj["objective"],
            "constraints": proj["constraints"],
            "project_status": proj["status"],
            "plan_revision": proj["plan_revision"],
            "conversation_intent": conv_intent,
            "turn_action": turn_action,
            "project_continuity": project_continuity,
            "active_global_hold": (
                {
                    "hold_id": active_hold["hold_id"],
                    "status": active_hold["status"],
                    "trigger_statement": active_hold["trigger_statement"],
                    "clarification_turn_count": len(active_hold.get("clarification_turns") or []),
                }
                if active_hold is not None
                else None
            ),
            "pending_clarifications": [
                {
                    "decision_id": d["decision_id"],
                    "task_id": d["task_id"],
                    "gate_type": d["gate_type"],
                    "question": d["prompt_summary"][:400],
                }
                for d in pending_clarifications[:10]
            ],
            "pending_privileged_approvals": [
                {
                    "decision_id": d["decision_id"],
                    "task_id": d["task_id"],
                    "gate_type": d["gate_type"],
                    "requires_operator_proof": True,
                    "summary": d["prompt_summary"][:300],
                }
                for d in pending_privileged[:10]
            ],
            "tasks_summary": [
                {
                    "task_id": t["task_id"],
                    "title": t["title"],
                    "assigned_role": t["assigned_role"],
                    "status": t["status"],
                    "task_revision": t["task_revision"],
                    "scope_paths": t.get("scope_paths") or [],
                }
                for t in tasks_snapshot[:30]
            ],
            "recent_verifications": [
                {
                    "task_id": v.get("task_id"),
                    "passed": bool(v.get("passed")),
                    "test_passed_count": v.get("test_passed_count"),
                    "test_total_count": v.get("test_total_count"),
                    "blockers": (v.get("blockers") or [])[:5],
                }
                for v in recent_verifs
            ],
            "recent_conversation": formatted_history,
            "owner_message_id": owner_msg["message_id"],
            "assistant_message_id": assistant_msg["message_id"],
            "owner_message": clean_msg_text,
        }
        if turn_action in ("edited_resubmit", "regenerate"):
            prompt_payload["read_only_conversation_revision_note"] = (
                "This turn is a read-only conversational edit or regeneration requested by the owner. "
                "Do NOT claim to re-run tools, modify files, or repeat previously completed autonomous tasks."
            )
        context_manifest: Optional[Dict[str, Any]] = None
        if scoped_ctx is not None:
            prompt_payload["untrusted_workspace_data"] = scoped_ctx["untrusted_workspace_data"]
            context_manifest = scoped_ctx["context_manifest"]
        if active_hold is not None:
            prompt_payload["hold_clarification_mode"] = True
            prompt_payload["hold_id"] = active_hold["hold_id"]
        if initial_role == "sol":
            prompt_payload["handoff_bridge"] = {
                "bridge_role": "luna",
                "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
                "paid_luna_inference_used": False,
                "direction": "owner_to_sol",
                "owner_message_id": owner_msg["message_id"],
                "target_role": "sol",
                "routing_path": routing_path,
                "routing_reason": routing_reason,
            }
        else:
            prompt_payload["luna_escalation_enabled"] = escalate_capable
            prompt_payload["role_responsibilities"] = {
                "luna": "Communication & Handoff Bridge",
                "sol": "Principal Intelligence",
            }

        local_timing_ms = {
            "state_read_ms": round((t_state_1 - t_state_0) * 1000.0, 2),
            "routing_ms": round((t_route_1 - t_route_0) * 1000.0, 2),
            "context_prep_ms": round((t_ctx_1 - t_ctx_0) * 1000.0, 2),
            "setup_total_ms": round((time.perf_counter() - t_start) * 1000.0, 2),
        }

        return {
            "prepared": {
                "project_id": project_id,
                "conversation_id": conversation_id,
                "linked_task_id": linked_task_id,
                "allow_live_conversation": allow_live_conversation,
                "owner_msg": owner_msg,
                "assistant_msg": assistant_msg,
                "stream_checkpoint": ckpt,
                "stream_id": stream_id,
                "initial_role": initial_role,
                "route_decision": route_decision,
                "selected_model": selected_model,
                "prompt_payload": prompt_payload,
                "context_manifest": context_manifest,
                "conv_intent": conv_intent,
                "turn_action": turn_action,
                "local_timing_ms": local_timing_ms,
                "include_workspace_context": include_workspace_context,
                "eff_ws_path": str(eff_ws_path) if eff_ws_path is not None else None,
                "workspace_objective": proj.get("objective") or "",
                "workspace_constraints": list(proj.get("constraints") or []),
                "tasks_snapshot": tasks_snapshot,
                "clean_msg_text": clean_msg_text,
                "used_lightweight_context": use_lightweight_ctx,
            }
        }

    def execute_prepared_conversation_turn(
        self,
        prepared: Dict[str, Any],
        *,
        on_delta: Optional[Callable[[Dict[str, Any]], None]] = None,
        stream_abort_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
    ) -> Dict[str, Any]:
        """Dispatches a prepared conversation turn with cooperative cancellation & late-chunk protection."""
        project_id = prepared["project_id"]
        conversation_id = prepared["conversation_id"]
        linked_task_id = prepared["linked_task_id"]
        allow_live_conversation = bool(prepared["allow_live_conversation"])
        owner_msg = prepared["owner_msg"]
        assistant_msg = prepared["assistant_msg"]
        stream_id = prepared["stream_id"]
        initial_role = str(prepared.get("initial_role") or "sol")
        route_decision = dict(prepared.get("route_decision") or {})
        routing_path = str(
            route_decision.get("routing_path")
            or ("direct_luna" if initial_role == "luna" else "direct_sol_local_handoff")
        )
        routing_reason = str(route_decision.get("routing_reason") or "")
        escalate_capable = bool(route_decision.get("escalate_capable", initial_role == "luna"))
        selected_model = prepared["selected_model"]
        prompt_payload = prepared["prompt_payload"]
        context_manifest = prepared["context_manifest"]
        conv_intent = prepared["conv_intent"]
        local_timing_ms = dict(prepared.get("local_timing_ms") or {})

        t_dispatch_start = time.perf_counter()
        first_token_mono: Dict[str, Optional[float]] = {"ts": None}
        saw_deltas = False

        active_role = initial_role
        active_model = selected_model
        luna_model_calls = 0
        sol_model_calls = 0
        luna_paid_calls = 0
        luna_fallback_used = False
        handoff_evidence: Optional[Dict[str, Any]] = None

        def _is_cancelled_now() -> bool:
            return bool(stream_abort_event is not None and stream_abort_event.is_set())

        def _emit_delta_to_store(delta_text: str) -> None:
            nonlocal saw_deltas
            if not delta_text:
                return
            if _is_cancelled_now():
                cur_state = self.store.get_stream_checkpoint(stream_id)
                if cur_state and not cur_state["ui_stop_requested"]:
                    self.store.mark_stream_ui_detached(stream_id, reason="owner_cancelled_generation")
                return
            if first_token_mono["ts"] is None:
                first_token_mono["ts"] = time.perf_counter()
            cur_ckpt, ev = self.store.append_stream_checkpoint_delta(
                stream_id,
                delta_text,
                emit_event=True,
            )
            if ev is None or cur_ckpt["ui_stop_requested"]:
                return
            saw_deltas = True
            if on_delta is not None:
                try:
                    on_delta(ev)
                except Exception:
                    pass

        def _build_cancel_before_dispatch_result(
            *,
            role_now: str,
            model_now: RoleModelConfig,
            summary_text: str,
        ) -> Dict[str, Any]:
            cur_pre = self.store.get_stream_checkpoint(stream_id)
            if cur_pre and not cur_pre["ui_stop_requested"]:
                self.store.mark_stream_ui_detached(stream_id, reason="owner_cancelled_before_dispatch")
            cancel_diag = {
                "timestamp_utc": utc_now_iso(),
                "model_id": model_now.model_id,
                "endpoint": model_now.endpoint,
                "failure_origin": "owner_cancelled",
                "error_category": "CANCELLED_BY_OWNER",
                "http_request_attempted": False,
                "validation_request_attempted": False,
                "inference_request_dispatched": False,
                "provider_response_received": False,
                "http_status": None,
                "provider_request_id": None,
                "validation_url": None,
                "provider_reason": "Cancelled by owner before dispatch",
                "summary": summary_text,
                "cancelled_by_owner": True,
                "cancelled_before_dispatch": True,
                "upstream_close_attempted": False,
                "upstream_confirmed_terminated": False,
            }
            final_ckpt, _ev = self.store.finalize_stream_checkpoint(
                stream_id,
                status="ABORTED_UI_DETACHED",
                final_text=None,
                upstream_confirmed_terminated=False,
                error_summary=cancel_diag["summary"],
            )
            final_msg = self.store.update_conversation_message(
                assistant_msg["message_id"],
                response_origin="CANCELLED_BEFORE_DISPATCH",
                metadata_update={
                    "stream_id": stream_id,
                    "responsible_role": role_now,
                    "reasoning_role": role_now,
                    "reasoning_model_id": model_now.model_id,
                    "routing_path": routing_path,
                    "routing_reason": routing_reason,
                    "luna_model_inference_used": (luna_model_calls > 0),
                    "paid_luna_inference_used": (luna_paid_calls > 0),
                    "handoff_evidence": handoff_evidence,
                    "ui_stop_requested": True,
                    "cancelled_by_owner": True,
                    "cancelled_before_dispatch": True,
                    "upstream_close_attempted": False,
                    "upstream_confirmed_terminated": False,
                    "transport_diagnostics": cancel_diag,
                    "error_category": "CANCELLED_BY_OWNER",
                    "failure_origin": "owner_cancelled",
                    "http_request_attempted": False,
                    "inference_request_dispatched": False,
                    "provider_response_received": False,
                },
            )
            return {
                "owner_message": owner_msg,
                "reply_message": final_msg,
                "stream_checkpoint": final_ckpt,
                "dispatched_to_model": (luna_model_calls + sol_model_calls) > 0,
                "reason": "ABORTED_UI_DETACHED",
                "cancelled_by_owner": True,
                "cancelled_before_dispatch": (luna_model_calls + sol_model_calls) == 0,
                "transport_diagnostics": cancel_diag,
                "responsible_role": role_now,
                "reasoning_role": role_now,
                "reasoning_model_id": model_now.model_id,
                "routing_path": routing_path,
                "routing_reason": routing_reason,
                "handoff_evidence": handoff_evidence,
                "bridge_role": "luna",
                "luna_bridge_paid_calls": luna_paid_calls,
                "luna_model_calls": luna_model_calls,
                "sol_model_calls": sol_model_calls,
                "luna_substituted": False,
                "local_timing_ms": local_timing_ms,
            }

        def _finalize_exception(
            exc: Exception,
            *,
            role_now: str,
            model_now: RoleModelConfig,
        ) -> Dict[str, Any]:
            red_err = redact_incident_text(str(exc))
            cancelled_now = _is_cancelled_now()
            cur = self.store.get_stream_checkpoint(stream_id)
            ui_detached_exc = cancelled_now or bool(cur and cur["ui_stop_requested"])
            if ui_detached_exc and cur and not cur["ui_stop_requested"]:
                self.store.mark_stream_ui_detached(stream_id, reason="owner_cancelled_generation")
            raw_td = getattr(exc, "transport_diagnostics", None)
            if isinstance(raw_td, dict):
                exc_diag = dict(raw_td)
            elif ui_detached_exc:
                exc_diag = {
                    "timestamp_utc": utc_now_iso(),
                    "model_id": model_now.model_id,
                    "endpoint": model_now.endpoint,
                    "failure_origin": "owner_cancelled",
                    "error_category": "CANCELLED_BY_OWNER",
                    "http_request_attempted": True,
                    "validation_request_attempted": False,
                    "inference_request_dispatched": True,
                    "provider_response_received": False,
                    "http_status": None,
                    "provider_request_id": None,
                    "validation_url": None,
                    "provider_reason": red_err,
                    "summary": "Generation stopped by owner. Local stream closed; provider-side computation termination is not confirmed.",
                    "cancelled_by_owner": True,
                    "upstream_close_attempted": True,
                    "upstream_confirmed_terminated": False,
                }
            else:
                is_auth_err = isinstance(exc, (LiveAuthorizationError, PaidDispatchBlockedError, PermissionError))
                exc_diag = {
                    "timestamp_utc": utc_now_iso(),
                    "model_id": model_now.model_id,
                    "endpoint": model_now.endpoint,
                    "failure_origin": "local_authorization" if is_auth_err else "local_application",
                    "error_category": "LOCAL_AUTHORIZATION_FAILURE" if is_auth_err else "LOCAL_APPLICATION_FAILURE",
                    "http_request_attempted": False,
                    "validation_request_attempted": False,
                    "inference_request_dispatched": False,
                    "provider_response_received": False,
                    "http_status": None,
                    "provider_request_id": None,
                    "validation_url": None,
                    "provider_reason": red_err,
                    "summary": red_err,
                }
            has_partial = bool(cur and cur["accumulated_bytes"] > 0)
            final_st = "ABORTED_UI_DETACHED" if ui_detached_exc else ("INTERRUPTED" if has_partial else "FAILED")
            final_ckpt, _ev = self.store.finalize_stream_checkpoint(
                stream_id,
                status=final_st,
                final_text=None,
                upstream_confirmed_terminated=False,
                error_summary=str(exc_diag.get("summary") or red_err),
            )
            final_msg = self.store.update_conversation_message(
                assistant_msg["message_id"],
                metadata_update={
                    "stream_id": stream_id,
                    "responsible_role": role_now,
                    "reasoning_role": role_now,
                    "reasoning_model_id": model_now.model_id,
                    "routing_path": routing_path,
                    "routing_reason": routing_reason,
                    "luna_model_inference_used": (luna_model_calls > 0),
                    "paid_luna_inference_used": (luna_paid_calls > 0),
                    "luna_fallback_used": luna_fallback_used,
                    "handoff_evidence": handoff_evidence,
                    "ui_stop_requested": ui_detached_exc,
                    "cancelled_by_owner": ui_detached_exc,
                    "upstream_confirmed_terminated": False,
                    "transport_diagnostics": exc_diag,
                    "error_category": exc_diag.get("error_category"),
                    "failure_origin": exc_diag.get("failure_origin"),
                    "http_request_attempted": bool(exc_diag.get("http_request_attempted")),
                    "validation_request_attempted": bool(exc_diag.get("validation_request_attempted")),
                    "inference_request_dispatched": bool(exc_diag.get("inference_request_dispatched")),
                    "provider_response_received": bool(exc_diag.get("provider_response_received")),
                    "http_status": exc_diag.get("http_status"),
                    "provider_request_id": exc_diag.get("provider_request_id"),
                },
            )
            return {
                "owner_message": owner_msg,
                "reply_message": final_msg,
                "stream_checkpoint": final_ckpt,
                "dispatched_to_model": bool(exc_diag.get("inference_request_dispatched")) or (luna_model_calls + sol_model_calls) > 0,
                "reason": "ABORTED_UI_DETACHED" if ui_detached_exc else str(exc_diag.get("error_category") or "STREAM_EXCEPTION"),
                "cancelled_by_owner": ui_detached_exc,
                "error": None if ui_detached_exc else red_err,
                "transport_diagnostics": exc_diag,
                "error_category": exc_diag.get("error_category"),
                "failure_origin": exc_diag.get("failure_origin"),
                "http_request_attempted": bool(exc_diag.get("http_request_attempted")),
                "validation_request_attempted": bool(exc_diag.get("validation_request_attempted")),
                "inference_request_dispatched": bool(exc_diag.get("inference_request_dispatched")),
                "provider_response_received": bool(exc_diag.get("provider_response_received")),
                "responsible_role": role_now,
                "reasoning_role": role_now,
                "reasoning_model_id": model_now.model_id,
                "routing_path": routing_path,
                "routing_reason": routing_reason,
                "handoff_evidence": handoff_evidence,
                "bridge_role": "luna",
                "luna_bridge_paid_calls": luna_paid_calls,
                "luna_model_calls": luna_model_calls,
                "sol_model_calls": sol_model_calls,
                "luna_substituted": False,
                "local_timing_ms": local_timing_ms,
            }

        # Cancelled before dispatch even started -> ZERO provider calls, ZERO cost!
        if _is_cancelled_now():
            return _build_cancel_before_dispatch_result(
                role_now=active_role,
                model_now=active_model,
                summary_text="Generation stopped by owner before provider dispatch.",
            )

        # Dispatch helper supporting zero-delay Luna escalation-prefix detection & R3 Luna fallback
        def _invoke_role_with_luna_fallback(
            *,
            role_to_run: str,
            model_to_run: RoleModelConfig,
            payload_to_send: Dict[str, Any],
            use_escalation_gate: bool,
        ) -> Tuple[Optional[WorkflowTransportResponse], RoleModelConfig, Optional[Dict[str, Any]], str]:
            nonlocal luna_model_calls, sol_model_calls, luna_paid_calls, luna_fallback_used
            cur_model = model_to_run
            attempt_idx = 1
            while True:
                gate_decided = not use_escalation_gate
                gate_is_esc = False
                gate_buf = ""

                def _gated_delta(delta_text: str) -> None:
                    nonlocal gate_decided, gate_is_esc, gate_buf
                    if not delta_text:
                        return
                    if _is_cancelled_now():
                        cur_state = self.store.get_stream_checkpoint(stream_id)
                        if cur_state and not cur_state["ui_stop_requested"]:
                            self.store.mark_stream_ui_detached(stream_id, reason="owner_cancelled_generation")
                        return
                    if gate_is_esc:
                        gate_buf += delta_text
                        return
                    if gate_decided:
                        _emit_delta_to_store(delta_text)
                        return
                    gate_buf += delta_text
                    stripped_lead = gate_buf.lstrip()
                    if not stripped_lead:
                        return
                    if stripped_lead.startswith(LUNA_ESCALATION_PREFIX):
                        gate_decided = True
                        gate_is_esc = True
                        return
                    if LUNA_ESCALATION_PREFIX.startswith(stripped_lead):
                        return
                    # Immediately confirmed as normal text (character 1 != '[') -> 0ms buffering delay!
                    gate_decided = True
                    gate_is_esc = False
                    to_flush = gate_buf
                    gate_buf = ""
                    _emit_delta_to_store(to_flush)

                try:
                    resp_cur = self._invoke_transport_compat(
                        role=role_to_run,
                        model=cur_model,
                        turn_type="conversation",
                        task_id=linked_task_id,
                        attempt_index=attempt_idx,
                        prompt_payload=payload_to_send,
                        on_text_delta=_gated_delta,
                        cancel_event=stream_abort_event,
                        register_cancel_hook=register_cancel_hook,
                    )
                except Exception as exc:
                    if not _is_cancelled_now():
                        raw_td = getattr(exc, "transport_diagnostics", None)
                        av_st, _inc = self._record_conversation_r3_observation(
                            project_id=project_id,
                            role=role_to_run,
                            model=cur_model,
                            task_id=linked_task_id,
                            exc=exc,
                            transport_diag=(raw_td if isinstance(raw_td, dict) else None),
                        )
                        if (
                            role_to_run == "luna"
                            and av_st in BLOCKED_AVAILABILITY_STATUSES
                            and not saw_deltas
                            and not _is_cancelled_now()
                        ):
                            fb_model = self._select_next_luna_fallback_model(
                                project_id, failed_model_id=cur_model.model_id
                            )
                            if fb_model is not None:
                                luna_fallback_used = True
                                self.store.update_conversation_message(
                                    assistant_msg["message_id"],
                                    sender_role="luna",
                                    sender_actor=f"luna:{fb_model.model_id}",
                                    model_id=fb_model.model_id,
                                    metadata_update={
                                        "luna_fallback_used": True,
                                        "luna_failed_primary_model_id": cur_model.model_id,
                                    },
                                )
                                self.store.update_stream_checkpoint_model(stream_id, model_id=fb_model.model_id)
                                self.store.record_orchestrator_event(
                                    project_id=project_id,
                                    conversation_id=conversation_id,
                                    message_id=assistant_msg["message_id"],
                                    task_id=linked_task_id,
                                    event_type="LUNA_FALLBACK_ACTIVATED",
                                    severity="WARNING",
                                    payload={
                                        "stream_id": stream_id,
                                        "message_id": assistant_msg["message_id"],
                                        "from_model_id": cur_model.model_id,
                                        "to_model_id": fb_model.model_id,
                                        "availability_status": av_st.value,
                                    },
                                )
                                cur_model = fb_model
                                attempt_idx += 1
                                continue
                    return None, cur_model, _finalize_exception(exc, role_now=role_to_run, model_now=cur_model), gate_buf

                if resp_cur.is_live_paid_call and not allow_live_conversation:
                    raise PaidDispatchBlockedError(
                        "LIVE_CONVERSATION_DISABLED: transport reported is_live_paid_call=True while live conversation is disabled."
                    )
                self._assert_live_call_authorized(
                    project_id=project_id, model_id=cur_model.model_id, resp=resp_cur
                )

                if role_to_run == "luna":
                    luna_model_calls += 1
                    if resp_cur.is_live_paid_call:
                        luna_paid_calls += 1
                else:
                    sol_model_calls += 1

                # Record R3 state on non-cancelled provider/catalog failures (and reset on recovery)
                if not _is_cancelled_now():
                    if not resp_cur.completed:
                        av_st, _inc = self._record_conversation_r3_observation(
                            project_id=project_id,
                            role=role_to_run,
                            model=cur_model,
                            task_id=linked_task_id,
                            resp=resp_cur,
                        )
                        if (
                            role_to_run == "luna"
                            and av_st in BLOCKED_AVAILABILITY_STATUSES
                            and not saw_deltas
                            and not _is_cancelled_now()
                        ):
                            fb_model = self._select_next_luna_fallback_model(
                                project_id, failed_model_id=cur_model.model_id
                            )
                            if fb_model is not None:
                                luna_fallback_used = True
                                self.store.update_conversation_message(
                                    assistant_msg["message_id"],
                                    sender_role="luna",
                                    sender_actor=f"luna:{fb_model.model_id}",
                                    model_id=fb_model.model_id,
                                    metadata_update={
                                        "luna_fallback_used": True,
                                        "luna_failed_primary_model_id": cur_model.model_id,
                                    },
                                )
                                self.store.update_stream_checkpoint_model(stream_id, model_id=fb_model.model_id)
                                self.store.record_orchestrator_event(
                                    project_id=project_id,
                                    conversation_id=conversation_id,
                                    message_id=assistant_msg["message_id"],
                                    task_id=linked_task_id,
                                    event_type="LUNA_FALLBACK_ACTIVATED",
                                    severity="WARNING",
                                    payload={
                                        "stream_id": stream_id,
                                        "message_id": assistant_msg["message_id"],
                                        "from_model_id": cur_model.model_id,
                                        "to_model_id": fb_model.model_id,
                                        "availability_status": av_st.value,
                                    },
                                )
                                cur_model = fb_model
                                attempt_idx += 1
                                continue
                    else:
                        prev_rs = self.store.get_model_route_state(project_id, role_to_run, cur_model.model_id)
                        if prev_rs is not None and int(prev_rs.get("consecutive_recoverable_failures") or 0) > 0:
                            self._record_conversation_r3_observation(
                                project_id=project_id,
                                role=role_to_run,
                                model=cur_model,
                                task_id=linked_task_id,
                                resp=resp_cur,
                            )

                return resp_cur, cur_model, None, gate_buf

        # Stage 1: Execute initial responsible role (Luna or Sol)
        resp, active_model, early_err_result, remaining_gate_buf = _invoke_role_with_luna_fallback(
            role_to_run=active_role,
            model_to_run=active_model,
            payload_to_send=prompt_payload,
            use_escalation_gate=(active_role == "luna" and escalate_capable),
        )
        if early_err_result is not None:
            return early_err_result
        assert resp is not None

        # Stage 2: Check whether Luna's real model intelligence chose to escalate to Sol
        if active_role == "luna" and escalate_capable and resp.completed:
            cur_ckpt_mid = self.store.get_stream_checkpoint(stream_id)
            cancelled_mid = _is_cancelled_now() or bool(cur_ckpt_mid and cur_ckpt_mid["ui_stop_requested"])
            esc_match = _LUNA_ESCALATION_RE.match((resp.response_text or "").strip())
            if esc_match is not None:
                # Record Luna's evaluation external outcome & billing evidence honestly first
                luna_ext_oid = resp.external_outcome_id
                if not resp.external_outcome_already_recorded and resp.is_live_paid_call:
                    luna_ext_oid = self.store.record_external_outcome(
                        project_id=project_id,
                        task_id=linked_task_id,
                        role="luna",
                        model_id=resp.model_id,
                        attempt_id=resp.attempt_id,
                        outcome_status="COMMITTED",
                        provider_request_id=resp.provider_request_id,
                        reserved_micro_usd=resp.reserved_micro_usd,
                        actual_billed_micro_usd=resp.actual_billed_micro_usd,
                        details={"turn_type": "conversation", "stage": "luna_escalation_triage", "http_status": resp.http_status},
                    )
                handoff_brief = (
                    (esc_match.group(1) or "").strip()
                    or f"{GUIDE} determined this request requires {ARCHITECT}'s Principal Intelligence."
                )
                routing_path = "luna_escalated_to_sol"
                routing_reason = f"{GUIDE} evaluated the request and escalated to {ARCHITECT}: {handoff_brief}"
                handoff_evidence = {
                    "escalated": True,
                    "luna_model_id": resp.model_id,
                    "luna_provider_request_id": resp.provider_request_id,
                    "luna_external_outcome_id": luna_ext_oid,
                    "luna_attempt_id": resp.attempt_id,
                    "handoff_brief": handoff_brief,
                    "routing_reason": routing_reason,
                }

                # STRICT CANCELLATION CHECK: If owner stopped during Luna evaluation -> ZERO Sol handoff!
                if cancelled_mid:
                    return _build_cancel_before_dispatch_result(
                        role_now="luna",
                        model_now=active_model,
                        summary_text=f"Generation stopped by owner during {GUIDE} evaluation; handoff to {ARCHITECT} cancelled.",
                    )

                # Select enabled frozen Sol model (NEVER substitute Luna or enable gemini-4-argon!)
                sol_model = self._select_active_sol_model_for_conversation(project_id)
                if sol_model is None:
                    err_text = (
                        f"{GUIDE} determined this request requires {ARCHITECT}'s Principal Intelligence, but {ARCHITECT} is currently "
                        f"unavailable: the active {ARCHITECT} primary model has an open availability incident and no "
                        f"qualified {ARCHITECT} fallback is enabled (`gemini-4-argon` remains strictly disabled). "
                        f"{GUIDE} will not silently substitute for {ARCHITECT}'s engineering reasoning."
                    )
                    final_ckpt, _ev = self.store.finalize_stream_checkpoint(
                        stream_id,
                        status="FAILED",
                        final_text=err_text,
                        provider_request_id=resp.provider_request_id,
                        external_outcome_id=luna_ext_oid,
                        upstream_confirmed_terminated=False,
                        error_summary="SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                    )
                    final_msg = self.store.update_conversation_message(
                        assistant_msg["message_id"],
                        sender_role="system",
                        sender_actor="luna_bridge_policy",
                        content_text=err_text,
                        status="FAILED",
                        response_origin="SYSTEM_LOCAL_POLICY",
                        external_outcome_id=luna_ext_oid,
                        metadata_update={
                            "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                            "blocked_role": "sol",
                            "responsible_role": "sol",
                            "routing_path": routing_path,
                            "routing_reason": routing_reason,
                            "handoff_evidence": handoff_evidence,
                            "luna_substituted": False,
                            "luna_model_inference_used": True,
                            "paid_luna_inference_used": (luna_paid_calls > 0),
                        },
                    )
                    self.store.record_orchestrator_event(
                        project_id=project_id,
                        conversation_id=conversation_id,
                        message_id=assistant_msg["message_id"],
                        event_type="CONVERSATION_ROUTE_BLOCKED",
                        severity="WARNING",
                        payload={
                            "message_id": assistant_msg["message_id"],
                            "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                            "blocked_role": "sol",
                            "luna_substituted": False,
                            "handoff_evidence": handoff_evidence,
                            "phase_label": f"Blocked because {ARCHITECT} is unavailable",
                        },
                    )
                    return {
                        "owner_message": owner_msg,
                        "reply_message": final_msg,
                        "stream_checkpoint": final_ckpt,
                        "dispatched_to_model": True,
                        "reason": "SOL_UNAVAILABLE_NO_QUALIFIED_FALLBACK",
                        "blocked_role": "sol",
                        "responsible_role": "sol",
                        "reasoning_role": "sol",
                        "reasoning_model_id": None,
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "handoff_evidence": handoff_evidence,
                        "luna_substituted": False,
                        "bridge_role": "luna",
                        "luna_bridge_paid_calls": luna_paid_calls,
                        "luna_model_calls": luna_model_calls,
                        "sol_model_calls": 0,
                        "local_timing_ms": local_timing_ms,
                    }

                # Upgrade lightweight workspace context once for Sol if Luna ran in lightweight mode
                sol_prompt_payload = dict(prompt_payload)
                sol_prompt_payload.pop("luna_escalation_enabled", None)
                if (
                    prepared.get("used_lightweight_context")
                    and prepared.get("include_workspace_context")
                    and prepared.get("eff_ws_path")
                ):
                    ws_p = Path(prepared["eff_ws_path"])
                    if ws_p.is_dir():
                        full_ctx = collect_scoped_conversation_context(
                            ws_p,
                            owner_message=str(prepared.get("clean_msg_text") or ""),
                            objective=str(prepared.get("workspace_objective") or ""),
                            constraints=list(prepared.get("workspace_constraints") or []),
                            tasks=list(prepared.get("tasks_snapshot") or []),
                            linked_task_id=linked_task_id,
                            lightweight_greeting_mode=False,
                        )
                        sol_prompt_payload["untrusted_workspace_data"] = full_ctx["untrusted_workspace_data"]
                        context_manifest = full_ctx["context_manifest"]

                sol_prompt_payload["luna_handoff_brief"] = handoff_brief
                sol_prompt_payload["handoff_bridge"] = {
                    "bridge_role": "luna",
                    "bridge_mode": "LUNA_MODEL_ESCALATION",
                    "paid_luna_inference_used": (luna_paid_calls > 0),
                    "luna_model_inference_used": True,
                    "luna_model_id": resp.model_id,
                    "luna_provider_request_id": resp.provider_request_id,
                    "handoff_brief": handoff_brief,
                    "direction": "luna_to_sol",
                    "owner_message_id": owner_msg["message_id"],
                    "target_role": "sol",
                    "routing_path": routing_path,
                    "routing_reason": routing_reason,
                }

                # Transition placeholder message & stream checkpoint cleanly to Sol before Sol streams
                active_role = "sol"
                active_model = sol_model
                self.store.update_conversation_message(
                    assistant_msg["message_id"],
                    sender_role="sol",
                    sender_actor=f"sol:{sol_model.model_id}",
                    model_id=sol_model.model_id,
                    metadata_update={
                        "responsible_role": "sol",
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "delivered_via_luna_bridge": True,
                        "bridge_mode": "LUNA_MODEL_ESCALATION",
                        "luna_model_inference_used": True,
                        "paid_luna_inference_used": (luna_paid_calls > 0),
                        "handoff_evidence": handoff_evidence,
                    },
                )
                self.store.update_stream_checkpoint_model(stream_id, model_id=sol_model.model_id)
                self.store.record_orchestrator_event(
                    project_id=project_id,
                    conversation_id=conversation_id,
                    message_id=assistant_msg["message_id"],
                    task_id=linked_task_id,
                    event_type="LUNA_ESCALATED_TO_SOL",
                    severity="INFO",
                    payload={
                        "stream_id": stream_id,
                        "message_id": assistant_msg["message_id"],
                        "owner_message_id": owner_msg["message_id"],
                        "from_role": "luna",
                        "from_model_id": resp.model_id,
                        "luna_provider_request_id": resp.provider_request_id,
                        "to_role": "sol",
                        "to_model_id": sol_model.model_id,
                        "handoff_brief": handoff_brief,
                        "routing_path": routing_path,
                        "routing_reason": routing_reason,
                        "luna_model_inference_used": True,
                        "paid_luna_inference_used": (luna_paid_calls > 0),
                        "phase_label": f"{GUIDE} escalated to {ARCHITECT}",
                    },
                )

                # Re-check cancellation immediately before dispatching Sol
                if _is_cancelled_now():
                    return _build_cancel_before_dispatch_result(
                        role_now="sol",
                        model_now=sol_model,
                        summary_text=f"Generation stopped by owner immediately before {ARCHITECT} handoff dispatch.",
                    )

                resp, active_model, sol_err_result, remaining_gate_buf = _invoke_role_with_luna_fallback(
                    role_to_run="sol",
                    model_to_run=sol_model,
                    payload_to_send=sol_prompt_payload,
                    use_escalation_gate=False,
                )
                if sol_err_result is not None:
                    return sol_err_result
                assert resp is not None

        # Flush any buffered non-escalation text (or non-streaming transport text) if not cancelled
        if not saw_deltas and not _is_cancelled_now():
            text_to_flush = resp.response_text or remaining_gate_buf
            if text_to_flush:
                _emit_delta_to_store(text_to_flush)

        ext_oid = resp.external_outcome_id
        if not resp.external_outcome_already_recorded and resp.is_live_paid_call:
            ext_oid = self.store.record_external_outcome(
                project_id=project_id,
                task_id=linked_task_id,
                role=active_role,
                model_id=resp.model_id,
                attempt_id=resp.attempt_id,
                outcome_status="COMMITTED" if resp.completed else "UNRESOLVED_LIABILITY",
                provider_request_id=resp.provider_request_id,
                reserved_micro_usd=resp.reserved_micro_usd,
                actual_billed_micro_usd=resp.actual_billed_micro_usd,
                details={"turn_type": "conversation", "routing_path": routing_path, "http_status": resp.http_status},
            )

        cur_ckpt = self.store.get_stream_checkpoint(stream_id)
        ui_detached = bool(cur_ckpt and cur_ckpt["ui_stop_requested"]) or _is_cancelled_now()
        if ui_detached and cur_ckpt and not cur_ckpt["ui_stop_requested"]:
            self.store.mark_stream_ui_detached(stream_id, reason="owner_cancelled_generation")
        if resp.completed and not ui_detached:
            final_status = "COMPLETED"
            final_text: Optional[str] = resp.response_text
            err_sum = None
        elif ui_detached:
            final_status = "ABORTED_UI_DETACHED"
            final_text = None  # Freeze accumulated partial text without claiming upstream termination
            err_sum = (cur_ckpt or {}).get("error_summary") or "Generation stopped by owner"
        else:
            has_partial = bool(cur_ckpt and cur_ckpt["accumulated_bytes"] > 0)
            final_status = "INTERRUPTED" if has_partial else "FAILED"
            final_text = resp.response_text if resp.response_text else None
            err_sum = redact_incident_text(resp.error_message) if resp.error_message else "Incomplete model response"

        t_dispatch_end = time.perf_counter()
        local_timing_ms["dispatch_wall_ms"] = round((t_dispatch_end - t_dispatch_start) * 1000.0, 2)
        if first_token_mono["ts"] is not None:
            local_timing_ms["ttft_ms"] = round((first_token_mono["ts"] - t_dispatch_start) * 1000.0, 2)

        resp_diag: Dict[str, Any] = (
            dict(resp.transport_diagnostics)
            if isinstance(resp.transport_diagnostics, dict)
            else {
                "timestamp_utc": utc_now_iso(),
                "model_id": resp.model_id,
                "endpoint": active_model.endpoint,
                "failure_origin": (
                    "owner_cancelled"
                    if ui_detached
                    else (None if resp.completed else ("provider_inference" if resp.is_live_paid_call else "local_application"))
                ),
                "error_category": (
                    "CANCELLED_BY_OWNER"
                    if ui_detached
                    else (None if resp.completed else ("PROVIDER_HTTP_ERROR" if resp.http_status else "LOCAL_APPLICATION_FAILURE"))
                ),
                "http_request_attempted": bool(resp.is_live_paid_call),
                "validation_request_attempted": False,
                "inference_request_dispatched": bool(resp.is_live_paid_call),
                "provider_response_received": bool(resp.is_live_paid_call and (resp.http_status is not None or resp.completed)),
                "http_status": resp.http_status,
                "provider_request_id": resp.provider_request_id,
                "validation_url": None,
                "provider_reason": err_sum,
                "summary": (
                    "Generation stopped by owner. Local stream closed; provider-side computation termination is not confirmed."
                    if ui_detached
                    else (err_sum or "Response completed.")
                ),
                "cancelled_by_owner": ui_detached,
                "upstream_confirmed_terminated": False,
            }
        )

        if routing_path == "luna_escalated_to_sol":
            bridge_mode = "LUNA_MODEL_ESCALATION"
            delivered_via_bridge = True
            handoff_trace = [
                "owner_persisted",
                "luna_evaluated",
                "luna_escalated_to_sol",
                "sol_analysis_dispatched",
                "luna_bridge_to_owner_local",
            ]
        elif active_role == "luna":
            bridge_mode = "LUNA_DIRECT_MODEL_INFERENCE"
            delivered_via_bridge = False
            handoff_trace = [
                "owner_persisted",
                "luna_direct_dispatched",
            ]
        else:
            bridge_mode = "DETERMINISTIC_LOCAL_HANDOFF"
            delivered_via_bridge = True
            handoff_trace = [
                "owner_persisted",
                "luna_bridge_to_sol_local",
                "sol_analysis_dispatched",
                "luna_bridge_to_owner_local",
            ]

        final_ckpt, _ev = self.store.finalize_stream_checkpoint(
            stream_id,
            status=final_status,
            final_text=final_text,
            provider_request_id=resp.provider_request_id,
            external_outcome_id=ext_oid,
            upstream_confirmed_terminated=False,
            error_summary=str(resp_diag.get("summary") or err_sum) if err_sum else None,
        )
        final_msg = self.store.update_conversation_message(
            assistant_msg["message_id"],
            sender_role=active_role,
            sender_actor=f"{active_role}:{resp.model_id}",
            model_id=resp.model_id,
            response_origin=resp.response_origin,
            external_outcome_id=ext_oid,
            metadata_update={
                "response_origin": resp.response_origin,
                "provider_request_id": resp.provider_request_id,
                "http_status": resp.http_status,
                "stream_id": stream_id,
                "ui_stop_requested": ui_detached,
                "cancelled_by_owner": ui_detached,
                "cancelled_before_dispatch": bool(resp_diag.get("cancelled_before_dispatch")),
                "upstream_close_attempted": bool(resp_diag.get("upstream_close_attempted")),
                "upstream_confirmed_terminated": False,
                "conversation_intent": conv_intent["intent"],
                "context_manifest": context_manifest,
                "delivered_via_luna_bridge": delivered_via_bridge,
                "bridge_role": "luna",
                "bridge_mode": bridge_mode,
                "responsible_role": active_role,
                "reasoning_role": active_role,
                "reasoning_model_id": resp.model_id,
                "routing_path": routing_path,
                "routing_reason": routing_reason,
                "luna_model_inference_used": (luna_model_calls > 0),
                "paid_luna_inference_used": (luna_paid_calls > 0),
                "luna_fallback_used": luna_fallback_used,
                "handoff_evidence": handoff_evidence,
                "transport_diagnostics": resp_diag,
                "error_category": resp_diag.get("error_category"),
                "failure_origin": resp_diag.get("failure_origin"),
                "http_request_attempted": bool(resp_diag.get("http_request_attempted")),
                "validation_request_attempted": bool(resp_diag.get("validation_request_attempted")),
                "inference_request_dispatched": bool(resp_diag.get("inference_request_dispatched")),
                "provider_response_received": bool(resp_diag.get("provider_response_received")),
                "local_timing_ms": local_timing_ms,
            },
        )
        if active_role == "sol":
            # Outbound relay event for Sol responses (never claims paid Luna post-summarization!)
            self._record_luna_bridge_event(
                project_id=project_id,
                conversation_id=conversation_id,
                message_id=assistant_msg["message_id"],
                task_id=linked_task_id,
                event_type="LUNA_BRIDGE_RELAYED_TO_OWNER",
                payload={
                    "direction": "sol_to_owner",
                    "source_role": "sol",
                    "source_model_id": resp.model_id,
                    "message_id": assistant_msg["message_id"],
                    "routing_path": routing_path,
                    "final_status": final_status,
                },
            )
        out_payload: Dict[str, Any] = {
            "owner_message": owner_msg,
            "reply_message": final_msg,
            "stream_checkpoint": final_ckpt,
            "dispatched_to_model": not bool(resp_diag.get("cancelled_before_dispatch")),
            "reason": final_status,
            "cancelled_by_owner": ui_detached,
            "transport_diagnostics": resp_diag,
            "error_category": resp_diag.get("error_category"),
            "failure_origin": resp_diag.get("failure_origin"),
            "http_request_attempted": bool(resp_diag.get("http_request_attempted")),
            "validation_request_attempted": bool(resp_diag.get("validation_request_attempted")),
            "inference_request_dispatched": bool(resp_diag.get("inference_request_dispatched")),
            "provider_response_received": bool(resp_diag.get("provider_response_received")),
            "conversation_intent": conv_intent,
            "context_manifest": context_manifest,
            "responsible_role": active_role,
            "reasoning_role": active_role,
            "reasoning_model_id": resp.model_id,
            "routing_path": routing_path,
            "routing_reason": routing_reason,
            "handoff_evidence": handoff_evidence,
            "bridge_role": "luna",
            "bridge_mode": bridge_mode,
            "luna_model_inference_used": (luna_model_calls > 0),
            "paid_luna_inference_used": (luna_paid_calls > 0),
            "luna_bridge_paid_calls": luna_paid_calls,
            "luna_model_calls": luna_model_calls,
            "sol_model_calls": sol_model_calls,
            "luna_fallback_used": luna_fallback_used,
            "luna_substituted": False,
            "local_timing_ms": local_timing_ms,
            "handoff_trace": handoff_trace,
        }
        if err_sum and not ui_detached:
            out_payload["error"] = err_sum
        return out_payload

    def run_conversation_turn(
        self,
        *,
        project_id: str,
        conversation_id: str,
        owner_actor: str,
        owner_message: str,
        allow_live_conversation: bool = False,
        allow_synthetic_offline_transport: bool = False,
        linked_task_id: Optional[str] = None,
        linked_hold_id: Optional[str] = None,
        on_delta: Optional[Callable[[Dict[str, Any]], None]] = None,
        stream_abort_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        workspace_dir: Optional[str | Path] = None,
        include_workspace_context: bool = True,
        auto_activate_global_hold_on_explicit_rejection: bool = False,
        existing_owner_message: Optional[Dict[str, Any]] = None,
        owner_message_metadata: Optional[Dict[str, Any]] = None,
        assistant_message_metadata: Optional[Dict[str, Any]] = None,
        turn_action: str = "send",
    ) -> Dict[str, Any]:
        """Executes a single durable conversational turn with Luna (live conversation default-disabled).

        Invariants:
          - Never triggers live FloodGate dispatch unless `allow_live_conversation=True` AND the
            transport enforces a separate signed 'conversation' grant.
          - Never auto-retries or silently replays an interrupted or cancelled conversation stream.
          - Preserves partial accumulated text and any unresolved external liability durably.
          - Never lets Luna approve human gates, release a global rejection hold, or issue grants.
        """
        prep = self.prepare_conversation_turn(
            project_id=project_id,
            conversation_id=conversation_id,
            owner_actor=owner_actor,
            owner_message=owner_message,
            allow_live_conversation=allow_live_conversation,
            allow_synthetic_offline_transport=allow_synthetic_offline_transport,
            linked_task_id=linked_task_id,
            linked_hold_id=linked_hold_id,
            workspace_dir=workspace_dir,
            include_workspace_context=include_workspace_context,
            auto_activate_global_hold_on_explicit_rejection=auto_activate_global_hold_on_explicit_rejection,
            existing_owner_message=existing_owner_message,
            owner_message_metadata=owner_message_metadata,
            assistant_message_metadata=assistant_message_metadata,
            turn_action=turn_action,
        )
        if "immediate_result" in prep:
            return prep["immediate_result"]
        return self.execute_prepared_conversation_turn(
            prep["prepared"],
            on_delta=on_delta,
            stream_abort_event=stream_abort_event,
            register_cancel_hook=register_cancel_hook,
        )

    # ---------------- Lifecycle Entry Points ----------------

    def initialize_or_resume_project(
        self,
        *,
        project_id: str,
        objective: str,
        constraints: Sequence[str],
        workspace_dir: Path,
        contract: ProjectVerificationContract,
    ) -> Dict[str, Any]:
        existing = self.store.get_project(project_id)
        proj = self.store.create_or_load_project(
            project_id=project_id,
            objective=objective,
            constraints=constraints,
            workspace_path=str(workspace_dir),
            active_luna_model=self.config.luna.primary.model_id,
            active_sol_model=self.config.sol.primary.model_id,
        )
        if existing is not None:
            recovery = self.store.recover_on_restart(project_id)
            return {"mode": "RESUMED", "project": self.store.get_project(project_id), "recovery": recovery}
        self.store.record_checkpoint(
            project_id=project_id,
            phase="PROJECT_INITIALIZED",
            active_task_id=None,
            state_snapshot={"objective": objective, "project_name": contract.project_name},
        )
        return {"mode": "CREATED", "project": proj, "recovery": None}

    @staticmethod
    def _collect_luna_planning_context(
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        *,
        max_total_context_bytes: int = DEFAULT_LUNA_CONTEXT_BUDGET_BYTES,
        max_file_chars: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Collects PROJECT_BRIEF.md, verification contract, and strictly scoped workspace context for Luna.

        Reads ONLY:
          - `PROJECT_BRIEF.md` (if present and safely contained)
          - `contract.allowed_write_paths`
          - `contract.read_only_context_paths`

        Respects `contract.exclude_paths`, canonical workspace containment, deterministic ordering,
        and a hard aggregate UTF-8 byte budget (`max_total_context_bytes`). Never scans arbitrary
        workspace trees and fails closed via `ContextBudgetExceededError` if over budget.
        """
        if max_total_context_bytes <= 0:
            raise ValueError(f"max_total_context_bytes must be positive, got {max_total_context_bytes}")

        ws_real = workspace_dir.resolve()
        brief_text = ""
        if ws_real.exists():
            brief_candidate = resolve_contained_workspace_path(
                ws_real,
                "PROJECT_BRIEF.md",
                exclude_paths=contract.exclude_paths,
                allow_missing=True,
            )
            if brief_candidate.exists() and brief_candidate.is_file():
                brief_text = brief_candidate.read_text(encoding="utf-8")

        collected_targets: Dict[str, Tuple[Path, str]] = {}

        def _collect_configured_root(raw_entry: str, context_role: str) -> None:
            resolved = resolve_contained_workspace_path(
                ws_real,
                raw_entry,
                exclude_paths=contract.exclude_paths,
                allow_missing=True,
            )
            if not resolved.exists():
                return
            if resolved.is_file():
                rel = resolved.relative_to(ws_real).as_posix()
                if rel in ("PROJECT_BRIEF.md", "verification_contract.json"):
                    return
                if not path_matches_exclude_patterns(rel, contract.exclude_paths, is_dir=False):
                    collected_targets.setdefault(rel, (resolved, context_role))
                return
            if resolved.is_dir():
                for cur_root_str, dirnames, filenames in os.walk(str(resolved), topdown=True, followlinks=False):
                    cur_root = Path(cur_root_str)
                    rel_parent = cur_root.relative_to(ws_real).as_posix()
                    dirnames.sort()
                    filenames.sort()
                    kept_dirs: List[str] = []
                    for d in dirnames:
                        rel_d = f"{rel_parent}/{d}" if rel_parent != "." else d
                        if path_matches_exclude_patterns(rel_d, contract.exclude_paths, is_dir=True):
                            continue
                        full_d = cur_root / d
                        if full_d.is_symlink():
                            resolve_contained_workspace_path(
                                ws_real, rel_d, exclude_paths=contract.exclude_paths, allow_missing=False
                            )
                            continue
                        kept_dirs.append(d)
                    dirnames[:] = kept_dirs
                    for fn in filenames:
                        rel_f = f"{rel_parent}/{fn}" if rel_parent != "." else fn
                        if rel_f in ("PROJECT_BRIEF.md", "verification_contract.json"):
                            continue
                        if path_matches_exclude_patterns(rel_f, contract.exclude_paths, is_dir=False):
                            continue
                        full_f = cur_root / fn
                        if full_f.is_symlink():
                            real_f = resolve_contained_workspace_path(
                                ws_real, rel_f, exclude_paths=contract.exclude_paths, allow_missing=False
                            )
                            if real_f.is_file():
                                collected_targets.setdefault(rel_f, (real_f, context_role))
                            continue
                        if full_f.is_file():
                            collected_targets.setdefault(rel_f, (full_f, context_role))

        if ws_real.exists():
            for raw_aw in contract.allowed_write_paths:
                _collect_configured_root(raw_aw, "allowed_write")
            for raw_ro in contract.read_only_context_paths:
                _collect_configured_root(raw_ro, "read_only_context")

        source_inventory: List[Dict[str, Any]] = []
        raw_inventory_bytes = 0
        for rel in sorted(collected_targets.keys()):
            fp, context_role = collected_targets[rel]
            try:
                content = fp.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            truncated = False
            if max_file_chars is not None and len(content) > max_file_chars:
                content = content[:max_file_chars]
                truncated = True
            content_bytes = len(content.encode("utf-8"))
            raw_inventory_bytes += content_bytes
            ok_write, _ = contract.path_is_permitted(rel)
            if context_role == "read_only_context":
                ok_write = False
            source_inventory.append({
                "path": rel,
                "context_role": context_role,
                "writable_by_contract": ok_write,
                "bytes": content_bytes,
                "lines": len(content.splitlines()),
                "content": content,
                "truncated": truncated,
            })

        brief_bytes = len(brief_text.encode("utf-8"))
        workspace_context_payload = {
            "project_brief": brief_text,
            "source_inventory": source_inventory,
        }
        workspace_context_bytes = len(
            json.dumps(workspace_context_payload, sort_keys=True).encode("utf-8")
        )
        if workspace_context_bytes > max_total_context_bytes:
            largest = sorted(
                ((item["path"], item["bytes"]) for item in source_inventory),
                key=lambda x: (-x[1], x[0]),
            )[:8]
            details = {
                "error_code": "LUNA_CONTEXT_BUDGET_EXCEEDED",
                "actual_bytes": workspace_context_bytes,
                "raw_text_bytes": brief_bytes + raw_inventory_bytes,
                "brief_bytes": brief_bytes,
                "inventory_bytes": raw_inventory_bytes,
                "budget_bytes": max_total_context_bytes,
                "file_count": len(source_inventory),
                "largest_files": [{"path": p, "bytes": b} for p, b in largest],
            }
            raise ContextBudgetExceededError(
                f"LUNA_CONTEXT_BUDGET_EXCEEDED: workspace-derived context ({workspace_context_bytes} UTF-8 bytes, "
                f"{len(source_inventory)} files) exceeds hard budget ({max_total_context_bytes} UTF-8 bytes). "
                "Narrow allowed_write_paths or read_only_context_paths instead of silently discarding requirements.",
                details=details,
            )

        return {
            "project_brief": brief_text,
            "verification_contract": {
                "project_name": contract.project_name,
                "allowed_write_paths": list(contract.allowed_write_paths),
                "read_only_context_paths": list(contract.read_only_context_paths),
                "forbidden_paths": list(contract.forbidden_paths),
                "exclude_paths": list(contract.exclude_paths),
                "verify_freeze_manifest_on_promote": bool(contract.verify_freeze_manifest_on_promote),
                "acceptance_criteria": list(contract.acceptance_criteria),
                "test_commands": [list(c) for c in contract.test_commands],
                "scoped_test_commands": {
                    k: [list(c) for c in v] for k, v in contract.scoped_test_commands.items()
                },
                "regression_commands": [list(c) for c in contract.regression_commands],
                "human_authorization_triggers": dict(contract.human_authorization_triggers),
            },
            "source_inventory": source_inventory,
            "context_metrics": {
                "workspace_context_bytes": workspace_context_bytes,
                "raw_text_bytes": brief_bytes + raw_inventory_bytes,
                "budget_bytes": max_total_context_bytes,
                "file_count": len(source_inventory),
            },
        }

    def _collect_verified_predecessors(
        self,
        project_id: str,
        claimed_task: Dict[str, Any],
        tasks_by_id: Dict[str, Dict[str, Any]],
        ws_real: Path,
        contract: ProjectVerificationContract,
        scoped_files: Dict[str, str],
        dependency_source_files: Dict[str, str],
        max_file_chars: int,
        max_total_chars: int = 64000,
    ) -> List[Dict[str, Any]]:
        """Describes the verified work this task builds on and adds its files to `dependency_source_files`.

        A file is added only while its content is still exactly what Deciplain verified and wrote.
        """
        backlog = self._work_backlog()
        item = next((i for i in reversed(backlog.list(project_id)) if claimed_task["task_id"] in i["task_ids"]), None)
        sources: List[Tuple[str, Optional[Dict[str, Any]]]] = [(t, None) for t in claimed_task.get("dependencies") or []]
        for ref in (item or {}).get("depends_on_refs") or []:
            before = backlog.latest_for_ref(project_id, item["source"], ref)
            if before is not None and before["status"] == "COMPLETED_VERIFIED":
                sources += [(t, before) for t in before["task_ids"]]
        written = self.store.latest_committed_promotions(project_id)
        room = max_total_chars - sum(len(v) for v in dependency_source_files.values())
        out: List[Dict[str, Any]] = []
        for tid, work in sources:
            task = tasks_by_id.get(tid)
            if task is None or task["status"] != "COMPLETED":
                continue
            files: List[Dict[str, Any]] = []
            for rel, version in sorted(written.items()):
                if version["task_id"] != tid:
                    continue
                info = {"path": rel, "sha256": version["sha256"], "verification_id": version["verification_id"], "content": "dependency_source_files"}
                files.append(info)
                try:
                    if contract.is_path_excluded(rel):
                        raise ValueError("excluded")
                    fp = resolve_contained_workspace_path(ws_real, rel, exclude_paths=contract.exclude_paths, allow_missing=True)
                    text = fp.read_text(encoding="utf-8")
                except (OSError, ValueError):
                    info["content"] = "NOT_AVAILABLE"
                    continue
                if compute_text_sha256(text) != version["sha256"]:
                    info["content"] = "CHANGED_SINCE_VERIFICATION"
                    if work is not None:
                        dependency_source_files.pop(rel, None)
                elif rel in scoped_files:
                    info["content"] = "scoped_source_files"
                elif rel not in dependency_source_files:
                    if room <= 0:
                        info["content"] = "OMITTED_SIZE_LIMIT"
                        continue
                    dependency_source_files[rel] = text[: min(max_file_chars, room)]
                    room -= len(dependency_source_files[rel])
                    info["truncated"] = len(dependency_source_files[rel]) < len(text)
            out.append({
                "task_id": tid,
                "title": task["title"],
                "task_revision": task["task_revision"],
                "work_item_id": work["work_item_id"] if work else None,
                "work_item_title": work["title"] if work else None,
                "artifact_id": task["latest_artifact_id"],
                "status": "COMPLETED_VERIFIED",
                "files": files,
            })
        return out

    def _collect_sol_task_context(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        claimed_task: Dict[str, Any],
        human_decision: Optional[Dict[str, Any]],
        max_file_chars: int = 16000,
    ) -> Dict[str, Any]:
        """Collects exact current scoped files, dependencies, scoped read-only tests, acceptance criteria, and approved decisions for Sol.

        Reads ONLY test files explicitly referenced by trusted `scoped_test_commands` (never scans all of `tests/`).
        """
        proj = self.store.get_project(project_id)
        all_tasks = self.store.list_tasks(project_id)
        by_id = {t["task_id"]: t for t in all_tasks}
        ws_real = workspace_dir.resolve()

        brief_text = ""
        if ws_real.exists():
            brief_path = resolve_contained_workspace_path(
                ws_real,
                "PROJECT_BRIEF.md",
                exclude_paths=contract.exclude_paths,
                allow_missing=True,
            )
            if brief_path.exists() and brief_path.is_file():
                brief_text = brief_path.read_text(encoding="utf-8")[:16000]

        scoped_files: Dict[str, str] = {}
        for rel in claimed_task.get("scope_paths") or []:
            fp = resolve_contained_workspace_path(
                ws_real,
                rel,
                exclude_paths=contract.exclude_paths,
                allow_missing=True,
            )
            if fp.exists() and fp.is_file():
                scoped_files[rel] = fp.read_text(encoding="utf-8")[:max_file_chars]
            else:
                scoped_files[rel] = ""

        # Collect dependency task files + package __init__.py files as read-only context
        dep_paths = set()
        for dep_id in claimed_task.get("dependencies") or []:
            dt = by_id.get(dep_id)
            if dt:
                for sp in dt.get("scope_paths") or []:
                    if sp not in scoped_files:
                        dep_paths.add(sp)
        for sp in claimed_task.get("scope_paths") or []:
            parent = Path(sp).parent
            init_rel = (parent / "__init__.py").as_posix()
            if init_rel != "__init__.py" and init_rel not in scoped_files:
                dep_paths.add(init_rel)

        dependency_source_files: Dict[str, str] = {}
        for rel in sorted(dep_paths):
            fp = resolve_contained_workspace_path(
                ws_real,
                rel,
                exclude_paths=contract.exclude_paths,
                allow_missing=True,
            )
            if fp.exists() and fp.is_file():
                dependency_source_files[rel] = fp.read_text(encoding="utf-8")[:max_file_chars]

        verified_predecessors = self._collect_verified_predecessors(
            project_id, claimed_task, by_id, ws_real, contract, scoped_files, dependency_source_files, max_file_chars
        )

        # Resolve ONLY test files explicitly referenced by trusted scoped_test_commands (NEVER scan all of tests/)
        scoped_cmds = contract.resolve_test_commands_for_scope(claimed_task.get("scope_paths"))
        resolved_tests, missing_test_refs = resolve_scoped_test_files_from_commands(
            ws_real, contract, scoped_cmds
        )
        read_only_test_files: Dict[str, str] = {}
        for rel, tp in resolved_tests.items():
            read_only_test_files[rel] = tp.read_text(encoding="utf-8")[:max_file_chars]

        return {
            "task": claimed_task,
            "project_objective": proj["objective"] if proj else "",
            "project_constraints": proj["constraints"] if proj else [],
            "project_brief": brief_text,
            "acceptance_criteria": list(contract.acceptance_criteria),
            "scoped_test_commands": [list(c) for c in scoped_cmds],
            "forbidden_paths": list(contract.forbidden_paths),
            "scoped_source_files": scoped_files,
            "dependency_source_files": dependency_source_files,
            "verified_predecessors": verified_predecessors,
            "read_only_test_files": read_only_test_files,
            "missing_scoped_test_paths": list(missing_test_refs),
            "human_decision": human_decision,
        }

    def _work_backlog(self):
        """Lazily binds the durable per-project work backlog (continuous intake) to this engine's store."""
        bl = getattr(self, "_work_backlog_instance", None)
        if bl is None or bl.store is not self.store:
            from integration.work_backlog import WorkBacklog

            bl = WorkBacklog(self.store)
            self._work_backlog_instance = bl
        return bl

    def _project_approvals(self):
        """Owner project approvals given in Deciplain Chat (signed decisions in this project's own store)."""
        aps = getattr(self, "_project_approvals_instance", None)
        if aps is None or aps.store is not self.store:
            from integration.project_approval import ProjectApprovalStore

            aps = ProjectApprovalStore(self.store, clock_fn=self.clock_fn)
            self._project_approvals_instance = aps
        return aps

    def _valid_project_approval(self, project_id: str, workspace_dir: Path):
        if self.operator_boundary is None:
            return None
        approval, _reason = self._project_approvals().load_active(
            project_id, boundary=self.operator_boundary, workspace_dir=workspace_dir
        )
        return approval

    def _enforce_project_approval(self, project_id: str, workspace_dir: Path) -> Optional[Dict[str, Any]]:
        """Stops work whose owner approval was revoked, replaced or no longer matches; waits if it cannot be checked."""
        try:
            res = self._project_approvals().enforce(
                project_id, boundary=self.operator_boundary, workspace_dir=workspace_dir
            )
        except Exception as exc:
            return {
                "action": "PROJECT_APPROVAL_UNVERIFIABLE",
                "status": "PROJECT_APPROVAL_UNVERIFIABLE",
                "reason": redact_incident_text(str(exc))[:300],
            }
        if res["withdrawn"]:
            self.store.record_orchestrator_event(
                project_id=project_id,
                event_type="PROJECT_APPROVAL_WORK_WITHDRAWN",
                severity="WARNING",
                payload={"reason": res["reason"], "work_item_ids": res["withdrawn"]},
            )
        return None

    def _approval_end_reason(self, project_id: str, *, task_id: str = "", work_item_id: str = "") -> Optional[str]:
        """None while the work may go on, otherwise why it may not. An approval that cannot be checked has ended."""
        if not task_id and not work_item_id:
            return None
        try:
            ok, reason = self._project_approvals().work_still_authorized(
                project_id,
                task_id=task_id,
                work_item_id=work_item_id,
                boundary=self.operator_boundary,
                workspace_dir=Path((self.store.get_project(project_id) or {}).get("workspace_path") or "/nonexistent"),
            )
        except Exception as exc:
            return f"PROJECT_APPROVAL_UNVERIFIABLE: {redact_incident_text(str(exc))[:200]}"
        return None if ok else reason

    def _depends_on_project_approval(self, project_id: str, task_id: str) -> bool:
        return any(
            task_id in i["task_ids"] and self._project_approvals().needs_decision(i) for i in self._work_backlog().list(project_id)
        )

    def _require_approval_in_force(self, project_id: str, *, task_id: str = "", work_item_id: str = "") -> None:
        reason = self._approval_end_reason(project_id, task_id=task_id, work_item_id=work_item_id)
        if reason is not None:
            raise ProjectApprovalEnded(reason, task_id=task_id)

    def _require_no_unresolved_liability(self, project_id: str, *, task_id: str = "") -> None:
        blocking = self.store.list_blocking_liabilities(project_id)
        if blocking:
            raise UnresolvedPaidLiability(blocking, task_id=task_id)

    def _alert_unresolved_liability(self, project_id: str, outcome_ids: Sequence[str], *, task_id: str = "") -> str:
        """Tells the owner once per set of unsettled requests, however often the worker wakes up."""
        for a in reversed(self.store.export_project_snapshot(project_id)["operator_alerts"]):
            if a["alert_code"] == "UNRESOLVED_FINANCIAL_LIABILITY_GUARD" and a["details"].get("outcome_ids") == list(outcome_ids):
                return a["alert_id"]
        return self.store.record_operator_alert(
            project_id=project_id,
            task_id=task_id or None,
            alert_code="UNRESOLVED_FINANCIAL_LIABILITY_GUARD",
            severity="HIGH",
            summary=(
                f"Work stopped: the provider did not confirm the charge for {len(outcome_ids)} request(s). It may or may not "
                "have been billed. No further request is sent until you check the charge and settle it."
            ),
            details={"task_id": task_id or None, "outcome_ids": list(outcome_ids), "automatic_retry": False},
        )

    def _halt_for_unresolved_liability(self, project_id: str, exc: UnresolvedPaidLiability) -> Dict[str, Any]:
        task = self.store.get_task(project_id, exc.task_id) if exc.task_id else None
        if task is not None and task["status"] in ("IN_PROGRESS", "AWAITING_VERIFICATION", "NEEDS_CORRECTION"):
            self.store.mark_task_resumable(project_id, exc.task_id)  # an answer already saved is not requested again
            self.store.update_task_state(project_id, exc.task_id, "PENDING")  # the scheduler holds it back until settled
        alert_id = self._alert_unresolved_liability(project_id, exc.outcome_ids, task_id=exc.task_id)
        report = self.build_completion_report(project_id, final_status="HALTED_UNRESOLVED_FINANCIAL_LIABILITY")
        self.store.update_project_status(project_id, "HALTED_UNRESOLVED_FINANCIAL_LIABILITY", final_report=report)
        return {
            "action": "HALTED",
            "status": "HALTED_UNRESOLVED_FINANCIAL_LIABILITY",
            "task_id": exc.task_id or None,
            "liability_blocked_tasks": [exc.task_id] if exc.task_id else [],
            "unresolved_outcome_ids": exc.outcome_ids,
            "alert_id": alert_id,
            "report": report,
        }

    def _halt_for_missing_isolation(self, project_id: str, exc: IsolationUnavailable, *, task_id: str = "") -> Dict[str, Any]:
        """Generated code is never run without its sandbox. Nothing is requested or counted against the task."""
        task = self.store.get_task(project_id, task_id) if task_id else None
        if task is not None and task["status"] in ("IN_PROGRESS", "AWAITING_VERIFICATION", "NEEDS_CORRECTION"):
            # A saved direct answer is checked later. An external agent's work is not repeated without the owner.
            resumable = self.store.mark_task_resumable(project_id, task_id) is not None
            self.store.update_task_state(project_id, task_id, "PENDING" if resumable else "FAILED_ESCALATED")
        reason = redact_incident_text(str(exc))[:300]
        alerts = self.store.export_project_snapshot(project_id)["operator_alerts"]
        alert_id = next(
            (a["alert_id"] for a in reversed(alerts) if a["alert_code"] == "VERIFICATION_ISOLATION_UNAVAILABLE" and a["details"].get("reason") == reason),
            None,
        ) or self.store.record_operator_alert(
            project_id=project_id,
            task_id=task_id or None,
            alert_code="VERIFICATION_ISOLATION_UNAVAILABLE",
            severity="CRITICAL",
            summary=f"Work stopped: generated code cannot be isolated on this computer, so it was not run ({reason}).",
            details={"reason": reason, "task_id": task_id or None},
        )
        status = "HALTED_VERIFICATION_ISOLATION_UNAVAILABLE"
        report = self.build_completion_report(project_id, final_status=status)
        self.store.update_project_status(project_id, status, final_report=report)
        return {"action": "HALTED", "status": status, "task_id": task_id or None, "alert_id": alert_id, "reason": reason, "report": report}

    def reconcile_work_items(self, project_id: str) -> None:
        """Work items follow the recorded tasks: after a restart, before scheduling, and after every step."""
        try:
            self._work_backlog().reconcile(
                project_id, global_hold_active=self.store.get_active_global_rejection_hold(project_id) is not None
            )
        except Exception as exc:  # tried again before the next step; the project cannot be called complete meanwhile
            self.store.record_orchestrator_event(
                project_id=project_id,
                event_type="WORK_ITEM_STATUS_REFRESH_FAILED",
                severity="WARNING",
                payload={"error": redact_incident_text(str(exc))[:300]},
            )

    def _execution_permission_revoked(self, project_id: str) -> bool:
        """True if the execution policy this step started under was revoked since and no other one replaced it."""
        started_under = self._step_execution_policy_id.get(project_id)
        if not started_under:
            return False
        policies = self.store.list_project_execution_policies(project_id)
        if any(p["status"] == "ACTIVE" and set(p["approved_actions"]) != {"conversation"} for p in policies):
            return False
        return any(p["policy_id"] == started_under and p["status"] == "REVOKED" for p in policies)

    def _promote_and_complete(
        self, *, project_id: str, tid: str, workspace_dir: Path, final_art_id: str, complete_task: Callable[[], None], **promotion: Any
    ) -> Tuple[List[str], Optional[str], Optional[Dict[str, Any]]]:
        """Writes verified files and records the task as completed as ONE step that a withdrawal cannot split.

        The permission is checked again under the lock that withdrawing also takes, so the earlier checks are
        only there to stop sooner.
        """
        with self.store.approval_lock():
            ended = (
                self._hold_before_promotion(project_id, tid, final_art_id)
                or self._block_if_approval_ended(project_id=project_id, task_id=tid, workspace_dir=workspace_dir, artifact_id=final_art_id)
                or self._block_if_task_changed(project_id, tid, promotion["claimed_task"], final_art_id)
                or self._block_if_source_changed(project_id, tid, final_art_id)
            )
            if ended is None and self._execution_permission_revoked(project_id):
                # Not the task's fault: it waits, and runs again only if the owner allows background work again.
                self.store.update_task_state(project_id, tid, "PENDING", latest_artifact_id=final_art_id)
                self.store.record_orchestrator_event(
                    project_id=project_id,
                    event_type="EXECUTION_PERMISSION_REVOKED_PROMOTION_BLOCKED",
                    severity="WARNING",
                    payload={"task_id": tid, "preserved_artifact_id": final_art_id},
                )
                ended = {
                    "action": "EXECUTION_PERMISSION_REVOKED",
                    "status": "EXECUTION_PERMISSION_REVOKED",
                    "task_id": tid,
                    "preserved_artifact_id": final_art_id,
                }
            if ended is not None:
                return [], None, ended
            promoted, journal_id, failure = self._execute_freeze_safe_promotion(
                project_id=project_id, tid=tid, workspace_dir=workspace_dir, final_art_id=final_art_id, **promotion
            )
            if failure is None:
                complete_task()
                if journal_id is not None:
                    self.store.update_promotion_journal_status(journal_id, "COMMITTED")
        self.store.settle_requested_hold(project_id)  # a stop requested during the write can be confirmed now
        return promoted, journal_id, failure

    def _block_if_task_changed(
        self, project_id: str, tid: str, claimed_task: Dict[str, Any], final_art_id: str
    ) -> Optional[Dict[str, Any]]:
        """Stops a promotion if the task's revision or scope is no longer the verified one."""
        latest_task_state = self.store.get_task(project_id, tid)
        if (
            int(latest_task_state["task_revision"]) != int(claimed_task["task_revision"])
            or latest_task_state["scope_hash"] != claimed_task["scope_hash"]
        ):
            self.store.update_task_state(project_id, tid, "PENDING", latest_artifact_id=final_art_id)
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="TASK_CHANGED_BEFORE_PROMOTION",
                severity="HIGH",
                summary=(
                    f"Blocked promotion of task '{tid}': task revision/scope changed between verification "
                    f"(rev={claimed_task['task_revision']}, scope={claimed_task['scope_hash'][:12]}) and promotion "
                    f"(rev={latest_task_state['task_revision']}, scope={latest_task_state['scope_hash'][:12]})."
                ),
                details={
                    "verified_task_revision": claimed_task["task_revision"],
                    "current_task_revision": latest_task_state["task_revision"],
                    "verified_scope_hash": claimed_task["scope_hash"],
                    "current_scope_hash": latest_task_state["scope_hash"],
                    "artifact_id": final_art_id,
                },
            )
            return {
                "action": "TASK_CHANGED_BEFORE_PROMOTION",
                "status": "TASK_CHANGED_BEFORE_PROMOTION",
                "task_id": tid,
                "alert_id": alert_id,
            }
        return None

    def _withdraw_changed_source(self, project_id: str, item: Dict[str, Any], changed: Dict[str, str], *, task_id: str = "") -> str:
        """The Notion task or project is no longer what the owner approved: end that work and tell the owner once."""
        reason = f"{changed['code']}: {changed['detail']}"
        if changed["code"] == "PROJECT_CHANGED":  # the same approved text stands behind all of this approval's work
            self._project_approvals().withdraw_uncovered_items(project_id, valid_decision_id=None, reason=reason)
        else:
            self._work_backlog().withdraw_source(
                project_id=project_id, source=item["source"], source_ref=item["source_ref"], reason=reason
            )
        return self.store.record_operator_alert(
            project_id=project_id,
            task_id=task_id or None,
            alert_code="NOTION_SOURCE_CHANGED",
            severity="HIGH",
            summary=f"Stopped '{item['title']}' and wrote no files for it: {changed['detail']}. Review and approve it again to continue.",
            details={"work_item_id": item["work_item_id"], "source_ref": item["source_ref"], **changed},
        )

    def _next_current_work_item(self, project_id: str) -> Optional[Dict[str, Any]]:
        """The next queued work item, after ending any that is outdated, so no model call is paid for it."""
        while True:
            item = self._work_backlog().next_plannable(project_id)
            if item is None or self.source_check is None:
                return item
            try:
                changed = self.source_check(item)
            except Exception:  # only saves money here; the check before writing is the one that decides
                return item
            if changed is None:
                return item
            self._withdraw_changed_source(project_id, item, changed)

    def _block_if_source_changed(self, project_id: str, tid: str, final_art_id: str) -> Optional[Dict[str, Any]]:
        """Last look at where the task came from, under the promotion lock. The proposal is kept as evidence."""
        item = next((i for i in reversed(self._work_backlog().list(project_id)) if tid in i["task_ids"]), None)
        if item is None:
            return None
        out = {"task_id": tid, "work_item_id": item["work_item_id"], "preserved_artifact_id": final_art_id}
        if item["status"] == "WITHDRAWN":
            self.store.update_task_state(project_id, tid, "SUPERSEDED", latest_artifact_id=final_art_id)
            return {**out, "action": "SOURCE_WITHDRAWN", "status": "SOURCE_WITHDRAWN", "reason": item["status_reason"]}
        if self.source_check is None:
            return None
        try:
            changed = self.source_check(item)
        except Exception as exc:
            # Unknown is not unchanged. Ending here, instead of retrying the task, avoids paying for the same work again.
            self.store.update_task_state(project_id, tid, "FAILED_ESCALATED", latest_artifact_id=final_art_id)
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="NOTION_SOURCE_UNCONFIRMED",
                severity="HIGH",
                summary=(
                    f"Wrote no files for '{item['title']}': Notion could not be read, so Deciplain could not confirm that the "
                    "task is still what you approved. The finished proposal is kept."
                ),
                details={"work_item_id": item["work_item_id"], "error": redact_incident_text(str(exc))[:300]},
            )
            return {**out, "action": "SOURCE_UNCONFIRMED", "status": "FAILED_ESCALATED", "alert_id": alert_id}
        if changed is None:
            return None
        self.store.update_task_state(project_id, tid, "PENDING", latest_artifact_id=final_art_id)
        alert_id = self._withdraw_changed_source(project_id, item, changed, task_id=tid)  # also supersedes this task
        return {**out, "action": "SOURCE_CHANGED", "status": "SOURCE_CHANGED", "reason": changed["code"], "alert_id": alert_id}

    def _hold_before_promotion(self, project_id: str, tid: str, final_art_id: str) -> Optional[Dict[str, Any]]:
        """Stops a promotion if the owner put the project on hold, requested or confirmed. The proposal is kept."""
        hold = self.store.get_active_global_rejection_hold(project_id)
        if hold is None:
            return None
        self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD", latest_artifact_id=final_art_id)
        return {
            "action": "GLOBAL_HUMAN_REJECTION_HOLD",
            "status": "GLOBAL_HUMAN_REJECTION_HOLD",
            "hold_id": hold["hold_id"],
            "aborted_before_promotion_task_id": tid,
            "preserved_artifact_id": final_art_id,
            "timeout_releases_hold": False,
        }

    def _stop_work_without_approval(self, project_id: str, workspace_dir: Path, ended: ProjectApprovalEnded) -> Dict[str, Any]:
        task = self.store.get_task(project_id, ended.task_id) if ended.task_id else None
        if task is not None and task["status"] != "COMPLETED":
            self.store.update_task_state(project_id, ended.task_id, "SUPERSEDED")
        self._enforce_project_approval(project_id, workspace_dir)  # also withdraws the rest of that work
        self.store.record_orchestrator_event(
            project_id=project_id,
            event_type="PROJECT_APPROVAL_WORK_STOPPED",
            severity="WARNING",
            payload={"task_id": ended.task_id, "reason": ended.reason},
        )
        return {
            "action": "PROJECT_APPROVAL_ENDED",
            "status": "PROJECT_APPROVAL_ENDED",
            "task_id": ended.task_id,
            "reason": ended.reason,
        }

    def _block_if_approval_ended(
        self, *, project_id: str, task_id: str, workspace_dir: Path, artifact_id: str
    ) -> Optional[Dict[str, Any]]:
        reason = self._approval_end_reason(project_id, task_id=task_id)
        if reason is None:
            return None
        self.store.update_task_state(project_id, task_id, "SUPERSEDED", latest_artifact_id=artifact_id)
        self.store.record_orchestrator_event(
            project_id=project_id,
            event_type="PROJECT_APPROVAL_PROMOTION_BLOCKED",
            severity="WARNING",
            payload={"task_id": task_id, "reason": reason, "preserved_artifact_id": artifact_id},
        )
        return {
            "action": "PROJECT_APPROVAL_ENDED",
            "status": "PROJECT_APPROVAL_ENDED",
            "task_id": task_id,
            "reason": reason,
            "preserved_artifact_id": artifact_id,
        }

    def _sync_policy_grants_after_plan(self, project_id: str, ws_dir: Path) -> None:
        if (
            self.operator_boundary is not None
            and self.store.get_active_project_execution_policy(project_id) is not None
        ):
            from integration.live_project_auth import sync_grants_from_active_project_policy

            sync_grants_from_active_project_policy(
                store=self.store,
                boundary=self.operator_boundary,
                frozen_config=self.config,
                project_id=project_id,
                workspace_dir=ws_dir,
                now_epoch=float(self.clock_fn()),
            )

    def _run_sol_planning(
        self,
        *,
        project_id: str,
        contract: ProjectVerificationContract,
        objective: str,
        constraints: Any,
        extra_payload: Optional[Dict[str, Any]] = None,
        extra_validator: Optional[Callable[[List[Dict[str, Any]]], Tuple[List[Dict[str, Any]], List[str]]]] = None,
        summary_label: str = f"{ARCHITECT} structured plan proposal",
    ) -> Dict[str, Any]:
        """Shared Sol planning loop: Luna bridge forwarding, R3 dispatch, bounded correction, deterministic validation.

        Returns {'status': 'VALID'|'INVALID'|'NO_ROUTE', 'tasks', 'artifact_id', 'model_id', 'feedback', 'alert_id'}.
        Never persists tasks itself; the caller decides how a validated plan is stored.
        """
        proj = self.store.get_project(project_id)
        if proj is None:
            raise KeyError(f"Project {project_id!r} not initialized")
        ws_dir = Path(proj["workspace_path"])
        planning_ctx = self._collect_luna_planning_context(ws_dir, contract)
        owner_conv_ctx = self._collect_owner_conversation_context_for_planning(project_id)
        authorized_exec_agents = self._authorized_execution_agents_for_planning(project_id)
        self._record_luna_bridge_event(
            project_id=project_id,
            event_type="LUNA_BRIDGE_FORWARDED_PLANNING_CONTEXT_TO_SOL",
            payload={
                "direction": "project_context_to_sol",
                "target_role": "sol",
                "phase_label": f"{ARCHITECT} is planning",
                "forwarded_conversation_messages": len(owner_conv_ctx),
                "authorized_execution_agents": authorized_exec_agents,
                **({"work_item_id": extra_payload["work_item"]["work_item_id"]} if extra_payload and extra_payload.get("work_item") else {}),
            },
        )

        feedback = ""
        for turn_idx in range(0, self.config.max_correction_turns + 1):
            turn_type = "plan" if turn_idx == 0 else "plan_correction"
            payload: Dict[str, Any] = {
                "objective": objective,
                "constraints": constraints,
                "allowed_write_paths": list(contract.allowed_write_paths),
                "forbidden_paths": list(contract.forbidden_paths),
                "human_authorization_triggers": dict(contract.human_authorization_triggers),
                "authorized_execution_agents": authorized_exec_agents,
                "owner_conversation_context": owner_conv_ctx,
                "project_brief": planning_ctx["project_brief"],
                "verification_contract": planning_ctx["verification_contract"],
                "source_inventory": planning_ctx["source_inventory"],
                "sanitized_feedback": feedback,
                "handoff_bridge": {
                    "bridge_role": "luna",
                    "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
                    "paid_luna_inference_used": False,
                    "direction": "project_context_to_sol",
                },
            }
            if extra_payload:
                payload.update(extra_payload)
            resp, _fb, stop_alert = self._dispatch_role_r3(
                project_id=project_id,
                role="sol",
                turn_type=turn_type,
                task_id=None,
                prompt_payload=payload,
            )
            if resp is None:
                return {"status": "NO_ROUTE", "alert_id": stop_alert, "tasks": None}

            art_id = self.store.record_artifact(
                project_id=project_id,
                task_id=None,
                role="sol",
                model_id=resp.model_id,
                turn_type=turn_type,
                response_origin=resp.response_origin,
                source_reference=resp.source_reference,
                decision_summary=f"{summary_label} (turn {turn_idx})",
                payload_text=resp.response_text,
            )
            valid, parsed_tasks, plan_errors = validate_sol_plan(resp.response_text, contract)
            if valid and parsed_tasks is not None and extra_validator is not None:
                parsed_tasks, extra_errors = extra_validator(parsed_tasks)
                if extra_errors:
                    valid, plan_errors = False, extra_errors
            if valid and parsed_tasks is not None:
                return {
                    "status": "VALID",
                    "tasks": parsed_tasks,
                    "artifact_id": art_id,
                    "model_id": resp.model_id,
                    "workspace_dir": ws_dir,
                }
            feedback = "Plan deterministic validation errors: " + "; ".join(plan_errors)
        return {"status": "INVALID", "tasks": None, "feedback": feedback}

    def ensure_validated_plan(
        self,
        *,
        project_id: str,
        contract: ProjectVerificationContract,
    ) -> Tuple[bool, List[Dict[str, Any]], Optional[str]]:
        """Step 2-3: Luna deterministically forwards project context to Sol; Sol produces the structured DAG plan."""
        existing_tasks = self.store.list_tasks(project_id)
        if existing_tasks:
            return True, existing_tasks, None

        proj = self.store.get_project(project_id)
        if proj is None:
            raise KeyError(f"Project {project_id!r} not initialized")

        # Continuous intake: a project without a legacy objective plans its first queued work item.
        if not str(proj.get("objective") or "").strip():
            wi = self._next_current_work_item(project_id)
            if wi is not None:
                res = self.plan_work_item(project_id=project_id, contract=contract, work_item=wi)
                if res.get("ok"):
                    return True, self.store.list_tasks(project_id), None
                return False, [], res.get("alert_id")
            # Nothing queued and no objective: there is nothing to plan. Never dispatch Sol with an empty
            # objective (that would invent and execute work nobody approved). Wait for owner-approved intake.
            return False, [], NO_QUEUED_WORK_MARKER

        outcome = self._run_sol_planning(
            project_id=project_id,
            contract=contract,
            objective=proj["objective"],
            constraints=proj["constraints"],
        )
        if outcome["status"] == "NO_ROUTE":
            self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK")
            return False, [], outcome["alert_id"]
        if outcome["status"] == "VALID":
            saved = self.store.save_planned_tasks(project_id, outcome["tasks"])
            self.store.update_project_status(project_id, "PLAN_VALIDATED")
            self.store.record_checkpoint(
                project_id=project_id,
                phase="PLAN_VALIDATED",
                active_task_id=None,
                state_snapshot={
                    "artifact_id": outcome["artifact_id"],
                    "planner_role": "sol",
                    "model_id": outcome["model_id"],
                    "task_ids": [t["task_id"] for t in saved],
                },
            )
            self._sync_policy_grants_after_plan(project_id, outcome["workspace_dir"])
            return True, saved, None

        feedback = outcome["feedback"]
        alert_id = self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="SOL_PLAN_VALIDATION_FAILED",
            severity="HIGH",
            summary=f"{ARCHITECT} plan failed deterministic validation after bounded correction: {feedback}",
            details={"feedback": feedback, "planner_role": "sol"},
        )
        self.store.update_project_status(project_id, "HALTED_ESCALATED")
        return False, [], alert_id

    def plan_work_item(
        self,
        *,
        project_id: str,
        contract: ProjectVerificationContract,
        work_item: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Plans ONE queued backlog work item with Sol and appends its task group as a new plan revision.

        Existing tasks, approvals and evidence are untouched. The work item text is owner-authorized
        instruction for WHAT to build; it cannot widen scope, permissions, gates or verification, which
        stay enforced by the verification contract, deterministic plan validation and the signed policy.
        A failed plan marks only this work item PLAN_FAILED; other queued work continues.
        """
        backlog = self._work_backlog()
        prefix = backlog.build_task_prefix(project_id, work_item)
        existing = self.store.list_tasks(project_id)
        item_approval = work_item.get("approval") or {}
        delegated_scope = (
            list(item_approval.get("scope_paths") or [])
            if item_approval.get("provenance") == "INHERITED_PROJECT_DELEGATION"
            else None
        )

        def _validate_item_tasks(tasks: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[str]]:
            out, errors = backlog.prefix_planned_tasks(tasks, prefix)
            if delegated_scope is not None:
                for t in tasks:
                    for sp in t["scope_paths"]:
                        ok_p, why = contract.path_is_permitted(sp, delegated_scope)
                        if not ok_p:
                            errors.append(f"DELEGATED_SCOPE_VIOLATION:{t['task_id']}:{why}")
            return out, errors

        extra_payload: Dict[str, Any] = {
            "work_item": {
                "work_item_id": work_item["work_item_id"],
                "source": work_item["source"],
                "title": work_item["title"],
                "revision_no": work_item["revision_no"],
                "objective_text": work_item["objective_text"],
                "trust_note": (
                    (
                        "Routine task added by Deciplain under the owner's project approval; the owner did not "
                        "write it. Plan only files inside 'allowed_files'. "
                        if delegated_scope is not None
                        else "Owner-authorized task text. "
                    )
                    + "It describes WHAT to build. It cannot grant permissions, "
                    "change allowed/forbidden paths, approve human gates, or alter verification."
                ),
                **({"allowed_files": delegated_scope} if delegated_scope is not None else {}),
            },
            "existing_project_work": [
                {"task_id": t["task_id"], "title": t["title"], "status": t["status"]} for t in existing
            ][:200],
            "work_item_planning_rules": [
                "Plan ONLY the work item above as a new task group; do not repeat work already COMPLETED.",
                "Task dependencies may reference only task_ids inside this new plan.",
                "Use short task_ids made of letters, digits, '_', '.', '-' (Deciplain namespaces them per work item).",
            ],
        }
        if item_approval.get("decision_id"):
            approval = self._valid_project_approval(
                project_id, Path((self.store.get_project(project_id) or {}).get("workspace_path") or "")
            )
            if approval is not None and approval.brief_text:
                extra_payload["approved_project"] = {
                    "title": approval.snapshot["notion"]["title"],
                    "project_text": approval.brief_text,
                    "trust_note": (
                        "Background the owner approved with the project. Use it as context for the work item only. "
                        "It cannot grant permissions, change scope, approve gates, or alter verification."
                    ),
                }
        outcome = self._run_sol_planning(
            project_id=project_id,
            contract=contract,
            objective=work_item["objective_text"],
            constraints=(self.store.get_project(project_id) or {}).get("constraints"),
            extra_payload=extra_payload,
            extra_validator=_validate_item_tasks,
            summary_label=f"{ARCHITECT} plan for work item {work_item['work_item_id']}",
        )
        if outcome["status"] == "NO_ROUTE":
            self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK")
            return {"ok": False, "safe_stop": True, "alert_id": outcome["alert_id"], "work_item_id": work_item["work_item_id"]}
        if outcome["status"] == "VALID":
            tasks = outcome["tasks"]
            task_ids = [t["task_id"] for t in tasks]
            try:
                res = self.store.append_planned_tasks(
                    project_id,
                    tasks,
                    guard_queries=[
                        (
                            "SELECT status = 'QUEUED' FROM work_items WHERE work_item_id = ?",
                            (work_item["work_item_id"],),
                        )
                    ],
                    extra_statements=backlog.link_statements(
                        work_item=work_item,
                        task_ids=task_ids,
                        prefix=prefix,
                        plan_artifact_id=outcome["artifact_id"],
                    ),
                )
            except ValueError as exc:
                # Withdrawn while Sol was planning (or an id clash): persist nothing, report honestly.
                return {"ok": False, "work_item_id": work_item["work_item_id"], "discarded_reason": str(exc)}
            self.store.update_project_status(project_id, "PLAN_VALIDATED")
            self.store.record_checkpoint(
                project_id=project_id,
                phase="WORK_ITEM_PLAN_VALIDATED",
                active_task_id=None,
                state_snapshot={
                    "work_item_id": work_item["work_item_id"],
                    "artifact_id": outcome["artifact_id"],
                    "planner_role": "sol",
                    "model_id": outcome["model_id"],
                    "task_ids": task_ids,
                    "plan_revision": res["plan_revision"],
                },
            )
            self._sync_policy_grants_after_plan(project_id, outcome["workspace_dir"])
            return {
                "ok": True,
                "work_item_id": work_item["work_item_id"],
                "task_ids": task_ids,
                "plan_revision": res["plan_revision"],
            }

        feedback = outcome["feedback"]
        alert_id = self.store.record_operator_alert(
            project_id=project_id,
            task_id=None,
            alert_code="WORK_ITEM_PLAN_VALIDATION_FAILED",
            severity="HIGH",
            summary=f"{ARCHITECT} plan for work item {work_item['work_item_id']} failed validation after bounded correction: {feedback}"[:900],
            details={"feedback": feedback, "planner_role": "sol", "work_item_id": work_item["work_item_id"]},
        )
        backlog.mark_plan_failed(work_item["work_item_id"], feedback)
        return {"ok": False, "plan_failed": True, "alert_id": alert_id, "work_item_id": work_item["work_item_id"]}

    def _build_human_decision_prompt(
        self, task: Dict[str, Any], gate_label: str
    ) -> Tuple[str, Dict[str, Any], str]:
        tid = task["task_id"]
        prompt_summary = (
            f"Human authorization required before executing/promoting task '{tid}' ({task['title']}, "
            f"rev={task['task_revision']}): gate={gate_label}, scope={task['scope_paths']}."
        )
        context = {
            "task_id": tid,
            "title": task["title"],
            "description": task["description"],
            "assigned_role": task["assigned_role"],
            "gate_type": gate_label,
            "task_revision": task["task_revision"],
            "scope_hash": task["scope_hash"],
            "scope_paths": task["scope_paths"],
            "dependencies": task["dependencies"],
            "prerequisites": task["prerequisites"],
        }
        consequences = (
            f"APPROVE: authorizes executing and promoting verified changes to {task['scope_paths']} "
            f"strictly for task revision {task['task_revision']} (scope_hash={task['scope_hash'][:12]}). "
            "REJECT: blocks only this task (does NOT trigger a global project rejection) and escalates it. "
            "WAIT / NO RESPONSE: decision remains PENDING indefinitely (silence is NEVER interpreted as approval); "
            "an operator alert is raised after 5 minutes while independent eligible tasks continue safely."
        )
        return prompt_summary, context, consequences

    def _select_next_schedulable_task(
        self,
        *,
        project_id: str,
        contract: ProjectVerificationContract,
        target_task_id: Optional[str] = None,
    ) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]], List[str], List[str]]:
        """Dependency-aware scheduler with global hold check, role-availability check,
        unresolved paid-liability guard, revision/hash-bound human approval gating, and
        5-minute unanswered timeout alerts.

        Returns (selected_task, awaiting_decisions, blocked_role_task_ids, liability_blocked_task_ids).
        """
        if self.store.get_active_global_rejection_hold(project_id) is not None:
            return None, [], [], []

        tasks = self.store.list_tasks(project_id)
        by_id = {t["task_id"]: t for t in tasks}
        now_epoch = float(self.clock_fn())
        awaiting_decisions: List[Dict[str, Any]] = []
        blocked_role_tasks: List[str] = []
        liability_blocked_tasks: List[str] = []
        eligible_tasks: List[Dict[str, Any]] = []
        unresolved_paid = self.store.list_blocking_liabilities(project_id)

        for t in tasks:
            tid = t["task_id"]
            if target_task_id is not None and tid != target_task_id:
                continue
            if t["status"] in (
                "COMPLETED",
                "SUPERSEDED",
                "FAILED_ESCALATED",
                "SAFE_STOPPED",
                "QUIESCED_ON_GLOBAL_HOLD",
                "USAGE_LIMITED_PAUSED",
                "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
            ):
                continue

            # All dependencies must be COMPLETED
            deps_done = all(by_id[d]["status"] == "COMPLETED" for d in t["dependencies"])
            if not deps_done:
                continue

            # No task starts while any paid request of this project has an unknown charge (also after a restart)
            if unresolved_paid:
                liability_blocked_tasks.append(tid)
                self._alert_unresolved_liability(project_id, unresolved_paid, task_id=tid)
                continue

            # Skip tasks whose assigned role currently has NO available qualified route
            if self._is_role_blocked_without_available_route(project_id, t["assigned_role"]):
                if t["status"] != "ROLE_UNAVAILABLE_BLOCKED":
                    self.store.update_task_state(project_id, tid, "ROLE_UNAVAILABLE_BLOCKED")
                blocked_role_tasks.append(tid)
                # Continue scanning so UNRELATED authorized tasks for available roles proceed safely!
                continue

            # Check ordinary pending clarification BEFORE privileged authorization gates:
            # Parks ONLY this task in WAITING_FOR_HUMAN, emits 5-minute alert without auto-approving,
            # and allows independent tasks to continue working autonomously!
            latest_task_dec = self.store.get_human_decision_for_task(project_id, tid)
            if (
                latest_task_dec is not None
                and is_clarification_gate_type(latest_task_dec["gate_type"])
                and not latest_task_dec.get("bound_artifact_sha256")
            ):
                if latest_task_dec["status"] == "PENDING":
                    ok_bind, bind_reason = self.store.validate_human_decision_binding(latest_task_dec, t)
                    if not ok_bind:
                        self.store.mark_human_decision_stale(latest_task_dec["decision_id"], bind_reason)
                    else:
                        if t["status"] != "WAITING_FOR_HUMAN":
                            self.store.update_task_state(project_id, tid, "WAITING_FOR_HUMAN")
                        elapsed = now_epoch - float(latest_task_dec["requested_at_epoch"])
                        if elapsed >= self.human_decision_timeout_seconds and not latest_task_dec["timeout_alert_emitted"]:
                            self.store.mark_human_decision_timeout_alerted(latest_task_dec["decision_id"])
                            self.store.record_operator_alert(
                                project_id=project_id,
                                task_id=tid,
                                alert_code="HUMAN_CLARIFICATION_TIMEOUT_PARKED",
                                severity="WARNING",
                                summary=(
                                    f"Clarification '{latest_task_dec['decision_id']}' for task '{tid}' has been "
                                    f"unanswered for {elapsed:.1f}s (>= {self.human_decision_timeout_seconds:.0f}s). "
                                    "Task parked in WAITING_FOR_HUMAN (silence NEVER treated as approval); "
                                    "continuing independent eligible tasks."
                                ),
                                details={
                                    "decision_id": latest_task_dec["decision_id"],
                                    "elapsed_seconds": round(elapsed, 2),
                                    "timeout_threshold_seconds": self.human_decision_timeout_seconds,
                                    "auto_approved": False,
                                    "parked_status": "WAITING_FOR_HUMAN",
                                },
                            )
                        awaiting_decisions.append(latest_task_dec)
                        continue
                elif latest_task_dec["status"] == "APPROVED" and t["status"] == "WAITING_FOR_HUMAN":
                    t = self.store.update_task_state(project_id, tid, "PENDING")

            # Check mandatory human authorization requirement (autonomous within authorized scope!)
            contract_gate = contract.required_human_gate_for_paths(t["scope_paths"])
            gate_type = (
                contract_gate
                if contract_gate is not None
                else t.get("approval_gate_type")
            )
            requires_gate = bool(t["requires_human_approval"]) or (gate_type is not None)
            if requires_gate:
                gate_label = gate_type or "human_authorization_required"
                # Reject any stale prior APPROVED or PENDING decision whose revision/scope no longer matches!
                latest_dec = self.store.get_human_decision_for_task(project_id, tid)
                if latest_dec is not None and latest_dec["status"] in ("APPROVED", "PENDING"):
                    ok_bind, bind_reason = self.store.validate_human_decision_binding(latest_dec, t)
                    if not ok_bind:
                        self.store.mark_human_decision_stale(latest_dec["decision_id"], bind_reason)
                        self.store.record_operator_alert(
                            project_id=project_id,
                            task_id=tid,
                            alert_code="STALE_APPROVAL_REJECTED",
                            severity="HIGH",
                            summary=(
                                f"Rejected stale human decision '{latest_dec['decision_id']}' for task '{tid}': "
                                f"{bind_reason}. Fresh approval bound to revision {t['task_revision']} is required."
                            ),
                            details={
                                "stale_decision_id": latest_dec["decision_id"],
                                "reason": bind_reason,
                                "current_task_revision": t["task_revision"],
                                "current_scope_hash": t["scope_hash"],
                            },
                        )

                prompt_summary, q_ctx, consequences = self._build_human_decision_prompt(t, gate_label)
                dec = self.store.ensure_human_decision(
                    project_id=project_id,
                    task_id=tid,
                    gate_type=gate_label,
                    prompt_summary=prompt_summary,
                    now_epoch=now_epoch,
                    question_context=q_ctx,
                    consequences_text=consequences,
                    bound_task_revision=t["task_revision"],
                    bound_scope_hash=t["scope_hash"],
                )
                if dec["status"] == "PENDING":
                    if t["status"] != "AWAITING_HUMAN_APPROVAL":
                        self.store.update_task_state(project_id, tid, "AWAITING_HUMAN_APPROVAL")
                        self.store.record_checkpoint(
                            project_id=project_id,
                            phase="AWAITING_HUMAN_APPROVAL",
                            active_task_id=tid,
                            state_snapshot={
                                "decision_id": dec["decision_id"],
                                "gate_type": gate_label,
                                "bound_task_revision": dec["bound_task_revision"],
                                "bound_scope_hash": dec["bound_scope_hash"],
                            },
                        )
                    elapsed = now_epoch - float(dec["requested_at_epoch"])
                    if elapsed >= self.human_decision_timeout_seconds and not dec["timeout_alert_emitted"]:
                        self.store.mark_human_decision_timeout_alerted(dec["decision_id"])
                        self.store.record_operator_alert(
                            project_id=project_id,
                            task_id=tid,
                            alert_code="HUMAN_APPROVAL_TIMEOUT_PENDING",
                            severity="WARNING",
                            summary=(
                                f"Human decision '{dec['decision_id']}' for task '{tid}' ({gate_label}) has been "
                                f"unanswered for {elapsed:.1f}s (>= {self.human_decision_timeout_seconds:.0f}s). "
                                "Decision remains PENDING (NEVER auto-approved); continuing independent eligible tasks."
                            ),
                            details={
                                "decision_id": dec["decision_id"],
                                "elapsed_seconds": round(elapsed, 2),
                                "timeout_threshold_seconds": self.human_decision_timeout_seconds,
                                "auto_approved": False,
                            },
                        )
                    awaiting_decisions.append(dec)
                    continue
                if dec["status"] == "REJECTED":
                    # Routine single-task rejection MUST NOT trigger a global rejection hold!
                    self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
                    self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="HUMAN_DECISION_REJECTED",
                        severity="HIGH",
                        summary=f"Human operator rejected authorization for task '{tid}' ({dec['decision_id']}).",
                        details={"decision": dec, "triggered_global_rejection_hold": False},
                    )
                    continue
                # dec["status"] == "APPROVED" and revision/scope binding verified -> eligible to proceed!

            eligible_tasks.append(t)

        if eligible_tasks:
            # Honor Sol's verified post-execution next-step recommendation strictly as a tie-breaker
            # among ALREADY-ELIGIBLE, dependency- and gate-satisfied tasks (NEVER bypasses invariants!).
            preferred_tid = self._preferred_next_task_by_project.get(project_id)
            if preferred_tid:
                for cand in eligible_tasks:
                    if cand["task_id"] == preferred_tid:
                        self._preferred_next_task_by_project.pop(project_id, None)
                        return cand, awaiting_decisions, blocked_role_tasks, liability_blocked_tasks
            return eligible_tasks[0], awaiting_decisions, blocked_role_tasks, liability_blocked_tasks

        return None, awaiting_decisions, blocked_role_tasks, liability_blocked_tasks

    @staticmethod
    def _verify_luna_nonfile_task(model_output: str, expected_artifact_sha256: str) -> ProjectVerificationResult:
        """Deterministic validation for non-filesystem Luna coordination/analysis tasks."""
        computed_sha = compute_text_sha256(model_output or "")
        if computed_sha != expected_artifact_sha256:
            msg = f"ARTIFACT_HASH_MISMATCH: expected={expected_artifact_sha256}, computed={computed_sha}"
            return ProjectVerificationResult(
                passed=False,
                apply_status="ARTIFACT_HASH_MISMATCH",
                extracted_files={},
                test_passed_count=0,
                test_total_count=1,
                regression_count=0,
                security_checks_passed=False,
                blockers=(msg,),
                sanitized_feedback=msg,
                details={"computed_sha256": computed_sha},
            )
        cleaned = (model_output or "").strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1]
            if cleaned.endswith("```"):
                cleaned = cleaned[:-3].strip()
        try:
            doc = json.loads(cleaned)
        except Exception as exc:
            msg = f"LUNA_TASK_JSON_INVALID:{exc}"
            return ProjectVerificationResult(
                passed=False,
                apply_status="FAILED_PARSE",
                extracted_files={},
                test_passed_count=0,
                test_total_count=1,
                regression_count=0,
                security_checks_passed=False,
                blockers=(msg,),
                sanitized_feedback=msg,
                details={},
            )
        if not isinstance(doc, dict) or not doc:
            msg = "LUNA_TASK_JSON_EMPTY_OBJECT"
            return ProjectVerificationResult(
                passed=False,
                apply_status="FAILED_SCHEMA",
                extracted_files={},
                test_passed_count=0,
                test_total_count=1,
                regression_count=0,
                security_checks_passed=False,
                blockers=(msg,),
                sanitized_feedback=msg,
                details={},
            )
        for flag in FORBIDDEN_PLAN_PRIVILEGE_FLAGS:
            if doc.get(flag):
                msg = f"PRIVILEGE_ESCALATION_BLOCKED:{flag}"
                return ProjectVerificationResult(
                    passed=False,
                    apply_status="REJECTED_SECURITY_SCAN",
                    extracted_files={},
                    test_passed_count=0,
                    test_total_count=1,
                    regression_count=0,
                    security_checks_passed=False,
                    blockers=(msg,),
                    sanitized_feedback=msg,
                    details={},
                )
        return ProjectVerificationResult(
            passed=True,
            apply_status="APPLIED",
            extracted_files={},
            test_passed_count=1,
            test_total_count=1,
            regression_count=0,
            security_checks_passed=True,
            blockers=(),
            sanitized_feedback=f"{GUIDE} structured coordination artifact validated with 0 blockers.",
            details={"artifact_keys": sorted(doc.keys())},
        )

    def _saved_response(self, artifact_id: str) -> Any:
        """A stored answer (integrity checked) in the shape of a fresh one."""
        art = self.store.get_artifact_with_hash_check(artifact_id)
        return SimpleNamespace(
            model_id=art["model_id"], response_text=art["payload_text"],
            response_origin=art["response_origin"], source_reference=art["source_reference"],
        )

    def _complete_correction_record(self, project_id: str, tid: str, artifact_id: str, verification_id: str, resolved: bool) -> None:
        """Adds the history entry of a correction whose answer was saved but whose check was interrupted."""
        snap = self.store.export_project_snapshot(project_id)
        if any(c["result_artifact_id"] == artifact_id for c in snap["correction_history"]):
            return
        trigger = next((v for v in reversed(snap["verification_results"]) if v["task_id"] == tid and v["artifact_id"] != artifact_id), None)
        if trigger is not None:
            self.store.record_correction(
                project_id=project_id,
                task_id=tid,
                turn_index=int(self.store.get_task(project_id, tid)["correction_count"]),
                trigger_verification_id=trigger["verification_id"],
                sanitized_feedback=trigger["sanitized_feedback"],
                result_artifact_id=artifact_id,
                result_verification_id=verification_id,
                resolved=resolved,
            )

    def _require_isolation(self) -> None:
        check = getattr(self.verifier, "require_isolation", None)
        if check is not None:
            check()

    def _verify_task_artifact(
        self,
        *,
        task: Dict[str, Any],
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        artifact_id: str,
    ) -> Tuple[ProjectVerificationResult, str]:
        """Loads persisted artifact with SHA-256 integrity check and runs hash-bound verification."""
        art = self.store.get_artifact_with_hash_check(artifact_id)
        art_sha = art["content_sha256"]
        if task["assigned_role"] == "luna" and not task["scope_paths"]:
            ver = self._verify_luna_nonfile_task(art["payload_text"], expected_artifact_sha256=art_sha)
        else:
            ver = self.verifier.verify_proposal(
                workspace_dir=workspace_dir,
                contract=contract,
                model_output=art["payload_text"],
                task_scope_paths=task["scope_paths"],
                expected_artifact_sha256=art_sha,
            )
        return ver, art_sha

    def execute_single_step(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        target_task_id: Optional[str] = None,
        max_correction_turns_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Executes ONE step of the collaborative Luna-Sol lifecycle, then refreshes backlog work-item status."""
        self._step_task_id = ""
        try:
            result = self._execute_single_step_core(
                project_id=project_id,
                workspace_dir=workspace_dir,
                contract=contract,
                target_task_id=target_task_id,
                max_correction_turns_override=max_correction_turns_override,
            )
        except ProjectApprovalEnded as exc:
            result = self._stop_work_without_approval(project_id, workspace_dir, exc)
        except UnresolvedPaidLiability as exc:
            result = self._halt_for_unresolved_liability(project_id, exc)
        except IsolationUnavailable as exc:
            result = self._halt_for_missing_isolation(project_id, exc, task_id=self._step_task_id)
        self.reconcile_work_items(project_id)
        return result

    def _execute_single_step_core(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        target_task_id: Optional[str] = None,
        max_correction_turns_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Executes ONE step of the collaborative Luna-Sol lifecycle."""
        # Gate 0: GLOBAL_HUMAN_REJECTION_HOLD halts ALL scheduling & NEVER releases on timeout!
        active_hold = self.store.settle_requested_hold(project_id)
        if active_hold is not None:
            elapsed = max(0.0, float(self.clock_fn()) - float(active_hold["triggered_at_epoch"]))
            return {
                "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                "hold_id": active_hold["hold_id"],
                "hold_status": active_hold["status"],
                "clarification_question": active_hold["clarification_question"],
                "elapsed_seconds": round(elapsed, 2),
                "timeout_releases_hold": False,
            }

        # Gate 0b: Operator PAUSED / STOPPED run state
        proj_ctl = self.store.get_project(project_id)
        if proj_ctl is not None and proj_ctl.get("operator_run_state") in ("PAUSED", "STOPPED"):
            return {
                "action": f"OPERATOR_{proj_ctl['operator_run_state']}",
                "status": f"OPERATOR_{proj_ctl['operator_run_state']}",
                "operator_run_state": proj_ctl["operator_run_state"],
            }

        active_policy = self.store.get_active_project_execution_policy(project_id)
        self._step_execution_policy_id[project_id] = active_policy["policy_id"] if active_policy else ""

        # Gate 0c: work that relies on an owner project approval runs only while that signed decision holds
        approval_block = self._enforce_project_approval(project_id, workspace_dir)
        if approval_block is not None:
            return approval_block

        # A stop may have hit between finishing a task and recording it on its work item
        self.reconcile_work_items(project_id)

        # Safe task boundary: restore any RECOVERY_VERIFIED Primary models & external coding agents before scheduling
        self._apply_pending_primary_restorations_at_safe_boundary(project_id)
        self._apply_pending_external_agent_restorations_at_safe_boundary(project_id)

        ok_plan, _tasks, plan_alert = self.ensure_validated_plan(project_id=project_id, contract=contract)
        if not ok_plan:
            if plan_alert == NO_QUEUED_WORK_MARKER:
                return {"action": "IDLE_NO_QUEUED_WORK", "status": "IDLE_NO_QUEUED_WORK"}
            proj = self.store.get_project(project_id)
            return {"action": "HALTED", "status": proj["status"], "alert_id": plan_alert}

        if target_task_id is None:
            owed = self._run_owed_evaluation(project_id, workspace_dir, contract)
            if owed is not None:
                return owed

        task, awaiting, blocked_role_tasks, liability_blocked = self._select_next_schedulable_task(
            project_id=project_id, contract=contract, target_task_id=target_task_id
        )
        if task is None and target_task_id is None and not blocked_role_tasks and not liability_blocked:
            # Continuous intake: nothing runnable right now (finished, or waiting on the owner), so plan the
            # next queued backlog work item instead of idling. Blocked/waiting tasks stay as they are.
            next_wi = self._next_current_work_item(project_id)
            if next_wi is not None:
                wi_res = self.plan_work_item(project_id=project_id, contract=contract, work_item=next_wi)
                if wi_res.get("safe_stop"):
                    return {
                        "action": "SAFE_STOP",
                        "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                        "work_item_id": next_wi["work_item_id"],
                        "alert_id": wi_res.get("alert_id"),
                    }
                if wi_res.get("ok"):
                    return {
                        "action": "WORK_ITEM_PLANNED",
                        "status": "PLAN_VALIDATED",
                        "work_item_id": next_wi["work_item_id"],
                        "task_ids": wi_res["task_ids"],
                        "plan_revision": wi_res["plan_revision"],
                    }
                return {
                    "action": "WORK_ITEM_PLAN_FAILED",
                    "status": "WORK_ITEM_PLAN_FAILED",
                    "work_item_id": next_wi["work_item_id"],
                    "alert_id": wi_res.get("alert_id"),
                    "discarded_reason": wi_res.get("discarded_reason"),
                }
        if task is None:
            all_tasks = self.store.list_tasks(project_id)
            unfinished = self.store.project_completion_blockers(project_id)
            codes = {b["code"] for b in unfinished}
            if target_task_id is None and not unfinished:
                report = self.build_completion_report(project_id, final_status="COMPLETED_VERIFIED")
                try:
                    self.store.update_project_status(project_id, "COMPLETED_VERIFIED", final_report=report)
                except ProjectNotComplete as exc:  # new work or a stop arrived since the check above
                    return {"action": "PROJECT_NOT_COMPLETE_YET", "status": "RUNNING", "reason": str(exc)}
                self.store.record_checkpoint(
                    project_id=project_id,
                    phase="WORKFLOW_COMPLETED_VERIFIED",
                    active_task_id=None,
                    state_snapshot={"completed_tasks": [t["task_id"] for t in all_tasks]},
                )
                return {"action": "COMPLETED", "status": "COMPLETED_VERIFIED", "report": report}
            if awaiting:
                self.store.update_project_status(project_id, "AWAITING_HUMAN_APPROVAL")
                return {
                    "action": "AWAITING_HUMAN_APPROVAL",
                    "status": "AWAITING_HUMAN_APPROVAL",
                    "pending_decisions": awaiting,
                }
            if target_task_id is None and "UNRESOLVED_LIABILITY" in codes and not liability_blocked:
                return self._halt_for_unresolved_liability(
                    project_id, UnresolvedPaidLiability([b["ref"] for b in unfinished if b["code"] == "UNRESOLVED_LIABILITY"])
                )
            if not blocked_role_tasks and "EVALUATION_PENDING" in codes and self._is_role_blocked_without_available_route(project_id, "sol"):
                blocked_role_tasks = [b["ref"] for b in unfinished if b["code"] == "EVALUATION_PENDING"]
            if blocked_role_tasks:
                report = self.build_completion_report(project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK")
                self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report)
                return {
                    "action": "SAFE_STOP",
                    "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                    "blocked_tasks": blocked_role_tasks,
                    "report": report,
                }
            if liability_blocked:
                report = self.build_completion_report(project_id, final_status="HALTED_UNRESOLVED_FINANCIAL_LIABILITY")
                self.store.update_project_status(project_id, "HALTED_UNRESOLVED_FINANCIAL_LIABILITY", final_report=report)
                return {
                    "action": "HALTED",
                    "status": "HALTED_UNRESOLVED_FINANCIAL_LIABILITY",
                    "liability_blocked_tasks": liability_blocked,
                    "report": report,
                }
            if target_task_id is not None:
                return {
                    "action": "TARGET_TASK_NOT_SCHEDULABLE",
                    "status": "TARGET_TASK_NOT_SCHEDULABLE",
                    "task_id": target_task_id,
                }
            ext_unavail_tasks = [
                t["task_id"] for t in all_tasks if t["status"] == "EXTERNAL_AGENT_UNAVAILABLE_PAUSED"
            ]
            if ext_unavail_tasks:
                report = self.build_completion_report(
                    project_id, final_status="SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT"
                )
                self.store.update_project_status(
                    project_id, "SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT", final_report=report
                )
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=ext_unavail_tasks[0],
                    alert_code="SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT",
                    severity="CRITICAL",
                    summary=(
                        f"Safe stop: no authorized, operationally available external coding agent exists for "
                        f"paused task(s) {ext_unavail_tasks}. All handoff checkpoints and partial modifications are preserved."
                    ),
                    details={
                        "blocked_tasks": ext_unavail_tasks,
                        "pending_handoffs": [
                            h["handoff_id"]
                            for h in self.store.list_external_agent_handoffs(project_id, status="PENDING")
                        ],
                        "agent_availability": self.store.list_external_agent_availability(project_id),
                        "account_switched": False,
                        "automatic_renewal_attempted": False,
                    },
                )
                return {
                    "action": "SAFE_STOP",
                    "status": "SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT",
                    "blocked_tasks": ext_unavail_tasks,
                    "alert_id": alert_id,
                    "report": report,
                }
            usage_limited_tasks = [t["task_id"] for t in all_tasks if t["status"] == "USAGE_LIMITED_PAUSED"]
            if usage_limited_tasks:
                self.store.update_project_status(project_id, "USAGE_LIMITED_PAUSED")
                return {
                    "action": "USAGE_LIMITED_PAUSED",
                    "status": "USAGE_LIMITED_PAUSED",
                    "usage_limited_tasks": usage_limited_tasks,
                }
            stuck = {"BLOCKED", "PLAN_FAILED", "COMPLETED_UNVERIFIED"} & {b["state"] for b in unfinished}
            if all_tasks and not stuck and all(t["status"] in ("COMPLETED", "SUPERSEDED") for t in all_tasks):
                # Every planned task is finished, but approved work is still missing: say so instead of "complete".
                status = "WAITING_FOR_REMAINING_WORK"
                report = self.build_completion_report(project_id, final_status=status)
                self.store.update_project_status(project_id, status, final_report=report)
                return {"action": status, "status": status, "unfinished": unfinished, "report": report}
            report = self.build_completion_report(project_id, final_status="HALTED_ESCALATED")
            self.store.update_project_status(project_id, "HALTED_ESCALATED", final_report=report)
            return {"action": "HALTED", "status": "HALTED_ESCALATED", "report": report}

        tid = task["task_id"]
        assigned_role = task["assigned_role"]
        role_cfg = self.config.get_role(assigned_role)
        human_dec = self.store.get_human_decision_for_task(project_id, tid)
        gate_type = task.get("approval_gate_type") or contract.required_human_gate_for_paths(task["scope_paths"])
        requires_gate = bool(task["requires_human_approval"]) or (gate_type is not None)

        self._step_task_id = tid  # only used to say which task a missing sandbox stopped
        if task["scope_paths"]:
            self._require_isolation()  # before anything is requested: without a sandbox the answer could not be checked

        # Claim task (raises if COMPLETED or global hold active)
        resumed = self.store.get_resumable_submission(project_id, tid)
        claimed_task = self.store.start_task_execution(project_id, tid, role_cfg.primary.model_id)
        self.store.update_project_status(project_id, "RUNNING")
        self.store.record_checkpoint(
            project_id=project_id,
            phase="TASK_DISPATCHED",
            active_task_id=tid,
            state_snapshot={
                "assigned_role": assigned_role,
                "task_revision": claimed_task["task_revision"],
                **self.store.submission_checkpoint_state(project_id, tid),
                "resumed": resumed,
            },
        )

        # Turn 0 (One-shot proposal with exact current scoped source files, dependencies, tests & acceptance criteria)
        sol_task_ctx = self._collect_sol_task_context(
            project_id=project_id,
            workspace_dir=workspace_dir,
            contract=contract,
            claimed_task=claimed_task,
            human_decision=human_dec,
        )

        # Fail-closed guard: Luna is strictly a communication/handoff bridge and can NEVER modify files.
        if assigned_role == "luna" and claimed_task["scope_paths"]:
            self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="LUNA_FILE_WRITE_FORBIDDEN",
                severity="HIGH",
                summary=(
                    f"Blocked task '{tid}': {GUIDE} is a communication/handoff bridge and cannot modify workspace files "
                    f"({claimed_task['scope_paths']})."
                ),
                details={"task_id": tid, "scope_paths": claimed_task["scope_paths"]},
            )
            return {
                "action": "TASK_ESCALATED",
                "status": "FAILED_ESCALATED",
                "task_id": tid,
                "alert_id": alert_id,
            }

        # Phase 3A: Runtime-governed external coding-agent delegation (Codex / Claude Code)
        ext_agent_kind = self._resolve_runtime_external_agent(tid, assigned_role, task=claimed_task)
        if ext_agent_kind is not None:
            # Choosing the executor, deciding about its session and every run of this task use the same accounts: the owner
            # cannot change one in between (the change is refused while this lease is held).
            lease_fn = getattr(self.external_agent_controller, "execution_lease", None)
            try:
                lease = lease_fn() if callable(lease_fn) else contextlib.nullcontext()
            except Exception:
                self.store.update_task_state(project_id, tid, "PENDING")  # nothing was dispatched
                raise
            with lease:
                return self._execute_task_via_external_agent(
                    project_id=project_id,
                    workspace_dir=workspace_dir,
                    contract=contract,
                    claimed_task=claimed_task,
                    sol_task_ctx=sol_task_ctx,
                    human_dec=human_dec,
                    requires_gate=requires_gate,
                    agent_kind=ext_agent_kind,
                    max_correction_turns_override=max_correction_turns_override,
                )

        direct_turn_type = "luna_relay" if assigned_role == "luna" else "oneshot"
        if resumed is not None:  # this answer arrived before an interruption: check it instead of asking again
            resp0, stop_alert0 = self._saved_response(resumed["artifact_id"]), None
        else:
            resp0, _fb0, stop_alert0 = self._dispatch_role_r3(
                project_id=project_id,
                role=assigned_role,
                turn_type=direct_turn_type,
                task_id=tid,
                prompt_payload=sol_task_ctx,
            )
        if resp0 is None:
            self.store.update_task_state(project_id, tid, "ROLE_UNAVAILABLE_BLOCKED")
            # Continue unrelated authorized tasks for OTHER available roles where safe!
            next_other, _aw, _br, _lb = self._select_next_schedulable_task(
                project_id=project_id, contract=contract
            )
            if next_other is not None:
                self.store.update_project_status(project_id, "RUNNING_DEGRADED_ROLE_BLOCKED")
                return {
                    "action": "TASK_BLOCKED_ROLE_UNAVAILABLE",
                    "status": "RUNNING_DEGRADED_ROLE_BLOCKED",
                    "task_id": tid,
                    "blocked_role": assigned_role,
                    "alert_id": stop_alert0,
                    "continuing_unrelated_tasks": True,
                }
            report = self.build_completion_report(project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK")
            self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report)
            return {
                "action": "SAFE_STOP",
                "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                "alert_id": stop_alert0,
                "report": report,
            }

        art0_id = resumed["artifact_id"] if resumed is not None else self.store.record_artifact(
            project_id=project_id,
            task_id=tid,
            role=assigned_role,
            model_id=resp0.model_id,
            turn_type=direct_turn_type,
            response_origin=resp0.response_origin,
            source_reference=resp0.source_reference,
            decision_summary=f"{assigned_role.upper()} {direct_turn_type} proposal for {tid}",
            payload_text=resp0.response_text,
        )
        # Race guard: if GLOBAL_HUMAN_REJECTION_HOLD was triggered while dispatch was in flight,
        # preserve the returned artifact & external outcome, quiesce task, and NEVER promote!
        mid_hold = self.store.get_active_global_rejection_hold(project_id)
        if mid_hold is not None:
            self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD", latest_artifact_id=art0_id)
            return {
                "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                "hold_id": mid_hold["hold_id"],
                "quiesced_after_dispatch_task_id": tid,
                "preserved_artifact_id": art0_id,
                "timeout_releases_hold": False,
            }
        # Same for a revoked project approval: no verification, no paid correction, no promotion.
        revoked_mid = self._block_if_approval_ended(
            project_id=project_id, task_id=tid, workspace_dir=workspace_dir, artifact_id=art0_id
        )
        if revoked_mid is not None:
            return revoked_mid
        self.store.update_task_state(project_id, tid, "AWAITING_VERIFICATION", latest_artifact_id=art0_id)

        ver0, art0_sha = self._verify_task_artifact(
            task=claimed_task, workspace_dir=workspace_dir, contract=contract, artifact_id=art0_id
        )
        ver0_id = self.store.record_verification(
            project_id=project_id,
            task_id=tid,
            artifact_id=art0_id,
            artifact_sha256=art0_sha,
            turn_index=int(claimed_task["correction_count"]) if resumed is not None and resumed["is_correction"] else 0,
            verifier_kind=(
                "deterministic_luna_task_validator"
                if (assigned_role == "luna" and not claimed_task["scope_paths"])
                else "isolated_bubblewrap_project_contract"
            ),
            passed=ver0.passed,
            apply_status=ver0.apply_status,
            test_passed_count=ver0.test_passed_count,
            test_total_count=ver0.test_total_count,
            regression_count=ver0.regression_count,
            security_checks_passed=ver0.security_checks_passed,
            blockers=ver0.blockers,
            sanitized_feedback=ver0.sanitized_feedback,
            details=ver0.details,
        )

        final_ver = ver0
        final_ver_id = ver0_id
        final_art_id = art0_id
        final_art_sha = art0_sha
        final_model_id = resp0.model_id

        # Bounded self-correction enforcing PERSISTENT correction_count across restarts!
        persisted_task = self.store.get_task(project_id, tid)
        persisted_corr_used = int(persisted_task["correction_count"]) if persisted_task else 0
        if resumed is not None and resumed["is_correction"]:
            self._complete_correction_record(project_id, tid, art0_id, ver0_id, ver0.passed)
        # The correction was counted, but an interruption came before its answer: the same turn is asked once more.
        answer_lost = resumed is not None and not resumed["is_correction"] and persisted_corr_used > resumed["correction_base"]
        if answer_lost:
            persisted_corr_used -= 1
        if (not ver0.passed) and (persisted_corr_used < self.config.max_correction_turns):
            self.store.update_task_state(project_id, tid, "NEEDS_CORRECTION", increment_correction=not answer_lost)
            correction_payload = dict(sol_task_ctx)
            correction_payload["previous_submission"] = resp0.response_text
            correction_payload["sanitized_feedback"] = ver0.sanitized_feedback
            corr_turn_type = "luna_relay" if assigned_role == "luna" else "correction"
            resp_c, _fbc, stop_alert_c = self._dispatch_role_r3(
                project_id=project_id,
                role=assigned_role,
                turn_type=corr_turn_type,
                task_id=tid,
                prompt_payload=correction_payload,
            )
            if resp_c is None:
                self.store.update_task_state(project_id, tid, "ROLE_UNAVAILABLE_BLOCKED")
                next_other, _aw, _br, _lb = self._select_next_schedulable_task(
                    project_id=project_id, contract=contract
                )
                if next_other is not None:
                    self.store.update_project_status(project_id, "RUNNING_DEGRADED_ROLE_BLOCKED")
                    return {
                        "action": "TASK_BLOCKED_ROLE_UNAVAILABLE",
                        "status": "RUNNING_DEGRADED_ROLE_BLOCKED",
                        "task_id": tid,
                        "blocked_role": assigned_role,
                        "alert_id": stop_alert_c,
                        "continuing_unrelated_tasks": True,
                    }
                report = self.build_completion_report(project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK")
                self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report)
                return {
                    "action": "SAFE_STOP",
                    "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                    "alert_id": stop_alert_c,
                    "report": report,
                }

            art_c_id = self.store.record_artifact(
                project_id=project_id,
                task_id=tid,
                role=assigned_role,
                model_id=resp_c.model_id,
                turn_type=corr_turn_type,
                response_origin=resp_c.response_origin,
                source_reference=resp_c.source_reference,
                decision_summary=f"{assigned_role.upper()} bounded {corr_turn_type} (turn {persisted_corr_used + 1}) for {tid}",
                payload_text=resp_c.response_text,
            )
            ver_c, art_c_sha = self._verify_task_artifact(
                task=claimed_task, workspace_dir=workspace_dir, contract=contract, artifact_id=art_c_id
            )
            ver_c_id = self.store.record_verification(
                project_id=project_id,
                task_id=tid,
                artifact_id=art_c_id,
                artifact_sha256=art_c_sha,
                turn_index=persisted_corr_used + 1,
                verifier_kind=(
                    "deterministic_luna_task_validator"
                    if (assigned_role == "luna" and not claimed_task["scope_paths"])
                    else "isolated_bubblewrap_project_contract"
                ),
                passed=ver_c.passed,
                apply_status=ver_c.apply_status,
                test_passed_count=ver_c.test_passed_count,
                test_total_count=ver_c.test_total_count,
                regression_count=ver_c.regression_count,
                security_checks_passed=ver_c.security_checks_passed,
                blockers=ver_c.blockers,
                sanitized_feedback=ver_c.sanitized_feedback,
                details=ver_c.details,
            )
            self.store.record_correction(
                project_id=project_id,
                task_id=tid,
                turn_index=persisted_corr_used + 1,
                trigger_verification_id=ver0_id,
                sanitized_feedback=ver0.sanitized_feedback,
                result_artifact_id=art_c_id,
                result_verification_id=ver_c_id,
                resolved=ver_c.passed,
            )
            final_ver = ver_c
            final_ver_id = ver_c_id
            final_art_id = art_c_id
            final_art_sha = art_c_sha
            final_model_id = resp_c.model_id

        if not final_ver.passed:
            self.store.update_task_state(project_id, tid, "FAILED_ESCALATED", latest_artifact_id=final_art_id)
            exhausted_prior = persisted_corr_used >= self.config.max_correction_turns
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code=(
                    "CORRECTION_LIMIT_EXHAUSTED_PERSISTENT"
                    if exhausted_prior
                    else "TASK_VERIFICATION_FAILED_AFTER_CORRECTION"
                ),
                severity="HIGH",
                summary=(
                    f"Task '{tid}' failed isolated verification (persisted correction_count={persisted_corr_used}, "
                    f"max_correction_turns={self.config.max_correction_turns}); manual repair prohibited."
                ),
                details={
                    "blockers": list(final_ver.blockers),
                    "feedback": final_ver.sanitized_feedback,
                    "persisted_correction_count_before_step": persisted_corr_used,
                    "triggered_global_rejection_hold": False,
                },
            )
            self.store.record_checkpoint(
                project_id=project_id,
                phase="TASK_FAILED_ESCALATED",
                active_task_id=tid,
                state_snapshot={"alert_id": alert_id, "blockers": list(final_ver.blockers)},
            )
            return {"action": "TASK_ESCALATED", "task_id": tid, "alert_id": alert_id}

        # Optional deterministic hook between verification and workspace promotion (for fault-injection testing)
        if self.after_verification_before_promotion_hook is not None:
            self.after_verification_before_promotion_hook({
                "project_id": project_id,
                "task_id": tid,
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
                "verification_id": final_ver_id,
            })

        # Race guard BEFORE promotion: abort cleanly if GLOBAL_HUMAN_REJECTION_HOLD arrived after verification!
        pre_prom_hold = self.store.get_active_global_rejection_hold(project_id)
        if pre_prom_hold is not None:
            self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD", latest_artifact_id=final_art_id)
            return {
                "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                "hold_id": pre_prom_hold["hold_id"],
                "aborted_before_promotion_task_id": tid,
                "preserved_artifact_id": final_art_id,
                "timeout_releases_hold": False,
            }

        # An owner who revoked the project approval while the model was working must not get its files promoted.
        revoked = self._block_if_approval_ended(project_id=project_id, task_id=tid, workspace_dir=workspace_dir, artifact_id=final_art_id)
        if revoked is not None:
            return revoked

        # Re-check task revision & scope hash did NOT drift between verification and promotion!
        latest_task_state = self.store.get_task(project_id, tid)
        changed = self._block_if_task_changed(project_id, tid, claimed_task, final_art_id)
        if changed is not None:
            return changed

        # Re-check revision & artifact-hash binding on human approval BEFORE workspace promotion!
        gate_satisfied = True
        if requires_gate:
            cur_dec = self.store.get_human_decision_for_task(project_id, tid)
            if cur_dec is None or cur_dec["status"] != "APPROVED":
                gate_satisfied = False
                stale_reason = "NO_APPROVED_DECISION"
            else:
                ok_bind, stale_reason = self.store.validate_human_decision_binding(
                    cur_dec,
                    latest_task_state,
                    current_artifact_sha256=final_art_sha,
                )
                gate_satisfied = ok_bind
                if not ok_bind:
                    self.store.mark_human_decision_stale(cur_dec["decision_id"], stale_reason)
            if not gate_satisfied:
                self.store.update_task_state(project_id, tid, "AWAITING_HUMAN_APPROVAL", latest_artifact_id=final_art_id)
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="STALE_APPROVAL_REJECTED",
                    severity="HIGH",
                    summary=f"Blocked promotion of task '{tid}': approval binding invalid ({stale_reason}).",
                    details={
                        "reason": stale_reason,
                        "task_revision": latest_task_state["task_revision"],
                        "artifact_id": final_art_id,
                        "artifact_sha256": final_art_sha,
                    },
                )
                return {
                    "action": "STALE_APPROVAL_REJECTED",
                    "status": "AWAITING_HUMAN_APPROVAL",
                    "task_id": tid,
                    "alert_id": alert_id,
                    "reason": stale_reason,
                }

        # Mechanical artifact-hash-bound verification check right before workspace promotion!
        self.store.verify_artifact_has_passing_verification(final_ver_id, final_art_id)

        if assigned_role == "sol" and self.sol_post_execution_evaluation:
            self._announce_evaluation(
                project_id, claimed_task, execution_backend=f"direct:{final_model_id}", ver_res=final_ver,
                artifact_id=final_art_id, artifact_sha256=final_art_sha,
            )

        # Transactional multi-file crash-safe workspace promotion (durable backup + SQLite journal + optional freeze check!)
        promoted, journal_id, freeze_failure_ret = self._promote_and_complete(
            project_id=project_id,
            tid=tid,
            claimed_task=claimed_task,
            workspace_dir=workspace_dir,
            contract=contract,
            final_ver=final_ver,
            final_art_id=final_art_id,
            final_art_sha=final_art_sha,
            final_ver_id=final_ver_id,
            # Runtime mechanically enforces verified_pass AND human_gate_satisfied before COMPLETED
            complete_task=lambda: self.store.update_task_state(
                project_id,
                tid,
                "COMPLETED",
                latest_artifact_id=final_art_id,
                verified_pass=final_ver.passed,
                human_gate_satisfied=gate_satisfied,
            ),
        )
        if freeze_failure_ret is not None:
            return freeze_failure_ret

        self.store.record_checkpoint(
            project_id=project_id,
            phase="TASK_COMPLETED",
            active_task_id=tid,
            state_snapshot={
                "journal_id": journal_id,
                "promoted_files": promoted,
                "tests": f"{final_ver.test_passed_count}/{final_ver.test_total_count}",
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
            },
        )

        # Post-execution evaluation & next-step decision owned by Sol (read-only `post_execution_eval`).
        # Luna deterministically relays status without redundant paid Luna inference.
        post_eval_info: Optional[Dict[str, Any]] = None
        if assigned_role == "sol" and self.sol_post_execution_evaluation:
            post_eval_info, eval_stop_alert = self._run_sol_post_execution_evaluation(
                project_id=project_id,
                contract=contract,
                workspace_dir=workspace_dir,
                completed_task_id=tid,
                execution_backend=f"direct:{final_model_id}",
                promoted_files=promoted,
                ver_res=final_ver,
                artifact_sha256=final_art_sha,
            )
            if eval_stop_alert is not None:
                next_other, _aw, _br, _lb = self._select_next_schedulable_task(
                    project_id=project_id, contract=contract
                )
                if next_other is not None:
                    self.store.update_project_status(project_id, "RUNNING_DEGRADED_ROLE_BLOCKED")
                else:
                    report = self.build_completion_report(
                        project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK"
                    )
                    self.store.update_project_status(
                        project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report
                    )
                    return {
                        "action": "SAFE_STOP",
                        "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                        "task_id": tid,
                        "promoted_files": promoted,
                        "alert_id": eval_stop_alert,
                        "report": report,
                    }
        else:
            self._record_luna_bridge_event(
                project_id=project_id,
                task_id=tid,
                event_type="LUNA_BRIDGE_RELAYED_STATUS_TO_OWNER",
                payload={
                    "completed_task_id": tid,
                    "source_role": assigned_role,
                    "promoted_files": promoted,
                },
            )

        return {
            "action": "TASK_COMPLETED",
            "task_id": tid,
            "role": assigned_role,
            "model_id": final_model_id,
            "promoted_files": promoted,
            "artifact_sha256": final_art_sha,
            "tests": f"{final_ver.test_passed_count}/{final_ver.test_total_count}",
            "post_execution_eval": post_eval_info,
            "luna_bridge_paid_calls": 0,
        }

    @staticmethod
    def _run_canonical_freeze_check(workspace_dir: Path) -> Dict[str, Any]:
        """Executes the canonical read-only verify_freeze_manifest() against workspace_dir, failing closed on any error."""
        try:
            res = verify_freeze_manifest(repo_dir=workspace_dir)
            if not isinstance(res, dict):
                return {"ok": False, "error": f"INVALID_FREEZE_CHECK_RESULT:{type(res).__name__}"}
            return res
        except Exception as exc:
            return {"ok": False, "error": f"FREEZE_MANIFEST_CHECK_EXCEPTION:{exc}"}

    def _execute_freeze_safe_promotion(
        self,
        *,
        project_id: str,
        tid: str,
        claimed_task: Dict[str, Any],
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        final_ver: ProjectVerificationResult,
        final_art_id: str,
        final_art_sha: str,
        final_ver_id: str,
        review_artifact_id: Optional[str] = None,
        review_artifact_sha256: Optional[str] = None,
        require_sol_review: bool = False,
        expected_agent_kind: Optional[str] = None,
    ) -> Tuple[List[str], Optional[str], Optional[Dict[str, Any]]]:
        """Transactional promotion enforcing review artifact binding and optional pre/post-promotion freeze checks."""
        if require_sol_review:
            if not expected_agent_kind:
                raise RuntimeError("SOL_REVIEW_AGENT_KIND_REQUIRED: expected_agent_kind missing before promotion.")
            self.store.verify_sol_review_for_promotion(
                project_id=project_id,
                task_id=tid,
                proposed_artifact_id=final_art_id,
                proposed_artifact_sha256=final_art_sha,
                review_artifact_id=review_artifact_id,
                review_artifact_sha256=review_artifact_sha256,
                expected_agent_kind=expected_agent_kind,
                forbidden_privilege_flags=FORBIDDEN_PLAN_PRIVILEGE_FLAGS,
            )

        if not final_ver.extracted_files:
            return [], None, None

        # Pre-promotion freeze verification (when enabled by contract)
        if contract.verify_freeze_manifest_on_promote:
            pre_freeze = self._run_canonical_freeze_check(workspace_dir)
            if not pre_freeze.get("ok"):
                fail_reason = f"PRE_PROMOTION_FREEZE_MANIFEST_FAILED: {json.dumps(pre_freeze, sort_keys=True)}"
                aborted_journal = self.store.create_promotion_journal(
                    project_id=project_id,
                    task_id=tid,
                    task_revision=claimed_task["task_revision"],
                    scope_hash=claimed_task["scope_hash"],
                    artifact_id=final_art_id,
                    artifact_sha256=final_art_sha,
                    verification_id=final_ver_id,
                    backup_dir="",
                    file_manifest={},
                    status="ROLLED_BACK",
                    review_artifact_id=review_artifact_id,
                    review_artifact_sha256=review_artifact_sha256,
                    failure_reason=fail_reason,
                )
                self.store.update_task_state(
                    project_id,
                    tid,
                    "FAILED_ESCALATED",
                    latest_artifact_id=final_art_id,
                    verified_pass=False,
                )
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="PRE_PROMOTION_FREEZE_FAILED",
                    severity="HIGH",
                    summary=f"Aborted promotion for task '{tid}': pre-promotion freeze manifest verification failed.",
                    details={"journal_id": aborted_journal["journal_id"], "freeze_verification": pre_freeze},
                )
                self.store.record_checkpoint(
                    project_id=project_id,
                    phase="PROMOTION_ABORTED_PRE_FREEZE_FAILED",
                    active_task_id=tid,
                    state_snapshot={
                        "journal_id": aborted_journal["journal_id"],
                        "artifact_id": final_art_id,
                        "freeze_verification": pre_freeze,
                    },
                )
                return [], aborted_journal["journal_id"], {
                    "action": "PROMOTION_ABORTED_FREEZE_FAILED",
                    "status": "FAILED_ESCALATED",
                    "task_id": tid,
                    "journal_id": aborted_journal["journal_id"],
                    "alert_id": alert_id,
                    "freeze_verification": pre_freeze,
                }

        file_hashes = compute_extracted_file_hashes(final_ver.extracted_files)
        backup_root = self.store.db_path.parent / "promotion_backups" / f"{project_id}_{tid}_{final_art_id}"
        backup_manifest = self.verifier.build_promotion_manifest_and_backups(
            workspace_dir,
            contract,
            final_ver.extracted_files,
            backup_root,
            task_scope_paths=claimed_task["scope_paths"],
            expected_file_hashes=file_hashes,
        )
        held = self._hold_before_promotion(project_id, tid, final_art_id)  # again: the steps above can take a while
        if held is not None:
            return [], None, held
        journal = self.store.create_promotion_journal(
            project_id=project_id,
            task_id=tid,
            task_revision=claimed_task["task_revision"],
            scope_hash=claimed_task["scope_hash"],
            artifact_id=final_art_id,
            artifact_sha256=final_art_sha,
            verification_id=final_ver_id,
            backup_dir=str(backup_root),
            file_manifest=backup_manifest,
            status="APPLYING",
            review_artifact_id=review_artifact_id,
            review_artifact_sha256=review_artifact_sha256,
        )
        journal_id = journal["journal_id"]
        self.store.record_checkpoint(
            project_id=project_id,
            phase="PROMOTION_STAGED",
            active_task_id=tid,
            state_snapshot={
                "journal_id": journal_id,
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
                "review_artifact_id": review_artifact_id,
                "review_artifact_sha256": review_artifact_sha256,
                "target_file_hashes": file_hashes,
            },
        )
        try:
            promoted = self.verifier.promote_verified_files(
                workspace_dir,
                contract,
                final_ver.extracted_files,
                task_scope_paths=claimed_task["scope_paths"],
                expected_file_hashes=file_hashes,
                backup_manifest=backup_manifest,
                after_each_replace_hook=self.promotion_after_file_hook,
            )
        except Exception as exc:
            self.store.update_promotion_journal_status(
                journal_id,
                "ROLLED_BACK",
                failure_reason=f"PROMOTION_MID_BATCH_FAILED: {exc}",
            )
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="PROMOTION_ROLLED_BACK",
                severity="HIGH",
                summary=f"Multi-file workspace promotion for task '{tid}' failed mid-batch and was rolled back: {exc}",
                details={"journal_id": journal_id, "error": str(exc)},
            )
            raise

        # Post-promotion freeze verification (when enabled by contract)
        if contract.verify_freeze_manifest_on_promote:
            post_freeze = self._run_canonical_freeze_check(workspace_dir)
            if not post_freeze.get("ok"):
                try:
                    rolled_back = rollback_promoted_files(workspace_dir, backup_manifest)
                except Exception as rb_exc:
                    fail_reason = (
                        f"POST_PROMOTION_FREEZE_FAILED_ROLLBACK_ERROR: "
                        f"freeze={json.dumps(post_freeze, sort_keys=True)}; rollback_error={rb_exc}"
                    )
                    self.store.update_promotion_journal_status(
                        journal_id,
                        "APPLYING",
                        failure_reason=fail_reason,
                    )
                    self.store.update_task_state(
                        project_id,
                        tid,
                        "FAILED_ESCALATED",
                        latest_artifact_id=final_art_id,
                        verified_pass=False,
                    )
                    alert_id = self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="POST_PROMOTION_FREEZE_ROLLBACK_FAILED",
                        severity="CRITICAL",
                        summary=f"CRITICAL: post-promotion freeze check AND rollback failed for task '{tid}': {rb_exc}",
                        details={
                            "journal_id": journal_id,
                            "freeze_verification": post_freeze,
                            "rollback_error": str(rb_exc),
                        },
                    )
                    return [], journal_id, {
                        "action": "PROMOTION_FREEZE_ROLLBACK_FAILED",
                        "status": "FAILED_ESCALATED",
                        "task_id": tid,
                        "journal_id": journal_id,
                        "alert_id": alert_id,
                        "freeze_verification": post_freeze,
                        "rollback_error": str(rb_exc),
                    }

                fail_reason = f"POST_PROMOTION_FREEZE_MANIFEST_FAILED: {json.dumps(post_freeze, sort_keys=True)}"
                self.store.update_promotion_journal_status(
                    journal_id,
                    "ROLLED_BACK",
                    failure_reason=fail_reason,
                )
                self.store.update_task_state(
                    project_id,
                    tid,
                    "FAILED_ESCALATED",
                    latest_artifact_id=final_art_id,
                    verified_pass=False,
                )
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="POST_PROMOTION_FREEZE_FAILED_ROLLED_BACK",
                    severity="HIGH",
                    summary=(
                        f"Post-promotion freeze manifest verification failed for task '{tid}'; "
                        f"safely rolled back promoted files ({rolled_back})."
                    ),
                    details={
                        "journal_id": journal_id,
                        "freeze_verification": post_freeze,
                        "rolled_back_files": rolled_back,
                    },
                )
                self.store.record_checkpoint(
                    project_id=project_id,
                    phase="PROMOTION_ROLLED_BACK_FREEZE_FAILED",
                    active_task_id=tid,
                    state_snapshot={
                        "journal_id": journal_id,
                        "artifact_id": final_art_id,
                        "rolled_back_files": rolled_back,
                        "freeze_verification": post_freeze,
                    },
                )
                return [], journal_id, {
                    "action": "PROMOTION_ROLLED_BACK_FREEZE_FAILED",
                    "status": "FAILED_ESCALATED",
                    "task_id": tid,
                    "journal_id": journal_id,
                    "alert_id": alert_id,
                    "freeze_verification": post_freeze,
                    "rolled_back_files": rolled_back,
                }

        self.store.update_promotion_journal_status(journal_id, "APPLIED_PENDING_DB_COMMIT")
        self.store.record_checkpoint(
            project_id=project_id,
            phase="PROMOTION_APPLIED_PENDING_DB_COMMIT",
            active_task_id=tid,
            state_snapshot={
                "journal_id": journal_id,
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
                "review_artifact_id": review_artifact_id,
                "review_artifact_sha256": review_artifact_sha256,
                "promoted_files": promoted,
                "file_hashes": file_hashes,
            },
        )
        # Optional deterministic fault-injection hook simulating crash AFTER workspace promotion
        # and BEFORE SQLite COMPLETED commit!
        if self.after_promotion_before_commit_hook is not None:
            self.after_promotion_before_commit_hook({
                "project_id": project_id,
                "task_id": tid,
                "journal_id": journal_id,
                "artifact_id": final_art_id,
                "promoted_files": promoted,
            })
        return promoted, journal_id, None

    def _run_sol_review_of_external_agent_result(
        self,
        *,
        project_id: str,
        task: Dict[str, Any],
        sol_task_ctx: Dict[str, Any],
        agent_kind: str,
        run_res: Any,
        ver_res: ProjectVerificationResult,
        reviewed_artifact_id: Optional[str] = None,
        reviewed_artifact_sha256: Optional[str] = None,
        review_evidence_out: Optional[Dict[str, Any]] = None,
    ) -> Tuple[bool, str, Optional[str]]:
        """Invokes Sol under dedicated read-only `sol_review` permission to evaluate execution-agent output.

        IDE results, diffs, artifacts, and verification evidence are forwarded deterministically via the
        Luna handoff bridge (ZERO paid Luna calls). Sol decides whether results pass, require correction,
        or need owner attention — but can NEVER override failing deterministic verification, write files,
        or grant permissions. Enforces strict `reviewed_agent_kind == agent_kind` identity matching and
        binds the persisted review artifact to the exact reviewed proposed artifact.
        """
        if not self.sol_review_external_agent_output:
            return bool(ver_res.passed), f"{ARCHITECT} review skipped by runtime configuration.", None
        self._record_luna_bridge_event(
            project_id=project_id,
            task_id=task["task_id"],
            event_type="LUNA_BRIDGE_FORWARDED_IDE_RESULTS_TO_SOL",
            payload={
                "direction": "ide_to_sol",
                "external_agent_kind": agent_kind,
                "external_agent_run_id": run_res.run_id,
                "reviewed_artifact_id": reviewed_artifact_id,
                "verification_passed": bool(ver_res.passed),
                "target_role": "sol",
                "phase_label": f"{ARCHITECT} is reviewing results",
            },
        )
        review_payload = {
            **sol_task_ctx,
            "review_mode": True,
            "external_agent_kind": agent_kind,
            "external_agent_run_id": run_res.run_id,
            "external_agent_summary": run_res.final_message,
            "reviewed_artifact_id": reviewed_artifact_id,
            "reviewed_artifact_sha256": reviewed_artifact_sha256,
            "proposed_files": dict(sorted(run_res.proposed_files.items())),
            "deterministic_verification": {
                "passed": ver_res.passed,
                "tests": f"{ver_res.test_passed_count}/{ver_res.test_total_count}",
                "regressions": ver_res.regression_count,
                "security_checks_passed": ver_res.security_checks_passed,
                "blockers": list(ver_res.blockers),
                "sanitized_feedback": ver_res.sanitized_feedback,
            },
            "handoff_bridge": {
                "bridge_role": "luna",
                "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
                "paid_luna_inference_used": False,
                "direction": "ide_to_sol",
            },
        }
        resp, _fb, stop_alert = self._dispatch_role_r3(
            project_id=project_id,
            role="sol",
            turn_type="sol_review",
            task_id=task["task_id"],
            prompt_payload=review_payload,
        )
        if resp is None:
            return False, f"SOL_REVIEW_UNAVAILABLE:{stop_alert}", stop_alert

        review_art_id = self.store.record_artifact(
            project_id=project_id,
            task_id=task["task_id"],
            role="sol",
            model_id=resp.model_id,
            turn_type="sol_review",
            response_origin=resp.response_origin,
            source_reference=resp.source_reference,
            decision_summary=f"{ARCHITECT} read-only engineering review of {agent_kind} output for {task['task_id']}",
            payload_text=resp.response_text,
            reviewed_artifact_id=reviewed_artifact_id,
            reviewed_artifact_sha256=reviewed_artifact_sha256,
        )
        review_art_sha = compute_text_sha256(resp.response_text)
        cleaned = (resp.response_text or "").strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1]
            if cleaned.endswith("```"):
                cleaned = cleaned[:-3].strip()
        try:
            doc = json.loads(cleaned)
        except Exception as exc:
            return (
                False,
                f"SOL_REVIEW_INVALID_OUTPUT ({review_art_id}): non-JSON review response rejected fail-closed ({exc}).",
                None,
            )
        if not isinstance(doc, dict):
            return (
                False,
                f"SOL_REVIEW_INVALID_OUTPUT ({review_art_id}): non-object JSON review response rejected fail-closed.",
                None,
            )
        for flag in FORBIDDEN_PLAN_PRIVILEGE_FLAGS:
            if doc.get(flag):
                return False, f"SOL_REVIEW_PRIVILEGE_FLAG_REJECTED:{flag}", None
        if not isinstance(doc.get("approved"), bool):
            return (
                False,
                f"SOL_REVIEW_INVALID_SCHEMA ({review_art_id}): missing explicit boolean 'approved' verdict.",
                None,
            )
        if "blockers" in doc and doc["blockers"] is not None and not isinstance(doc["blockers"], list):
            return (
                False,
                f"SOL_REVIEW_INVALID_SCHEMA ({review_art_id}): 'blockers' must be a JSON list when present.",
                None,
            )
        rev_agent_kind = doc.get("reviewed_agent_kind")
        if not isinstance(rev_agent_kind, str) or not rev_agent_kind.strip():
            return (
                False,
                f"SOL_REVIEW_MISSING_AGENT_KIND ({review_art_id}): missing required 'reviewed_agent_kind' field.",
                None,
            )
        if rev_agent_kind.strip() != agent_kind:
            return (
                False,
                f"SOL_REVIEW_AGENT_KIND_MISMATCH ({review_art_id}): reviewed_agent_kind={rev_agent_kind!r} != expected {agent_kind!r}.",
                None,
            )
        raw_next_action = str(doc.get("next_action") or "").strip().lower()
        if raw_next_action not in ("", "promote", "correct", "escalate_owner"):
            return (
                False,
                f"SOL_REVIEW_INVALID_NEXT_ACTION ({review_art_id}): next_action={raw_next_action!r}.",
                None,
            )
        owner_q = str(doc.get("owner_question") or "").strip() or None
        blockers = [str(b) for b in (doc.get("blockers") or [])]
        summary = str(doc.get("summary") or doc.get("feedback") or "")

        if review_evidence_out is not None:
            review_evidence_out.clear()
            review_evidence_out.update({
                "review_artifact_id": review_art_id,
                "review_artifact_sha256": review_art_sha,
                "reviewed_artifact_id": reviewed_artifact_id,
                "reviewed_artifact_sha256": reviewed_artifact_sha256,
                "reviewed_agent_kind": rev_agent_kind.strip(),
                "next_action": raw_next_action or ("promote" if (doc["approved"] and not blockers and ver_res.passed) else "correct"),
                "owner_question": owner_q,
                "summary": summary,
                "blockers": blockers,
            })

        # Mechanically forbid Sol from overriding failing deterministic verification!
        if not ver_res.passed:
            if review_evidence_out is not None and review_evidence_out.get("next_action") == "promote":
                review_evidence_out["next_action"] = "correct"
            return (
                False,
                f"SOL_DIAGNOSIS_AFTER_VERIFICATION_FAILURE ({review_art_id}): {summary or ver_res.sanitized_feedback}; blockers={blockers}",
                None,
            )
        if raw_next_action == "escalate_owner":
            return (
                False,
                f"SOL_REVIEW_ESCALATE_OWNER ({review_art_id}): {summary or f'{ARCHITECT} requested owner attention.'}; blockers={blockers}",
                None,
            )
        if doc["approved"] is False or len(blockers) > 0:
            return False, f"SOL_REVIEW_REJECTED ({review_art_id}): {summary or f'{ARCHITECT} review rejected changes.'}; blockers={blockers}", None
        return True, summary or f"{ARCHITECT} review approved ({review_art_id}).", None

    def _announce_evaluation(
        self, project_id: str, claimed_task: Dict[str, Any], *, execution_backend: str, ver_res: ProjectVerificationResult,
        artifact_id: str, artifact_sha256: str, sol_review_summary: Optional[str] = None,
    ) -> None:
        """Written before the files are, so that a stop at any later point cannot lose the evaluation."""
        tid = claimed_task["task_id"]
        self.store.record_checkpoint(
            project_id=project_id,
            phase="TASK_EVALUATION_REQUIRED",
            active_task_id=tid,
            state_snapshot={
                "task_revision": claimed_task["task_revision"],
                "execution_backend": execution_backend,
                "artifact_id": artifact_id,
                "artifact_sha256": artifact_sha256,
                "promoted_files": sorted(ver_res.extracted_files),
                "tests": [ver_res.test_passed_count, ver_res.test_total_count],
                "regressions": ver_res.regression_count,
                "sol_review_summary": sol_review_summary,
                "prior_evaluation_ids": [
                    a["artifact_id"] for a in self.store.export_project_snapshot(project_id)["model_artifacts"]
                    if a["task_id"] == tid and a["turn_type"] == "post_execution_eval"
                ],
            },
        )

    def _run_owed_evaluation(
        self, project_id: str, workspace_dir: Path, contract: ProjectVerificationContract
    ) -> Optional[Dict[str, Any]]:
        """Finishes one evaluation that a stop interrupted. None if none is owed or none can run right now."""
        for owed in self.store.list_pending_evaluations(project_id):
            tid = owed["task_id"]
            ended = self._approval_end_reason(project_id, task_id=tid) if self.sol_post_execution_evaluation else "EVALUATION_TURNED_OFF"
            if ended is not None and ended.startswith("PROJECT_APPROVAL_UNVERIFIABLE"):
                return None
            if ended is not None:
                self.store.record_checkpoint(
                    project_id=project_id, phase="TASK_EVALUATION_CANCELLED", active_task_id=tid, state_snapshot={"reason": ended}
                )
                continue
            saved = owed["saved_evaluation_artifact_id"]
            if saved is None and (
                self.store.list_blocking_liabilities(project_id) or self._is_role_blocked_without_available_route(project_id, "sol")
            ):
                return None
            passed, total = owed["tests"]
            info, stop_alert = self._run_sol_post_execution_evaluation(
                project_id=project_id,
                contract=contract,
                workspace_dir=workspace_dir,
                completed_task_id=tid,
                execution_backend=owed["execution_backend"],
                promoted_files=owed["promoted_files"],
                ver_res=SimpleNamespace(passed=True, test_passed_count=passed, test_total_count=total, regression_count=owed["regressions"]),
                artifact_sha256=owed["artifact_sha256"],
                sol_review_summary=owed["sol_review_summary"],
                saved_artifact_id=saved,
            )
            if stop_alert is not None:
                return None
            return {"action": "TASK_EVALUATED", "status": "RUNNING", "task_id": tid, "post_execution_eval": info, "reused_saved_answer": saved is not None}
        return None

    def _run_sol_post_execution_evaluation(
        self,
        *,
        project_id: str,
        completed_task_id: str,
        execution_backend: str,
        promoted_files: Sequence[str],
        ver_res: ProjectVerificationResult,
        artifact_sha256: str,
        sol_review_summary: Optional[str] = None,
        contract: Optional[ProjectVerificationContract] = None,
        workspace_dir: Optional[Path] = None,
        saved_artifact_id: Optional[str] = None,
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        """Invokes Sol under dedicated read-only `post_execution_eval` permission to evaluate results and decide next steps.

        Luna deterministically relays the status summary to the owner (ZERO paid Luna calls).
        Sol cannot write files, bypass DAG dependencies, approve human gates, release holds, or alter budgets.
        """
        proj = self.store.get_project(project_id)
        all_tasks = self.store.list_tasks(project_id)
        remaining_tasks = [
            {
                "task_id": t["task_id"],
                "title": t["title"],
                "assigned_role": t["assigned_role"],
                "status": t["status"],
                "dependencies": t["dependencies"],
                "requires_human_approval": t["requires_human_approval"],
            }
            for t in all_tasks
            if t["status"] != "COMPLETED"
        ]
        eval_payload = {
            "project_id": project_id,
            "objective": proj["objective"] if proj else "",
            "completed_task_id": completed_task_id,
            "execution_backend": execution_backend,
            "promoted_files": list(promoted_files),
            "verification_passed": bool(ver_res.passed),
            "artifact_sha256": artifact_sha256,
            "tests": f"{ver_res.test_passed_count}/{ver_res.test_total_count}",
            "regressions": ver_res.regression_count,
            "sol_review_summary": sol_review_summary,
            "remaining_tasks": remaining_tasks,
            "handoff_bridge": {
                "bridge_role": "luna",
                "bridge_mode": "DETERMINISTIC_LOCAL_HANDOFF",
                "paid_luna_inference_used": False,
                "direction": "execution_result_to_sol",
            },
        }
        # Only under a valid owner project approval may Sol also propose routine follow-up tasks.
        delegation = (
            self._valid_project_approval(project_id, workspace_dir)
            if contract is not None and workspace_dir is not None
            else None
        )
        if delegation is not None:
            eval_payload["project_delegation"] = {
                "project_title": delegation.snapshot["notion"]["title"],
                "project_text": delegation.brief_text,
                "allowed_write_paths": delegation.envelope["allowed_write_paths"],
                "routine_operations": delegation.envelope["routine_operations"],
                "owner_reserved_operations": delegation.envelope["owner_reserved_operations"],
                "max_follow_up_tasks": delegation.envelope["max_follow_ups_per_evaluation"],
                "known_work": [
                    {"title": i["title"], "status": i["status"]} for i in self._work_backlog().list(project_id)
                ][-200:],
            }
        if saved_artifact_id is not None:  # this answer arrived before the process stopped
            eval_art_id, resp = saved_artifact_id, self._saved_response(saved_artifact_id)
        else:
            resp, _fb, stop_alert = self._dispatch_role_r3(
                project_id=project_id,
                role="sol",
                turn_type="post_execution_eval",
                task_id=completed_task_id,
                prompt_payload=eval_payload,
            )
            if resp is None:
                return None, stop_alert

            eval_art_id = self.store.record_artifact(
                project_id=project_id,
                task_id=completed_task_id,
                role="sol",
                model_id=resp.model_id,
                turn_type="post_execution_eval",
                response_origin=resp.response_origin,
                source_reference=resp.source_reference,
                decision_summary=f"{ARCHITECT} post-execution evaluation & next-step decision after {completed_task_id}",
                payload_text=resp.response_text,
            )
        cleaned = (resp.response_text or "").strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[-1]
            if cleaned.endswith("```"):
                cleaned = cleaned[:-3].strip()
        try:
            doc = json.loads(cleaned)
            if not isinstance(doc, dict):
                doc = {}
        except Exception:
            doc = {}

        for flag in FORBIDDEN_PLAN_PRIVILEGE_FLAGS:
            if doc.get(flag):
                self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=completed_task_id,
                    alert_code="SOL_POST_EVAL_PRIVILEGE_FLAG_BLOCKED",
                    severity="HIGH",
                    summary=f"Blocked forbidden privilege flag '{flag}' in {ARCHITECT} post-execution evaluation ({eval_art_id}).",
                    details={"artifact_id": eval_art_id, "flag": flag},
                )
                doc = {}
                break

        next_dec = str(doc.get("next_step_decision") or "").strip()
        if next_dec not in (
            "continue_next_task",
            "complete_project",
            "request_owner_clarification",
            "pause_for_owner_review",
        ):
            next_dec = "complete_project" if not remaining_tasks else "continue_next_task"

        follow_ups: Optional[Dict[str, Any]] = None
        if delegation is not None and doc.get("proposed_follow_up_tasks"):
            # Re-read the decision: the owner may have revoked it while Sol was answering.
            current = self._valid_project_approval(project_id, workspace_dir)
            if current is not None and current.decision_id == delegation.decision_id:
                from integration.project_approval import admit_follow_up_tasks

                follow_ups = admit_follow_up_tasks(
                    self._project_approvals(),
                    approval=current,
                    contract=contract,
                    proposals=doc["proposed_follow_up_tasks"],
                    origin_task_id=completed_task_id,
                    origin_artifact_id=eval_art_id,
                    forbidden_flags=FORBIDDEN_PLAN_PRIVILEGE_FLAGS,
                )
                if follow_ups["admitted"] and next_dec == "complete_project":
                    next_dec = "continue_next_task"
                if follow_ups["needs_owner"] or follow_ups["rejected"]:
                    self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=completed_task_id,
                        alert_code="DELEGATED_TASK_NOT_ADMITTED",
                        severity="WARNING",
                        summary=(
                            f"{len(follow_ups['needs_owner'])} proposed task(s) need the owner and "
                            f"{len(follow_ups['rejected'])} were refused; other work continues."
                        ),
                        details=follow_ups,
                    )

        rec_next = str(doc.get("recommended_next_task_id") or "").strip() or None
        valid_remaining_ids = {t["task_id"] for t in remaining_tasks}
        if rec_next and rec_next in valid_remaining_ids:
            self._preferred_next_task_by_project[project_id] = rec_next
        else:
            rec_next = None

        summary = str(doc.get("summary") or f"{ARCHITECT} evaluated {completed_task_id} ({next_dec}).")
        owner_msg = str(doc.get("owner_message") or summary)
        eval_record = {
            "artifact_id": eval_art_id,
            "evaluated_by_role": "sol",
            "model_id": resp.model_id,
            "evaluated_task_id": completed_task_id,
            "outcome_assessment": str(doc.get("outcome_assessment") or "passed"),
            "next_step_decision": next_dec,
            "recommended_next_task_id": rec_next,
            "summary": summary,
            "owner_message": owner_msg,
            "relayed_by_luna_bridge": True,
            "paid_luna_inference_used": False,
            **({"follow_up_tasks": follow_ups} if follow_ups is not None else {}),
        }
        self.store.record_checkpoint(
            project_id=project_id,
            phase="TASK_POST_EXECUTION_EVALUATED",
            active_task_id=completed_task_id,
            state_snapshot=eval_record,
        )
        self._record_luna_bridge_event(
            project_id=project_id,
            task_id=completed_task_id,
            event_type="LUNA_BRIDGE_RELAYED_STATUS_TO_OWNER",
            payload={
                "direction": "sol_to_owner",
                "source_role": "sol",
                "source_model_id": resp.model_id,
                "completed_task_id": completed_task_id,
                "next_step_decision": next_dec,
                "recommended_next_task_id": rec_next,
                "owner_message": owner_msg,
            },
        )
        if next_dec in ("request_owner_clarification", "pause_for_owner_review"):
            self.store.record_operator_alert(
                project_id=project_id,
                task_id=completed_task_id,
                alert_code="SOL_POST_EXECUTION_OWNER_ATTENTION",
                severity="WARNING",
                summary=f"{ARCHITECT} post-execution evaluation ({next_dec}) after '{completed_task_id}': {owner_msg}",
                details=eval_record,
            )
        return eval_record, None

    def _account_in_use(self, agent_kind: str) -> Dict[str, Any]:
        resolve = getattr(self.external_agent_controller, "resolve_account", None)
        try:
            acc = resolve(agent_kind) if callable(resolve) else None
        except Exception:
            acc = None
        return {"account_profile_id": getattr(acc, "profile_id", None), "account_generation": getattr(acc, "generation", None)}

    def _session_resume_refusal(self, project_id: str, agent_kind: str, session_id: str) -> Optional[str]:
        """Why this session must not be resumed by the account in use now (None: it may). What cannot be checked is refused."""
        check = getattr(self.external_agent_controller, "session_resume_refusal", None)
        if not callable(check):
            return None
        try:
            return check(project_id=project_id, agent_kind=agent_kind, session_id=session_id)
        except Exception as exc:  # e.g. an unreadable accounts file
            return f"the account in use could not be read ({type(exc).__name__})"

    def _build_cross_account_handoff(
        self, *, project_id: str, workspace_dir: Path, contract: ProjectVerificationContract, task: Dict[str, Any],
        agent_kind: str, session: Dict[str, Any], reason_detail: str, human_summary: Optional[str],
    ) -> Optional[Any]:
        """The same scoped, sanitized, hash-protected handoff used between tools, for the same tool on another account.

        Built only from Deciplain's records: the checkpoint of the session's last run, the last proposal this tool made for
        the task (hash-checked; a correction that was stopped has none of its own), the verification of that proposal and
        Sol's review of it. Files are carried only when they are for this very task revision, inside its scope, and the
        project's files are still what that proposal started from; otherwise the new session starts from the project as it
        is now. None when there is nothing usable to hand over."""
        from integration.external_agent_controller import (
            CROSS_ACCOUNT_HANDOFF,
            _hash_workspace_tree,
            build_sanitized_handoff_package,
            inspect_git_workspace_state,
        )
        from integration.project_verifier import extract_untrusted_file_blocks

        tid = task["task_id"]
        run_id = str(session.get("last_run_id") or "")
        runs = self.store.list_external_agent_runs(project_id, task_id=tid)
        run = next((r for r in runs if r["run_id"] == run_id), None)
        cp = self.store.get_recovery_checkpoint(str(session.get("checkpoint_id") or ""))
        if run is None or cp is None or cp["project_id"] != project_id or cp["state_snapshot"].get("run_id") != run_id:
            return None
        if int(run["task_revision"]) != int(task["task_revision"]):
            return None  # that run worked on an earlier version of the task
        snap = self.store.export_project_snapshot(project_id)
        artifact, proposer = None, None
        for a in reversed(snap["model_artifacts"]):
            if a.get("task_id") == tid and a.get("response_origin") == "EXTERNAL_AGENT_GENERATED":
                artifact = a
                proposer = next((r for r in runs if f":run={r['run_id']}:" in str(a.get("source_reference") or "")), None)
                break
        if proposer is not None and proposer["agent_kind"] != agent_kind:
            return None  # another tool has proposed something newer since
        if proposer is None or int(proposer["task_revision"]) != int(task["task_revision"]):
            artifact = None
        live = _hash_workspace_tree(workspace_dir, exclude_paths=contract.exclude_paths)
        scope = set(task["scope_paths"])
        files: Dict[str, str] = {}
        verification: Optional[Dict[str, Any]] = None
        review: Optional[str] = None
        notes = [f"Account change: {reason_detail}."]
        if artifact is not None:
            checked = self.store.get_artifact_with_hash_check(artifact["artifact_id"])
            proposed, problems = extract_untrusted_file_blocks(checked["payload_text"], contract, task_scope_paths=task["scope_paths"])
            recorded = next((c["state_snapshot"].get("scoped_baseline_hashes") for c in reversed(snap["recovery_checkpoints"])
                             if c["phase"] == "EXTERNAL_AGENT_COMPLETED" and c["state_snapshot"].get("run_id") == proposer["run_id"]), None)
            if problems or not proposed:
                notes.append("The earlier proposal could not be carried over.")
            elif not isinstance(recorded, dict) or any(recorded.get(p) != live.get(p) for p in scope | set(proposed)):
                notes.append("The project's files changed since the earlier proposal, so it was not carried over.")
            else:
                files = proposed
                notes.append(f"Carries the proposal of run {proposer['run_id']}.")
            ver = next((v for v in reversed(snap["verification_results"]) if v.get("artifact_id") == artifact["artifact_id"]), None)
            if ver is not None:
                verification = {
                    "verification_id": ver["verification_id"], "passed": bool(ver["passed"]),
                    "tests": f"{ver['test_passed_count']}/{ver['test_total_count']}", "regressions": ver["regression_count"],
                    "blockers": list(ver.get("blockers") or []), "sanitized_feedback": ver["sanitized_feedback"],
                }
            rev = next((a for a in reversed(snap["model_artifacts"]) if a.get("reviewed_artifact_id") == artifact["artifact_id"]), None)
            if rev is not None:
                try:
                    doc = json.loads(self.store.get_artifact_with_hash_check(rev["artifact_id"])["payload_text"])
                    if doc.get("approved") is False or doc.get("blockers"):
                        review = f"{doc.get('summary') or doc.get('feedback') or ''}; blockers={[str(b) for b in doc.get('blockers') or []]}"
                except (ValueError, AttributeError):
                    review = None
        pkg = build_sanitized_handoff_package(
            store=self.store, workspace_dir=workspace_dir, contract=contract, task=task,
            source_agent_kind=agent_kind, target_agent_kind=agent_kind, reason="ACCOUNT_CHANGED", reason_detail=" ".join(notes),
            source_run_id=run_id, source_session_id=session["session_id"], source_checkpoint_id=session.get("checkpoint_id"),
            git_head_baseline=inspect_git_workspace_state(workspace_dir).get("head_commit"),
            baseline_file_hashes={p: live[p] for p in sorted(scope | set(files)) if p in live},
            partial_files=files,
            recent_events=[f"{e['event_type']}: {e['summary']}"[:240] for e in self.store.list_external_agent_events(run_id)[-10:]],
            verification_summary=verification, sol_review_feedback=review, human_decision_summary=human_summary,
            continuation_mode=CROSS_ACCOUNT_HANDOFF,
        )
        self.store.record_checkpoint(
            project_id=project_id,
            phase="EXTERNAL_AGENT_HANDOFF_PREPARED",
            active_task_id=tid,
            state_snapshot={
                "handoff_id": pkg.handoff_id, "continuation_mode": pkg.continuation_mode, "source_agent_kind": agent_kind,
                "target_agent_kind": agent_kind, "reason": "ACCOUNT_CHANGED", "source_run_id": run_id,
                "source_session_id": session["session_id"],
                "source_account_profile_id": cp["state_snapshot"].get("account_profile_id"),
                "target_account_profile_id": self._account_in_use(agent_kind)["account_profile_id"],
                "partial_file_paths": sorted(pkg.partial_files), "package_sha256": pkg.package_sha256,
            },
        )
        return pkg

    def _execute_task_via_external_agent(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        claimed_task: Dict[str, Any],
        sol_task_ctx: Dict[str, Any],
        human_dec: Optional[Dict[str, Any]],
        requires_gate: bool,
        agent_kind: str,
        max_correction_turns_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Executes a governed engineering task via Codex or Claude Code, with Phase 3B/3C handoff & spec guards."""
        from integration.external_agent_controller import (
            CrossAccountSessionResumeForbidden,
            ExternalAgentStatus,
            ExternalAgentTaskSpec,
            _hash_workspace_tree,
            build_sanitized_handoff_package,
            extract_trusted_task_specifications,
            handoff_package_from_store_row,
            inspect_git_workspace_state,
            validate_task_specification_completeness,
        )
        from integration.live_project_auth import LiveAuthorizationError, verify_external_agent_grant_for_run

        tid = claimed_task["task_id"]
        human_summary = None
        if human_dec is not None and human_dec.get("status") == "APPROVED":
            human_summary = (
                f"Approved owner decision {human_dec['decision_id']} by {human_dec.get('resolved_by')}: "
                f"{human_dec.get('decision_note') or human_dec.get('prompt_summary')}"
            )

        # Phase 3C Fix 1: Extract trusted public interfaces, output schemas & read-only contract excerpts;
        # escalate genuinely missing or contradictory specifications BEFORE consuming any agent run!
        trusted_specs = extract_trusted_task_specifications(
            workspace_dir=workspace_dir,
            scope_paths=claimed_task["scope_paths"],
            contract=contract,
            sol_task_ctx=sol_task_ctx,
            task=claimed_task,
        )
        spec_complete, missing_specs, spec_contradictions = validate_task_specification_completeness(
            task=claimed_task,
            contract=contract,
            sol_task_ctx=sol_task_ctx,
            extracted_specs=trusted_specs,
        )
        if not spec_complete:
            self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="TASK_SPECIFICATION_MISSING_OR_CONTRADICTORY",
                severity="HIGH",
                summary=(
                    f"Blocked external-agent dispatch for task '{tid}': specification is incomplete or contradictory "
                    f"(missing={len(missing_specs)}, contradictions={len(spec_contradictions)}). Agents are not allowed to guess."
                ),
                details={
                    "task_id": tid,
                    "missing_specifications": missing_specs,
                    "contradictions": spec_contradictions,
                    "external_agent_dispatched": False,
                },
            )
            self.store.record_checkpoint(
                project_id=project_id,
                phase="TASK_SPECIFICATION_ESCALATED",
                active_task_id=tid,
                state_snapshot={
                    "missing_specifications": missing_specs,
                    "contradictions": spec_contradictions,
                    "alert_id": alert_id,
                },
            )
            return {
                "action": "TASK_SPECIFICATION_ESCALATED",
                "status": "FAILED_ESCALATED",
                "task_id": tid,
                "missing_specifications": missing_specs,
                "contradictions": spec_contradictions,
                "alert_id": alert_id,
            }

        persisted_task = self.store.get_task(project_id, tid)
        persisted_corr_used = int(persisted_task["correction_count"]) if persisted_task else 0
        if max_correction_turns_override is not None:
            effective_max_corr = max(0, int(max_correction_turns_override))
            max_code_attempts = 1 + max(0, effective_max_corr - persisted_corr_used)
        else:
            max_code_attempts = 1 + max(0, self.config.max_correction_turns - persisted_corr_used)

        def _remaining_authorized_runs_for_agent(target_kind: str) -> Tuple[int, Optional[str]]:
            """Checks remaining per-grant & cumulative run budget + TTL WITHOUT consuming a slot."""
            ctl = self.external_agent_controller
            if ctl is None or not ctl.require_owner_authorization:
                return 999, None
            proj_cur = self.store.get_project(project_id)
            active_g = self.store.get_active_external_agent_authorization(project_id)
            cum_now = self.store.get_project_cumulative_external_runs(project_id)
            if ctl.operator_boundary is None or proj_cur is None:
                return 0, "MISSING_OPERATOR_BOUNDARY_OR_PROJECT"
            try:
                verify_external_agent_grant_for_run(
                    grant=active_g,
                    boundary=ctl.operator_boundary,
                    project_id=project_id,
                    workspace_dir=workspace_dir,
                    agent_kind=target_kind,
                    current_plan_revision=int(proj_cur["plan_revision"]),
                    current_plan_hash=str(proj_cur["plan_hash"]),
                    project_cumulative_runs=cum_now,
                    now_epoch=float(self.clock_fn()),
                )
            except LiveAuthorizationError as exc:
                return 0, str(exc)
            assert active_g is not None
            max_r = int(active_g.get("max_runs") or 0)
            cum_max_r = int(active_g.get("cumulative_max_runs") or 0)
            # Standing owner external-agent authorization (no local run ceiling)
            if max_r <= 0 and cum_max_r <= 0:
                return 999, None
            rem_grant = (max_r - int(active_g["runs_used"])) if max_r > 0 else 999
            rem_cum = (cum_max_r - cum_now) if cum_max_r > 0 else 999
            return max(0, min(rem_grant, rem_cum)), None

        # Load and validate any durable PENDING handoff package for this task (e.g. after crash/restart or prior pause)
        active_handoff_pkg: Optional[Any] = None
        carried_partial_files: Dict[str, str] = {}
        carried_baseline_hashes: Dict[str, str] = {}
        carried_git_head: Optional[str] = None
        latest_ver_summary: Optional[Dict[str, Any]] = None
        latest_sol_review_feedback: Optional[str] = None
        feedback: Optional[str] = None
        handoff_chain: List[str] = []

        try:
            pending_hoff_row = self.store.get_pending_handoff_for_task(project_id, tid, verify_hash=True)
        except RuntimeError as exc:
            # Corrupted/tampered handoff hash -> fail closed!
            self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="HANDOFF_INTEGRITY_FAILED",
                severity="CRITICAL",
                summary=f"Blocked tampered/corrupt handoff package for task '{tid}': {exc}",
                details={"error": str(exc)},
            )
            return {"action": "TASK_ESCALATED", "status": "HANDOFF_INTEGRITY_FAILED", "task_id": tid, "alert_id": alert_id}

        if pending_hoff_row is not None:
            if (
                int(pending_hoff_row["task_revision"]) != int(claimed_task["task_revision"])
                or str(pending_hoff_row["scope_hash"]) != str(claimed_task["scope_hash"])
            ):
                stale_reason = (
                    f"STALE_HANDOFF_REJECTED: handoff {pending_hoff_row['handoff_id']!r} bound to "
                    f"rev={pending_hoff_row['task_revision']} scope={pending_hoff_row['scope_hash'][:12]} "
                    f"!= current task rev={claimed_task['task_revision']} scope={claimed_task['scope_hash'][:12]}"
                )
                self.store.reject_external_agent_handoff(
                    pending_hoff_row["handoff_id"], status="STALE_REJECTED", reason=stale_reason
                )
                self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="STALE_HANDOFF_REJECTED",
                    severity="HIGH",
                    summary=stale_reason,
                    details={"handoff_id": pending_hoff_row["handoff_id"]},
                )
            else:
                active_handoff_pkg = handoff_package_from_store_row(pending_hoff_row)
                carried_partial_files = dict(active_handoff_pkg.partial_files)
                carried_baseline_hashes = dict(active_handoff_pkg.baseline_file_hashes)
                carried_git_head = active_handoff_pkg.git_head_baseline
                latest_ver_summary = active_handoff_pkg.verification_summary
                latest_sol_review_feedback = active_handoff_pkg.sol_review_feedback
                handoff_chain.append(active_handoff_pkg.handoff_id)
                if active_handoff_pkg.sol_review_feedback:
                    feedback = active_handoff_pkg.sol_review_feedback
                elif active_handoff_pkg.verification_summary and active_handoff_pkg.verification_summary.get("sanitized_feedback"):
                    feedback = str(active_handoff_pkg.verification_summary["sanitized_feedback"])

        # Select starting external agent (honoring preference order, availability, and owner authorization grants!)
        tried_unavailable_agents: set[str] = set()
        if self.enable_automatic_agent_handoff or self.enable_executor_routing:
            initial_exclude: List[str] = []
            if active_handoff_pkg is not None:
                src_av = self.store.get_external_agent_availability(project_id, active_handoff_pkg.source_agent_kind)
                if (
                    src_av is not None and src_av["status"] in ("USAGE_LIMITED", "UNAVAILABLE", "RECOVERY_REQUESTED", "RECOVERY_VERIFIED")
                    and not self._unavailability_was_the_earlier_accounts(
                        self.external_agent_controller, active_handoff_pkg.source_agent_kind, src_av)
                ):
                    initial_exclude.append(active_handoff_pkg.source_agent_kind)
            current_agent_kind, init_diag = self._select_available_authorized_external_agent(
                project_id=project_id,
                workspace_dir=workspace_dir,
                task_id=tid,
                assigned_role="sol",
                exclude_agents=initial_exclude,
                task=claimed_task,
                contract=contract,
                trigger=("RESUME_HANDOFF" if active_handoff_pkg is not None
                         else "RESTART_AFTER_INTERRUPTED_RUN" if self._last_run_was_interrupted(project_id, tid) else "TASK_START"),
            )
            if current_agent_kind is None:
                self.store.update_task_state(project_id, tid, "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_NO_AUTHORIZED_AGENT_AVAILABLE",
                    severity="HIGH",
                    summary=(
                        f"No authorized, operationally available external coding agent can run task '{tid}'; "
                        "task paused with checkpoints and handoff state preserved."
                    ),
                    details={
                        "task_id": tid,
                        "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                        "diagnostics": init_diag,
                        "account_switched": False,
                        "circumvention_attempted": False,
                        "automatic_renewal_attempted": False,
                    },
                )
                return {
                    "action": "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                    "status": "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                    "task_id": tid,
                    "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                    "diagnostics": init_diag,
                    "alert_id": alert_id,
                }
        else:
            current_agent_kind = agent_kind

        # Remaining per-grant and cumulative run limits are strictly enforced before EVERY
        # correction attempt via `_prepare_or_block_bounded_correction` / `_remaining_authorized_runs_for_agent`
        # in both single-agent and automatic-handoff modes (recording scheduled vs dispatched counts cleanly).

        final_ver: Optional[ProjectVerificationResult] = None
        final_ver_id: Optional[str] = None
        final_art_id: Optional[str] = None
        final_art_sha: str = ""
        final_run_res: Any = None
        prev_ver_id: Optional[str] = None
        sol_review_note: str = ""
        final_review_evidence: Optional[Dict[str, Any]] = None
        code_attempt_idx = 0
        max_loop_iters = max(4, max_code_attempts + len(self._get_candidate_external_agents_for_task(tid, "sol", task=claimed_task)) + 2)
        max_loop_iters += 3  # a session refused at launch costs one extra pass per executor, never an attempt
        refused_sessions: Dict[str, str] = {}
        reported_refusals: set[str] = set()

        def _handle_agent_unavailability_or_handoff(
            *,
            failed_agent: str,
            status_kind: str,
            reason_code: str,
            reason_detail: str,
            run_res_obj: Optional[Any],
            reset_hint: Optional[str],
            reset_at_epoch: Optional[float],
        ) -> Tuple[bool, Optional[str], Optional[Dict[str, Any]]]:
            """Persists availability + sanitized handoff package and selects backup agent (or pauses safely)."""
            nonlocal active_handoff_pkg, carried_partial_files, carried_baseline_hashes, carried_git_head

            candidates = self._get_candidate_external_agents_for_task(tid, "sol", task=claimed_task)
            pref_rank = (candidates.index(failed_agent) + 1) if failed_agent in candidates else 1
            avail_status = "USAGE_LIMITED" if status_kind == "USAGE_LIMITED" else "UNAVAILABLE"
            self.store.upsert_external_agent_availability(
                project_id=project_id,
                agent_kind=failed_agent,
                status=avail_status,
                preferred_rank=pref_rank,
                reason=reason_detail[:500],
                reset_hint=reset_hint,
                reset_at_epoch=reset_at_epoch,
                last_run_id=(run_res_obj.run_id if run_res_obj is not None else None),
                last_error=reason_detail[:500],
            )
            tried_unavailable_agents.add(failed_agent)

            # Determine preserved partial files & live workspace baseline hashes
            if run_res_obj is not None and run_res_obj.partial_files:
                eff_partials = dict(run_res_obj.partial_files)
                eff_base_hashes = dict(run_res_obj.baseline_file_hashes)
                eff_git_head = run_res_obj.git_head_before
            else:
                eff_partials = dict(carried_partial_files)
                eff_base_hashes = dict(carried_baseline_hashes)
                eff_git_head = carried_git_head
                if not eff_base_hashes:
                    live_h = _hash_workspace_tree(workspace_dir, exclude_paths=contract.exclude_paths)
                    eff_base_hashes = {
                        rel: live_h[rel]
                        for rel in sorted(set(claimed_task["scope_paths"]) | set(eff_partials.keys()))
                        if rel in live_h
                    }
                if eff_git_head is None:
                    eff_git_head = inspect_git_workspace_state(workspace_dir).get("head_commit")

            # Respect active global hold & operator run state BEFORE attempting any handoff!
            mid_hold_check = self.store.get_active_global_rejection_hold(project_id)
            cur_proj_state = self.store.get_project(project_id)

            backup_agent: Optional[str] = None
            backup_diag: List[Dict[str, Any]] = []
            if mid_hold_check is None and (cur_proj_state is None or cur_proj_state.get("operator_run_state") == "RUNNING"):
                backup_agent, backup_diag = self._select_available_authorized_external_agent(
                    project_id=project_id,
                    workspace_dir=workspace_dir,
                    task_id=tid,
                    assigned_role="sol",
                    exclude_agents=sorted(tried_unavailable_agents),
                    task=claimed_task,
                    contract=contract,
                    trigger=f"HANDOFF_AFTER_{reason_code}",
                )

            hoff_pkg = build_sanitized_handoff_package(
                store=self.store,
                workspace_dir=workspace_dir,
                contract=contract,
                task=claimed_task,
                source_agent_kind=failed_agent,
                target_agent_kind=backup_agent,
                reason=reason_code,
                reason_detail=reason_detail,
                source_run_id=(run_res_obj.run_id if run_res_obj is not None else None),
                source_session_id=(run_res_obj.session_id if run_res_obj is not None else None),
                source_checkpoint_id=(run_res_obj.checkpoint_id if run_res_obj is not None else None),
                git_head_baseline=eff_git_head,
                baseline_file_hashes=eff_base_hashes,
                partial_files=eff_partials,
                source_final_message=(run_res_obj.final_message if run_res_obj is not None else ""),
                recent_events=(run_res_obj.recent_events_summary if run_res_obj is not None else ()),
                verification_summary=latest_ver_summary,
                sol_review_feedback=latest_sol_review_feedback,
                human_decision_summary=human_summary,
            )
            active_handoff_pkg = hoff_pkg
            carried_partial_files = dict(hoff_pkg.partial_files)
            carried_baseline_hashes = dict(hoff_pkg.baseline_file_hashes)
            carried_git_head = hoff_pkg.git_head_baseline
            handoff_chain.append(hoff_pkg.handoff_id)

            self.store.record_checkpoint(
                project_id=project_id,
                phase="EXTERNAL_AGENT_HANDOFF_PREPARED",
                active_task_id=tid,
                state_snapshot={
                    "handoff_id": hoff_pkg.handoff_id,
                    "continuation_mode": hoff_pkg.continuation_mode,
                    "source_agent_kind": failed_agent,
                    "target_agent_kind": backup_agent,
                    "reason": reason_code,
                    "source_run_id": hoff_pkg.source_run_id,
                    "source_session_id": hoff_pkg.source_session_id,
                    "partial_file_paths": sorted(hoff_pkg.partial_files.keys()),
                    "package_sha256": hoff_pkg.package_sha256,
                },
            )

            if mid_hold_check is not None:
                self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD")
                return False, None, {
                    "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "hold_id": mid_hold_check["hold_id"],
                    "preserved_handoff_id": hoff_pkg.handoff_id,
                    "timeout_releases_hold": False,
                }
            if cur_proj_state is not None and cur_proj_state.get("operator_run_state") in ("PAUSED", "STOPPED"):
                self.store.update_task_state(project_id, tid, "HANDOFF_PENDING")
                return False, None, {
                    "action": f"OPERATOR_{cur_proj_state['operator_run_state']}",
                    "status": f"OPERATOR_{cur_proj_state['operator_run_state']}",
                    "preserved_handoff_id": hoff_pkg.handoff_id,
                }

            if backup_agent is not None:
                self.store.update_task_state(project_id, tid, "HANDOFF_PENDING")
                self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_HANDOFF_TRIGGERED",
                    severity="WARNING",
                    summary=(
                        f"Automatic cross-provider handoff '{hoff_pkg.handoff_id}' for task '{tid}': "
                        f"{failed_agent} -> {backup_agent} ({reason_code}); preserved "
                        f"{len(hoff_pkg.partial_files)} partial file(s) without native cross-provider session reuse."
                    ),
                    details={
                        "handoff_id": hoff_pkg.handoff_id,
                        "continuation_mode": hoff_pkg.continuation_mode,
                        "source_agent_kind": failed_agent,
                        "target_agent_kind": backup_agent,
                        "reason": reason_code,
                        "source_session_id": hoff_pkg.source_session_id,
                        "native_session_resumed_across_providers": False,
                        "partial_file_paths": sorted(hoff_pkg.partial_files.keys()),
                        "account_switched": False,
                        "circumvention_attempted": False,
                    },
                )
                return True, backup_agent, None

            # No authorized backup agent available -> pause task cleanly with durable handoff preserved & notify owner!
            self.store.update_task_state(project_id, tid, "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="EXTERNAL_AGENT_NO_AUTHORIZED_AGENT_AVAILABLE",
                severity="HIGH",
                summary=(
                    f"Task '{tid}' paused after {failed_agent} became unavailable ({reason_code}): "
                    "no other authorized external coding agent is currently available. "
                    f"Preserved handoff '{hoff_pkg.handoff_id}' with {len(hoff_pkg.partial_files)} partial file(s)."
                ),
                details={
                    "handoff_id": hoff_pkg.handoff_id,
                    "source_agent_kind": failed_agent,
                    "reason": reason_code,
                    "source_run_id": hoff_pkg.source_run_id,
                    "source_session_id": hoff_pkg.source_session_id,
                    "source_checkpoint_id": hoff_pkg.source_checkpoint_id,
                    "partial_file_paths": sorted(hoff_pkg.partial_files.keys()),
                    "diagnostics": backup_diag,
                    "account_switched": False,
                    "circumvention_attempted": False,
                    "automatic_renewal_attempted": False,
                },
            )
            return False, None, {
                "action": "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                "status": "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                "task_id": tid,
                "agent_kind": failed_agent,
                "handoff_id": hoff_pkg.handoff_id,
                "run_id": hoff_pkg.source_run_id,
                "session_id": hoff_pkg.source_session_id,
                "checkpoint_id": hoff_pkg.source_checkpoint_id,
                "reset_hint": reset_hint,
                "diagnostics": backup_diag,
                "alert_id": alert_id,
            }

        for _loop_iter in range(max_loop_iters):
            if code_attempt_idx >= max_code_attempts:
                break

            # Pre-launch global hold & operator run state guards
            pre_hold = self.store.get_active_global_rejection_hold(project_id)
            if pre_hold is not None:
                self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD")
                return {
                    "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "hold_id": pre_hold["hold_id"],
                    "preserved_handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                    "timeout_releases_hold": False,
                }

            # No further run, correction or handoff once the owner withdrew the approval.
            self._require_approval_in_force(project_id, task_id=tid)

            # Same-provider native session resumption ONLY (NEVER pass source provider's session ID across providers!)
            if active_handoff_pkg is not None and active_handoff_pkg.source_agent_kind != current_agent_kind:
                effective_resume_sid = None
            else:
                prior_sess = self.store.get_latest_external_agent_session(
                    project_id, tid, agent_kind=current_agent_kind
                )
                effective_resume_sid = (
                    prior_sess["session_id"]
                    if (prior_sess is not None and prior_sess.get("resumable") and prior_sess.get("agent_kind") == current_agent_kind)
                    else None
                )

            # ... and only by the account that started it. After an account change the work continues in a fresh session,
            # from Deciplain's own records (a waiting handoff, or one built from the last verified proposal).
            if effective_resume_sid is not None:
                not_resumed = refused_sessions.get(effective_resume_sid) or self._session_resume_refusal(
                    project_id, current_agent_kind, effective_resume_sid)
                if not_resumed is not None:
                    if active_handoff_pkg is None:
                        active_handoff_pkg = self._build_cross_account_handoff(
                            project_id=project_id, workspace_dir=workspace_dir, contract=contract, task=claimed_task,
                            agent_kind=current_agent_kind, session=prior_sess, reason_detail=not_resumed, human_summary=human_summary,
                        )
                        if active_handoff_pkg is not None:
                            carried_partial_files = dict(active_handoff_pkg.partial_files)
                            carried_baseline_hashes = dict(active_handoff_pkg.baseline_file_hashes)
                            carried_git_head = active_handoff_pkg.git_head_baseline
                            latest_ver_summary = latest_ver_summary or active_handoff_pkg.verification_summary
                            latest_sol_review_feedback = latest_sol_review_feedback or active_handoff_pkg.sol_review_feedback
                            handoff_chain.append(active_handoff_pkg.handoff_id)
                            ver_summary = active_handoff_pkg.verification_summary or {}
                            if feedback is None and ver_summary.get("passed") is False:
                                feedback = str(ver_summary.get("sanitized_feedback") or "") or None
                            if feedback is None:
                                feedback = active_handoff_pkg.sol_review_feedback
                    if effective_resume_sid not in reported_refusals:
                        reported_refusals.add(effective_resume_sid)
                        self.store.record_checkpoint(
                            project_id=project_id,
                            phase="EXTERNAL_AGENT_SESSION_NOT_RESUMED",
                            active_task_id=tid,
                            state_snapshot={
                                "agent_kind": current_agent_kind,
                                "session_id": effective_resume_sid,
                                "source_run_id": prior_sess.get("last_run_id"),
                                "reason": not_resumed,
                                "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                                "carried_file_paths": sorted(active_handoff_pkg.partial_files) if active_handoff_pkg else [],
                                **self._account_in_use(current_agent_kind),
                            },
                        )
                    effective_resume_sid = None

            spec = ExternalAgentTaskSpec(
                project_id=project_id,
                task_id=tid,
                task_revision=int(claimed_task["task_revision"]),
                scope_hash=str(claimed_task["scope_hash"]),
                title=str(claimed_task["title"]),
                description=str(claimed_task["description"]),
                scope_paths=tuple(claimed_task["scope_paths"]),
                forbidden_paths=tuple(contract.forbidden_paths),
                acceptance_criteria=tuple(contract.acceptance_criteria),
                project_brief=str(sol_task_ctx.get("project_brief") or ""),
                project_constraints=tuple(sol_task_ctx.get("project_constraints") or ()),
                human_decision_summary=human_summary,
                previous_feedback=feedback,
                resume_session_id=effective_resume_sid,
                handoff_package=active_handoff_pkg,
                interface_specifications=tuple(trusted_specs.get("interface_specifications") or ()),
                output_schemas=tuple(trusted_specs.get("output_schemas") or ()),
                read_only_contract_excerpts=dict(trusted_specs.get("read_only_contract_excerpts") or {}),
                scoped_test_commands=tuple(trusted_specs.get("scoped_test_commands") or ()),
                **self._routing_spec_fields(project_id, tid, current_agent_kind),
            )

            # Deterministic Luna handoff -> external coding agent (ZERO paid Luna calls)
            self._record_luna_bridge_event(
                project_id=project_id,
                task_id=tid,
                event_type="LUNA_BRIDGE_HANDOFF_TO_EXTERNAL_AGENT",
                payload={
                    "direction": "sol_plan_to_ide",
                    "external_agent_kind": current_agent_kind,
                    "task_revision": int(claimed_task["task_revision"]),
                    "phase_label": "An execution agent is working",
                },
            )

            # The running agent is stopped as soon as the approval it works under ends.
            run_guard = (
                {"stop_reason_fn": lambda: self._approval_end_reason(project_id, task_id=tid)}
                if self._depends_on_project_approval(project_id, tid)
                else {}
            )

            # Note: `LiveAuthorizationError` subclasses `PermissionError`, so it MUST be caught BEFORE `PermissionError`!
            try:
                run_res = self.external_agent_controller.run_task(
                    agent_kind=current_agent_kind,
                    spec=spec,
                    workspace_dir=workspace_dir,
                    contract=contract,
                    **run_guard,
                )
            except CrossAccountSessionResumeForbidden as exc:
                # Found by the sign-in check at launch (e.g. another account signed in to the same profile). No run was
                # started and none was counted: go round once more with a fresh session.
                if effective_resume_sid is None or effective_resume_sid in refused_sessions:
                    raise
                refused_sessions[effective_resume_sid] = str(exc).split(" is not resumed: ", 1)[-1].split(". Use a fresh", 1)[0]
                continue
            except (FileNotFoundError, LiveAuthorizationError) as exc:
                err_str = str(exc)
                is_agent_unavail = (
                    isinstance(exc, FileNotFoundError)
                    or err_str.startswith("EXTERNAL_AGENT_BINARY_MISSING")
                    or err_str.startswith("SUBSCRIPTION_AUTH_REQUIRED")
                )
                if self.enable_automatic_agent_handoff and is_agent_unavail:
                    can_cont, next_agent, early_ret = _handle_agent_unavailability_or_handoff(
                        failed_agent=current_agent_kind,
                        status_kind="UNAVAILABLE",
                        reason_code="OPERATIONAL_UNAVAILABLE",
                        reason_detail=err_str,
                        run_res_obj=None,
                        reset_hint=None,
                        reset_at_epoch=None,
                    )
                    if can_cont and next_agent is not None:
                        current_agent_kind = next_agent
                        continue
                    assert early_ret is not None
                    return early_ret
                if isinstance(exc, LiveAuthorizationError):
                    # Structured pause/escalation on grant exhaustion/expiration/denial (NEVER raw exception, NEVER auto-renew!)
                    self.store.update_task_state(project_id, tid, "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
                    t_now = self.store.get_task(project_id, tid)
                    alert_id = self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="EXTERNAL_AGENT_NO_AUTHORIZED_AGENT_AVAILABLE",
                        severity="HIGH",
                        summary=f"External agent authorization denied for task '{tid}': {err_str}",
                        details={
                            "agent_kind": current_agent_kind,
                            "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                            "error": err_str,
                            "automatic_renewal_attempted": False,
                            "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                            "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        },
                    )
                    return {
                        "action": "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                        "status": "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                        "reason": err_str,
                        "task_id": tid,
                        "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                        "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                        "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        "error": err_str,
                        "alert_id": alert_id,
                    }
                raise
            except PermissionError as exc:
                err_str = str(exc)
                if "HANDOFF_CONFLICT_DETECTED" in err_str or "STALE_HANDOFF_REJECTED" in err_str:
                    self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
                    alert_id = self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="HANDOFF_CONFLICT_BLOCKED" if "CONFLICT" in err_str else "STALE_HANDOFF_REJECTED",
                        severity="HIGH",
                        summary=err_str,
                        details={
                            "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                            "agent_kind": current_agent_kind,
                        },
                    )
                    return {
                        "action": "HANDOFF_CONFLICT_BLOCKED" if "CONFLICT" in err_str else "STALE_HANDOFF_REJECTED",
                        "status": "CONFLICT_BLOCKED" if "CONFLICT" in err_str else "STALE_REJECTED",
                        "task_id": tid,
                        "handoff_id": active_handoff_pkg.handoff_id if active_handoff_pkg else None,
                        "alert_id": alert_id,
                        "error": err_str,
                    }
                raise

            final_run_res = run_res
            self._record_routing_outcome(project_id, tid, outcome=f"RUN_{run_res.status.value}",
                                         detail=str(run_res.error_message or "")[:500], run_id=run_res.run_id)

            # Mid-run global hold check
            mid_hold = self.store.get_active_global_rejection_hold(project_id)
            if mid_hold is not None:
                self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD")
                return {
                    "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                    "hold_id": mid_hold["hold_id"],
                    "quiesced_after_external_run_id": run_res.run_id,
                    "timeout_releases_hold": False,
                }

            # Usage limit: automatic handoff when enabled, or clean Phase 3A pause when disabled!
            if run_res.status == ExternalAgentStatus.USAGE_LIMITED:
                if self.enable_automatic_agent_handoff:
                    can_cont, next_agent, early_ret = _handle_agent_unavailability_or_handoff(
                        failed_agent=current_agent_kind,
                        status_kind="USAGE_LIMITED",
                        reason_code="USAGE_LIMITED",
                        reason_detail=run_res.error_message or f"{current_agent_kind} usage limit reached",
                        run_res_obj=run_res,
                        reset_hint=run_res.usage_limit_reset_hint,
                        reset_at_epoch=run_res.usage_limit_reset_at_epoch,
                    )
                    if can_cont and next_agent is not None:
                        current_agent_kind = next_agent
                        continue
                    assert early_ret is not None
                    return early_ret
                self.store.update_task_state(project_id, tid, "USAGE_LIMITED_PAUSED")
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_USAGE_LIMITED",
                    severity="WARNING",
                    summary=run_res.error_message or f"External agent {current_agent_kind!r} hit usage limit on {tid}.",
                    details={
                        "run_id": run_res.run_id,
                        "agent_kind": current_agent_kind,
                        "session_id": run_res.session_id,
                        "checkpoint_id": run_res.checkpoint_id,
                        "usage_limit_reset_hint": run_res.usage_limit_reset_hint,
                        "account_switched": False,
                        "circumvention_attempted": False,
                    },
                )
                return {
                    "action": "TASK_USAGE_LIMITED_PAUSED",
                    "status": "USAGE_LIMITED_PAUSED",
                    "task_id": tid,
                    "agent_kind": current_agent_kind,
                    "run_id": run_res.run_id,
                    "session_id": run_res.session_id,
                    "checkpoint_id": run_res.checkpoint_id,
                    "reset_hint": run_res.usage_limit_reset_hint,
                    "alert_id": alert_id,
                }

            # Genuine operational unavailability, crash, or timeout -> automatic handoff when enabled!
            if run_res.status in (
                ExternalAgentStatus.UNAVAILABLE,
                ExternalAgentStatus.CRASHED,
                ExternalAgentStatus.TIMED_OUT,
            ) and self.enable_automatic_agent_handoff:
                reason_map = {
                    ExternalAgentStatus.UNAVAILABLE: "OPERATIONAL_UNAVAILABLE",
                    ExternalAgentStatus.CRASHED: "PROCESS_CRASHED",
                    ExternalAgentStatus.TIMED_OUT: "PROCESS_TIMED_OUT",
                }
                can_cont, next_agent, early_ret = _handle_agent_unavailability_or_handoff(
                    failed_agent=current_agent_kind,
                    status_kind="UNAVAILABLE",
                    reason_code=reason_map[run_res.status],
                    reason_detail=run_res.error_message or f"{current_agent_kind} exited with {run_res.status.value}",
                    run_res_obj=run_res,
                    reset_hint=None,
                    reset_at_epoch=None,
                )
                if can_cont and next_agent is not None:
                    current_agent_kind = next_agent
                    continue
                assert early_ret is not None
                return early_ret

            if run_res.status == ExternalAgentStatus.CANCELLED:
                self._require_approval_in_force(project_id, task_id=tid)  # withdrawn: stop, never queue it again
                self.store.update_task_state(project_id, tid, "PENDING")
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_CANCELLED",
                    severity="INFO",
                    summary=run_res.error_message or f"External agent {current_agent_kind!r} run cancelled on {tid}.",
                    details={"run_id": run_res.run_id, "session_id": run_res.session_id, "checkpoint_id": run_res.checkpoint_id},
                )
                return {
                    "action": "EXTERNAL_AGENT_CANCELLED",
                    "status": "CANCELLED",
                    "task_id": tid,
                    "agent_kind": current_agent_kind,
                    "run_id": run_res.run_id,
                    "session_id": run_res.session_id,
                    "alert_id": alert_id,
                }

            if run_res.status == ExternalAgentStatus.REJECTED_SCOPE_VIOLATION:
                self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_SCOPE_VIOLATION",
                    severity="HIGH",
                    summary=run_res.error_message or f"External agent {current_agent_kind!r} violated workspace/git scope on {tid}.",
                    details={
                        "run_id": run_res.run_id,
                        "unauthorized_paths": run_res.unauthorized_modified_paths,
                        "git_state_preserved": run_res.git_state_preserved,
                    },
                )
                return {
                    "action": "TASK_ESCALATED",
                    "status": "REJECTED_SCOPE_VIOLATION",
                    "task_id": tid,
                    "run_id": run_res.run_id,
                    "alert_id": alert_id,
                }

            if run_res.status != ExternalAgentStatus.COMPLETED or not run_res.proposed_files:
                feedback = run_res.error_message or (
                    f"External agent {current_agent_kind!r} produced no valid scoped file modifications "
                    f"(status={run_res.status.value})."
                )
                code_attempt_idx += 1
                if code_attempt_idx < max_code_attempts:
                    rem_r, rem_e = _remaining_authorized_runs_for_agent(current_agent_kind)
                    if rem_r > 0:
                        self.store.update_task_state(project_id, tid, "NEEDS_CORRECTION", increment_correction=True)
                        continue
                    self.store.update_task_state(
                        project_id, tid, "FAILED_ESCALATED", increment_scheduled_correction=True
                    )
                    t_now = self.store.get_task(project_id, tid)
                    alert_id = self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="EXTERNAL_AGENT_CORRECTION_BLOCKED_BY_GRANT_LIMIT",
                        severity="HIGH",
                        summary=(
                            f"Task '{tid}' failed ({feedback}) and requires correction, but remaining authorized runs=0 "
                            f"({rem_e or 'grant exhausted'}). Correction scheduled but NOT dispatched."
                        ),
                        details={
                            "run_id": run_res.run_id,
                            "reason": rem_e or "EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED",
                            "correction_scheduled": True,
                            "correction_dispatched": False,
                            "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                            "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        },
                    )
                    return {
                        "action": "TASK_ESCALATED",
                        "status": "EXTERNAL_AGENT_CORRECTION_BLOCKED_BY_GRANT_LIMIT",
                        "task_id": tid,
                        "run_id": run_res.run_id,
                        "correction_scheduled": True,
                        "correction_dispatched": False,
                        "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                        "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        "alert_id": alert_id,
                    }
                self.store.update_task_state(project_id, tid, "FAILED_ESCALATED")
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code=f"EXTERNAL_AGENT_{run_res.status.value}",
                    severity="HIGH",
                    summary=f"Task '{tid}' failed via external agent {current_agent_kind!r}: {feedback}",
                    details={"run_id": run_res.run_id, "status": run_res.status.value, "git_state_preserved": run_res.git_state_preserved},
                )
                return {
                    "action": "TASK_ESCALATED",
                    "status": run_res.status.value,
                    "task_id": tid,
                    "run_id": run_res.run_id,
                    "alert_id": alert_id,
                }

            # Handoff (if any) was consumed and completed by this run! Clear pending handoff for any follow-up correction on same provider
            completed_handoff_id = run_res.handoff_id
            active_handoff_pkg = None
            carried_partial_files = dict(run_res.proposed_files)

            # Record artifact with explicit EXTERNAL_AGENT_GENERATED provenance
            art_id = self.store.record_artifact(
                project_id=project_id,
                task_id=tid,
                role="sol",
                model_id=f"external:{current_agent_kind}",
                turn_type="oneshot" if code_attempt_idx == 0 else "correction",
                response_origin="EXTERNAL_AGENT_GENERATED",
                source_reference=(
                    f"external_agent:{current_agent_kind}:run={run_res.run_id}:"
                    f"session={run_res.session_id or 'none'}:mode={run_res.continuation_mode}"
                ),
                decision_summary=f"External {current_agent_kind} proposal for {tid} (attempt {code_attempt_idx})",
                payload_text=run_res.to_artifact_payload_json(),
            )
            self.store.update_task_state(project_id, tid, "AWAITING_VERIFICATION", latest_artifact_id=art_id)

            ver, art_sha = self._verify_task_artifact(
                task=claimed_task, workspace_dir=workspace_dir, contract=contract, artifact_id=art_id
            )
            ver_id = self.store.record_verification(
                project_id=project_id,
                task_id=tid,
                artifact_id=art_id,
                artifact_sha256=art_sha,
                turn_index=persisted_corr_used + code_attempt_idx,
                verifier_kind="isolated_bubblewrap_project_contract",
                passed=ver.passed,
                apply_status=ver.apply_status,
                test_passed_count=ver.test_passed_count,
                test_total_count=ver.test_total_count,
                regression_count=ver.regression_count,
                security_checks_passed=ver.security_checks_passed,
                blockers=ver.blockers,
                sanitized_feedback=ver.sanitized_feedback,
                details={
                    **ver.details,
                    "external_agent_kind": current_agent_kind,
                    "external_agent_run_id": run_res.run_id,
                    "continuation_mode": run_res.continuation_mode,
                    "handoff_id": completed_handoff_id,
                },
            )
            self._record_routing_outcome(
                project_id, tid, outcome="VERIFIED_PASSED" if ver.passed else "VERIFIED_FAILED",
                detail=f"verification {ver_id}: tests {ver.test_passed_count}/{ver.test_total_count}"
                + ("" if ver.passed else f"; blockers: {'; '.join(ver.blockers)[:300]}"),
                run_id=run_res.run_id,
            )
            latest_ver_summary = {
                "verification_id": ver_id,
                "passed": ver.passed,
                "tests": f"{ver.test_passed_count}/{ver.test_total_count}",
                "regressions": ver.regression_count,
                "blockers": list(ver.blockers),
                "sanitized_feedback": ver.sanitized_feedback,
            }
            if code_attempt_idx > 0 and prev_ver_id is not None:
                self.store.record_correction(
                    project_id=project_id,
                    task_id=tid,
                    turn_index=persisted_corr_used + code_attempt_idx,
                    trigger_verification_id=prev_ver_id,
                    sanitized_feedback=feedback or "",
                    result_artifact_id=art_id,
                    result_verification_id=ver_id,
                    resolved=ver.passed,
                )

            final_ver = ver
            final_ver_id = ver_id
            final_art_id = art_id
            final_art_sha = art_sha
            prev_ver_id = ver_id
            agent_kind = current_agent_kind

            def _prepare_or_block_bounded_correction(*, corr_reason: str) -> Optional[Dict[str, Any]]:
                """Enforces remaining per-grant & cumulative run budget BEFORE scheduling a correction turn.

                Distinguishes scheduled corrections (`scheduled_correction_count`) from actually
                dispatched corrections (`correction_count`). Returns a structured pause dict if
                no authorized run budget remains, or `None` when a correction dispatch is authorized.
                """
                rem_runs, rem_err = _remaining_authorized_runs_for_agent(current_agent_kind)
                if rem_runs > 0:
                    self.store.update_task_state(
                        project_id,
                        tid,
                        "NEEDS_CORRECTION",
                        increment_correction=True,
                        increment_scheduled_correction=True,
                    )
                    return None
                # Budget exhausted / expired -> record scheduled correction ONLY (dispatched correction_count unchanged!)
                if not self.enable_automatic_agent_handoff:
                    self.store.update_task_state(
                        project_id, tid, "FAILED_ESCALATED", latest_artifact_id=final_art_id, increment_scheduled_correction=True
                    )
                    t_now = self.store.get_task(project_id, tid)
                    alert_id = self.store.record_operator_alert(
                        project_id=project_id,
                        task_id=tid,
                        alert_code="EXTERNAL_AGENT_CORRECTION_BLOCKED_BY_GRANT_LIMIT",
                        severity="HIGH",
                        summary=(
                            f"Task '{tid}' requires correction ({corr_reason}) but remaining authorized external runs=0 "
                            f"({rem_err or 'grant exhausted'}). Correction scheduled but NOT dispatched."
                        ),
                        details={
                            "agent_kind": current_agent_kind,
                            "reason": rem_err or "EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED",
                            "correction_scheduled": True,
                            "correction_dispatched": False,
                            "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                            "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                            "automatic_renewal_attempted": False,
                        },
                    )
                    return {
                        "action": "TASK_ESCALATED",
                        "status": "EXTERNAL_AGENT_VERIFICATION_FAILED_GRANT_EXHAUSTED",
                        "reason": rem_err or "EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED",
                        "task_id": tid,
                        "correction_scheduled": True,
                        "correction_dispatched": False,
                        "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                        "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        "verification_id": final_ver_id,
                        "alert_id": alert_id,
                    }
                # Automatic handoff mode -> preserve partial work & feedback in durable PENDING handoff and pause cleanly!
                live_h = _hash_workspace_tree(workspace_dir, exclude_paths=contract.exclude_paths)
                scoped_base = {
                    rel: live_h[rel]
                    for rel in sorted(set(claimed_task["scope_paths"]) | set(carried_partial_files.keys()))
                    if rel in live_h
                }
                hoff_paused = build_sanitized_handoff_package(
                    store=self.store,
                    workspace_dir=workspace_dir,
                    contract=contract,
                    task=claimed_task,
                    source_agent_kind=current_agent_kind,
                    target_agent_kind=None,
                    reason="CORRECTION_PAUSED_GRANT_LIMIT",
                    reason_detail=f"{rem_err or 'EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED'} ({corr_reason})",
                    source_run_id=(final_run_res.run_id if final_run_res else None),
                    source_session_id=(final_run_res.session_id if final_run_res else None),
                    source_checkpoint_id=(final_run_res.checkpoint_id if final_run_res else None),
                    git_head_baseline=inspect_git_workspace_state(workspace_dir).get("head_commit"),
                    baseline_file_hashes=scoped_base,
                    partial_files=dict(carried_partial_files),
                    source_final_message=(final_run_res.final_message if final_run_res else ""),
                    recent_events=(final_run_res.recent_events_summary if final_run_res else ()),
                    verification_summary=latest_ver_summary,
                    sol_review_feedback=latest_sol_review_feedback,
                    human_decision_summary=human_summary,
                )
                self.store.update_task_state(
                    project_id,
                    tid,
                    "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                    latest_artifact_id=final_art_id,
                    increment_scheduled_correction=True,
                )
                t_now = self.store.get_task(project_id, tid)
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="EXTERNAL_AGENT_CORRECTION_BLOCKED_BY_GRANT_LIMIT",
                    severity="HIGH",
                    summary=(
                        f"Task '{tid}' paused before bounded correction: remaining authorized runs=0 "
                        f"({rem_err or 'grant exhausted'}). Preserved handoff '{hoff_paused.handoff_id}'; "
                        "correction scheduled but NOT dispatched."
                    ),
                    details={
                        "agent_kind": current_agent_kind,
                        "handoff_id": hoff_paused.handoff_id,
                        "reason": rem_err or "EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED",
                        "correction_scheduled": True,
                        "correction_dispatched": False,
                        "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                        "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                        "automatic_renewal_attempted": False,
                    },
                )
                return {
                    "action": "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                    "status": "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
                    "reason": rem_err or "EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED",
                    "task_id": tid,
                    "handoff_id": hoff_paused.handoff_id,
                    "correction_scheduled": True,
                    "correction_dispatched": False,
                    "scheduled_correction_count": int(t_now.get("scheduled_correction_count", 0)) if t_now else 0,
                    "dispatched_correction_count": int(t_now.get("correction_count", 0)) if t_now else 0,
                    "verification_id": final_ver_id,
                    "alert_id": alert_id,
                }

            # Return BOTH passing and failing IDE/verification results to Sol (via Luna deterministic bridge)
            # so Sol evaluates results and decides whether they pass, require correction, or need owner attention.
            # Mechanically: Sol can NEVER override a failing deterministic verification!
            final_review_evidence = None
            attempt_review_evidence: Dict[str, Any] = {}
            sol_ok, sol_review_note, sol_alert = self._run_sol_review_of_external_agent_result(
                project_id=project_id,
                task=claimed_task,
                sol_task_ctx=sol_task_ctx,
                agent_kind=current_agent_kind,
                run_res=run_res,
                ver_res=ver,
                reviewed_artifact_id=art_id,
                reviewed_artifact_sha256=art_sha,
                review_evidence_out=attempt_review_evidence,
            )
            if sol_alert is not None:
                self.store.update_task_state(project_id, tid, "ROLE_UNAVAILABLE_BLOCKED", latest_artifact_id=art_id)
                # Continue unrelated independent authorized non-Sol tasks when available!
                next_other, _aw, _br, _lb = self._select_next_schedulable_task(
                    project_id=project_id, contract=contract
                )
                if next_other is not None:
                    self.store.update_project_status(project_id, "RUNNING_DEGRADED_ROLE_BLOCKED")
                    return {
                        "action": "TASK_BLOCKED_ROLE_UNAVAILABLE",
                        "status": "RUNNING_DEGRADED_ROLE_BLOCKED",
                        "task_id": tid,
                        "blocked_role": "sol",
                        "alert_id": sol_alert,
                        "continuing_unrelated_tasks": True,
                    }
                report = self.build_completion_report(project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK")
                self.store.update_project_status(project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report)
                return {
                    "action": "SAFE_STOP",
                    "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                    "alert_id": sol_alert,
                    "report": report,
                }
            if ver.passed and sol_ok:
                if self.sol_review_external_agent_output:
                    final_review_evidence = dict(attempt_review_evidence)
                break

            latest_sol_review_feedback = sol_review_note
            if attempt_review_evidence.get("next_action") == "escalate_owner":
                owner_q = attempt_review_evidence.get("owner_question")
                if owner_q:
                    clar_res = self.request_task_clarification(
                        project_id=project_id,
                        task_id=tid,
                        question_text=str(owner_q),
                        gate_type="clarification_needed",
                        consequences_text=f"{ARCHITECT} requested owner guidance after reviewing {current_agent_kind} output: {sol_review_note}",
                    )
                    return {
                        "action": "WAITING_FOR_HUMAN",
                        "status": "WAITING_FOR_HUMAN",
                        "task_id": tid,
                        "decision": clar_res["decision"],
                        "sol_review_note": sol_review_note,
                    }
                self.store.update_task_state(project_id, tid, "FAILED_ESCALATED", latest_artifact_id=art_id)
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="SOL_REVIEW_ESCALATED_TO_OWNER",
                    severity="HIGH",
                    summary=f"{ARCHITECT} requested owner attention after reviewing {current_agent_kind} output for '{tid}': {sol_review_note}",
                    details={"task_id": tid, "agent_kind": current_agent_kind, "review_evidence": attempt_review_evidence},
                )
                return {
                    "action": "TASK_ESCALATED",
                    "status": "FAILED_ESCALATED",
                    "task_id": tid,
                    "artifact_id": art_id,
                    "verification_id": ver_id,
                    "alert_id": alert_id,
                    "sol_review_note": sol_review_note,
                }

            if not ver.passed:
                baseline_note = (
                    "\n\nWorkspace Staging Note: Your next attempt runs in a fresh clean-baseline staging copy of /workspace "
                    "(prior unverified edits were not promoted); read the current target file(s) before applying the complete corrected implementation."
                )
                feedback = (
                    f"{ver.sanitized_feedback}\n\nSol engineering diagnosis: {sol_review_note}{baseline_note}"
                    if self.sol_review_external_agent_output
                    else f"{ver.sanitized_feedback}{baseline_note}"
                )
                code_attempt_idx += 1
                if code_attempt_idx < max_code_attempts:
                    blocked_ret = _prepare_or_block_bounded_correction(corr_reason="deterministic_verification_failed")
                    if blocked_ret is not None:
                        return blocked_ret
                continue

            feedback = sol_review_note
            final_ver = ProjectVerificationResult(
                passed=False,
                apply_status="REJECTED_SOL_REVIEW",
                extracted_files={},
                test_passed_count=ver.test_passed_count,
                test_total_count=ver.test_total_count,
                regression_count=ver.regression_count,
                security_checks_passed=ver.security_checks_passed,
                blockers=(sol_review_note,),
                sanitized_feedback=sol_review_note,
                details=ver.details,
            )
            code_attempt_idx += 1
            if code_attempt_idx < max_code_attempts:
                blocked_ret = _prepare_or_block_bounded_correction(corr_reason="sol_review_rejected")
                if blocked_ret is not None:
                    return blocked_ret

        if final_ver is None or not final_ver.passed or final_art_id is None or final_ver_id is None:
            fail_status = "NEEDS_CORRECTION" if max_correction_turns_override == 0 else "FAILED_ESCALATED"
            self.store.update_task_state(project_id, tid, fail_status, latest_artifact_id=final_art_id)
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="EXTERNAL_AGENT_VERIFICATION_FAILED",
                severity="HIGH",
                summary=f"External agent {agent_kind!r} task '{tid}' failed verification/review: {feedback}",
                details={
                    "feedback": feedback,
                    "agent_kind": agent_kind,
                    "task_status": fail_status,
                    "max_correction_turns_override": max_correction_turns_override,
                },
            )
            return {
                "action": "TASK_NEEDS_CORRECTION" if fail_status == "NEEDS_CORRECTION" else "TASK_ESCALATED",
                "status": fail_status,
                "task_id": tid,
                "artifact_id": final_art_id,
                "verification_id": final_ver_id,
                "alert_id": alert_id,
            }

        # Reuse exact pre-promotion race guards, human-gate binding check, transactional promotion & Luna state_update!
        if self.after_verification_before_promotion_hook is not None:
            self.after_verification_before_promotion_hook({
                "project_id": project_id,
                "task_id": tid,
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
                "verification_id": final_ver_id,
            })

        pre_prom_hold = self.store.get_active_global_rejection_hold(project_id)
        if pre_prom_hold is not None:
            self.store.update_task_state(project_id, tid, "QUIESCED_ON_GLOBAL_HOLD", latest_artifact_id=final_art_id)
            return {
                "action": "GLOBAL_HUMAN_REJECTION_HOLD",
                "status": "GLOBAL_HUMAN_REJECTION_HOLD",
                "hold_id": pre_prom_hold["hold_id"],
                "aborted_before_promotion_task_id": tid,
                "preserved_artifact_id": final_art_id,
                "timeout_releases_hold": False,
            }

        # An owner who revoked the project approval while the model was working must not get its files promoted.
        revoked = self._block_if_approval_ended(project_id=project_id, task_id=tid, workspace_dir=workspace_dir, artifact_id=final_art_id)
        if revoked is not None:
            return revoked

        latest_task_state = self.store.get_task(project_id, tid)
        if (
            int(latest_task_state["task_revision"]) != int(claimed_task["task_revision"])
            or latest_task_state["scope_hash"] != claimed_task["scope_hash"]
        ):
            self.store.update_task_state(project_id, tid, "PENDING", latest_artifact_id=final_art_id)
            alert_id = self.store.record_operator_alert(
                project_id=project_id,
                task_id=tid,
                alert_code="TASK_CHANGED_BEFORE_PROMOTION",
                severity="HIGH",
                summary=f"Blocked promotion of external-agent task '{tid}': task revision/scope drifted before promotion.",
                details={"artifact_id": final_art_id},
            )
            return {"action": "TASK_CHANGED_BEFORE_PROMOTION", "status": "TASK_CHANGED_BEFORE_PROMOTION", "task_id": tid, "alert_id": alert_id}

        gate_satisfied = True
        if requires_gate:
            cur_dec = self.store.get_human_decision_for_task(project_id, tid)
            if cur_dec is None or cur_dec["status"] != "APPROVED":
                gate_satisfied = False
                stale_reason = "NO_APPROVED_DECISION"
            else:
                ok_bind, stale_reason = self.store.validate_human_decision_binding(
                    cur_dec, latest_task_state, current_artifact_sha256=final_art_sha
                )
                gate_satisfied = ok_bind
                if not ok_bind:
                    self.store.mark_human_decision_stale(cur_dec["decision_id"], stale_reason)
            if not gate_satisfied:
                self.store.update_task_state(project_id, tid, "AWAITING_HUMAN_APPROVAL", latest_artifact_id=final_art_id)
                alert_id = self.store.record_operator_alert(
                    project_id=project_id,
                    task_id=tid,
                    alert_code="STALE_APPROVAL_REJECTED",
                    severity="HIGH",
                    summary=f"Blocked promotion of external-agent task '{tid}': approval binding invalid ({stale_reason}).",
                    details={"reason": stale_reason, "artifact_id": final_art_id},
                )
                return {"action": "STALE_APPROVAL_REJECTED", "status": "AWAITING_HUMAN_APPROVAL", "task_id": tid, "alert_id": alert_id}

        self.store.verify_artifact_has_passing_verification(final_ver_id, final_art_id)

        if self.sol_post_execution_evaluation:
            self._announce_evaluation(
                project_id, claimed_task, execution_backend=f"external:{agent_kind}", ver_res=final_ver,
                artifact_id=final_art_id, artifact_sha256=final_art_sha, sol_review_summary=sol_review_note,
            )

        bound_review_art_id = (
            final_review_evidence.get("review_artifact_id") if final_review_evidence else None
        )
        bound_review_art_sha = (
            final_review_evidence.get("review_artifact_sha256") if final_review_evidence else None
        )
        promoted, journal_id, freeze_failure_ret = self._promote_and_complete(
            project_id=project_id,
            tid=tid,
            claimed_task=claimed_task,
            workspace_dir=workspace_dir,
            contract=contract,
            final_ver=final_ver,
            final_art_id=final_art_id,
            final_art_sha=final_art_sha,
            final_ver_id=final_ver_id,
            review_artifact_id=bound_review_art_id,
            review_artifact_sha256=bound_review_art_sha,
            require_sol_review=self.sol_review_external_agent_output,
            expected_agent_kind=agent_kind,
            complete_task=lambda: self.store.update_task_state(
                project_id,
                tid,
                "COMPLETED",
                latest_artifact_id=final_art_id,
                verified_pass=final_ver.passed,
                human_gate_satisfied=gate_satisfied,
            ),
        )
        if freeze_failure_ret is not None:
            return freeze_failure_ret

        self.store.record_checkpoint(
            project_id=project_id,
            phase="TASK_COMPLETED_VIA_EXTERNAL_AGENT",
            active_task_id=tid,
            state_snapshot={
                "agent_kind": agent_kind,
                "run_id": final_run_res.run_id if final_run_res else None,
                "session_id": final_run_res.session_id if final_run_res else None,
                "continuation_mode": final_run_res.continuation_mode if final_run_res else "FRESH",
                "handoff_id": final_run_res.handoff_id if final_run_res else None,
                "handoff_chain": list(handoff_chain),
                "journal_id": journal_id,
                "promoted_files": promoted,
                "tests": f"{final_ver.test_passed_count}/{final_ver.test_total_count}",
                "artifact_id": final_art_id,
                "artifact_sha256": final_art_sha,
                "review_artifact_id": bound_review_art_id,
                "review_artifact_sha256": bound_review_art_sha,
            },
        )

        # Post-execution evaluation & next-step decision owned by Sol (read-only `post_execution_eval`).
        # Luna deterministically relays status without redundant paid Luna inference.
        post_eval_info: Optional[Dict[str, Any]] = None
        if self.sol_post_execution_evaluation:
            post_eval_info, eval_stop_alert = self._run_sol_post_execution_evaluation(
                project_id=project_id,
                contract=contract,
                workspace_dir=workspace_dir,
                completed_task_id=tid,
                execution_backend=f"external:{agent_kind}",
                promoted_files=promoted,
                ver_res=final_ver,
                artifact_sha256=final_art_sha,
                sol_review_summary=sol_review_note,
            )
            if eval_stop_alert is not None:
                next_other, _aw, _br, _lb = self._select_next_schedulable_task(
                    project_id=project_id, contract=contract
                )
                if next_other is not None:
                    self.store.update_project_status(project_id, "RUNNING_DEGRADED_ROLE_BLOCKED")
                else:
                    report = self.build_completion_report(
                        project_id, final_status="SAFE_STOP_NO_QUALIFIED_FALLBACK"
                    )
                    self.store.update_project_status(
                        project_id, "SAFE_STOP_NO_QUALIFIED_FALLBACK", final_report=report
                    )
                    return {
                        "action": "SAFE_STOP",
                        "status": "SAFE_STOP_NO_QUALIFIED_FALLBACK",
                        "task_id": tid,
                        "promoted_files": promoted,
                        "alert_id": eval_stop_alert,
                        "report": report,
                    }
        else:
            self._record_luna_bridge_event(
                project_id=project_id,
                task_id=tid,
                event_type="LUNA_BRIDGE_RELAYED_STATUS_TO_OWNER",
                payload={
                    "completed_task_id": tid,
                    "source_role": "sol",
                    "execution_backend": f"external:{agent_kind}",
                    "promoted_files": promoted,
                },
            )

        return {
            "action": "TASK_COMPLETED",
            "task_id": tid,
            "role": "sol",
            "execution_backend": f"external:{agent_kind}",
            "model_id": f"external:{agent_kind}",
            "run_id": final_run_res.run_id if final_run_res else None,
            "session_id": final_run_res.session_id if final_run_res else None,
            "continuation_mode": final_run_res.continuation_mode if final_run_res else "FRESH",
            "handoff_id": final_run_res.handoff_id if final_run_res else None,
            "handoff_chain": list(handoff_chain),
            "promoted_files": promoted,
            "artifact_sha256": final_art_sha,
            "review_artifact_id": bound_review_art_id,
            "review_artifact_sha256": bound_review_art_sha,
            "tests": f"{final_ver.test_passed_count}/{final_ver.test_total_count}",
            "post_execution_eval": post_eval_info,
            "luna_bridge_paid_calls": 0,
        }

    def run_until_blocked_or_done(
        self,
        *,
        project_id: str,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        max_steps: int = 25,
    ) -> Dict[str, Any]:
        steps_log: List[Dict[str, Any]] = []
        for _ in range(max_steps):
            res = self.execute_single_step(
                project_id=project_id, workspace_dir=workspace_dir, contract=contract
            )
            steps_log.append(res)
            if res["action"] in (
                "COMPLETED",
                "AWAITING_HUMAN_APPROVAL",
                "GLOBAL_HUMAN_REJECTION_HOLD",
                "OPERATOR_PAUSED",
                "OPERATOR_STOPPED",
                "TASK_CHANGED_BEFORE_PROMOTION",
                "SAFE_STOP",
                "HALTED",
                "STALE_APPROVAL_REJECTED",
                "USAGE_LIMITED_PAUSED",
                "EXTERNAL_AGENT_CANCELLED",
                "HANDOFF_CONFLICT_BLOCKED",
                "EXECUTION_PERMISSION_REVOKED",
                "WAITING_FOR_REMAINING_WORK",
            ):
                return {"final_step": res, "steps": steps_log}
        raise RuntimeError(f"Workflow exceeded max_steps={max_steps}")

    def build_completion_report(self, project_id: str, *, final_status: str) -> Dict[str, Any]:
        snap = self.store.export_project_snapshot(project_id)
        origins: Dict[str, int] = {}
        for a in snap["model_artifacts"]:
            o = a["response_origin"]
            origins[o] = origins.get(o, 0) + 1
        return {
            "project_id": project_id,
            "final_status": final_status,
            "unfinished": self.store.project_completion_blockers(project_id),
            "frozen_models": {
                "luna_primary": self.config.luna.primary.model_id,
                "luna_fallback": self.config.luna.fallback.model_id if self.config.luna.fallback else None,
                "sol_primary": self.config.sol.primary.model_id,
                "sol_conditional_fallback": (
                    self.config.sol.conditional_fallback_candidate.model_id
                    if self.config.sol.conditional_fallback_candidate
                    else None
                ),
                "sol_fallback_enabled": False,
                "production_deployment_allowed": self.config.production_deployment_allowed,
            },
            "live_api_dispatches": self.live_api_dispatches,
            "artifact_provenance_counts": origins,
            "tasks_summary": [
                {
                    "task_id": t["task_id"],
                    "title": t["title"],
                    "assigned_role": t["assigned_role"],
                    "status": t["status"],
                    "task_revision": t["task_revision"],
                    "execution_count": t["execution_count"],
                    "correction_count": t["correction_count"],
                    "requires_human_approval": t["requires_human_approval"],
                }
                for t in snap["tasks"]
            ],
            "verification_count": len(snap["verification_results"]),
            "correction_count": len(snap["correction_history"]),
            "human_decisions": snap["human_decisions"],
            "global_rejection_holds": snap["global_rejection_holds"],
            "model_route_states": snap["model_route_states"],
            "model_incidents": snap["model_incidents"],
            "unresolved_external_outcomes": [
                o for o in snap["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"
            ],
            "operator_alerts": snap["operator_alerts"],
            "checkpoint_count": len(snap["recovery_checkpoints"]),
        }
