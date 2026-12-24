"""Durable per-project work backlog for continuous task intake (Deciplain).

Removes the historical "first objective only" limitation: every owner-authorized piece of work
(an approved Notion task, a follow-up objective typed in the owner's own app session, or an
operator CLI request) becomes one *work item*. The existing governed engine plans each work item
with Sol into its own task group, appended to the project plan as a new plan revision, and then
executes it with the unchanged scheduler, verifier, review, human gates and grants.

Design rules:
  * Idempotent intake: (source, source_ref, content hash, approval cycle) is unique, so restarts,
    re-syncs and repeated chat events never create duplicate work.
  * Revisions: a changed source while its previous revision is still active is queued behind it,
    never merged into in-flight work. An unplanned queued revision is updated in place.
  * Withdrawal never deletes anything: queued items become WITHDRAWN; planned items have their
    not-yet-finished tasks marked SUPERSEDED (completed, promoted work is kept as is).
  * Status and evidence are derived from durable task + verification records only. A work item is
    COMPLETED_VERIFIED only when every completed task has a passing verification record; otherwise
    it is COMPLETED_UNVERIFIED and must never be reported as done.
  * No authority is created here. Whether planned work may *run* is still decided by the existing
    owner-signed project execution policy and grants.
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import uuid
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from integration.project_store import ProjectStateStore, utc_now_iso

# "deciplain": tasks Deciplain itself adds under a verified owner project approval (integration.project_approval).
WORK_ITEM_SOURCES = frozenset({"notion", "chat", "operator", "deciplain"})

ACTIVE_WORK_ITEM_STATUSES = frozenset({"QUEUED", "IN_PROGRESS", "WAITING_FOR_OWNER", "BLOCKED"})
TERMINAL_WORK_ITEM_STATUSES = frozenset(
    {"COMPLETED_VERIFIED", "COMPLETED_UNVERIFIED", "PLAN_FAILED", "WITHDRAWN", "SUPERSEDED"}
)
ALL_WORK_ITEM_STATUSES = ACTIVE_WORK_ITEM_STATUSES | TERMINAL_WORK_ITEM_STATUSES

# Task statuses that still represent unfinished work (superseded on withdrawal).
_OPEN_TASK_STATUSES = frozenset(
    {
        "PENDING",
        "AWAITING_VERIFICATION",
        "NEEDS_CORRECTION",
        "AWAITING_HUMAN_APPROVAL",
        "WAITING_FOR_HUMAN",
        "QUIESCED_ON_GLOBAL_HOLD",
        "ROLE_UNAVAILABLE_BLOCKED",
        "USAGE_LIMITED_PAUSED",
        "HANDOFF_PENDING",
        "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
    }
)
_WAITING_TASK_STATUSES = frozenset({"AWAITING_HUMAN_APPROVAL", "WAITING_FOR_HUMAN"})
_BLOCKED_TASK_STATUSES = frozenset(
    {
        "FAILED_ESCALATED",
        "SAFE_STOPPED",
        "ROLE_UNAVAILABLE_BLOCKED",
        "EXTERNAL_AGENT_UNAVAILABLE_PAUSED",
        "USAGE_LIMITED_PAUSED",
        "QUIESCED_ON_GLOBAL_HOLD",
    }
)

CHAT_WORK_INTAKE_ENV = "DECIPLAIN_CHAT_WORK_INTAKE"


def chat_work_intake_enabled() -> bool:
    """Chat follow-up objectives become executable backlog items ONLY when the owner opts in explicitly.

    Default OFF: a regex-classified chat message is prose, and approval is never inferred from prose.
    Approved work comes from Notion (owner-set approval field) or the legacy first-objective path.
    """
    import os

    return os.environ.get(CHAT_WORK_INTAKE_ENV, "").strip() == "1"


MAX_OBJECTIVE_CHARS = 12_000
MAX_TITLE_CHARS = 300
_SAFE_TASK_ID_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}$")

# Invisible / bidi-control characters that can hide instructions from a human reviewer.
_INVISIBLE_RE = re.compile("[​-‏‪-‮⁠-⁤⁦-⁩﻿]")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_intake_text(text: str, *, max_chars: int = MAX_OBJECTIVE_CHARS) -> Tuple[str, bool]:
    """Normalizes owner task text for planning; returns (clean_text, truncated)."""
    clean = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    clean = _INVISIBLE_RE.sub("", clean)
    clean = _CONTROL_RE.sub("", clean)
    clean = re.sub(r"[ \t]+\n", "\n", clean)
    clean = re.sub(r"\n{3,}", "\n\n", clean).strip()
    truncated = len(clean) > max_chars
    if truncated:
        clean = clean[:max_chars].rstrip() + "\n[... truncated by Deciplain intake ...]"
    return clean, truncated


def compute_work_item_content_hash(
    *, title: str, objective_text: str, depends_on_refs: Sequence[str] = ()
) -> str:
    raw = json.dumps(
        {
            "title": title,
            "objective_text": objective_text,
            "depends_on_refs": sorted({str(r) for r in depends_on_refs}),
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class WorkBacklog:
    """Work-item queue stored in the project's own SQLite database (project isolation preserved)."""

    def __init__(self, store: ProjectStateStore) -> None:
        self.store = store
        self._ensure_schema()

    # ------------------------------------------------------------------ schema

    def _ensure_schema(self) -> None:
        conn = self.store._connect()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS work_items (
                    work_item_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    seq INTEGER NOT NULL,
                    source TEXT NOT NULL,
                    source_ref TEXT NOT NULL,
                    source_url TEXT NOT NULL DEFAULT '',
                    dedupe_key TEXT NOT NULL,
                    revision_no INTEGER NOT NULL DEFAULT 1,
                    approval_cycle INTEGER NOT NULL DEFAULT 0,
                    approval_reset INTEGER NOT NULL DEFAULT 0,
                    content_sha256 TEXT NOT NULL,
                    title TEXT NOT NULL,
                    objective_text TEXT NOT NULL,
                    objective_truncated INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    status_reason TEXT NOT NULL DEFAULT '',
                    approval_json TEXT NOT NULL DEFAULT '{}',
                    depends_on_refs_json TEXT NOT NULL DEFAULT '[]',
                    deps_unsatisfied_json TEXT NOT NULL DEFAULT '[]',
                    blocked_by_work_item_id TEXT,
                    task_prefix TEXT NOT NULL DEFAULT '',
                    task_ids_json TEXT NOT NULL DEFAULT '[]',
                    planned_plan_revision INTEGER,
                    plan_artifact_id TEXT,
                    execution_origin TEXT NOT NULL DEFAULT '',
                    evidence_json TEXT NOT NULL DEFAULT '{}',
                    state_version INTEGER NOT NULL DEFAULT 1,
                    writeback_version INTEGER NOT NULL DEFAULT 0,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    planned_at_utc TEXT,
                    finished_at_utc TEXT,
                    UNIQUE(project_id, dedupe_key),
                    UNIQUE(project_id, seq)
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_work_items_ref ON work_items(project_id, source, source_ref, seq)"
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS work_item_events (
                    event_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id TEXT NOT NULL,
                    work_item_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                )
                """
            )
        finally:
            conn.close()

    # ------------------------------------------------------------------ helpers

    @staticmethod
    def _decode(row: Dict[str, Any]) -> Dict[str, Any]:
        d = dict(row)
        for key in ("approval_json", "evidence_json"):
            d[key[:-5]] = json.loads(d.pop(key) or "{}")
        for key in ("depends_on_refs_json", "deps_unsatisfied_json", "task_ids_json"):
            d[key[:-5]] = json.loads(d.pop(key) or "[]")
        d["approval_reset"] = bool(d.get("approval_reset"))
        d["objective_truncated"] = bool(d.get("objective_truncated"))
        return d

    @staticmethod
    def _event(conn: sqlite3.Connection, project_id: str, work_item_id: str, event_type: str, payload: Dict[str, Any]) -> None:
        conn.execute(
            "INSERT INTO work_item_events (project_id, work_item_id, event_type, payload_json, created_at_utc) VALUES (?, ?, ?, ?, ?)",
            (project_id, work_item_id, event_type, json.dumps(payload, sort_keys=True), utc_now_iso()),
        )

    def _latest_for_ref(self, conn: sqlite3.Connection, project_id: str, source: str, source_ref: str) -> Optional[Dict[str, Any]]:
        row = conn.execute(
            "SELECT * FROM work_items WHERE project_id = ? AND source = ? AND source_ref = ? ORDER BY seq DESC LIMIT 1",
            (project_id, source, source_ref),
        ).fetchone()
        return self._decode(dict(row)) if row else None

    def _active_for_ref(self, conn: sqlite3.Connection, project_id: str, source: str, source_ref: str) -> List[Dict[str, Any]]:
        rows = conn.execute(
            f"""
            SELECT * FROM work_items WHERE project_id = ? AND source = ? AND source_ref = ?
              AND status IN ({",".join("?" for _ in ACTIVE_WORK_ITEM_STATUSES)})
            ORDER BY seq ASC
            """,
            (project_id, source, source_ref, *sorted(ACTIVE_WORK_ITEM_STATUSES)),
        ).fetchall()
        return [self._decode(dict(r)) for r in rows]

    # ------------------------------------------------------------------ intake

    def enqueue(
        self,
        *,
        project_id: str,
        source: str,
        source_ref: str,
        title: str,
        objective_text: str,
        source_url: str = "",
        approval: Optional[Dict[str, Any]] = None,
        depends_on_refs: Sequence[str] = (),
    ) -> Dict[str, Any]:
        """Records one authorized work request idempotently. Returns {'action', 'work_item'}.

        Actions: CREATED, DUPLICATE (no-op), REVISED_IN_PLACE (unplanned item updated), REVISION_QUEUED
        (new revision waits for the active one), FOLLOW_UP_CREATED (new revision after a finished one).
        """
        if source not in WORK_ITEM_SOURCES:
            raise ValueError(f"Unknown work item source {source!r}")
        ref = str(source_ref or "").strip()
        if not ref:
            raise ValueError("source_ref is required")
        clean_title, _t_trunc = sanitize_intake_text(title, max_chars=MAX_TITLE_CHARS)
        clean_title = clean_title.replace("\n", " ").strip() or "(untitled task)"
        clean_obj, obj_trunc = sanitize_intake_text(objective_text)
        if not clean_obj:
            raise ValueError("EMPTY_OBJECTIVE: a work item needs instructions to plan from")
        deps = sorted({str(d).strip() for d in depends_on_refs if str(d).strip()})
        content_sha = compute_work_item_content_hash(
            title=clean_title, objective_text=clean_obj, depends_on_refs=deps
        )
        now = utc_now_iso()
        conn = self.store._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            latest = self._latest_for_ref(conn, project_id, source, ref)
            cycle = int(latest["approval_cycle"]) if latest else 0
            if latest is not None and latest["approval_reset"]:
                cycle += 1  # owner withdrew and re-approved: a fresh approval cycle
            dedupe_key = f"{source}:{ref}:{content_sha}:{cycle}"
            dup = conn.execute(
                "SELECT * FROM work_items WHERE project_id = ? AND dedupe_key = ?", (project_id, dedupe_key)
            ).fetchone()
            if dup is not None:
                conn.execute("COMMIT;")
                return {"action": "DUPLICATE", "work_item": self._decode(dict(dup))}

            active = self._active_for_ref(conn, project_id, source, ref)
            queued_unplanned = [a for a in active if a["status"] == "QUEUED" and not a["task_ids"]]
            if queued_unplanned and not latest["approval_reset"]:
                target = queued_unplanned[-1]
                conn.execute(
                    """
                    UPDATE work_items SET title = ?, objective_text = ?, objective_truncated = ?, content_sha256 = ?,
                        dedupe_key = ?, revision_no = revision_no + 1, approval_json = ?, depends_on_refs_json = ?,
                        source_url = ?, state_version = state_version + 1, updated_at_utc = ?
                    WHERE work_item_id = ?
                    """,
                    (
                        clean_title, clean_obj, 1 if obj_trunc else 0, content_sha, dedupe_key,
                        json.dumps(approval or {}, sort_keys=True), json.dumps(deps), source_url or target["source_url"],
                        now, target["work_item_id"],
                    ),
                )
                self._event(conn, project_id, target["work_item_id"], "WORK_ITEM_REVISED_IN_PLACE", {"content_sha256": content_sha})
                row = conn.execute("SELECT * FROM work_items WHERE work_item_id = ?", (target["work_item_id"],)).fetchone()
                conn.execute("COMMIT;")
                return {"action": "REVISED_IN_PLACE", "work_item": self._decode(dict(row))}

            seq = int(conn.execute("SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM work_items WHERE project_id = ?", (project_id,)).fetchone()["n"])
            wid = f"wi_{uuid.uuid4().hex[:12]}"
            blocked_by = active[-1]["work_item_id"] if active else None
            action = "REVISION_QUEUED" if blocked_by else ("FOLLOW_UP_CREATED" if latest else "CREATED")
            conn.execute(
                """
                INSERT INTO work_items (
                    work_item_id, project_id, seq, source, source_ref, source_url, dedupe_key, revision_no,
                    approval_cycle, approval_reset, content_sha256, title, objective_text, objective_truncated,
                    status, status_reason, approval_json, depends_on_refs_json, deps_unsatisfied_json,
                    blocked_by_work_item_id, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'QUEUED', ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    wid, project_id, seq, source, ref, source_url, dedupe_key,
                    (int(latest["revision_no"]) + 1) if latest else 1, cycle, content_sha, clean_title, clean_obj,
                    1 if obj_trunc else 0, "waiting for previous revision" if blocked_by else "",
                    json.dumps(approval or {}, sort_keys=True), json.dumps(deps), json.dumps(deps), blocked_by, now, now,
                ),
            )
            if latest is not None and latest["approval_reset"]:
                conn.execute("UPDATE work_items SET approval_reset = 0 WHERE work_item_id = ?", (latest["work_item_id"],))
            self._event(conn, project_id, wid, "WORK_ITEM_" + action, {"source": source, "source_ref": ref, "content_sha256": content_sha, "blocked_by": blocked_by})
            row = conn.execute("SELECT * FROM work_items WHERE work_item_id = ?", (wid,)).fetchone()
            conn.execute("COMMIT;")
            return {"action": action, "work_item": self._decode(dict(row))}
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def withdraw_source(self, *, project_id: str, source: str, source_ref: str, reason: str) -> List[str]:
        """The owner withdrew approval (or the record vanished): stop unfinished work, keep all history.

        Queued items become WITHDRAWN. Planned items have their unfinished tasks SUPERSEDED (task
        revisions and the plan hash stay unchanged, so no grant churn), pending human decisions and
        handoffs for those tasks become STALE_REJECTED, and the item becomes WITHDRAWN. Completed tasks
        and promoted files are left untouched. The latest item is marked so a later re-approval of the
        same content starts a fresh approval cycle.
        """
        now = utc_now_iso()
        withdrawn: List[str] = []
        conn = self.store._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            for item in self._active_for_ref(conn, project_id, source, source_ref):
                open_tasks: List[str] = []
                for tid in item["task_ids"]:
                    trow = conn.execute(
                        "SELECT status FROM tasks WHERE project_id = ? AND task_id = ?", (project_id, tid)
                    ).fetchone()
                    if trow is not None and trow["status"] in _OPEN_TASK_STATUSES:
                        open_tasks.append(tid)
                for tid in open_tasks:
                    conn.execute(
                        "UPDATE tasks SET status = 'SUPERSEDED', updated_at_utc = ? WHERE project_id = ? AND task_id = ?",
                        (now, project_id, tid),
                    )
                    conn.execute(
                        """
                        UPDATE human_decisions SET status = 'STALE_REJECTED',
                            decision_note = TRIM(COALESCE(decision_note, '') || ' | STALE_REJECTED: work item approval withdrawn'),
                            resolved_at_utc = COALESCE(resolved_at_utc, ?)
                        WHERE project_id = ? AND task_id = ? AND status = 'PENDING'
                        """,
                        (now, project_id, tid),
                    )
                    conn.execute(
                        """
                        UPDATE external_agent_handoffs SET status = 'STALE_REJECTED', rejection_reason = ?, updated_at_utc = ?
                        WHERE project_id = ? AND task_id = ? AND status IN ('PENDING', 'CLAIMED')
                        """,
                        (f"work item {item['work_item_id']} withdrawn: {reason}"[:300], now, project_id, tid),
                    )
                conn.execute(
                    """
                    UPDATE work_items SET status = 'WITHDRAWN', status_reason = ?, finished_at_utc = ?,
                        state_version = state_version + 1, updated_at_utc = ?
                    WHERE work_item_id = ?
                    """,
                    (reason[:300], now, now, item["work_item_id"]),
                )
                self._event(conn, project_id, item["work_item_id"], "WORK_ITEM_WITHDRAWN", {"reason": reason, "superseded_tasks": open_tasks})
                withdrawn.append(item["work_item_id"])
            latest = self._latest_for_ref(conn, project_id, source, source_ref)
            if latest is not None and not latest["approval_reset"]:
                conn.execute("UPDATE work_items SET approval_reset = 1 WHERE work_item_id = ?", (latest["work_item_id"],))
            conn.execute("COMMIT;")
            return withdrawn
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def note_unapproved_change(self, *, project_id: str, source: str, source_ref: str, detail: str) -> Optional[str]:
        """Records (once per content hash) that the source changed without owner provenance; work is not altered."""
        conn = self.store._connect()
        try:
            latest = self._latest_for_ref(conn, project_id, source, source_ref)
            if latest is None:
                return None
            ev = latest["evidence"]
            if ev.get("unapproved_change") == detail:
                return None
            ev["unapproved_change"] = detail
            conn.execute(
                "UPDATE work_items SET evidence_json = ?, state_version = state_version + 1, updated_at_utc = ? WHERE work_item_id = ?",
                (json.dumps(ev, sort_keys=True), utc_now_iso(), latest["work_item_id"]),
            )
            self._event(conn, project_id, latest["work_item_id"], "WORK_ITEM_UNAPPROVED_SOURCE_CHANGE", {"detail": detail})
            return latest["work_item_id"]
        finally:
            conn.close()

    # ------------------------------------------------------------------ queries

    def get(self, work_item_id: str) -> Optional[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            row = conn.execute("SELECT * FROM work_items WHERE work_item_id = ?", (work_item_id,)).fetchone()
            return self._decode(dict(row)) if row else None
        finally:
            conn.close()

    def list(self, project_id: str, *, statuses: Optional[Iterable[str]] = None) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            rows = conn.execute("SELECT * FROM work_items WHERE project_id = ? ORDER BY seq ASC", (project_id,)).fetchall()
            items = [self._decode(dict(r)) for r in rows]
        finally:
            conn.close()
        if statuses is not None:
            wanted = set(statuses)
            items = [i for i in items if i["status"] in wanted]
        return items

    def latest_for_ref(self, project_id: str, source: str, source_ref: str) -> Optional[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            return self._latest_for_ref(conn, project_id, source, source_ref)
        finally:
            conn.close()

    def list_events(self, project_id: str, work_item_id: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            if work_item_id:
                rows = conn.execute(
                    "SELECT * FROM work_item_events WHERE project_id = ? AND work_item_id = ? ORDER BY event_seq",
                    (project_id, work_item_id),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM work_item_events WHERE project_id = ? ORDER BY event_seq", (project_id,)).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["payload"] = json.loads(d.pop("payload_json") or "{}")
                out.append(d)
            return out
        finally:
            conn.close()

    def next_plannable(self, project_id: str) -> Optional[Dict[str, Any]]:
        """Oldest QUEUED item whose dependencies are satisfied and whose previous revision has finished."""
        items = self.list(project_id)
        by_id = {i["work_item_id"]: i for i in items}
        for item in items:
            if item["status"] != "QUEUED":
                continue
            if item["deps_unsatisfied"]:
                continue
            blocker = by_id.get(item.get("blocked_by_work_item_id") or "")
            if blocker is not None and blocker["status"] not in TERMINAL_WORK_ITEM_STATUSES:
                continue
            return item
        return None

    def has_plannable(self, project_id: str) -> bool:
        return self.next_plannable(project_id) is not None

    # ------------------------------------------------------------------ planning link

    def build_task_prefix(self, project_id: str, work_item: Dict[str, Any]) -> str:
        """Empty project: keep Sol's own task ids (legacy compatible). Otherwise namespace as W<seq>-."""
        return "" if not self.store.list_tasks(project_id) else f"W{int(work_item['seq'])}-"

    @staticmethod
    def prefix_planned_tasks(tasks: Sequence[Dict[str, Any]], prefix: str) -> Tuple[List[Dict[str, Any]], List[str]]:
        """Namespaces task ids and their in-plan dependencies; returns (tasks, errors)."""
        errors: List[str] = []
        out: List[Dict[str, Any]] = []
        for t in tasks:
            tid = str(t["task_id"])
            if not _SAFE_TASK_ID_RE.match(tid):
                errors.append(f"UNSAFE_TASK_ID:{tid[:40]}:use letters, digits, '_', '.', '-' only")
                continue
            nt = dict(t)
            nt["task_id"] = f"{prefix}{tid}"
            nt["dependencies"] = [f"{prefix}{d}" for d in (t.get("dependencies") or [])]
            out.append(nt)
        return out, errors

    def link_statements(
        self, *, work_item: Dict[str, Any], task_ids: Sequence[str], prefix: str, plan_artifact_id: Optional[str]
    ) -> List[Tuple[str, Sequence[Any]]]:
        """SQL executed inside append_planned_tasks' transaction: link tasks and mark the item IN_PROGRESS."""
        now = utc_now_iso()
        return [
            (
                """
                UPDATE work_items SET status = 'IN_PROGRESS', status_reason = '', task_prefix = ?, task_ids_json = ?,
                    planned_plan_revision = (SELECT plan_revision + 1 FROM projects WHERE project_id = work_items.project_id),
                    plan_artifact_id = ?, planned_at_utc = ?, state_version = state_version + 1, updated_at_utc = ?
                WHERE work_item_id = ? AND status = 'QUEUED'
                """,
                (prefix, json.dumps(list(task_ids)), plan_artifact_id, now, now, work_item["work_item_id"]),
            ),
            (
                "INSERT INTO work_item_events (project_id, work_item_id, event_type, payload_json, created_at_utc) VALUES (?, ?, 'WORK_ITEM_PLANNED', ?, ?)",
                (
                    work_item["project_id"],
                    work_item["work_item_id"],
                    json.dumps({"task_ids": list(task_ids), "plan_artifact_id": plan_artifact_id}, sort_keys=True),
                    now,
                ),
            ),
        ]

    def mark_plan_failed(self, work_item_id: str, reason: str) -> None:
        now = utc_now_iso()
        conn = self.store._connect()
        try:
            row = conn.execute("SELECT project_id FROM work_items WHERE work_item_id = ?", (work_item_id,)).fetchone()
            conn.execute(
                """
                UPDATE work_items SET status = 'PLAN_FAILED', status_reason = ?, finished_at_utc = ?,
                    state_version = state_version + 1, updated_at_utc = ?
                WHERE work_item_id = ? AND status = 'QUEUED'
                """,
                (reason[:500], now, now, work_item_id),
            )
            if row is not None:
                self._event(conn, row["project_id"], work_item_id, "WORK_ITEM_PLAN_FAILED", {"reason": reason[:500]})
        finally:
            conn.close()

    # ------------------------------------------------------------------ dependencies

    def update_dependency_state(self, project_id: str) -> List[str]:
        """Recomputes unsatisfied dependency refs for queued items; returns ids whose readiness changed.

        A dependency ref is satisfied only when the latest revision of that work in this same project is
        COMPLETED_VERIFIED. A "Done" in Notion never counts: anyone with access, including an AI tool using
        the owner's connection, can set it, and Notion cannot show who really decided it.
        """
        changed: List[str] = []
        items = self.list(project_id)
        latest_by_ref: Dict[Tuple[str, str], Dict[str, Any]] = {}
        for it in items:
            latest_by_ref[(it["source"], it["source_ref"])] = it
        conn = self.store._connect()
        try:
            for it in items:
                if it["status"] != "QUEUED" or not it["depends_on_refs"]:
                    continue
                unsatisfied = []
                for ref in it["depends_on_refs"]:
                    dep = latest_by_ref.get((it["source"], ref))
                    if dep is None or dep["status"] != "COMPLETED_VERIFIED":
                        unsatisfied.append(ref)
                if unsatisfied != it["deps_unsatisfied"]:
                    conn.execute(
                        "UPDATE work_items SET deps_unsatisfied_json = ?, status_reason = ?, state_version = state_version + 1, updated_at_utc = ? WHERE work_item_id = ?",
                        (
                            json.dumps(unsatisfied),
                            ("waiting for dependencies: " + ", ".join(unsatisfied))[:300] if unsatisfied else "",
                            utc_now_iso(),
                            it["work_item_id"],
                        ),
                    )
                    changed.append(it["work_item_id"])
        finally:
            conn.close()
        return changed

    # ------------------------------------------------------------------ status roll-up & evidence

    def _collect_evidence(self, project_id: str, task_ids: Sequence[str], planned_at: Optional[str]) -> Dict[str, Any]:
        snap = self.store.export_project_snapshot(project_id)
        tasks = {t["task_id"]: t for t in snap.get("tasks", [])}
        verifications = snap.get("verification_results", []) or []
        artifacts = snap.get("model_artifacts", []) or snap.get("artifacts", []) or []
        per_task: List[Dict[str, Any]] = []
        simulated = False
        for tid in task_ids:
            t = tasks.get(tid)
            if t is None:
                per_task.append({"task_id": tid, "status": "MISSING", "verified": False})
                continue
            passing = [
                v for v in verifications
                if v.get("task_id") == tid and bool(v.get("passed"))
                and (not planned_at or str(v.get("created_at_utc") or "") >= planned_at)
            ]
            latest_pass = passing[-1] if passing else None
            for a in artifacts:
                if a.get("task_id") == tid and str(a.get("response_origin") or "").upper().startswith("SIMULATED"):
                    simulated = True
            per_task.append(
                {
                    "task_id": tid,
                    "title": str(t.get("title") or "")[:120],
                    "status": t.get("status"),
                    "verified": latest_pass is not None,
                    "verification_id": latest_pass.get("verification_id") if latest_pass else None,
                    "tests": (
                        f"{latest_pass.get('test_passed_count')}/{latest_pass.get('test_total_count')}"
                        if latest_pass else None
                    ),
                }
            )
        return {"tasks": per_task, "simulated_model_output": simulated}

    def refresh_statuses(self, project_id: str, *, global_hold_active: bool = False) -> List[str]:
        """Derives each planned item's status from its durable task + verification records."""
        changed: List[str] = []
        items = [i for i in self.list(project_id) if i["task_ids"] and i["status"] in ACTIVE_WORK_ITEM_STATUSES]
        if not items:
            return changed
        task_status = {t["task_id"]: t["status"] for t in self.store.list_tasks(project_id)}
        project_status = (self.store.get_project(project_id) or {}).get("status")
        for it in items:
            statuses = [task_status.get(tid, "MISSING") for tid in it["task_ids"]]
            live = [s for s in statuses if s != "SUPERSEDED"]
            evidence = self._collect_evidence(project_id, it["task_ids"], it.get("planned_at_utc"))
            reason = ""
            if not live:
                new_status, reason = "WITHDRAWN", "all tasks superseded"
            elif all(s == "COMPLETED" for s in live):
                completed = [e for e in evidence["tasks"] if e["status"] == "COMPLETED"]
                if completed and all(e["verified"] for e in completed):
                    new_status = "COMPLETED_VERIFIED"
                else:
                    new_status = "COMPLETED_UNVERIFIED"
                    reason = "completed task(s) without a passing verification record: " + ", ".join(
                        e["task_id"] for e in completed if not e["verified"]
                    )
            elif any(s in _BLOCKED_TASK_STATUSES for s in live) or "MISSING" in live:
                new_status = "BLOCKED"
                reason = ", ".join(f"{tid}={s}" for tid, s in zip(it["task_ids"], statuses) if s in _BLOCKED_TASK_STATUSES or s == "MISSING")
            elif any(s in _WAITING_TASK_STATUSES for s in live):
                new_status = "WAITING_FOR_OWNER"
                reason = ", ".join(f"{tid}={s}" for tid, s in zip(it["task_ids"], statuses) if s in _WAITING_TASK_STATUSES)
            elif project_status == "HALTED_UNRESOLVED_FINANCIAL_LIABILITY":
                new_status = "WAITING_FOR_OWNER"
                reason = "stopped: the provider did not confirm the charge for a model request; no further request is sent until it is settled"
            else:
                new_status = "IN_PROGRESS"
            if global_hold_active and new_status in ACTIVE_WORK_ITEM_STATUSES:
                reason = ("global rejection hold active; " + reason).strip("; ")
            origin = "SIMULATED" if evidence["simulated_model_output"] else ""
            ev = dict(it["evidence"])
            ev["tasks"] = evidence["tasks"]
            if (
                new_status != it["status"]
                or reason != it["status_reason"]
                or ev != it["evidence"]
                or origin != it["execution_origin"]
            ):
                now = utc_now_iso()
                conn = self.store._connect()
                try:
                    conn.execute(
                        """
                        UPDATE work_items SET status = ?, status_reason = ?, evidence_json = ?, execution_origin = ?,
                            finished_at_utc = CASE WHEN ? IN ('COMPLETED_VERIFIED','COMPLETED_UNVERIFIED','WITHDRAWN') THEN ? ELSE finished_at_utc END,
                            state_version = state_version + 1, updated_at_utc = ?
                        WHERE work_item_id = ?
                        """,
                        (new_status, reason[:500], json.dumps(ev, sort_keys=True), origin, new_status, now, now, it["work_item_id"]),
                    )
                    if new_status != it["status"]:
                        self._event(conn, project_id, it["work_item_id"], "WORK_ITEM_STATUS_CHANGED", {"from": it["status"], "to": new_status, "reason": reason[:300]})
                finally:
                    conn.close()
                changed.append(it["work_item_id"])
        return changed

    def reconcile(self, project_id: str, *, global_hold_active: bool = False) -> None:
        """Brings work items in line with the recorded tasks, then releases the work that waited for them. Idempotent."""
        self.refresh_statuses(project_id, global_hold_active=global_hold_active)
        self.update_dependency_state(project_id)

    def mark_written_back(self, work_item_id: str, version: int) -> None:
        conn = self.store._connect()
        try:
            conn.execute(
                "UPDATE work_items SET writeback_version = MAX(writeback_version, ?) WHERE work_item_id = ?",
                (int(version), work_item_id),
            )
        finally:
            conn.close()
