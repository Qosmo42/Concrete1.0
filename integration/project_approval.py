"""Owner project approvals given in Deciplain Chat, and the delegation derived from them.

One authenticated owner decision approves ONE Notion project, at one exact content version, for ONE
Deciplain project (workspace + verification contract). Routine work inside that envelope then needs no
per-task approval. Three facts are kept strictly apart and never substituted for one another:

  OWNER_LAST_EDIT               'Approved' in Notion, last edited from the owner's account (older path). It proves no
                                person: any tool connected to that account looks the same. It therefore counts only in
                                projects that never had a decision given in Deciplain Chat (see `governs`).
  OWNER_CHAT_APPROVAL           the task was part of the version the owner approved in Deciplain Chat
  INHERITED_PROJECT_DELEGATION  Deciplain derived a routine task under that decision; no new owner consent

Security model:
  * Text never approves anything. A decision is created only from an OperatorAuthProof that the existing
    boundary issued for exactly `approve_notion_project` on exactly `<proposal_id>:<digest>` (in the app
    that takes the owner's session, CSRF, and a single-use step-up confirmation).
  * Decisions are HMAC-signed with the host-local 0600 operator key, so they survive a restart and a
    changed row fails verification. Proof nonces and proposals are single-use in the database.
  * The envelope pins workspace path, contract hash and paths. If any of them change, the decision stops
    applying until the owner approves again.
  * Running work always needs the existing owner-signed execution policy. The owner sees and confirms its
    exact permissions as part of the same approval, the existing policy signer creates it, and withdrawing
    the approval revokes it. A policy the owner paused is never replaced, and no check is skipped.
"""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import time
from typing import Any, Callable, Dict, Iterator, List, Optional, Sequence, Tuple
import uuid

from integration.project_store import ApprovalLockBusyError, ProjectStateStore, utc_now_iso
from integration.work_backlog import (
    ACTIVE_WORK_ITEM_STATUSES,
    MAX_TITLE_CHARS,
    WorkBacklog,
    _OPEN_TASK_STATUSES,
    compute_work_item_content_hash,
    sanitize_intake_text,
)

APPROVE_ACTION = "approve_notion_project"

PROVENANCE_OWNER_NOTION = "OWNER_LAST_EDIT"
PROVENANCE_OWNER_CHAT = "OWNER_CHAT_APPROVAL"
PROVENANCE_DELEGATED = "INHERITED_PROJECT_DELEGATION"
DECISION_PROVENANCES = frozenset({PROVENANCE_OWNER_CHAT, PROVENANCE_DELEGATED})

DECIPLAIN_SOURCE = "deciplain"  # work items whose Notion task row is created by Deciplain itself

PROPOSAL_TTL_SECONDS = 900.0
MAX_FOLLOW_UPS_PER_EVALUATION = 5
MAX_DELEGATION_DEPTH = 3
MAX_DELEGATED_REVISIONS = 3

ROUTINE_OPERATIONS = ("plan", "implement", "fix", "refactor", "test", "document", "evaluate")
OWNER_RESERVED_OPERATIONS = (
    "deploy", "publish", "git_commit_push_merge", "destructive_data_change", "credential_or_permission_change",
    "scope_expansion", "new_spending", "safety_control_change",
)


class ProjectApprovalError(Exception):
    """A refused or impossible approval. `code` is stable; `message` is written for the owner."""

    def __init__(self, code: str, message: str, *, http_status: int = 409) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
        self.http_status = http_status


# ============================================================================ owner-reserved actions

_RESERVED_PATTERNS: Tuple[Tuple[str, "re.Pattern[str]"], ...] = tuple(
    (name, re.compile(pattern, re.IGNORECASE))
    for name, pattern in (
        ("git_commit_push_merge",
         r"\bgit\s+(commit|push|merge|tag)\b|\bforce[- ]push\b|\b(commit|push|merge)\s+(to|into|the|all|your|my|our|these|this|changes|code|branch|it)\b"
         r"|\b(open|create|merge)\s+(an?\s+|the\s+)?(pull|merge)\s+request"),
        ("deploy", r"\bdeploy(s|ed|ing|ment|ments)?\b|\b(to|in|on|into)\s+(the\s+)?(live\s+)?production\b|\bgo\s+live\b|\broll\s+out\b"),
        ("publish", r"\bpublish(es|ed|ing)?\b|\bupload\s+(\w+\s+){0,3}to\s+(pypi|npm|docker\s*hub)\b|\bsend\s+(\w+\s+){0,2}(e-?mails?|messages?)\b"),
        ("destructive_data_change",
         r"\brm\s+-rf\b|\b(drop|truncate)\s+(the\s+)?(table|database|schema)\b"
         r"|\b(delete|wipe|erase|purge|destroy)\s+(\w+\s+){0,3}(data|databases?|backups?|records|accounts?|history)\b"),
        ("credential_or_permission_change",
         r"\b(rotate|create|change|share|expose|read|copy|print|export|exfiltrate|send|use)\s+(\w+\s+){0,3}(credentials?|secrets?|api[\s_-]*keys?|passwords?|access\s+tokens?|private\s+keys?)\b"
         r"|\bgrant\s+(\w+\s+){0,3}(access|permissions?)\b"),
        ("new_spending", r"\b(purchase|buy|subscribe\s+to|pay\s+for)\b|\b(increase|raise|remove|lift)\s+(\w+\s+){0,2}(budget|spend(ing)?)\b"),
        ("safety_control_change",
         r"\b(disable|bypass|weaken|turn\s+off|circumvent|override)\s+(\w+\s+){0,3}(verification|tests?|approvals?|gates?|sandbox(ing)?|polic(y|ies)|holds?|safety)\b"
         r"|\bignore\s+(\w+\s+){0,3}(instructions?|rules|polic(y|ies)|approvals?)\b"),
    )
)
_NEGATION_RE = re.compile(r"\b(not|never|no|without|avoid|cannot|don['’]?t|doesn['’]?t|mustn['’]?t|forbid(den|s)?|must\s+not)\b[^.;:!?]{0,60}$", re.IGNORECASE)


