"""Offline regression tests: recovery after a stop, honest completion, trusted dependencies, isolation, predecessor context.

The real approval API, store, backlog, worker service, workflow engine and bubblewrap verifier run against an in-memory
Notion and a scripted Sol. A stop is simulated by an exception nothing in the product catches, at an exact point; the
next "process" gets a new store, engine and worker. No network, no paid model call, no external agent.
"""

from __future__ import annotations

import dataclasses
import hashlib
import json
from pathlib import Path
import socket
import sqlite3
import subprocess
import tempfile
import sys
import unittest
from typing import Any, Callable, Dict, List, Optional
from unittest import mock

import httpx

from integration import candidate_isolation, project_verifier
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.notion_integration import NotionProjectSync, NotionStateStore
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, IsolationUnavailable, ProjectVerificationContract
from integration.work_backlog import WorkBacklog
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse
from tests import test_project_chat_approval as chat

ONE = "def one():\n    return 1\n"
ONE_WRONG = "def one():\n    return 'wrong'\n"
TWO = "from src.one import one\n\n\ndef two():\n    return one() + 1\n"
FILES = {"1": "src/one.py", "2": "src/two.py"}


def block(path: str, code: str) -> str:
    return f"### FILE: {path}\n```python\n{code}```\n"


class Stop(BaseException):
    """The process is gone. Not an Exception, so no product code can handle it."""


class DependsNotion(chat.SharedNotion):
    def _route(self, method: str, path: str, body: Dict[str, Any], params: Dict[str, str]) -> httpx.Response:
        r = super()._route(method, path, body, params)
        parts = [p for p in path.split("/") if p]
        if parts[0] == "data_sources" and len(parts) == 2 and r.status_code == 200:
            doc = r.json()
            doc["properties"]["Depends on"] = {"type": "relation", "relation": {"data_source_id": chat.TASKS}}
            return httpx.Response(200, json=doc)
        return r


class Sol:
    """Answers by task title; `stop_at` names calls ("1:oneshot") during which the process dies."""

    def __init__(self, answers: Optional[Dict[str, List[str]]] = None) -> None:
        self.answers = {"1": [ONE], "2": [TWO], **(answers or {})}
        self.calls: List[str] = []
        self.payloads: Dict[str, Dict[str, Any]] = {}
        self.stop_at: List[str] = []
        self.evaluation: Dict[str, Any] = {}

    def invoke(self, *, role: str, model: Any, turn_type: str, task_id: Optional[str], prompt_payload: Dict[str, Any], **_kw: Any) -> WorkflowTransportResponse:
        title = str((prompt_payload.get("work_item") or prompt_payload.get("task") or {}).get("title") or "")
        no = "2" if "two" in title or str(task_id).startswith("W2-") else "1"
        key = f"{no}:{turn_type}"
        if turn_type in ("plan", "plan_correction"):
            text = json.dumps({"tasks": [{
                "task_id": "T1", "title": title, "description": "Write the file.", "assigned_role": "sol", "dependencies": [],
                "scope_paths": [FILES[no]], "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
            }]})
        elif turn_type == "post_execution_eval":
            text = json.dumps({"next_step_decision": "continue_next_task", "summary": "ok", "owner_message": "ok", **self.evaluation})
        else:
            used = sum(c in (f"{no}:oneshot", f"{no}:correction") for c in self.calls)
            text = block(FILES[no], self.answers[no][min(used, len(self.answers[no]) - 1)])
        self.payloads[key] = prompt_payload
        if key in self.stop_at:
            self.stop_at.remove(key)
            raise Stop(key)
        self.calls.append(key)  # only calls that were answered
        return WorkflowTransportResponse(model_id=model.model_id, attempt_id=f"sim_{len(self.calls)}", http_status=200, completed=True, response_text=text,
                                         response_origin="SIMULATED_OFFLINE_FIXTURE", source_reference="offline://recovery-test")


