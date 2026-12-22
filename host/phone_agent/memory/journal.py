"""Small synchronous transactions shared by the daemon and its HTTP handlers."""

import sqlite3
from pathlib import Path
from threading import RLock
from time import time_ns
from typing import TypeVar
from uuid import uuid4

from .models import (
    Approval,
    ApprovalKind,
    ApprovalStatus,
    Row,
    RunSource,
    RunStatus,
    TaskRun,
    TaskStep,
)
from .schema import SCHEMA

T = TypeVar("T", bound=Row)


def now_ms() -> int:
    return time_ns() // 1_000_000


class Journal:
    def __init__(self, data_dir: Path):
        data_dir.mkdir(parents=True, exist_ok=True)
        self._lock = RLock()
        self._db = sqlite3.connect(data_dir / "memory.db", check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        try:
            self._db.executescript(SCHEMA)
            with self._db:
                self._db.execute(
                    """INSERT INTO policies(scope_type, scope_key, mode, updated_at)
                       VALUES ('global', '*', 'draft_approval', ?)
                       ON CONFLICT(scope_type, scope_key) DO NOTHING""",
                    (now_ms(),),
                )
        except sqlite3.Error:
            self._db.close()
            raise

    def close(self) -> None:
        with self._lock:
            self._db.close()

    def _rows(self, model: type[T], sql: str, *params: object) -> list[T]:
        with self._lock:
            return [
                model.model_validate(dict(row)) for row in self._db.execute(sql, params)
            ]

    def _one(self, model: type[T], sql: str, *params: object) -> T:
        with self._lock, self._db:
            row = self._db.execute(sql, params).fetchone()
            if row is None:
                raise KeyError(params[-1])
            return model.model_validate(dict(row))

    def create_run(self, goal: str, source: RunSource) -> TaskRun:
        return self._one(
            TaskRun,
            """INSERT INTO task_runs(id, source, goal, status, started_at)
                         VALUES (?, ?, ?, 'queued', ?) RETURNING *""",
            f"run-{uuid4().hex}",
            source,
            goal,
            now_ms(),
        )

    def get_run(self, run_id: str) -> TaskRun:
        return self._one(TaskRun, "SELECT * FROM task_runs WHERE id=?", run_id)

    def list_runs(self) -> list[TaskRun]:
        return self._rows(
            TaskRun, "SELECT * FROM task_runs ORDER BY started_at DESC, rowid DESC"
        )

    def update_run(
        self, run_id: str, status: RunStatus, final_summary: str = ""
    ) -> TaskRun:
        finished = now_ms() if status in {"completed", "failed", "cancelled"} else None
        return self._one(
            TaskRun,
            """UPDATE task_runs SET status=?, final_summary=?, finished_at=?
                         WHERE id=? RETURNING *""",
            status,
            final_summary,
            finished,
            run_id,
        )

    def delete_run(self, run_id: str) -> TaskRun:
        return self._one(
            TaskRun, "DELETE FROM task_runs WHERE id=? RETURNING *", run_id
        )

    def add_step(
        self,
        run_id: str,
        step_no: int,
        tree_hash: str,
        reasoning: str,
        tool_calls_json: str,
        tool_results_json: str,
    ) -> TaskStep:
        with self._lock, self._db:
            row = self._db.execute(
                """INSERT INTO task_steps
                   (run_id, step_no, tree_hash, reasoning, tool_calls_json,
                    tool_results_json, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *""",
                (
                    run_id,
                    step_no,
                    tree_hash,
                    reasoning,
                    tool_calls_json,
                    tool_results_json,
                    now_ms(),
                ),
            ).fetchone()
            self._db.execute(
                "UPDATE task_runs SET steps_count=steps_count+1 WHERE id=?", (run_id,)
            )
            return TaskStep.model_validate(dict(row))

    def list_steps(self, run_id: str) -> list[TaskStep]:
        return self._rows(
            TaskStep, "SELECT * FROM task_steps WHERE run_id=? ORDER BY step_no", run_id
        )

    def delete_step(self, step_id: int) -> TaskStep:
        with self._lock, self._db:
            row = self._db.execute(
                "DELETE FROM task_steps WHERE id=? RETURNING *", (step_id,)
            ).fetchone()
            if row is None:
                raise KeyError(step_id)
            self._db.execute(
                "UPDATE task_runs SET steps_count=steps_count-1 WHERE id=?",
                (row["run_id"],),
            )
            return TaskStep.model_validate(dict(row))

    def create_approval(
        self,
        run_id: str,
        kind: ApprovalKind,
        title: str,
        proposed_action_json: str,
        reason: str,
        platform: str = "",
        conversation_key: str = "",
    ) -> Approval:
        return self._one(
            Approval,
            """INSERT INTO approvals
               (id, run_id, kind, status, title, proposed_action_json,
                reason, platform, conversation_key, created_at)
               VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?) RETURNING *""",
            f"apr-{uuid4().hex}",
            run_id,
            kind,
            title,
            proposed_action_json,
            reason,
            platform,
            conversation_key,
            now_ms(),
        )

    def get_approval(self, approval_id: str) -> Approval:
        return self._one(Approval, "SELECT * FROM approvals WHERE id=?", approval_id)

    def list_approvals(self, status: ApprovalStatus | None = None) -> list[Approval]:
        return self._rows(
            Approval,
            """SELECT * FROM approvals WHERE ? IS NULL OR status=?
                          ORDER BY created_at DESC, rowid DESC""",
            status,
            status,
        )

    def resolve_approval(self, approval_id: str, status: ApprovalStatus) -> Approval:
        with self._lock, self._db:
            row = self._db.execute(
                """UPDATE approvals SET status=?1, resolved_at=?2
                   WHERE id=?3 AND (
                      (status='pending' AND ?1 IN ('approved', 'rejected'))
                      OR (status='approved' AND ?1='executed'))
                   RETURNING *""",
                (status, now_ms(), approval_id),
            ).fetchone()
            if row is None:
                current = self.get_approval(approval_id)
                raise ValueError(
                    f"Approval already {current.status} or invalid transition"
                )
            return Approval.model_validate(dict(row))

    def delete_approval(self, approval_id: str) -> Approval:
        return self._one(
            Approval, "DELETE FROM approvals WHERE id=? RETURNING *", approval_id
        )