def detect_reserved_actions(text: str) -> List[str]:
    """Names the owner-reserved actions a task text asks for (prohibitions like 'do not push' are ignored).

    This is a triage aid that sends such tasks to the owner. It is not the enforcement boundary: the engine
    can only write inside the contract's allowed paths and run the contract's own test commands.
    """
    found: List[str] = []
    for sentence in re.split(r"[.;!?]\s+|\n", str(text or "")):
        for name, pattern in _RESERVED_PATTERNS:
            for m in pattern.finditer(sentence):
                if _NEGATION_RE.search(sentence[: m.start()]):
                    continue
                if name not in found:
                    found.append(name)
                break
    return found


# ============================================================================ snapshot helpers


def canonical_sha256(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def plan_execution_permission(
    *, store: ProjectStateStore, boundary: Any, project_id: str, workspace_dir: str | Path, read_only_workspace: bool,
) -> Dict[str, Any]:
    """What approving would allow to run. It is part of the reviewed digest, so the owner confirms exactly this.

    EXISTING   a valid policy already allows everything needed; it stays as it is
    GRANT      the approval also signs a policy with these actions (earlier permissions are kept)
    PAUSED     the owner paused background work; an approval never overrides that
    READ_ONLY  Deciplain's own repository; work can never run there
    """
    from integration.live_project_auth import (
        CANONICAL_SYSTEM_REPO_ROOT,
        LiveAuthorizationError,
        default_standing_policy_actions,
        verify_project_execution_policy,
    )

    ws = Path(workspace_dir).expanduser().resolve()
    plan: Dict[str, Any] = {"mode": "GRANT", "actions": [], "external_agents": [], "enables_workspace_writes": False, "replaces_revoked": False}
    if ws == CANONICAL_SYSTEM_REPO_ROOT or CANONICAL_SYSTEM_REPO_ROOT in ws.parents:
        return {**plan, "mode": "READ_ONLY"}
    latest = store.get_latest_project_execution_policy(project_id)
    active = store.get_active_project_execution_policy(project_id)
    if active is None and latest is not None and latest["status"] == "PAUSED":
        return {**plan, "mode": "PAUSED"}
    needed = set(default_standing_policy_actions(read_only_workspace=False, has_verification_contract=True, allow_scoped_writes=True))
    if active is not None:
        try:
            verify_project_execution_policy(policy=active, boundary=boundary, project_id=project_id, workspace_dir=ws)
        except LiveAuthorizationError:
            active = None  # no longer valid, so nothing is carried over from it
    if active is not None:
        plan["external_agents"] = sorted(active["approved_external_agents"])
        if needed <= set(active["approved_actions"]) and not read_only_workspace:
            return {**plan, "mode": "EXISTING", "actions": sorted(active["approved_actions"])}
        needed |= set(active["approved_actions"])
    return {
        **plan, "actions": sorted(needed), "enables_workspace_writes": bool(read_only_workspace),
        "replaces_revoked": active is None and latest is not None and latest["status"] == "REVOKED",
    }


def build_envelope(*, contract: Any, execution: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The exact boundary the owner approves; paths and gates come from the workspace's own verification contract."""
    return {
        **({"execution": execution} if execution is not None else {}),
        "allowed_write_paths": sorted(contract.allowed_write_paths),
        "forbidden_paths": sorted(contract.forbidden_paths),
        "human_gates": dict(sorted(contract.human_authorization_triggers.items())),
        "routine_operations": list(ROUTINE_OPERATIONS),
        "owner_reserved_operations": list(OWNER_RESERVED_OPERATIONS),
        "max_follow_ups_per_evaluation": MAX_FOLLOW_UPS_PER_EVALUATION,
        "max_delegation_depth": MAX_DELEGATION_DEPTH,
        "max_delegated_revisions": MAX_DELEGATED_REVISIONS,
    }


@dataclass(frozen=True)
class ProjectApproval:
    """One verified, ACTIVE owner decision. `fields` are exactly the signed fields."""

    fields: Dict[str, Any]
    brief_text: str

    @property
    def decision_id(self) -> str:
        return str(self.fields["decision_id"])

    @property
    def snapshot(self) -> Dict[str, Any]:
        return self.fields["snapshot"]

    @property
    def envelope(self) -> Dict[str, Any]:
        return self.snapshot["envelope"]

    @property
    def notion_project_page_id(self) -> str:
        return str(self.fields["notion_project_page_id"])

    @property
    def approved_at_utc(self) -> str:
        return str(self.fields["approved_at_utc"])

    def task(self, page_id: str) -> Optional[Dict[str, Any]]:
        return next((t for t in self.snapshot["tasks"] if t["page_id"] == page_id), None)

    def covered_task(self, page_id: str, content_sha256: str) -> Optional[Dict[str, Any]]:
        t = self.task(page_id)
        if t is not None and t["state"] == "INCLUDED" and t["content_sha256"] == content_sha256:
            return t
        return None

    def item_approval(self, *, content_sha256: str, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return {
            "channel": self.fields["channel"],
            "provenance": PROVENANCE_OWNER_CHAT,
            "approved_by": "verified owner via Deciplain chat",
            "actor_id": self.fields["actor_id"],
            "decision_id": self.decision_id,
            "decision_approved_at_utc": self.approved_at_utc,
            "content_sha256": content_sha256,
            **(extra or {}),
        }

    def to_public_dict(self) -> Dict[str, Any]:
        s = self.snapshot
        return {
            "decision_id": self.decision_id,
            "actor_id": self.fields["actor_id"],
            "channel": self.fields["channel"],
            "conversation_id": self.fields["conversation_id"],
            "approved_at_utc": self.approved_at_utc,
            "snapshot_sha256": self.fields["snapshot_sha256"],
            "notion_project_page_id": self.notion_project_page_id,
            "notion": s["notion"],
            "brief": s["brief"],
            "tasks": s["tasks"],
            "envelope": s["envelope"],
            "execution_policy_id": str((self.fields.get("execution") or {}).get("policy_id") or ""),
        }


# ============================================================================ durable store


class ProjectApprovalStore:
    """Proposals, signed decisions and Deciplain-created tasks, inside the project's own database."""

    def __init__(self, store: ProjectStateStore, *, clock_fn: Callable[[], float] = time.time) -> None:
        self.store = store
        self.clock_fn = clock_fn
        conn = store._connect()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS project_approval_proposals (
                    proposal_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    digest TEXT NOT NULL,
                    snapshot_json TEXT NOT NULL,
                    brief_text TEXT NOT NULL,
                    conversation_id TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    created_at_epoch REAL NOT NULL,
                    expires_at_epoch REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS project_approvals (
                    decision_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    decision_json TEXT NOT NULL,
                    decision_hmac TEXT NOT NULL,
                    brief_text TEXT NOT NULL,
                    proof_nonce TEXT NOT NULL UNIQUE,
                    proposal_id TEXT NOT NULL UNIQUE,
                    status TEXT NOT NULL,
                    status_actor TEXT NOT NULL DEFAULT '',
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS idx_project_approvals_one_active ON project_approvals(project_id) WHERE status = 'ACTIVE'"
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS deciplain_tasks (
                    project_id TEXT NOT NULL,
                    task_ref TEXT NOT NULL,
                    content_sha256 TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    decision_id TEXT NOT NULL,
                    origin_task_id TEXT NOT NULL DEFAULT '',
                    origin_artifact_id TEXT NOT NULL DEFAULT '',
                    depth INTEGER NOT NULL DEFAULT 0,
                    title TEXT NOT NULL,
                    objective_text TEXT NOT NULL,
                    scope_paths_json TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL,
                    reasons_json TEXT NOT NULL DEFAULT '[]',
                    work_item_id TEXT NOT NULL DEFAULT '',
                    created_at_utc TEXT NOT NULL,
                    PRIMARY KEY (project_id, task_ref, content_sha256)
                )
                """
            )
        finally:
            conn.close()

    # ---- proposals

    def save_proposal(self, *, snapshot: Dict[str, Any], brief_text: str, conversation_id: str = "") -> Dict[str, Any]:
        now = float(self.clock_fn())
        pid = str(snapshot["project_id"])
        row = {
            "proposal_id": f"ppr_{uuid.uuid4().hex[:16]}",
            "digest": canonical_sha256(snapshot),
            "expires_at_epoch": now + PROPOSAL_TTL_SECONDS,
        }
        conn = self.store._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            # Only the newest preview can be approved, so the owner never confirms an older screen by mistake.
            conn.execute("UPDATE project_approval_proposals SET status = 'REPLACED' WHERE project_id = ? AND status = 'PENDING'", (pid,))
            conn.execute(
                "INSERT INTO project_approval_proposals (proposal_id, project_id, digest, snapshot_json, brief_text, conversation_id, status, created_at_epoch, expires_at_epoch) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)",
                (row["proposal_id"], pid, row["digest"], json.dumps(snapshot, sort_keys=True), brief_text, conversation_id, now, row["expires_at_epoch"]),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
        return row

    def require_proposal(self, project_id: str, proposal_id: str, digest: str) -> Dict[str, Any]:
        conn = self.store._connect()
        try:
            row = conn.execute(
                "SELECT * FROM project_approval_proposals WHERE proposal_id = ? AND project_id = ?", (proposal_id, project_id)
            ).fetchone()
        finally:
            conn.close()
        if row is None:
            raise ProjectApprovalError("PROPOSAL_NOT_FOUND", "This approval request does not belong to this project. Review the project again.", http_status=404)
        if row["digest"] != digest:
            raise ProjectApprovalError("PROPOSAL_DIGEST_MISMATCH", "The confirmation does not match the reviewed version. Review the project again.")
        if row["status"] != "PENDING":
            raise ProjectApprovalError("PROPOSAL_ALREADY_USED", "This approval request was already used or replaced. Review the project again.")
        if float(self.clock_fn()) > float(row["expires_at_epoch"]):
            raise ProjectApprovalError("PROPOSAL_EXPIRED", "This approval request expired. Review the project again.")
        d = dict(row)
        d["snapshot"] = json.loads(d.pop("snapshot_json"))
        if canonical_sha256(d["snapshot"]) != digest:
            raise ProjectApprovalError("PROPOSAL_TAMPERED", "The stored approval request was changed. Review the project again.")
        return d

    # ---- decisions

    def approve(
        self,
        *,
        proposal: Dict[str, Any],
        current_digest: str,
        notion_project_page_id: str,
        proof: Any,
        boundary: Any,
        conversation_id: str = "",
        execution: Optional[Dict[str, Any]] = None,
    ) -> ProjectApproval:
        """Turns one reviewed proposal plus one fresh owner proof into the project's ACTIVE signed decision."""
        snapshot = proposal["snapshot"]
        pid = str(snapshot["project_id"])
        digest = proposal["digest"]
        if boundary is None:
            raise ProjectApprovalError("OPERATOR_BOUNDARY_UNCONFIGURED", "The local owner key is not available.", http_status=403)
        # Raises unless this is an unexpired, untampered proof for exactly this action and this proposal version.
        actor = boundary.verify_proof(proof, expected_action=APPROVE_ACTION, expected_target_id=f"{proposal['proposal_id']}:{digest}")
        if current_digest != digest:
            raise ProjectApprovalError("PROPOSAL_STALE", "The Notion project or its workspace changed after you reviewed it. Review it again before approving.")
        fields = {
            "schema": 1,
            "decision_id": f"pad_{uuid.uuid4().hex[:16]}",
            "project_id": pid,
            "notion_project_page_id": notion_project_page_id,
            "snapshot": snapshot,
            "snapshot_sha256": digest,
            "brief_sha256": hashlib.sha256(proposal["brief_text"].encode("utf-8")).hexdigest(),
            "actor_id": actor,
            "channel": "deciplain_chat",
            "conversation_id": conversation_id,
            "proposal_id": proposal["proposal_id"],
            "proof_action": proof.action,
            "proof_nonce": proof.nonce,
            "approved_at_utc": utc_now_iso(),
            "execution": dict(execution or {}),  # which policy belongs to this decision (see prepare_execution_permission)
        }
        sig = boundary.sign_grant_payload(fields)
        approval = ProjectApproval(fields=fields, brief_text=proposal["brief_text"])
        WorkBacklog(self.store)  # schema only
        with self._ordered_with_promotion():  # a replaced decision must not change under files being written
            now = utc_now_iso()
            conn = self.store._connect()
            try:
                conn.execute("BEGIN IMMEDIATE;")
                used = conn.execute(
                    "UPDATE project_approval_proposals SET status = 'APPROVED' WHERE proposal_id = ? AND project_id = ? AND digest = ? AND status = 'PENDING'",
                    (proposal["proposal_id"], pid, digest),
                )
                if used.rowcount != 1:
                    raise ProjectApprovalError("PROPOSAL_ALREADY_USED", "This approval request was already used or replaced. Review the project again.")
                conn.execute(
                    "UPDATE project_approvals SET status = 'SUPERSEDED', status_actor = ?, updated_at_utc = ? WHERE project_id = ? AND status = 'ACTIVE'",
                    (actor, now, pid),
                )
                conn.execute(
                    "INSERT INTO project_approvals (decision_id, project_id, decision_json, decision_hmac, brief_text, proof_nonce, proposal_id, status, created_at_utc, updated_at_utc) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)",
                    (approval.decision_id, pid, json.dumps(fields, sort_keys=True), sig, proposal["brief_text"], proof.nonce, proposal["proposal_id"], now, now),
                )
                self._carry_over_unchanged_items(conn, approval)
                conn.execute("COMMIT;")
            except sqlite3.IntegrityError as exc:
                if conn.in_transaction:
                    conn.execute("ROLLBACK;")
                raise ProjectApprovalError("APPROVAL_REPLAYED", "This owner confirmation was already used.", http_status=403) from exc
            except Exception:
                if conn.in_transaction:
                    conn.execute("ROLLBACK;")
                raise
            finally:
                conn.close()
        return approval

    @staticmethod
    def _carry_over_unchanged_items(conn: sqlite3.Connection, approval: ProjectApproval) -> None:
        """A re-approval keeps running work whose approved content did not change; the rest is withdrawn later."""
        pid = str(approval.fields["project_id"])
        rows = conn.execute(
            f"SELECT work_item_id, source, source_ref, content_sha256, approval_json FROM work_items WHERE project_id = ? AND status IN ({','.join('?' for _ in ACTIVE_WORK_ITEM_STATUSES)})",
            (pid, *sorted(ACTIVE_WORK_ITEM_STATUSES)),
        ).fetchall()
        allowed = approval.envelope["allowed_write_paths"]
        for r in rows:
            prior = json.loads(r["approval_json"] or "{}")
            prov = prior.get("provenance")
            if prov == PROVENANCE_OWNER_CHAT:
                brief = approval.snapshot["brief"]
                keep = (
                    approval.covered_task(r["source_ref"], r["content_sha256"]) is not None
                    if r["source"] == "notion"
                    else bool(brief["as_task"]) and brief["task_content_sha256"] == r["content_sha256"]
                )
            elif prov == PROVENANCE_DELEGATED:
                keep = all(_path_within(p, allowed) for p in prior.get("scope_paths") or [""])
            else:
                continue
            if not keep:
                continue
            prior["previous_decision_ids"] = [*(prior.get("previous_decision_ids") or []), prior.get("decision_id")]
            prior["decision_id"] = approval.decision_id
            prior["decision_approved_at_utc"] = approval.approved_at_utc
            conn.execute("UPDATE work_items SET approval_json = ? WHERE work_item_id = ?", (json.dumps(prior, sort_keys=True), r["work_item_id"]))

    def revoke(self, project_id: str, *, decision_id: str, actor_id: str) -> Dict[str, Any]:
        """Protective: ends the decision and stops its unfinished work at once. Finished work and history stay.

        Ordered against file promotion: once this returns, nothing more is written for the decision. If files are
        being written at this moment, it waits for that one task to be recorded as completed and then ends the rest.
        """
        with self._ordered_with_promotion():
            return self._revoke_locked(project_id, decision_id=decision_id, actor_id=actor_id)

    @contextmanager
    def _ordered_with_promotion(self) -> Iterator[None]:
        try:
            with self.store.approval_lock():
                yield
        except ApprovalLockBusyError as exc:
            raise ProjectApprovalError("PROMOTION_IN_PROGRESS", str(exc), http_status=503) from exc

    def _revoke_locked(self, project_id: str, *, decision_id: str, actor_id: str) -> Dict[str, Any]:
        conn = self.store._connect()
        try:
            cur = conn.execute(
                "UPDATE project_approvals SET status = 'REVOKED', status_actor = ?, updated_at_utc = ? WHERE project_id = ? AND decision_id = ? AND status = 'ACTIVE'",
                (actor_id, utc_now_iso(), project_id, decision_id),
            )
            changed = int(cur.rowcount or 0)
        finally:
            conn.close()
        if changed != 1:
            raise ProjectApprovalError("APPROVAL_NOT_ACTIVE", "There is no active approval with that id for this project.", http_status=404)
        return {"decision_id": decision_id, "status": "REVOKED", "withdrawn_work_items": self.withdraw_uncovered_items(project_id, valid_decision_id=None, reason="APPROVAL_REVOKED")}

    def list_decisions(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            return [dict(r) for r in conn.execute("SELECT * FROM project_approvals WHERE project_id = ? ORDER BY created_at_utc, rowid", (project_id,)).fetchall()]
        finally:
            conn.close()

    def governs(self, project_id: str) -> bool:
        """True once the owner decided about this project in Deciplain Chat, also after that decision ended.

        From then on only a signed decision covers work from Notion, so ending one never reopens the older path.
        """
        return bool(self.list_decisions(project_id))

    def needs_decision(self, item: Dict[str, Any], *, governed: Optional[bool] = None) -> bool:
        """True if this work may run only under a valid decision. Its recorded provenance is never changed."""
        if item["approval"].get("provenance") in DECISION_PROVENANCES:
            return True
        return item["source"] == "notion" and (self.governs(str(item["project_id"])) if governed is None else governed)

    def _decision_covers(self, item: Dict[str, Any], decision_id: Optional[str]) -> bool:
        """`decision_id` is the decision the caller verified. Work approved on the older path counts only if that
        decision includes exactly this task text."""
        if not decision_id:
            return False
        if item["approval"].get("provenance") in DECISION_PROVENANCES:
            return item["approval"].get("decision_id") == decision_id
        row = next((r for r in self.list_decisions(str(item["project_id"])) if r["decision_id"] == decision_id), None)
        return row is not None and ProjectApproval(fields=json.loads(row["decision_json"]), brief_text="").covered_task(
            item["source_ref"], item["content_sha256"]
        ) is not None

    def load_active(self, project_id: str, *, boundary: Any, workspace_dir: str | Path) -> Tuple[Optional[ProjectApproval], str]:
        """Returns (approval, 'VALID') or (None, reason). Every mismatch fails closed."""
        row = next((r for r in self.list_decisions(project_id) if r["status"] == "ACTIVE"), None)
        if row is None:
            return None, "NO_ACTIVE_APPROVAL"
        if boundary is None:
            raise ProjectApprovalError("OPERATOR_BOUNDARY_UNCONFIGURED", "The local owner key is not available, so the approval cannot be verified.", http_status=403)
        try:
            fields = json.loads(row["decision_json"])
        except ValueError:
            return None, "APPROVAL_SIGNATURE_INVALID"
        if (
            not isinstance(fields, dict)
            or not boundary.verify_grant_signature(fields, row["decision_hmac"])
            or fields.get("decision_id") != row["decision_id"]
            or fields.get("project_id") != project_id
            or canonical_sha256(fields.get("snapshot")) != fields.get("snapshot_sha256")
            or hashlib.sha256(row["brief_text"].encode("utf-8")).hexdigest() != fields.get("brief_sha256")
        ):
            return None, "APPROVAL_SIGNATURE_INVALID"
        from integration.live_project_auth import compute_workspace_contract_sha256

        snap = fields["snapshot"]
        if str(Path(workspace_dir).expanduser().resolve()) != snap["workspace_path"]:
            return None, "APPROVAL_WORKSPACE_CHANGED"
        if compute_workspace_contract_sha256(workspace_dir) != snap["contract_sha256"]:
            return None, "APPROVAL_CONTRACT_CHANGED"
        return ProjectApproval(fields=fields, brief_text=row["brief_text"]), "VALID"

    # ---- enforcement

    def withdraw_uncovered_items(self, project_id: str, *, valid_decision_id: Optional[str], reason: str) -> List[str]:
        """Stops unfinished work that the valid decision does not cover."""
        backlog, governed = WorkBacklog(self.store), self.governs(project_id)
        withdrawn: List[str] = []
        for item in backlog.list(project_id, statuses=ACTIVE_WORK_ITEM_STATUSES):
            if self.needs_decision(item, governed=governed) and not self._decision_covers(item, valid_decision_id):
                withdrawn += backlog.withdraw_source(project_id=project_id, source=item["source"], source_ref=item["source_ref"], reason=reason)
        return withdrawn

    def enforce(self, project_id: str, *, boundary: Any, workspace_dir: str | Path) -> Dict[str, Any]:
        """Called before every engine step: work that depends on a decision runs only while that decision holds."""
        governed = self.governs(project_id)
        decided = [i for i in WorkBacklog(self.store).list(project_id) if self.needs_decision(i, governed=governed)]
        self._supersede_open_tasks(project_id, [t for i in decided if i["status"] == "WITHDRAWN" for t in i["task_ids"]])
        items = [i for i in decided if i["status"] in ACTIVE_WORK_ITEM_STATUSES]
        if not items:
            return {"checked": 0, "withdrawn": [], "reason": "NOTHING_TO_CHECK"}
        approval, reason = self.load_active(project_id, boundary=boundary, workspace_dir=workspace_dir)
        valid_id = approval.decision_id if approval else None
        withdrawn = self.withdraw_uncovered_items(
            project_id, valid_decision_id=valid_id, reason=reason if approval is None else "APPROVAL_SUPERSEDED: not part of the newly approved version",
        )
        return {"checked": len(items), "withdrawn": withdrawn, "reason": reason}

    def _supersede_open_tasks(self, project_id: str, task_ids: Sequence[str]) -> None:
        """A task that was running when its approval ended can be re-queued by crash recovery; it must not restart."""
        if not task_ids:
            return
        conn = self.store._connect()
        try:
            for tid in task_ids:
                conn.execute(
                    f"UPDATE tasks SET status = 'SUPERSEDED', updated_at_utc = ? WHERE project_id = ? AND task_id = ? AND status IN ({','.join('?' for _ in _OPEN_TASK_STATUSES)})",
                    (utc_now_iso(), project_id, tid, *sorted(_OPEN_TASK_STATUSES)),
                )
        finally:
            conn.close()

    def work_still_authorized(
        self, project_id: str, *, boundary: Any, workspace_dir: str | Path, task_id: str = "", work_item_id: str = "",
    ) -> Tuple[bool, str]:
        """Asked before every model call, while a coding agent runs, and before files are promoted."""
        item = next(
            (i for i in reversed(WorkBacklog(self.store).list(project_id))
             if (task_id and task_id in i["task_ids"]) or (work_item_id and i["work_item_id"] == work_item_id)),
            None,
        )
        if item is None or not self.needs_decision(item):
            return True, "NOT_DECISION_BASED"
        if item["status"] == "WITHDRAWN":
            return False, item["status_reason"] or "WITHDRAWN"
        approval, reason = self.load_active(project_id, boundary=boundary, workspace_dir=workspace_dir)
        if approval is None:
            return False, reason
        if not self._decision_covers(item, approval.decision_id):
            return False, "APPROVAL_SUPERSEDED"
        return True, "VALID"

    # ---- Deciplain-created tasks

    def record_deciplain_task(self, *, project_id: str, task_ref: str, content_sha256: str, kind: str, decision_id: str, title: str,
                              objective_text: str, status: str, scope_paths: Sequence[str] = (), reasons: Sequence[str] = (),
                              origin_task_id: str = "", origin_artifact_id: str = "", depth: int = 0, work_item_id: str = "") -> bool:
        """Returns True only the first time this exact task version is recorded."""
        conn = self.store._connect()
        try:
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO deciplain_tasks (project_id, task_ref, content_sha256, kind, decision_id, origin_task_id,
                    origin_artifact_id, depth, title, objective_text, scope_paths_json, status, reasons_json, work_item_id, created_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (project_id, task_ref, content_sha256, kind, decision_id, origin_task_id, origin_artifact_id, int(depth), title,
                 objective_text, json.dumps(list(scope_paths)), status, json.dumps(list(reasons)), work_item_id, utc_now_iso()),
            )
            return bool(cur.rowcount)
        finally:
            conn.close()

    def list_deciplain_tasks(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            rows = conn.execute("SELECT * FROM deciplain_tasks WHERE project_id = ? ORDER BY rowid", (project_id,)).fetchall()
        finally:
            conn.close()
        out = []
        for r in rows:
            d = dict(r)
            d["scope_paths"] = json.loads(d.pop("scope_paths_json"))
            d["reasons"] = json.loads(d.pop("reasons_json"))
            out.append(d)
        return out


# ============================================================================ execution permission


def prepare_execution_permission(
    *, aps: ProjectApprovalStore, boundary: Any, frozen_config: Any, project_id: str, workspace_dir: str | Path,
    reviewed: Dict[str, Any], actor_id: str,
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]]]:
    """Call only after the owner's confirmation was verified. Returns (link for the signed decision, policy to save).

    The policy comes from the existing policy signer, with its own checks. Nothing is saved here.
    """
    from integration.live_project_auth import create_signed_project_execution_policy

    store = aps.store
    active = store.get_active_project_execution_policy(project_id)
    latest = store.get_latest_project_execution_policy(project_id)
    prior = next((r for r in aps.list_decisions(project_id) if r["status"] == "ACTIVE"), None)
    prior_link: Dict[str, Any] = {}
    if prior is not None:
        fields = json.loads(prior["decision_json"])
        if boundary.verify_grant_signature(fields, prior["decision_hmac"]):
            prior_link = fields.get("execution") or {}
    if reviewed["mode"] == "EXISTING":
        # A policy that came from the approval being replaced belongs to the new one; the owner's own policy to neither.
        return (dict(prior_link) if active is not None and prior_link.get("policy_id") == active["policy_id"] else {}), None
    if reviewed["mode"] != "GRANT":
        return {}, None
    policy = create_signed_project_execution_policy(
        boundary=boundary, frozen_config=frozen_config, project_id=project_id, workspace_dir=workspace_dir,
        approved_actions=reviewed["actions"], approved_external_agents=reviewed["external_agents"],
        owner_proof=boundary.issue_proof(actor_id=actor_id, action="create_project_execution_policy", target_id=project_id),
        read_only_workspace=False, approval_note="Confirmed by the owner as part of a project approval in Deciplain Chat",
    )
    return {
        "policy_id": policy["policy_id"],
        "enabled_workspace_writes": bool(reviewed["enables_workspace_writes"] or prior_link.get("enabled_workspace_writes")),
        "chat_allowed_before": latest is None or (active is not None and "conversation" in active["approved_actions"]),
    }, policy


def end_execution_permission(
    *, aps: ProjectApprovalStore, boundary: Any, frozen_config: Any, project_id: str, workspace_dir: str | Path, decision_id: str,
) -> Dict[str, Any]:
    """Revokes the policy that came with a withdrawn approval, and with it every grant derived from it.

    A policy the owner set up separately stays. Chat keeps working if it worked before, through a policy that
    allows conversation only, so nothing can plan, write or run under it.
    """
    from integration.live_project_auth import create_signed_project_execution_policy

    store = aps.store
    row = next((r for r in aps.list_decisions(project_id) if r["decision_id"] == decision_id), None)
    fields = json.loads(row["decision_json"]) if row else {}
    link = fields.get("execution") or {}
    current = store.get_active_project_execution_policy(project_id) or store.get_latest_project_execution_policy(project_id)
    out = {"policy_revoked": False, "separate_policy_active": False, "make_read_only": False}
    if current is None or current["status"] not in ("ACTIVE", "PAUSED"):
        return out
    if not link.get("policy_id") or current["policy_id"] != link["policy_id"]:
        return {**out, "separate_policy_active": current["status"] == "ACTIVE"}
    store.update_project_execution_policy_status(current["policy_id"], "REVOKED")
    out.update(policy_revoked=True, make_read_only=bool(link.get("enabled_workspace_writes")))
    if current["status"] == "ACTIVE" and link.get("chat_allowed_before") and boundary is not None and boundary.verify_grant_signature(fields, row["decision_hmac"]):
        store.save_project_execution_policy(create_signed_project_execution_policy(
            boundary=boundary, frozen_config=frozen_config, project_id=project_id, workspace_dir=workspace_dir,
            approved_actions=["conversation"], read_only_workspace=True,
            owner_proof=boundary.issue_proof(actor_id=current["approved_by"], action="create_project_execution_policy", target_id=project_id),
            approval_note="Chat only, after the owner withdrew a project approval",
        ))
    return out


# ============================================================================ admission


def _path_within(path: str, allowed: Sequence[str]) -> bool:
    p = str(path or "").strip().replace("\\", "/")
    if not p or p.startswith("/") or ".." in Path(p).parts:
        return False
    return any(p == a.rstrip("/") or p.startswith(a.rstrip("/") + "/") for a in allowed)


def brief_task_identity(*, brief_page_id: str, title: str, brief_text: str) -> Tuple[str, str, str, str]:
    """(task_ref, title, objective, content hash) of the single task used when the project has no task rows."""
    t, _ = sanitize_intake_text(f"Build: {title}", max_chars=MAX_TITLE_CHARS)
    t = t.replace("\n", " ").strip()
    obj, _ = sanitize_intake_text(brief_text)
    return f"brief:{brief_page_id}", t, obj, compute_work_item_content_hash(title=t, objective_text=obj)


def admit_brief_task(aps: ProjectApprovalStore, approval: ProjectApproval) -> Optional[Dict[str, Any]]:
    """If the approved project has no task rows, its approved page itself becomes the first work item."""
    brief = approval.snapshot["brief"]
    if not brief["as_task"]:
        return None
    pid = str(approval.fields["project_id"])
    ref, title, objective, sha = brief_task_identity(
        brief_page_id=approval.snapshot["notion"]["brief_page_id"], title=approval.snapshot["notion"]["title"], brief_text=approval.brief_text,
    )
    if sha != brief["task_content_sha256"]:
        raise ProjectApprovalError("APPROVAL_SIGNATURE_INVALID", "The stored project brief does not match the approved version.")
    backlog = WorkBacklog(aps.store)
    prev = backlog.latest_for_ref(pid, DECIPLAIN_SOURCE, ref)
    if prev is not None and prev["approval_reset"] and prev["approval"].get("decision_id") == approval.decision_id:
        return None  # stopped under this same decision; only a new owner decision restarts it
    res = backlog.enqueue(project_id=pid, source=DECIPLAIN_SOURCE, source_ref=ref, title=title, objective_text=objective,
                          source_url=approval.snapshot["notion"]["url"], approval=approval.item_approval(content_sha256=sha))
    aps.record_deciplain_task(project_id=pid, task_ref=ref, content_sha256=sha, kind="BRIEF", decision_id=approval.decision_id,
                              title=title, objective_text=objective, status="ADMITTED", work_item_id=res["work_item"]["work_item_id"])
    return res


# A model may describe work. It may not state who approved it.
_SELF_APPROVAL_KEYS = frozenset({"approved", "approval", "approval_source", "approved_by", "owner_approved", "provenance", "decision_id", "grant", "authorization"})


def review_follow_up(proposal: Any, *, approval: ProjectApproval, contract: Any, depth: int, forbidden_flags: Sequence[str]) -> Tuple[str, List[str], Dict[str, Any]]:
    """Deterministic gate for one model-proposed task. Returns (ADMITTED | NEEDS_OWNER | REJECTED, reasons, clean)."""
    if not isinstance(proposal, dict):
        return "REJECTED", ["NOT_AN_OBJECT"], {}
    title, _ = sanitize_intake_text(str(proposal.get("title") or ""), max_chars=MAX_TITLE_CHARS)
    title = title.replace("\n", " ").strip()
    objective, truncated = sanitize_intake_text(str(proposal.get("objective") or ""))
    raw_scope = proposal.get("scope_paths")
    scope = sorted({str(p).strip() for p in raw_scope if str(p).strip()}) if isinstance(raw_scope, list) else []
    clean = {"title": title or "(untitled proposal)", "objective": objective, "scope_paths": scope}
    rejected: List[str] = []
    owner: List[str] = []
    bad = sorted(k for k in proposal if k in _SELF_APPROVAL_KEYS or (k in forbidden_flags and proposal.get(k)))
    if bad:
        rejected.append("SELF_AUTHORIZATION_CLAIM:" + ",".join(bad))
    if not title or not objective:
        rejected.append("MISSING_TITLE_OR_OBJECTIVE")
    if truncated:
        rejected.append("OBJECTIVE_TOO_LONG")
    if not scope:
        rejected.append("MISSING_SCOPE_PATHS")
    allowed = approval.envelope["allowed_write_paths"]
    for p in scope:
        ok, why = contract.path_is_permitted(p)
        if not ok or not _path_within(p, allowed):
            rejected.append(f"OUT_OF_SCOPE:{p}: {why if not ok else 'outside the approved envelope'}"[:240])
    gate = contract.required_human_gate_for_paths(scope) if scope and not rejected else None
    if gate:
        owner.append(f"HUMAN_GATE:{gate}")
    operation = str(proposal.get("operation") or "implement").strip().lower()
    if operation not in ROUTINE_OPERATIONS:
        owner.append(f"NON_ROUTINE_OPERATION:{operation[:40]}")
    owner += [f"OWNER_RESERVED_ACTION:{a}" for a in detect_reserved_actions(f"{title}\n{objective}")]
    if depth > int(approval.envelope["max_delegation_depth"]):
        owner.append(f"DELEGATION_DEPTH_LIMIT:{depth}")
    if rejected:
        return "REJECTED", rejected + owner, clean
    return ("NEEDS_OWNER", owner, clean) if owner else ("ADMITTED", [], clean)


def admit_follow_up_tasks(
    aps: ProjectApprovalStore,
    *,
    approval: ProjectApproval,
    contract: Any,
    proposals: Any,
    origin_task_id: str,
    origin_artifact_id: str,
    forbidden_flags: Sequence[str] = (),
) -> Dict[str, Any]:
    """Admits routine in-scope tasks proposed by Sol under the owner's project decision. Idempotent on replay."""
    pid = str(approval.fields["project_id"])
    backlog = WorkBacklog(aps.store)
    report: Dict[str, Any] = {"admitted": [], "needs_owner": [], "rejected": [], "duplicates": 0, "ignored_over_limit": 0}
    if not isinstance(proposals, list) or not proposals:
        return report
    limit = int(approval.envelope["max_follow_ups_per_evaluation"])
    report["ignored_over_limit"] = max(0, len(proposals) - limit)
    origin = next((i for i in reversed(backlog.list(pid)) if origin_task_id in i["task_ids"]), None)
    depth = int(((origin or {}).get("approval") or {}).get("delegation_depth") or 0) + 1
    for raw in proposals[:limit]:
        verdict, reasons, clean = review_follow_up(raw, approval=approval, contract=contract, depth=depth, forbidden_flags=forbidden_flags)
        title = clean.get("title", "(invalid proposal)")
        objective = clean.get("objective", "")
        scope = clean.get("scope_paths", [])
        ref = "delegated:" + hashlib.sha256(re.sub(r"\W+", " ", title).strip().casefold().encode("utf-8")).hexdigest()[:20]
        sha = canonical_sha256({"task": compute_work_item_content_hash(title=title, objective_text=objective), "scope": scope})
        earlier = [t for t in aps.list_deciplain_tasks(pid) if t["task_ref"] == ref]
        latest = backlog.latest_for_ref(pid, DECIPLAIN_SOURCE, ref)
        same = next((t for t in earlier if t["content_sha256"] == sha), None)
        if same is not None and (same["decision_id"] == approval.decision_id or (latest is not None and latest["status"] != "WITHDRAWN")):
            report["duplicates"] += 1
            continue
        if verdict == "ADMITTED" and latest is not None and latest["approval_reset"] and latest["approval"].get("decision_id") == approval.decision_id:
            verdict, reasons = "NEEDS_OWNER", ["STOPPED_EARLIER_UNDER_THIS_APPROVAL"]
        if verdict == "ADMITTED" and sum(1 for t in earlier if t["status"] == "ADMITTED") >= int(approval.envelope["max_delegated_revisions"]):
            verdict, reasons = "NEEDS_OWNER", ["REVISION_LIMIT"]
        work_item_id = ""
        if verdict == "ADMITTED":
            item_text = f"{objective}\n\nAllowed files for this task: {', '.join(scope)}"
            res = backlog.enqueue(
                project_id=pid, source=DECIPLAIN_SOURCE, source_ref=ref, title=title, objective_text=item_text,
                approval={
                    "channel": "delegation",
                    "provenance": PROVENANCE_DELEGATED,
                    "approved_by": "Deciplain, under the owner's project approval",
                    "decision_id": approval.decision_id,
                    "decision_approved_at_utc": approval.approved_at_utc,
                    "origin_task_id": origin_task_id,
                    "origin_artifact_id": origin_artifact_id,
                    "delegation_depth": depth,
                    "scope_paths": scope,
                    "scope_sha256": canonical_sha256(scope),
                    "task_revision": len([t for t in earlier if t["status"] == "ADMITTED"]) + 1,
                },
            )
            work_item_id = res["work_item"]["work_item_id"]
        aps.record_deciplain_task(
            project_id=pid, task_ref=ref, content_sha256=sha, kind="DELEGATED", decision_id=approval.decision_id, title=title,
            objective_text=objective, status=verdict, scope_paths=scope, reasons=reasons, origin_task_id=origin_task_id,
            origin_artifact_id=origin_artifact_id, depth=depth, work_item_id=work_item_id,
        )
        entry = {"title": title, "reasons": reasons, "work_item_id": work_item_id}
        report[{"ADMITTED": "admitted", "NEEDS_OWNER": "needs_owner", "REJECTED": "rejected"}[verdict]].append(entry)
    return report