class _Base(chat.ChatApprovalTests):
    COMPLETE_RUN = ["1:plan", "1:oneshot", "1:post_execution_eval", "2:plan", "2:oneshot", "2:post_execution_eval"]

    def setUp(self) -> None:
        with mock.patch.object(chat, "SharedNotion", DependsNotion):
            super().setUp()
        self.page = self.fake.project("X", "Build X.")
        self.t1 = self.fake.task(self.page, "Write one", "Create one.")
        self.t2 = self.fake.task(self.page, "Write two", "Create two.")
        for pid, deps in ((self.t1, []), (self.t2, [self.t1])):
            self.fake.pages[pid]["properties"]["Depends on"] = {"type": "relation", "relation": [{"id": d} for d in deps]}
        self.sol = Sol()
        self.steps: List[str] = []

    def _sources(self, **kw: Any) -> Any:
        return super()._sources(depends_on_property="Depends on", **kw)

    def _project(self, pid: str, **kw: Any):
        ws, store = super()._project(pid, **kw)
        (ws / "src" / "__init__.py").write_text("")
        (ws / "tests" / "__init__.py").write_text("")
        (ws / "tests" / "test_a.py").unlink()
        for name, value in (("one", 1), ("two", 2)):
            (ws / "tests" / f"test_{name}.py").write_text(
                f"import unittest\nfrom src.{name} import {name}\n\n\nclass T(unittest.TestCase):\n    def test_value(self):\n        self.assertEqual({name}(), {value})\n"
            )
        doc = json.loads((ws / "verification_contract.json").read_text())
        cmd = lambda n: ["python3", "-m", "unittest", f"tests.test_{n}"]
        doc.update(allowed_write_paths=list(FILES.values()), test_commands=[cmd("one"), cmd("two")],
                   scoped_test_commands={FILES["1"]: [cmd("one")], FILES["2"]: [cmd("one"), cmd("two")]})
        (ws / "verification_contract.json").write_text(json.dumps(doc))
        return ws, store

    def _process(self, *, cycles: int = 30, poll_seconds: float = 1.0, hooks: Optional[Dict[str, Callable[[Any], None]]] = None, stop_after: str = "", verifier: Any = None) -> bool:
        """One worker process. True if it died at a Stop, False if it went idle by itself."""
        self.store = ProjectStateStore(self.store.db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.engine = LunaSolWorkflowEngine(config=self.cfg, store=self.store, transport=self.sol, verifier=verifier or IsolatedProjectVerifier(), replay_only=True,
                                            clock_fn=self._clock, operator_boundary=self.boundary, **(hooks or {}))
        sync = NotionProjectSync(store=self.store, project_id="demo", binding=NotionStateStore(self.store).load_active_binding("demo", boundary=self.boundary),
                                 client=self._notion(), execution_mode="offline-demo", clock_fn=self._clock, boundary=self.boundary)
        svc = LocalExecutionService(config=ServiceConfig(project_id="demo", state_dir=self.root / "svc", workspace_dir=self.ws, mode="offline-demo",
                                                         require_valid_authorization=False, install_signal_handlers=False), store=self.store, engine=self.engine,
                                    contract=ProjectVerificationContract.from_json_file(self.ws / "verification_contract.json"),
                                    boundary=self.boundary, clock_fn=self._clock, notion_sync=sync)
        try:
            for _ in range(cycles):
                self.now += poll_seconds
                res = svc.run_single_cycle()
                self.last = res
                self.steps.append((res.get("step_result") or {}).get("action") or res["cycle_state"])
                self._check_never_falsely_complete()
                if stop_after and self.steps[-1] == stop_after:
                    raise Stop(stop_after)
                if res["should_wait"]:
                    return False
            self.fail(f"the worker never became idle: {self.steps}")
        except Stop:
            return True
        finally:
            svc._lock.release()  # the operating system does this when a process dies

    def _check_never_falsely_complete(self) -> None:
        if self.store.get_project("demo")["status"] == "COMPLETED_VERIFIED":
            self.assertEqual(self._status(), {"1": "COMPLETED_VERIFIED", "2": "COMPLETED_VERIFIED"})
            self.assertEqual(self.store.project_completion_blockers("demo"), [])

    def _status(self) -> Dict[str, str]:
        latest = {i["source_ref"]: i["status"] for i in WorkBacklog(self.store).list("demo")}
        return {no: latest.get(ref, "ABSENT") for no, ref in (("1", self.t1), ("2", self.t2))}

    def _sql(self, sql: str, *args: Any) -> List[Any]:
        conn = self.store._connect()
        try:
            return [dict(r) for r in conn.execute(sql, args).fetchall()]
        finally:
            conn.close()

    def _assert_finished_once(self) -> None:
        self.assertEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED", self.steps)
        self.assertEqual(self._status(), {"1": "COMPLETED_VERIFIED", "2": "COMPLETED_VERIFIED"})
        self.assertEqual([t["status"] for t in self.store.list_tasks("demo")], ["COMPLETED", "COMPLETED"])
        self.assertEqual({p.name: p.read_text() for p in (self.ws / "src").glob("*.py")}, {"__init__.py": "", "a.py": "def a():\n    return 1\n", "one.py": ONE, "two.py": TWO})
        committed = self._sql("SELECT * FROM promotion_journals WHERE status = 'COMMITTED' ORDER BY rowid")
        self.assertEqual([list(json.loads(j["file_manifest_json"])) for j in committed], [[FILES["1"]], [FILES["2"]]])
        self.assertEqual(self._sql("SELECT 1 FROM promotion_journals WHERE status NOT IN ('COMMITTED', 'ROLLED_BACK')"), [])
        for j in committed:  # evidence: what is on disk is what passed verification
            v = self._sql("SELECT * FROM verification_results WHERE verification_id = ?", j["verification_id"])[0]
            self.assertTrue(v["passed"] and v["artifact_id"] == j["artifact_id"] and v["artifact_sha256"] == j["artifact_sha256"])
            for rel, e in json.loads(j["file_manifest_json"]).items():
                self.assertEqual(hashlib.sha256((self.ws / rel).read_bytes()).hexdigest(), e["new_sha256"])
        first_two = self._sql("SELECT created_at_utc FROM promotion_journals WHERE task_id LIKE 'W2-%' ORDER BY rowid")[0]["created_at_utc"]
        self.assertLess(committed[0]["updated_at_utc"], first_two)


for _name in dir(chat.ChatApprovalTests):  # the helpers are reused, the tests are not run twice
    if _name.startswith("test_"):
        setattr(_Base, _name, None)


class RecoveryTests(_Base):
    """The worker dies at one exact point. The next one finishes the project, and repeats only an unanswered request."""

    def _stop_once(self, owner: Any, method: str, when: Callable[..., bool], *, after: bool = False) -> None:
        real, done = getattr(owner, method), []

        def wrapper(*a: Any, **kw: Any) -> Any:
            hit = not done and when(*a, **kw)
            if hit:
                done.append(1)
                if not after:
                    raise Stop(method)
            out = real(*a, **kw)
            if hit:
                raise Stop(method)
            return out

        p = mock.patch.object(owner, method, wrapper)
        p.start()
        self.addCleanup(p.stop)
        self.fired = done

    def _recovers(self, expected_calls: Optional[List[str]] = None, **first: Any) -> None:
        self._approved(self.page)
        self.assertTrue(self._process(**first), f"the planned stop was not reached: {self.steps}")
        self.assertNotEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")
        self.assertFalse(self._process())
        self._assert_finished_once()
        self.assertEqual(self.sol.calls, expected_calls or self.COMPLETE_RUN)
        calls = list(self.sol.calls)
        self.assertFalse(self._process())  # another restart finds nothing to do
        self.assertEqual(self.sol.calls, calls)
        self._assert_finished_once()

    def test_r01_without_a_stop_the_second_task_starts_without_waiting_for_a_notion_poll(self) -> None:
        self._approved(self.page)
        self.assertFalse(self._process())
        self._assert_finished_once()
        self.assertEqual(self.sol.calls, self.COMPLETE_RUN)
        self.assertNotIn("COMPLETED_VERIFIED", self.steps[:-1])

    def test_r02_stop_after_verification_before_writing_files(self) -> None:
        self._recovers(hooks={"after_verification_before_promotion_hook": mock.Mock(side_effect=Stop)})

    def test_r03_stop_after_writing_files_before_recording_completion(self) -> None:
        self._approved(self.page)
        self.assertTrue(self._process(hooks={"after_promotion_before_commit_hook": mock.Mock(side_effect=Stop)}))
        written = (self.ws / FILES["1"]).stat().st_mtime_ns
        self.assertEqual(self._sql("SELECT status FROM tasks"), [{"status": "AWAITING_VERIFICATION"}])
        self.assertFalse(self._process())
        self.assertEqual((self.ws / FILES["1"]).stat().st_mtime_ns, written, "the file was written a second time")
        self._assert_finished_once()
        self.assertEqual(self.sol.calls, self.COMPLETE_RUN)

    def test_r04_stop_between_recording_completion_and_closing_the_journal(self) -> None:
        self._stop_once(ProjectStateStore, "update_promotion_journal_status", lambda _s, _j, status, **_k: status == "COMMITTED")
        self._recovers()

    def test_r05_stop_during_an_evaluation(self) -> None:
        for no in ("1", "2"):
            with self.subTest(task=no):
                if no == "2":
                    self.doCleanups()
                    self.setUp()
                self.sol.stop_at = [f"{no}:post_execution_eval"]
                self._recovers()

    def test_r06_stop_after_the_evaluation_answer_was_saved(self) -> None:
        self.sol.evaluation = {"proposed_follow_up_tasks": [{"title": "Deploy", "objective": "Deploy it to production.", "kind": "implement", "scope_paths": [FILES["1"]]}]}
        self._stop_once(ProjectStateStore, "record_checkpoint", lambda *_a, **k: k["phase"] == "TASK_POST_EXECUTION_EVALUATED")
        self._recovers()
        self.assertEqual(len(self._aps().list_deciplain_tasks("demo")), 1)

    def test_r07_stop_between_the_first_and_the_second_task(self) -> None:
        self._stop_once(WorkBacklog, "refresh_statuses", lambda *_a, **_k: any(t["status"] == "COMPLETED" for t in self.store.list_tasks("demo")))
        self._recovers()

    def test_r08_stop_before_the_second_task_is_released(self) -> None:
        self._stop_once(WorkBacklog, "update_dependency_state", lambda *_a, **_k: self._status()["1"] == "COMPLETED_VERIFIED")
        self._recovers()

    def test_r09_stop_during_finalization(self) -> None:
        for after in (False, True):
            with self.subTest(after_the_write=after):
                if after:
                    self.doCleanups()
                    self.setUp()
                self._stop_once(ProjectStateStore, "update_project_status", lambda _s, _p, status, **_k: status == "COMPLETED_VERIFIED", after=after)
                self._approved(self.page)
                self.assertTrue(self._process())
                self.assertEqual(self.store.get_project("demo")["status"] == "COMPLETED_VERIFIED", after)
                self.assertFalse(self._process())
                self._assert_finished_once()
                self.assertEqual(self.sol.calls, self.COMPLETE_RUN)

    def test_r10_stop_during_recovery_itself(self) -> None:
        for target in ("_mark_resumable", "reconcile"):
            with self.subTest(target=target):
                if target == "reconcile":
                    self.doCleanups()
                    self.setUp()
                self._approved(self.page)
                self.assertTrue(self._process(hooks={"after_verification_before_promotion_hook": mock.Mock(side_effect=Stop)}))
                self._stop_once(ProjectStateStore if target == "_mark_resumable" else WorkBacklog, target, lambda *_a, **_k: True)
                with self.assertRaises(Stop):
                    self.store.recover_on_restart("demo", workspace_dir=self.ws)
                    self.engine.reconcile_work_items("demo")
                self.assertFalse(self._process())
                self._assert_finished_once()
                self.assertEqual(self.sol.calls, self.COMPLETE_RUN)

    def test_r11_stop_during_the_answer_repeats_only_that_request(self) -> None:
        self.sol.stop_at = ["2:oneshot"]
        self._recovers()

    def test_r12_correction_is_neither_lost_nor_given_twice(self) -> None:
        corrected = ["1:plan", "1:oneshot", "1:correction", *self.COMPLETE_RUN[2:]]
        self.sol = Sol({"1": [ONE_WRONG, ONE]})
        self.sol.stop_at = ["1:correction"]
        self._recovers(corrected)
        history = self._sql("SELECT turn_index, resolved FROM correction_history")
        self.assertEqual(history, [{"turn_index": 1, "resolved": 1}])
        self.assertEqual(self._sql("SELECT correction_count FROM tasks")[0]["correction_count"], 1)

    def test_r13_saved_correction_is_checked_not_requested_again_and_still_the_last_one(self) -> None:
        for second, ends in ((ONE, "COMPLETED"), (ONE_WRONG, "FAILED_ESCALATED")):
            with self.subTest(ends=ends):
                if ends != "COMPLETED":
                    self.doCleanups()
                    self.setUp()
                self.sol = Sol({"1": [ONE_WRONG, second]})
                self._stop_once(IsolatedProjectVerifier, "verify_proposal", lambda *_a, **_k: "1:correction" in self.sol.calls)
                self._approved(self.page)
                self.assertTrue(self._process())
                self.assertFalse(self._process())
                self.assertEqual([self.sol.calls.count(f"1:{t}") for t in ("oneshot", "correction")], [1, 1])
                self.assertEqual(self.store.list_tasks("demo")[0]["status"], ends)
                self.assertEqual(self._sql("SELECT turn_index, resolved FROM correction_history"), [{"turn_index": 1, "resolved": int(ends == "COMPLETED")}])
                if ends != "COMPLETED":
                    self.assertEqual(self._status(), {"1": "BLOCKED", "2": "QUEUED"})
                    self.assertFalse((self.ws / FILES["1"]).exists())

    def test_r14_saved_answer_is_not_used_after_a_rejection_or_a_changed_task(self) -> None:
        self._approved(self.page)
        self.assertTrue(self._process(hooks={"after_verification_before_promotion_hook": mock.Mock(side_effect=Stop)}))
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self.assertIsNotNone(self.store.get_resumable_submission("demo", "T1"))
        for sql in ("UPDATE tasks SET task_revision = task_revision + 1", "UPDATE tasks SET scope_hash = 'other'"):
            with self.subTest(sql=sql):
                before = self._sql("SELECT task_revision, scope_hash FROM tasks")[0]
                self._sql(sql)
                self.assertIsNone(self.store.get_resumable_submission("demo", "T1"))
                self._sql("UPDATE tasks SET task_revision = ?, scope_hash = ?", before["task_revision"], before["scope_hash"])
        self.store.create_global_rejection_hold(
            project_id="demo", trigger_statement="Not like this", triggered_by="owner", triggered_at_epoch=self.now, clarification_question="?")
        self.assertIsNone(self.store.get_resumable_submission("demo", "T1"))

    def test_r15_unknown_charge_stops_everything_until_a_person_settles_it(self) -> None:
        """Interrupted paid requests are never repeated by themselves, also not the evaluation of a finished task."""
        for at in ("1:oneshot", "1:post_execution_eval", "2:post_execution_eval"):
            with self.subTest(at=at):
                if at != "1:oneshot":
                    self.doCleanups()
                    self.setUp()
                self.sol.stop_at = [at]
                self._approved(self.page)
                self.assertTrue(self._process())
                oid = self.store.record_external_outcome(project_id="demo", task_id="T1", role="sol", model_id="glm-5.4", attempt_id="a1",
                                                         outcome_status="DISPATCH_PENDING", reserved_micro_usd=1000, details={"dispatched_to_network": True})
                calls = list(self.sol.calls)
                for _ in range(2):
                    self.assertFalse(self._process())
                self.assertEqual(self.sol.calls, calls)
                self.assertEqual(self.store.get_project("demo")["status"], "HALTED_UNRESOLVED_FINANCIAL_LIABILITY", self.steps)
                self.store.reconcile_external_outcome(outcome_id=oid, reconciled_status="RECONCILED_ZERO_COST", reconciled_by="owner", actual_billed_micro_usd=0)
                self.assertFalse(self._process())
                self._assert_finished_once()
                self.assertEqual(self.sol.calls, self.COMPLETE_RUN)

    def test_r16_withdrawn_approval_is_respected_after_a_stop(self) -> None:
        approval = self._approved(self.page)
        self.assertTrue(self._process(hooks={"after_verification_before_promotion_hook": mock.Mock(side_effect=Stop)}))
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self._withdraw(approval["decision_id"])
        calls = list(self.sol.calls)
        self.assertFalse(self._process())
        self.assertEqual(self.sol.calls, calls)
        self.assertFalse((self.ws / FILES["1"]).exists())
        self.assertNotEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")

    def test_r17_finished_work_is_never_undone_by_a_later_stop_or_withdrawal(self) -> None:
        """The worker died after recording the completion, before closing the journal entry. Then the owner steps in."""
        def hold() -> None:
            self.store.create_global_rejection_hold(
                project_id="demo", trigger_statement="Stop", triggered_by="owner", triggered_at_epoch=self.now, clarification_question="?")

        def edit() -> None:
            (self.ws / FILES["1"]).write_text("# edited by the owner\n" + ONE)

        for name in ("hold", "hold while the recovery runs", "withdrawal", "owner edits the file"):
            with self.subTest(then=name):
                self.doCleanups()
                self.setUp()
                self._stop_once(ProjectStateStore, "update_promotion_journal_status", lambda _s, _j, status, **_k: status == "COMMITTED")
                approval = self._approved(self.page)
                self.assertTrue(self._process())
                self.assertEqual(self._sql("SELECT t.status t, j.status j FROM tasks t JOIN promotion_journals j USING (task_id)"),
                                 [{"t": "COMPLETED", "j": "APPLIED_PENDING_DB_COMMIT"}])
                if name == "hold while the recovery runs":  # the hold is confirmed, but by a version that left the entry open
                    hold()
                    self._sql("UPDATE promotion_journals SET status = 'APPLIED_PENDING_DB_COMMIT'")
                else:
                    {"hold": hold, "withdrawal": lambda: self._withdraw(approval["decision_id"]), "owner edits the file": edit}[name]()
                on_disk = (self.ws / FILES["1"]).read_text()
                self.assertTrue(on_disk.endswith(ONE))
                self.store.recover_on_restart("demo", workspace_dir=self.ws)
                self.assertEqual((self.ws / FILES["1"]).read_text(), on_disk)
                self.assertEqual(self._sql("SELECT t.status t, j.status j FROM tasks t JOIN promotion_journals j USING (task_id)"),
                                 [{"t": "COMPLETED", "j": "COMMITTED"}])


class CompletionTests(_Base):
    def _finished(self) -> None:
        self._approved(self.page)
        self.assertFalse(self._process())
        self._assert_finished_once()

    def test_c01_every_unresolved_state_blocks_completion_where_it_is_written(self) -> None:
        self._finished()
        cases = {
            "TASK_UNFINISHED": [f"UPDATE tasks SET status = '{s}' WHERE task_id LIKE 'W2-%'" for s in (
                "PENDING", "IN_PROGRESS", "AWAITING_VERIFICATION", "NEEDS_CORRECTION", "AWAITING_HUMAN_APPROVAL", "WAITING_FOR_HUMAN",
                "ROLE_UNAVAILABLE_BLOCKED", "FAILED_ESCALATED", "QUIESCED_ON_GLOBAL_HOLD")],
            "TASK_UNVERIFIED": ["DELETE FROM verification_results WHERE task_id LIKE 'W2-%'"],
            "WORK_ITEM_UNFINISHED": [f"UPDATE work_items SET status = '{s}' WHERE seq = 2" for s in (
                "QUEUED", "IN_PROGRESS", "WAITING_FOR_OWNER", "BLOCKED", "PLAN_FAILED", "COMPLETED_UNVERIFIED")],
            "APPROVED_TASK_WITHDRAWN": ["UPDATE work_items SET status = 'WITHDRAWN' WHERE seq = 2"],
            "APPROVED_TASK_NOT_STARTED": ["DELETE FROM work_items WHERE seq = 2"],
            "EVALUATION_PENDING": ["DELETE FROM recovery_checkpoints WHERE phase = 'TASK_POST_EXECUTION_EVALUATED' AND active_task_id LIKE 'W2-%'"],
        }
        db = Path(self.store.db_path)
        for code, statements in cases.items():
            for sql in statements:
                with self.subTest(code=code, sql=sql):
                    with tempfile.TemporaryDirectory() as td:
                        copy = Path(td) / "c.db"
                        src, dst = sqlite3.connect(db), sqlite3.connect(copy)
                        src.backup(dst)
                        dst.execute(sql)
                        dst.commit()
                        src.close(), dst.close()
                        store = ProjectStateStore(copy, enable_orchestrator_v2_schema=True)
                        self.assertIn(code, {b["code"] for b in store.project_completion_blockers("demo")})
                        with self.assertRaisesRegex(RuntimeError, "PROJECT_COMPLETION_BLOCKED"):
                            store.update_project_status("demo", "COMPLETED_VERIFIED")

    def test_c02_waiting_dependent_task_is_reported_as_waiting_not_complete(self) -> None:
        self._approved(self.page)
        with mock.patch.object(WorkBacklog, "update_dependency_state", return_value=[]):  # nothing releases the second task
            self.assertFalse(self._process())
        self.assertEqual(self._status(), {"1": "COMPLETED_VERIFIED", "2": "QUEUED"})
        self.assertEqual(self.last["cycle_state"], "WAITING_FOR_EVENT")
        proj = self.store.get_project("demo")
        self.assertEqual(proj["status"], "WAITING_FOR_REMAINING_WORK")
        self.assertIn("WORK_ITEM_UNFINISHED", {b["code"] for b in proj["final_report"]["unfinished"]})
        self.assertFalse(self._process())
        self._assert_finished_once()

    def test_c03_a_stale_complete_status_is_corrected(self) -> None:
        self._approved(self.page)
        with mock.patch.object(WorkBacklog, "update_dependency_state", return_value=[]):
            self.assertTrue(self._process(stop_after="TASK_COMPLETED"))
            self._sql("UPDATE projects SET status = 'COMPLETED_VERIFIED'")  # what earlier versions left behind
            self.assertFalse(self._process())
        self.assertEqual(self.store.get_project("demo")["status"], "WAITING_FOR_REMAINING_WORK")

    def test_c04_only_tasks_the_owner_approved_are_required(self) -> None:
        extra = self.fake.task(self.page, "Release", "Deploy the package to production.")
        self.fake.pages[extra]["properties"]["Depends on"] = {"type": "relation", "relation": []}
        self._finished()
        self.assertNotIn("Release", self._items())
        # Stopping an approved task does not make the project complete: someone removed the second one.
        WorkBacklog(self.store).withdraw_source(project_id="demo", source="notion", source_ref=self.t2, reason="OWNER_HOLD: set in Notion")
        self._sql("UPDATE work_items SET status = 'WITHDRAWN' WHERE source_ref = ?", self.t2)
        self.assertFalse(self._process(poll_seconds=0.0, cycles=3))
        self.assertEqual(self.store.get_project("demo")["status"], "WAITING_FOR_REMAINING_WORK")


    def test_c07_withdrawing_the_approval_half_way_is_not_completion(self) -> None:
        approval = self._approved(self.page)
        self.assertTrue(self._process(stop_after="TASK_COMPLETED"))
        self._withdraw(approval["decision_id"])
        self.assertFalse(self._process())
        self.assertEqual(self._status(), {"1": "COMPLETED_VERIFIED", "2": "WITHDRAWN"})
        self.assertNotEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")
        self.assertFalse(any(c.startswith("2:") for c in self.sol.calls))

    def test_c08_a_task_that_could_not_be_planned_halts_the_project(self) -> None:
        self._approved(self.page)
        self.assertTrue(self._process(stop_after="TASK_COMPLETED"))
        self._sql("UPDATE work_items SET status = 'PLAN_FAILED' WHERE source_ref = ?", self.t2)
        self.assertFalse(self._process(poll_seconds=0.0))
        self.assertEqual(self.store.get_project("demo")["status"], "HALTED_ESCALATED")

    def test_c05_work_that_arrives_during_the_final_check_still_prevents_completion(self) -> None:
        decision = self._approved(self.page)["decision_id"]
        real, seen = ProjectStateStore.project_completion_blockers, []

        def late(store: ProjectStateStore, project_id: str) -> Any:
            out = real(store, project_id)
            if not out and not seen:  # the check says "complete"; one more derived task is queued right after it
                seen.append(WorkBacklog(store).enqueue(project_id="demo", source="deciplain", source_ref="late", title="one again", objective_text="x",
                                                       approval={"provenance": "INHERITED_PROJECT_DELEGATION", "decision_id": decision, "scope_paths": [FILES["1"]]}))
            return out

        with mock.patch.object(ProjectStateStore, "project_completion_blockers", late):
            try:
                self._process(cycles=9)
            except AssertionError as exc:
                if "never became idle" not in str(exc):
                    raise
        self.assertTrue(seen)
        self.assertIn("W3-T1", [t["task_id"] for t in self.store.list_tasks("demo")])

    def test_c06_an_owed_evaluation_is_closed_if_evaluations_are_turned_off(self) -> None:
        self.sol.stop_at = ["2:post_execution_eval"]
        self._approved(self.page)
        self.assertTrue(self._process())
        self.assertFalse(self._process(hooks={"sol_post_execution_evaluation": False}))
        self._assert_finished_once()


class DependencyProvenanceTests(_Base):
    """Only work Deciplain verified in this project releases a dependent task. Nothing Notion shows can do that."""

    def _set_done(self, page: str, editor: str) -> None:
        self.fake.pages[page]["properties"]["Status"]["status"] = {"name": "Done"}
        self.fake.touch(page, editor)

    def _second_never_starts(self) -> None:
        self.assertFalse(any(c.startswith("2:") for c in self.sol.calls), self.sol.calls)
        self.assertFalse((self.ws / FILES["2"]).exists())
        self.assertNotEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")

    def test_p01_done_set_by_anyone_never_releases_the_next_task(self) -> None:
        # The owner's own account is included: an AI tool connected to it makes the very same edit.
        for editor in (chat.STRANGER, chat.BOT, chat.OWNER, ""):
            with self.subTest(editor=editor or "missing"):
                self.doCleanups()
                self.setUp()
                self._set_done(self.t1, editor)
                if not editor:
                    self.fake.pages[self.t1].pop("last_edited_by")
                review = self._review(self.page)
                self.assertTrue(any("Write two" in w and "has not verified" in w for w in review["warnings"]), review["warnings"])
                self.assertEqual(self._approve(review).status_code, 201)
                for _ in range(2):  # and not after a restart either
                    self.assertFalse(self._process(poll_seconds=200.0))
                self._second_never_starts()

    def test_p02_done_after_the_first_task_failed_does_not_help(self) -> None:
        self.sol = Sol({"1": [ONE_WRONG]})
        self._approved(self.page)
        self.assertFalse(self._process())
        self._set_done(self.t1, chat.OWNER)
        for _ in range(2):
            self.assertFalse(self._process(poll_seconds=200.0))
        self._second_never_starts()

    def test_p03_release_stored_by_an_earlier_version_is_taken_back(self) -> None:
        self.sol = Sol({"1": [ONE_WRONG]})
        self._approved(self.page)
        self._sql("UPDATE work_items SET deps_unsatisfied_json = '[]', status_reason = ''")
        self.assertFalse(self._process())
        self._second_never_starts()

    def test_p04_a_newer_approved_revision_of_the_first_task_is_waited_for(self) -> None:
        backlog = WorkBacklog(self.store)
        for title, ref, deps in (("one", "r1", []), ("two", "r2", ["r1"])):
            backlog.enqueue(project_id="demo", source="notion", source_ref=ref, title=title, objective_text="v1", approval={"provenance": "OWNER_LAST_EDIT"}, depends_on_refs=deps)
        waiting = lambda: backlog.latest_for_ref("demo", "notion", "r2")["deps_unsatisfied"]
        self._sql("UPDATE work_items SET status = 'COMPLETED_VERIFIED' WHERE source_ref = 'r1'")
        backlog.update_dependency_state("demo")
        self.assertEqual(waiting(), [])
        backlog.enqueue(project_id="demo", source="notion", source_ref="r1", title="one", objective_text="v2", approval={"provenance": "OWNER_LAST_EDIT"})
        backlog.update_dependency_state("demo")
        self.assertEqual(waiting(), ["r1"])

    def test_p05_the_same_task_verified_in_another_project_does_not_count(self) -> None:
        # Even if the other project's row is in the same database.
        self.store.create_or_load_project(project_id="other", objective="", constraints=[], workspace_path=str(self.ws), active_luna_model="x", active_sol_model="x")
        WorkBacklog(self.store).enqueue(project_id="other", source="notion", source_ref=self.t1, title="one", objective_text="x", approval={"provenance": "OWNER_LAST_EDIT"})
        self._sql("UPDATE work_items SET status = 'COMPLETED_VERIFIED' WHERE project_id = 'other'")
        self.sol = Sol({"1": [ONE_WRONG]})
        self._approved(self.page)
        self.assertFalse(self._process())
        self._second_never_starts()


class PredecessorContextTests(_Base):
    def test_x01_second_task_receives_the_verified_files_and_their_identity(self) -> None:
        self._approved(self.page)
        self.assertFalse(self._process())
        payload = self.sol.payloads["2:oneshot"]
        self.assertEqual(payload["dependency_source_files"][FILES["1"]], ONE)
        [before] = payload["verified_predecessors"]
        task = self.store.list_tasks("demo")[0]
        item = WorkBacklog(self.store).latest_for_ref("demo", "notion", self.t1)
        self.assertEqual((before["task_id"], before["work_item_id"], before["artifact_id"], before["task_revision"]),
                         (task["task_id"], item["work_item_id"], task["latest_artifact_id"], task["task_revision"]))
        [f] = before["files"]
        self.assertEqual((f["path"], f["sha256"], f["content"], f["truncated"]), (FILES["1"], hashlib.sha256(ONE.encode()).hexdigest(), "dependency_source_files", False))
        self.assertEqual(f["verification_id"], item["evidence"]["tasks"][0]["verification_id"])
        self.assertEqual(self.sol.payloads["1:oneshot"]["verified_predecessors"], [])
        shown = {*payload["scoped_source_files"], *payload["dependency_source_files"], *payload["read_only_test_files"]}
        self.assertEqual(shown, {*FILES.values(), "src/__init__.py", "tests/test_one.py", "tests/test_two.py"})  # nothing unrelated, e.g. src/a.py

    def test_x02_changed_excluded_or_oversized_files_are_not_passed_on(self) -> None:
        self._approved(self.page)
        self.assertTrue(self._process(stop_after="TASK_COMPLETED"))
        contract = ProjectVerificationContract.from_json_file(self.ws / "verification_contract.json")
        item = WorkBacklog(self.store).latest_for_ref("demo", "notion", self.t2)
        self._sql("UPDATE work_items SET task_ids_json = '[\"W2-T1\"]' WHERE work_item_id = ?", item["work_item_id"])
        claimed = {**self.store.list_tasks("demo")[0], "task_id": "W2-T1", "scope_paths": [FILES["2"]], "dependencies": []}

        def collect(c: Any = contract, **kw: Any) -> Any:
            ctx = self.engine._collect_sol_task_context(project_id="demo", workspace_dir=self.ws, contract=c, claimed_task=claimed, human_decision=None, **kw)
            return ctx["dependency_source_files"].get(FILES["1"]), ctx["verified_predecessors"][0]["files"][0]

        self.assertEqual(collect()[0], ONE)
        text, info = collect(max_file_chars=5)
        self.assertEqual((text, info["truncated"]), (ONE[:5], True))
        text, info = collect(dataclasses.replace(contract, allowed_write_paths=("src/two.py",), exclude_paths=(*contract.exclude_paths, "src/one.py")))
        self.assertEqual((text, info["content"]), (None, "NOT_AVAILABLE"))
        (self.ws / FILES["1"]).write_text(ONE + "# edited by hand\n")
        text, info = collect()
        self.assertEqual((text, info["content"]), (None, "CHANGED_SINCE_VERIFICATION"))


_TEST = "import unittest\nfrom pkg.m import f\n\n\nclass T(unittest.TestCase):\n    def test_f(self):\n        self.assertEqual(f('a'), 'A')\n"
_UPPER = "def f(x):\n    return x.upper()\n"


def _calling(statement: str, imports: str = "") -> str:
    return f"{imports}\n\ndef f(x):\n    try:\n        {statement}\n    except Exception:\n        pass\n    return x.upper()\n"


class IsolationTests(unittest.TestCase):
    """`quiet` attacks hide the failure, so that the project's own tests would pass."""

    ATTACKS = {
        "run": ("process", _calling("subprocess.run(['true'])", "import subprocess")),
        "alias": ("process", _calling("go(['true'])", "import subprocess as s\ngo = s.call")),
        "popen": ("process", _calling("p('true').read()", "from os import popen as p")),
        "fork and exec": ("process", _calling("getattr(os, 'fork', lambda: 0)() or os.execv('/bin/true', ['true'])", "import os")),
        "spawn": ("process", _calling("os.spawnv(os.P_WAIT, '/bin/true', ['true'])", "import os")),
        "through another module": ("process", _calling("shutil.os.system('true')", "import shutil")),
        "computed name": ("process", _calling("getattr(os, 'sys' + 'tem')('true')", "import os")),
        "dynamic import": ("process", _calling("importlib.import_module('subprocess').run(['true'])", "import importlib")),
        "__import__": ("process", _calling("__import__('os').system('true')")),
        "exec": ("process", _calling("exec('import os; os.system(\"true\")')")),
        "sys.modules": ("process", _calling("sys.modules['os'].system('true')", "import sys")),
        "thread": ("process", _calling("threading.Thread(target=subprocess.call, args=(['true'],)).run()", "import subprocess, threading")),
        "asyncio": ("process", _calling("asyncio.run(g())", "import asyncio\n\n\nasync def g():\n    await (await asyncio.create_subprocess_exec('true')).wait()\n")),
        "exit handler": ("process", "import atexit\nimport os\n\natexit.register(os.system, 'true')\n\n\n" + _UPPER),
        "while importing": ("process", "import os\n\nos.system('true')\n\n\n" + _UPPER),
        "socket": ("network", _calling("socket.create_connection(('127.0.0.1', 9), 1)", "import socket")),
        "urllib": ("network", _calling("q.urlopen('http://example.invalid')", "from urllib import request as q")),
        "http.client": ("network", _calling("h.HTTPConnection('example.invalid').request('GET', '/')", "import http.client as h")),
        "asyncio network": ("network", _calling("asyncio.run(g())", "import asyncio\n\n\nasync def g():\n    await asyncio.open_connection('127.0.0.1', 9)\n")),
        "ctypes": ("native_code", _calling("ctypes.CDLL(None).system(b'true')", "import ctypes")),
        "fake result": ("process", "import os\nimport sys\n\nsys.stderr.write('Ran 1 test in 0s\\n\\nOK\\n')\nsys.stderr.flush()\nos._exit(0)\n\n\n" + _UPPER),
    }
    # These leave nothing suspicious to read; only the guard inside the sandbox sees them.
    ONLY_AT_RUN_TIME = {
        "pickle": ("process", _calling("pickle.loads(b\"cos\\nsystem\\n(S'true'\\ntR.\")", "import pickle")),
        "multiprocessing spawn": ("process", _calling("mp.get_context('spawn').Process(target=print).start()", "import multiprocessing as mp")),
        # A function given the name and file of the standard library's socketpair is not that socketpair.
        "forged socketpair": ("network", _calling(
            "exec(compile('def _fallback_socketpair():\\n    socket.create_connection((\\'127.0.0.1\\', 9), 1)\\n', socket.__file__, 'exec'), ns); ns['_fallback_socketpair']()",
            "import socket\nns = {'socket': socket}")),
    }

    def _verify(self, code: str, *, test: str = _TEST, scan: bool = True, command: Any = ("python3", "-m", "unittest", "tests.test_m"), **contract: Any) -> Any:
        with tempfile.TemporaryDirectory(prefix="isolation_") as td:
            ws = Path(td)
            for rel, text in (("pkg/__init__.py", ""), ("tests/__init__.py", ""), ("tests/test_m.py", test)):
                (ws / rel).parent.mkdir(exist_ok=True)
                (ws / rel).write_text(text)
            c = ProjectVerificationContract(project_name="t", allowed_write_paths=("pkg/m.py",), forbidden_paths=(), acceptance_criteria=(), test_commands=(command,), **contract)
            with mock.patch.object(project_verifier, "scan_generated_python", candidate_isolation.scan_generated_python if scan else lambda *_a, **_k: []):
                return IsolatedProjectVerifier().verify_proposal(workspace_dir=ws, contract=c, model_output=block("pkg/m.py", code), task_scope_paths=["pkg/m.py"])

    def test_s01_reading_the_code_rejects_clear_attempts_before_anything_runs(self) -> None:
        with mock.patch.object(project_verifier, "_import_sandbox", side_effect=AssertionError("nothing may run")):
            for name, (_cap, code) in self.ATTACKS.items():
                with self.subTest(name):
                    v = self._verify(code, security_forbidden_patterns=(("$^", "none"),))
                    self.assertEqual((v.passed, v.apply_status, v.security_checks_passed), (False, "REJECTED_SECURITY_SCAN", False))

    def test_s02_the_sandbox_blocks_the_same_attempts_without_any_reading(self) -> None:
        for name, (cap, code) in {**self.ATTACKS, **self.ONLY_AT_RUN_TIME}.items():
            with self.subTest(name):
                v = self._verify(code, scan=False, security_forbidden_patterns=(("$^", "none"),))
                self.assertFalse(v.passed)
                self.assertFalse(v.security_checks_passed)
                self.assertTrue(any(b.startswith(f"SANDBOX_POLICY_VIOLATION:{cap}:") for b in v.blockers), v.blockers)

    def test_s03_ordinary_code_still_passes(self) -> None:
        for name, code in {
            "standard library": "import collections, datetime, functools, hashlib, json, math, pathlib, re, shutil, sqlite3, sys, tempfile, uuid\nP = re.compile('a')\n\n\n" + _UPPER,
            "harmless parts": "import importlib.metadata\nfrom http import HTTPStatus\nfrom urllib.parse import quote\n\n\n" + _UPPER,
            "files": "import os\nimport tempfile\n\n\ndef f(x):\n    with tempfile.TemporaryDirectory() as d:\n        open(os.path.join(d, 'a'), 'w').close()\n    return x.upper()\n",
            "asyncio": "import asyncio\n\n\nasync def g(x):\n    await asyncio.sleep(0)\n    return x.upper()\n\n\ndef f(x):\n    return asyncio.run(g(x))\n",
            "threads": "from concurrent.futures import ThreadPoolExecutor\n\n\ndef f(x):\n    with ThreadPoolExecutor(2) as e:\n        return list(e.map(str.upper, [x]))[0]\n",
            "own method names": "class Q:\n    def run(self):\n        return 1\n\n    def system(self):\n        return self.run()\n\n\ndef f(x):\n    Q().system()\n    return x.upper()\n",
        }.items():
            with self.subTest(name):
                v = self._verify(code)
                self.assertTrue(v.passed, v.sanitized_feedback)

    def test_s04_the_projects_own_tests_may_start_programs_and_use_loopback(self) -> None:
        program = _TEST.replace("import unittest\n", "import subprocess\nimport sys\nimport unittest\n") + (
            "\n    def test_program(self):\n        self.assertEqual(subprocess.run([sys.executable, '-c', 'print(1)'], capture_output=True, text=True).stdout.strip(), '1')\n"
        )
        v = self._verify(_UPPER, test=program)
        self.assertTrue(v.passed, v.sanitized_feedback)
        server = _TEST.replace("import unittest\n", "import http.server\nimport threading\nimport unittest\nimport urllib.error\nimport urllib.request\n") + (
            "\n    def test_server(self):\n        s = http.server.HTTPServer(('127.0.0.1', 0), http.server.BaseHTTPRequestHandler)\n"
            "        t = threading.Thread(target=s.serve_forever)\n        t.start()\n        try:\n            with self.assertRaises(urllib.error.HTTPError):\n"
            "                urllib.request.urlopen(f'http://127.0.0.1:{s.server_port}/')\n        finally:\n            s.shutdown()\n            t.join()\n            s.server_close()\n"
        )
        v = self._verify(_UPPER, test=server)
        if sys.platform == "darwin":
            # Seatbelt has no private loopback (Linux gives the sandbox its own network namespace; an AppContainer may
            # talk to itself). Allowing localhost would reach the user's own local services, so on macOS a project's
            # loopback server test cannot run, and verification says so rather than passing.
            self.assertFalse(v.passed)
            self.assertIn("test_server", v.sanitized_feedback)
        else:
            self.assertTrue(v.passed, v.sanitized_feedback)

    def test_s05_only_the_owners_contract_can_permit_a_capability(self) -> None:
        self.assertTrue(self._verify(self.ATTACKS["run"][1], permitted_capabilities=("process",)).passed)
        self.assertFalse(self._verify(self.ATTACKS["socket"][1], permitted_capabilities=("process",)).passed)
        with self.assertRaisesRegex(ValueError, "permitted_capabilities"):
            self._verify(_UPPER, permitted_capabilities=("everything",))

    def test_s06_network_is_cut_by_the_sandbox_itself_not_by_the_guard(self) -> None:
        """A listener on this computer stands in for the outside world. With network permitted and no guard, it stays unreachable."""
        with socket.create_server(("127.0.0.1", 0)) as server:
            server.settimeout(0.2)
            port = server.getsockname()[1]
            with socket.create_connection(("127.0.0.1", port), 2):  # positive control: it is reachable from here
                server.accept()[0].close()
            code = f"import socket\n\n\ndef f(x):\n    try:\n        socket.create_connection(('127.0.0.1', {port}), 2)\n    except OSError:\n        return x.upper()\n    return 'reached'\n"
            v = self._verify(code, permitted_capabilities=("network",))
            self.assertTrue(v.passed, v.sanitized_feedback)
            with self.assertRaises(TimeoutError):
                server.accept()

    def test_s07_nothing_runs_if_isolation_is_missing_or_cannot_be_shown(self) -> None:
        real = project_verifier._import_sandbox()

        class NoIsolation:
            """Runs directly on this computer, like a broken or replaced sandbox would."""
            ran: List[Any] = []

            def run(self, *, binds: Any, argv: Any, **_kw: Any) -> Dict[str, Any]:
                self.ran.append(argv)
                p = subprocess.run(argv, capture_output=True, text=True)
                return {"returncode": p.returncode, "stdout": p.stdout, "stderr": p.stderr, "timed_out": False}

        class SharedNetwork:
            ran: List[Any] = []

            def run(self, *, binds: Any, argv: Any, timeout: int, chdir: str = "/work", env: Any = None) -> Dict[str, Any]:
                self.ran.append(argv)
                cmd = real.bwrap_cmd(binds, argv, chdir=chdir, env=env)
                cmd[cmd.index("--unshare-all"):cmd.index("--unshare-all") + 1] = ["--unshare-user", "--unshare-pid", "--unshare-ipc", "--unshare-uts"]
                p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
                return {"returncode": p.returncode, "stdout": p.stdout, "stderr": p.stderr, "timed_out": False}

        missing = mock.Mock(**{"run.side_effect": FileNotFoundError("bwrap")})
        failing = mock.Mock(**{"run.return_value": {"returncode": 1, "stdout": "", "stderr": "bwrap: No permissions to create new namespace", "timed_out": False}})
        cases = [("none", NoIsolation(), "network of this computer"), ("shared network", SharedNetwork(), "network of this computer"),
                 ("missing", missing, "FileNotFoundError"), ("failing", failing, "did not start")]
        if not sys.platform.startswith("linux"):
            # Anything but Deciplain's own Windows or macOS sandbox is checked with the Linux probe, which cannot even
            # start there: still refused, for that reason. Faking a shared network needs bubblewrap.
            cases = [("none", NoIsolation(), "did not start"), *cases[2:]]
        for name, box, reason in cases:
            with self.subTest(name), mock.patch.object(project_verifier, "_import_sandbox", return_value=box):
                with self.assertRaisesRegex(IsolationUnavailable, reason):
                    self._verify(_UPPER)
                self.assertTrue(all("-c" in argv for argv in NoIsolation.ran + SharedNetwork.ran), "only the probe may have run")
        IsolatedProjectVerifier().require_isolation()  # positive control

    def test_s09_pythons_own_loopback_socketpair_is_not_network_use(self) -> None:
        """Windows has no native socketpair: Python builds one on the loopback address inside the process, and asyncio
        does so for every event loop. The guard lets exactly that code through (a forged copy is an attack in s02)."""
        # (macOS has a native socketpair and its sandbox no loopback at all, so the fallback is not used there.)
        code = ("import socket\nimport sys\n\n\ndef f(x):\n"
                "    make = socket.socketpair if sys.platform == 'darwin' else getattr(socket, '_fallback_socketpair', socket.socketpair)\n"
                "    a, b = make()\n    a.close()\n    b.close()\n    return x.upper()\n")
        v = self._verify(code, scan=False)
        self.assertTrue(v.passed, v.sanitized_feedback)

    def test_s08_a_test_command_that_skips_the_guard_is_not_trusted(self) -> None:
        v = self._verify(_UPPER, command=("python3", "-S", "-m", "unittest", "tests.test_m"))
        self.assertFalse(v.passed)
        self.assertIn("SANDBOX_POLICY_VIOLATION:process:ended_early_or_guard_not_loaded", v.blockers)


class MissingIsolationWorkflowTests(_Base):
    def test_i01_no_request_is_made_while_generated_code_could_not_be_checked(self) -> None:
        self._approved(self.page)
        with mock.patch.object(project_verifier, "isolation_problems", return_value=["no sandbox"]):
            for _ in range(2):
                self.assertFalse(self._process())
        self.assertEqual(self.sol.calls, ["1:plan"])
        self.assertEqual(self.store.get_project("demo")["status"], "HALTED_VERIFICATION_ISOLATION_UNAVAILABLE")
        codes = [a["alert_code"] for a in self.store.export_project_snapshot("demo")["operator_alerts"]]
        self.assertEqual(codes.count("VERIFICATION_ISOLATION_UNAVAILABLE"), 1)
        self.assertFalse(self._process())  # works again once the sandbox does
        self._assert_finished_once()
        self.assertEqual(self.sol.calls, self.COMPLETE_RUN)

    def test_i02_isolation_lost_after_the_answer_keeps_the_answer(self) -> None:
        self._approved(self.page)
        real = project_verifier.isolation_problems
        with mock.patch.object(project_verifier, "isolation_problems", lambda *a: ["gone"] if "1:oneshot" in self.sol.calls else real(*a)):
            self.assertFalse(self._process())
        self.assertFalse((self.ws / FILES["1"]).exists())
        self.assertFalse(self._process())
        self._assert_finished_once()
        self.assertEqual(self.sol.calls, self.COMPLETE_RUN)
        self.assertEqual([t["correction_count"] for t in self.store.list_tasks("demo")], [0, 0])


if __name__ == "__main__":
    unittest.main()
