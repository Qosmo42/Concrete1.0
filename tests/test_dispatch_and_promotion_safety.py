"""Offline race tests for two safety rules.

1. A paid request with an unknown charge forbids the next automatic request, checked at the moment of sending.
   The real live transport and billing classifier talk to a local HTTP mock, and the mock counts every request.
2. Withdrawing an approval and writing verified files happen in one order, across threads and real processes.
3. A project hold is reported as active only once no file write can follow it. Until then it is 'requested'.
4. Work from Notion is written only if the task and the project still read as approved, checked under the promotion lock.

No network, no paid model call, no external agent.
"""

from __future__ import annotations

import dataclasses
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from typing import Any, Callable, Dict, List, Optional, Tuple
from unittest import mock

from tests.synthetic_fixtures import synthetic_system_config
from integration.live_floodgate_transport import LiveFloodgateWorkflowTransport, build_frozen_reference_verified_tariffs
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_project_execution_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.notion_integration import NotionProjectSync, NotionStateStore
from integration.project_approval import ProjectApprovalStore
from integration.project_store import ApprovalLockBusyError, ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract, ProjectVerificationResult
from integration.workflow_engine import LunaSolWorkflowEngine, ProjectApprovalEnded, UnresolvedPaidLiability
from tests import test_phase2c_live_local_readiness as _live_harness
from tests import test_project_chat_approval as _chat_harness
from tests.test_notion_intake_backlog import OWNER, STRANGER

REPO = Path(__file__).resolve().parents[1]
HALTED = "HALTED_UNRESOLVED_FINANCIAL_LIABILITY"
API = _chat_harness.API
NO_PROOF = {"status": 503, "json_body": {"error": {"message": "overloaded"}}}
ZERO_PROOF = {"status": 503, "json_body": {"error": {"message": "overloaded"}, "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}}}
NEW_FILES = {"src/a.py": "def a():\n    return 2\n", "src/b.py": "B = 2\n"}


class _FilesVerifier(IsolatedProjectVerifier):
    """Passes without running tests, but returns real files, so the real promotion code writes them."""

    def verify_proposal(self, **_kw: Any) -> ProjectVerificationResult:
        return ProjectVerificationResult(passed=True, apply_status="APPLIED", extracted_files=dict(NEW_FILES), test_passed_count=3,
                                         test_total_count=3, regression_count=0, security_checks_passed=True, blockers=(),
                                         sanitized_feedback="offline pass", details={})


class _Crash(BaseException):
    """Stands for a process that died: no handler for ordinary errors may catch it."""


class DispatchLiabilityTests(unittest.TestCase):
    def setUp(self) -> None:
        env = mock.patch.dict(os.environ, {"LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS": "1"})
        env.start()
        self.addCleanup(env.stop)
        td = tempfile.TemporaryDirectory(prefix="dispatch_safety_")
        self.addCleanup(td.cleanup)
        self.root = Path(td.name)
        self.ws = self.root / "ws"
        (self.ws / "src").mkdir(parents=True)
        (self.ws / "src" / "a.py").write_text("def a():\n    return 1\n", encoding="utf-8")
        (self.ws / "verification_contract.json").write_text(json.dumps({
            "project_name": "demo", "allowed_write_paths": ["src/"], "forbidden_paths": ["tests/"], "acceptance_criteria": ["ok"],
            "test_commands": [["python3", "-m", "unittest"]], "human_authorization_triggers": {},
        }), encoding="utf-8")
        self.contract = ProjectVerificationContract.from_json_file(self.ws / "verification_contract.json")
        self.cfg = synthetic_system_config()
        self.boundary = TrustedLocalOperatorBoundary(self.root / "operator.key")
        self.boundary.ensure_key_initialized()
        self.db = self.root / "orchestrator.db"
        self.store = self._store()
        self.store.create_or_load_project(project_id="demo", objective="Build it.", constraints=[], workspace_path=str(self.ws),
                                          active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id)
        self.policy = self.store.save_project_execution_policy(create_signed_project_execution_policy(
            boundary=self.boundary, frozen_config=self.cfg, project_id="demo", workspace_dir=self.ws,
            approved_actions=["conversation", "plan", "plan_correction", "oneshot", "correction", "post_execution_eval"],
            approved_external_agents=[],
            owner_proof=self.boundary.issue_proof(actor_id="owner", action="create_project_execution_policy", target_id="demo")))
        self._sync_grants()
        self.failures: Dict[str, List[Dict[str, Any]]] = {}
        self.posts: List[str] = []
        self.srv = _live_harness._LocalMockFloodgateServer(self._provider)
        self.srv.__enter__()
        self.addCleanup(self.srv.__exit__, None, None, None)
        self.sleeps: List[float] = []

    def _store(self) -> ProjectStateStore:
        return ProjectStateStore(self.db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)

    def _sync_grants(self) -> None:
        sync_grants_from_active_project_policy(store=self.store, boundary=self.boundary, frozen_config=self.cfg, project_id="demo",
                                               workspace_dir=self.ws)

    def _provider(self, _idx: int, req: Dict[str, Any]) -> Dict[str, Any]:
        system = req["body"]["messages"][0]["content"]
        if "Principal Intelligence and software architect" in system:
            turn, text = "plan", json.dumps({"project_analysis": "x", "tasks": [{
                "task_id": "T1", "title": "Do it", "description": "Do it.", "assigned_role": "sol", "dependencies": [],
                "scope_paths": ["src/"], "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None}]})
        elif "post-execution evaluation" in system:
            turn, text = "eval", json.dumps({"evaluated_task_id": "T1", "outcome_assessment": "passed", "next_step_decision": "complete_project",
                                             "recommended_next_task_id": None, "summary": "ok", "owner_message": "done"})
        elif "implementing a scoped task" in system:
            turn, text = "oneshot", "### FILE: src/a.py\n```python\ndef a():\n    return 2\n```\n"
        else:
            turn, text = "chat", "hello"
        self.posts.append(turn)
        if self.failures.get(turn):
            return self.failures[turn].pop(0)
        return {"status": 200, "mode": "sse", "sse_chunks": _live_harness._make_chat_sse_chunks(req["body"]["model"], text)}

    def _transport(self, store: Optional[ProjectStateStore] = None, *, res_db: str = "res.db", **kw: Any) -> LiveFloodgateWorkflowTransport:
        return LiveFloodgateWorkflowTransport(
            project_id="demo", workspace_dir=self.ws, frozen_config=self.cfg, project_store=store or self.store,
            reservation_db_path=self.root / res_db, operator_boundary=self.boundary, api_key=_live_harness.MOCK_API_KEY,
            base_url=self.srv.base_url, verified_tariffs=build_frozen_reference_verified_tariffs(), **kw)

    def _engine(self, store: Optional[ProjectStateStore] = None, **kw: Any) -> LunaSolWorkflowEngine:
        store = store or self.store
        return LunaSolWorkflowEngine(config=self.cfg, store=store, transport=self._transport(store, **kw), verifier=_FilesVerifier(),
                                     replay_only=False, allow_authorized_live_project_dispatch=True, operator_boundary=self.boundary,
                                     require_trusted_operator_proof=True, sleep_fn=self.sleeps.append)

    def _steps(self, engine: LunaSolWorkflowEngine, n: int = 1) -> List[Dict[str, Any]]:
        out = []
        for _ in range(n):
            self._sync_grants()  # as the worker does before every cycle
            out.append(engine.execute_single_step(project_id="demo", workspace_dir=self.ws, contract=self.contract))
        return out

    def _restarted(self) -> Tuple[LunaSolWorkflowEngine, Dict[str, Any]]:
        store = self._store()
        return self._engine(store), store.recover_on_restart("demo", workspace_dir=self.ws)

    def _statuses(self) -> List[str]:
        return [o["outcome_status"] for o in self.store.list_external_outcomes("demo")]

    def _alerts(self) -> List[Dict[str, Any]]:
        return [a for a in self.store.export_project_snapshot("demo")["operator_alerts"] if a["alert_code"] == "UNRESOLVED_FINANCIAL_LIABILITY_GUARD"]

    def _settle(self, outcome_id: str, status: str = "RECONCILED_ZERO_COST") -> None:
        self.store.reconcile_external_outcome(outcome_id=outcome_id, reconciled_status=status, reconciled_by="owner", actual_billed_micro_usd=0)

    def _invoke(self, transport: LiveFloodgateWorkflowTransport, turn: str = "plan", attempt: int = 1, **payload: Any) -> Any:
        return transport.invoke(role="sol", model=self.cfg.sol.primary, turn_type=turn, task_id=None, attempt_index=attempt,
                                prompt_payload={"objective": "x", "system_prompt": "s", "user_prompt": "u", **payload})

    def test_01_503_with_unknown_charge_allows_no_second_request_not_even_after_restarts(self) -> None:
        for turn in ("oneshot", "plan"):
            with self.subTest(turn=turn):
                self.failures = {turn: [NO_PROOF] * 9}
                res = self._steps(self._engine())[0]
                self.assertEqual((res["action"], res["status"]), ("HALTED", HALTED))
                self.assertEqual(self.posts.count(turn), 1)
                self.assertEqual(self.sleeps, [])  # it did not even start waiting for a retry
                self.assertEqual(self._statuses().count("UNRESOLVED_LIABILITY"), 1)
                for _ in range(3):  # each time: new process state, recovery, several cycles
                    engine, _rec = self._restarted()
                    self.assertEqual({r["status"] for r in self._steps(engine, 2)}, {HALTED})
                self.assertEqual(self.posts.count(turn), 1)
                self.assertEqual(self._statuses().count("UNRESOLVED_LIABILITY"), 1)
                self.assertEqual(self.store.get_project("demo")["status"], HALTED)
                self.assertEqual(len(self._alerts()), 1)
                self.assertIn("may or may not have been billed", self._alerts()[0]["summary"])
                self.assertIn("return 1", (self.ws / "src" / "a.py").read_text())
                self.tearDown(); self.doCleanups(); self.setUp()

    def test_02_proven_unbilled_503s_keep_the_frozen_three_attempts(self) -> None:
        self.failures = {"oneshot": [ZERO_PROOF] * 2}
        self.assertEqual(self._steps(self._engine())[0]["action"], "TASK_COMPLETED")
        self.assertEqual(self.posts.count("oneshot"), 3)
        self.assertEqual(self.sleeps, [15.0, 30.0])
        self.assertEqual(self._statuses().count("RECONCILED_ZERO_COST"), 2)
        self.assertNotIn("UNRESOLVED_LIABILITY", self._statuses())
        self.assertEqual((self.ws / "src" / "a.py").read_text(), NEW_FILES["src/a.py"])
        self.tearDown(); self.doCleanups(); self.setUp()
        self.failures = {"oneshot": [ZERO_PROOF] * 9}
        self._steps(self._engine(), 1)
        self._steps(self._restarted()[0], 2)
        self.assertEqual(self.posts.count("oneshot"), 3)  # never a fourth, and no other model for Sol
        self.assertEqual(len(self.store.list_model_incidents("demo")), 1)

    def test_03_unknown_charge_on_the_second_attempt_stops_the_third(self) -> None:
        self.failures = {"oneshot": [ZERO_PROOF, NO_PROOF]}
        self.assertEqual(self._steps(self._engine())[0]["status"], HALTED)
        self.assertEqual(self.posts.count("oneshot"), 2)

    def test_04_after_a_person_settles_the_charge_the_next_attempt_number_follows(self) -> None:
        self.failures = {"oneshot": [NO_PROOF, ZERO_PROOF, ZERO_PROOF, ZERO_PROOF]}
        self._steps(self._engine())
        self._settle(self.store.list_blocking_liabilities("demo")[0])
        self._steps(self._restarted()[0], 3)
        self.assertEqual(self.posts.count("oneshot"), 3)  # 1 before + 2 after: the limit of three is not restarted
        self.assertEqual(len(self.store.list_model_incidents("demo")), 1)

    def test_05_a_charge_that_becomes_unknown_just_before_sending_still_blocks(self) -> None:
        """Another process records it after every early check has passed."""
        script = ("import sys; from integration.project_store import ProjectStateStore as S; "
                  "S(sys.argv[1], enable_orchestrator_v2_schema=True, enforce_private_mode=True).record_external_outcome("
                  "project_id='demo', task_id=None, role='sol', model_id='glm-5.4', attempt_id='other', "
                  "outcome_status='UNRESOLVED_LIABILITY', reserved_micro_usd=1000, details={'dispatched_to_network': True})")

        def other_process(_info: Dict[str, Any]) -> None:
            subprocess.run([sys.executable, "-c", script, str(self.db)], cwd=REPO, check=True)

        tr = self._transport(pre_post_hook=other_process)
        with self.assertRaises(UnresolvedPaidLiability):
            self._invoke(tr)
        self.assertEqual((self.posts, tr.dispatched_http_calls), ([], 0))
        self.assertEqual(sorted(self._statuses()), ["RECONCILED_ZERO_COST", "UNRESOLVED_LIABILITY"])
        self.assertEqual([r["status"] for r in tr.reservation_db.get_spending_reservations()], ["RELEASED"])

    def test_06_permission_ending_just_before_sending_blocks(self) -> None:
        def revoke_policy() -> None:
            self.store.update_project_execution_policy_status(self.policy["policy_id"], "REVOKED")

        def revoke_grant() -> None:
            g = self.store.get_active_live_project_authorization("demo", grant_category="workflow")
            self.store.update_live_project_authorization_status(g["grant_id"], "REVOKED")

        def pause() -> None:
            self.store.set_operator_run_state("demo", "PAUSED")

        for name, change in (("policy", revoke_policy), ("grant", revoke_grant), ("pause", pause)):
            with self.subTest(name):
                tr = self._transport(pre_post_hook=lambda _i: change())
                with self.assertRaises(LiveAuthorizationError):
                    self._invoke(tr)
                self.assertEqual((self.posts, self._statuses()), ([], ["RECONCILED_ZERO_COST"]))
                self.tearDown(); self.doCleanups(); self.setUp()
        with self.subTest("owner approval"):  # the engine's own check is asked again by the transport
            def withdrawn() -> None:
                raise ProjectApprovalEnded("APPROVAL_REVOKED")

            with self.assertRaises(ProjectApprovalEnded):
                self._transport().invoke(role="sol", model=self.cfg.sol.primary, turn_type="plan", task_id=None, attempt_index=1,
                                         prompt_payload={"objective": "x"}, authorize_dispatch=withdrawn)
            self.assertEqual((self.posts, self._statuses()), ([], ["RECONCILED_ZERO_COST"]))

    def test_07_simultaneous_senders_cannot_both_pass_the_check(self) -> None:
        """All of them have passed every early check and wait at the same point; only one request leaves."""
        n = 6
        self.failures = {"plan": [NO_PROOF] * n}
        gate = threading.Barrier(n)
        results: List[BaseException] = []

        def send(i: int) -> None:
            # An own store and reservation database each, as separate processes would have.
            tr = self._transport(self._store(), res_db=f"res_{i}.db", pre_post_hook=lambda _i: gate.wait(timeout=30) and None)
            try:
                self._invoke(tr, attempt=i + 1)
            except BaseException as exc:
                results.append(exc)

        threads = [threading.Thread(target=send, args=(i,)) for i in range(n)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(60)
        self.assertEqual(self.posts, ["plan"])
        self.assertEqual(sum(isinstance(e, UnresolvedPaidLiability) for e in results), n - 1, results)
        self.assertEqual(sorted(self._statuses()), ["RECONCILED_ZERO_COST"] * (n - 1) + ["UNRESOLVED_LIABILITY"])

    def test_08_crash_after_sending_blocks_before_and_after_recovery(self) -> None:
        def die(_info: Dict[str, Any]) -> None:
            raise _Crash()

        with self.assertRaises(_Crash):
            self._steps(self._engine(post_post_hook=die))
        self.assertEqual((self.posts, self._statuses()), (["plan"], ["DISPATCH_PENDING"]))
        self.assertEqual(len(self.store.list_blocking_liabilities("demo")), 1)  # even if nobody ran the recovery
        self.assertEqual(self._steps(self._engine())[0]["status"], HALTED)
        engine, rec = self._restarted()
        self.assertEqual(len(rec["promoted_crash_liabilities"]), 1)
        self.assertEqual({r["status"] for r in self._steps(engine, 2)}, {HALTED})
        self.assertEqual((self.posts, self._statuses()), (["plan"], ["UNRESOLVED_LIABILITY"]))

    def test_09_a_connection_lost_mid_request_is_an_unknown_charge(self) -> None:
        with mock.patch("client.floodgate.FloodgateClient.generate_response", side_effect=ConnectionError("lost")):
            with self.assertRaises(ConnectionError):
                self._invoke(self._transport())
        self.assertEqual(self._statuses(), ["UNRESOLVED_LIABILITY"])
        with self.assertRaises(UnresolvedPaidLiability):
            self._invoke(self._transport(), attempt=2)
        self.assertEqual(self.posts, [])

    def test_11_a_stop_that_is_only_requested_already_prevents_sending(self) -> None:
        def stop(_info: Dict[str, Any]) -> None:
            hold = self.store.create_global_rejection_hold(project_id="demo", trigger_statement="stop", triggered_by="owner",
                                                           triggered_at_epoch=1.0, clarification_question="?", wait_seconds=0.0)
            self.assertEqual(hold["status"], "HOLD_REQUESTED")

        with self.store.approval_lock(), self.assertRaises(LiveAuthorizationError):  # the lock: files are being written
            self._invoke(self._transport(pre_post_hook=stop))
        self.assertEqual((self.posts, self._statuses()), ([], ["RECONCILED_ZERO_COST"]))

    def test_10_a_new_chat_message_is_a_new_owner_decision_but_the_same_one_is_not_resent(self) -> None:
        self.failures = {"chat": [NO_PROOF]}
        tr = self._transport()
        self.assertFalse(self._invoke(tr, "conversation", owner_message_id="m1", assistant_message_id="r1").completed)
        with self.assertRaises(UnresolvedPaidLiability):
            self._invoke(tr, "conversation", 2, owner_message_id="m1", assistant_message_id="r1")
        self.assertEqual(self.posts, ["chat"])
        self.assertTrue(self._invoke(tr, "conversation", owner_message_id="m2", assistant_message_id="r2").completed)
        self.assertEqual(self.posts, ["chat", "chat"])
        self.assertEqual(self._steps(self._engine())[0]["status"], HALTED)  # automatic work waits for the settlement
        self.assertEqual(self.posts, ["chat", "chat"])


class PromotionOrderTests(_chat_harness.ChatApprovalTests):
    """Uses the approval test setup (real API routes, signing, backlog and engine); its own tests are not repeated."""

    def setUp(self) -> None:
        super().setUp()
        self.sol = _chat_harness.FollowUpSol(plan_scope="src/")

    def _approved_work(self) -> str:
        return self._approved(self._simple())["decision_id"]

    def _go(self, **kw: Any) -> List[str]:
        return self._run(self.sol, verifier=_FilesVerifier(), **kw)

    def _files(self) -> Dict[str, Optional[str]]:
        return {rel: (self.ws / rel).read_text() if (self.ws / rel).exists() else None for rel in NEW_FILES}

    OLD = {"src/a.py": "def a():\n    return 1\n", "src/b.py": None}

    def _task(self) -> Dict[str, Any]:
        (task,) = self.store.list_tasks("demo")
        return task

    def _journals(self) -> List[str]:
        conn = self.store._connect()
        try:
            return [r["status"] for r in conn.execute("SELECT status FROM promotion_journals ORDER BY rowid")]
        finally:
            conn.close()

    def _decision(self) -> str:
        return self._aps().list_decisions("demo")[-1]["status"]

    def _assert_nothing_runs_again(self) -> None:
        calls, files = len(self.sol.calls), self._files()
        self.store = ProjectStateStore(self.store.db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self._go()
        self.assertEqual((len(self.sol.calls), self._files()), (calls, files))

    def test_p01_withdrawal_during_the_write_waits_and_the_finished_task_stays(self) -> None:
        decision = self._approved_work()
        seen: Dict[str, Any] = {}

        def withdraw() -> None:
            seen["result"] = self._withdraw(decision)
            seen["status_when_done"] = self._task()["status"]

        def mid_write(idx: int, _rel: str, _dest: Path) -> None:
            if idx == 0:  # one of two files is written
                seen["thread"] = threading.Thread(target=withdraw)
                seen["thread"].start()
                seen["thread"].join(1.0)
                seen["waited"] = seen["thread"].is_alive()
                seen["decision_mid_write"] = self._decision()

        self._go(promotion_after_file_hook=mid_write)
        seen["thread"].join(10)
        self.assertEqual((seen["waited"], seen["decision_mid_write"]), (True, "ACTIVE"))
        self.assertEqual((seen["status_when_done"], self._decision()), ("COMPLETED", "REVOKED"))
        self.assertEqual((self._files(), self._task()["status"], self._journals()), (NEW_FILES, "COMPLETED", ["COMMITTED"]))
        self._assert_nothing_runs_again()

    def test_p02_withdrawal_that_lands_right_before_the_lock_wins(self) -> None:
        """Every earlier check has passed; the withdrawal completes in the last instant before promotion gets the lock."""
        decision = self._approved_work()
        real, engine_thread, fired = ProjectStateStore.approval_lock, threading.current_thread(), []

        def lock(store: ProjectStateStore, **kw: Any) -> Any:
            if threading.current_thread() is engine_thread and not fired and self.store.list_tasks("demo"):
                fired.append(1)
                t = threading.Thread(target=self._withdraw, args=(decision,))
                t.start()
                t.join(30)
            return real(store, **kw)

        with mock.patch.object(ProjectStateStore, "approval_lock", lock):
            out = self._go()
        self.assertEqual(fired, [1])
        self.assertIn("PROJECT_APPROVAL_ENDED", out)
        self.assertEqual((self._files(), self._task()["status"], self._journals()), (self.OLD, "SUPERSEDED", []))
        self.assertTrue(self._task()["latest_artifact_id"])  # the proposal is kept as evidence
        self._assert_nothing_runs_again()

    def test_p03_a_second_process_withdrawing_at_any_moment_leaves_only_the_two_legal_results(self) -> None:
        script = (
            "import sys, time\nfrom pathlib import Path\n"
            "from integration.project_store import ProjectStateStore\nfrom integration.project_approval import ProjectApprovalStore\n"
            "db, decision, go, delay = sys.argv[1:]\n"
            "s = ProjectApprovalStore(ProjectStateStore(db, enable_orchestrator_v2_schema=True, enforce_private_mode=True))\n"
            "print('ready', flush=True)\n"
            "while not Path(go).exists():\n    time.sleep(0.0005)\n"
            "time.sleep(float(delay))\ns.revoke('demo', decision_id=decision, actor_id='local_owner')\n")
        results = []
        for delay in (0.0, 0.0, 0.002, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.06, 0.1, 0.4):
            decision = self._approved_work()
            go = self.root / "go"
            child = subprocess.Popen([sys.executable, "-c", script, str(self.store.db_path), decision, str(go), str(delay)], cwd=REPO,
                                     stdout=subprocess.PIPE, text=True)
            self.assertEqual(child.stdout.readline().strip(), "ready")
            self._go(after_verification_before_promotion_hook=lambda _i: go.touch(),
                     promotion_after_file_hook=lambda *_a: time.sleep(0.02))
            self.assertEqual(child.wait(30), 0)
            child.stdout.close()
            state = (self._task()["status"], self._files() == NEW_FILES, self._files() == self.OLD)
            self.assertIn(state, (("COMPLETED", True, False), ("SUPERSEDED", False, True)), f"delay={delay}")
            self.assertEqual(self._decision(), "REVOKED")
            self.assertEqual([c["turn_type"] for c in self.sol.calls].count("oneshot"), 1)
            self._assert_nothing_runs_again()
            results.append(state[0])
            self.tearDown(); self.doCleanups(); self.setUp()
        self.assertEqual(set(results), {"COMPLETED", "SUPERSEDED"}, results)  # both orders really happened

    @unittest.skipUnless(hasattr(os, "fork"), "kills a forked worker at an exact point; Windows has no fork")
    def test_p04_worker_killed_while_writing_releases_the_lock_and_recovery_undoes_the_files(self) -> None:
        """The process dies after the files are in place but before the task is recorded, then the owner withdraws."""
        for point in ("promotion_after_file_hook", "after_promotion_before_commit_hook"):
            with self.subTest(point):
                decision = self._approved_work()
                pid = os.fork()
                if pid == 0:
                    try:
                        self._go(**{point: lambda *_a: os.kill(os.getpid(), signal.SIGKILL)})
                    finally:
                        os._exit(1)
                self.assertEqual(os.WTERMSIG(os.waitpid(pid, 0)[1]), signal.SIGKILL)
                self.assertEqual((self.ws / "src" / "a.py").read_text(), NEW_FILES["src/a.py"])  # unrecorded leftovers
                started = time.monotonic()
                self._withdraw(decision)
                self.assertLess(time.monotonic() - started, 5.0)  # a dead worker does not hold the lock
                self._assert_recovered_without_restart()
                self.tearDown(); self.doCleanups(); self.setUp()

    def _assert_recovered_without_restart(self) -> None:
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self.assertEqual((self._files(), self._journals()), (self.OLD, ["ROLLED_BACK"]))
        self.assertNotEqual(self._task()["status"], "COMPLETED")
        self.assertEqual(self.sol.calls, [])  # the dead worker's calls happened in its own process
        self._go()
        self.assertEqual((self.sol.calls, self._files()), ([], self.OLD))

    def test_p05_crash_without_withdrawal_still_finishes_the_recorded_work(self) -> None:
        self._approved_work()

        def die(_info: Dict[str, Any]) -> None:
            raise _Crash()

        with self.assertRaises(_Crash):
            self._go(after_promotion_before_commit_hook=die)
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self.assertEqual((self._files(), self._task()["status"], self._journals()), (NEW_FILES, "COMPLETED", ["COMMITTED"]))
        self._go()
        self.assertEqual([c["turn_type"] for c in self.sol.calls].count("oneshot"), 1)

    def test_p06_revoking_the_background_work_permission_also_stops_the_write(self) -> None:
        mine = self._owner_policy(["conversation", "correction", "oneshot", "plan", "plan_correction", "post_execution_eval",
                                   "replan_after_global_rejection", "sol_review"])
        self._approved_work()
        steps = self._go(limit=1, after_verification_before_promotion_hook=lambda _i: self.store.update_project_execution_policy_status(
            mine["policy_id"], "REVOKED"))
        self.assertEqual(steps, ["EXECUTION_PERMISSION_REVOKED"])
        self.assertEqual((self._files(), self._task()["status"], self._journals()), (self.OLD, "PENDING", []))
        self.assertTrue(self._task()["latest_artifact_id"])

    def test_p08_a_stop_for_an_unknown_charge_is_shown_to_the_owner_and_clears_once_settled(self) -> None:
        self._approved_work()
        answer = self.sol.invoke

        def failing(**kw: Any) -> Any:
            resp = answer(**kw)
            if kw["turn_type"] != "oneshot":
                return resp
            self.store.record_external_outcome(
                project_id="demo", task_id="T1", role="sol", model_id="glm-5.4", attempt_id="a1", outcome_status="UNRESOLVED_LIABILITY",
                reserved_micro_usd=1000, details={"dispatched_to_network": True})
            return dataclasses.replace(resp, completed=False, http_status=503, response_text="", error_message="503")

        self.sol.invoke = failing
        self.assertEqual(self._go()[-1], "HALTED")
        (item,) = self._items().values()
        self.assertEqual((item["status"], "did not confirm the charge" in item["status_reason"]), ("WAITING_FOR_OWNER", True))
        self.assertEqual([c["turn_type"] for c in self.sol.calls].count("oneshot"), 1)
        self.sol.invoke = answer
        (outcome,) = self.store.list_blocking_liabilities("demo")
        self.store.reconcile_external_outcome(outcome_id=outcome, reconciled_status="RECONCILED_ZERO_COST", reconciled_by="owner")
        self.assertEqual(self._go()[-1], "COMPLETED")
        (item,) = self._items().values()
        self.assertEqual((item["status"], item["status_reason"]), ("COMPLETED_VERIFIED", ""))

    def test_p07_if_the_write_does_not_finish_the_owner_is_told_nothing_changed(self) -> None:
        decision = self._approved_work()
        real = ProjectStateStore.approval_lock
        with self.store.approval_lock(), mock.patch.object(ProjectStateStore, "approval_lock", lambda s: real(s, timeout_seconds=0.2)):
            r = self._post("/projects/demo/notion-approval/revoke", {"decision_id": decision})
            policy = self.store.get_active_project_execution_policy("demo")
        self.assertEqual((r.status_code, "PROMOTION_IN_PROGRESS" in r.text), (503, True), r.text)
        self.assertEqual((self._decision(), policy["status"]), ("ACTIVE", "ACTIVE"))
        self._withdraw(decision)
        self.assertEqual(self._decision(), "REVOKED")


_CHILD = (
    "import sys\nfrom integration.project_store import ProjectStateStore\n"
    "s = ProjectStateStore(sys.argv[1], enable_orchestrator_v2_schema=True, enforce_private_mode=True)\n"
    "def say(x):\n    print(x, flush=True)\n"
    "def hold(wait):\n    return s.create_global_rejection_hold(project_id='demo', trigger_statement='Stop everything', triggered_by='local_owner', "
    "triggered_at_epoch=1.0, clarification_question='why?', wait_seconds=wait)['status']\n"
)


class HoldOrderTests(PromotionOrderTests):
    """A project hold against file promotion. Processes tell each other when they reached a point; nothing relies on timing."""

    HELD = "GLOBAL_HUMAN_REJECTION_HOLD"

    def _child(self, code: str) -> "subprocess.Popen[str]":
        child = subprocess.Popen([sys.executable, "-c", _CHILD + code, str(self.store.db_path)], cwd=REPO, text=True,
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE)

        def close() -> None:
            child.kill()
            child.wait()
            child.stdin.close()
            child.stdout.close()

        self.addCleanup(close)
        return child

    def _line(self, child: "subprocess.Popen[str]") -> str:
        return child.stdout.readline().strip()

    def _lock_holder(self) -> "subprocess.Popen[str]":
        """Another process that owns the promotion lock until it is told to let go or is killed."""
        child = self._child("with s.approval_lock():\n    say('locked')\n    sys.stdin.readline()\nsay('released')\n")
        self.assertEqual(self._line(child), "locked")
        return child

    def _hold(self, wait: float = 0.0) -> Dict[str, Any]:
        return self.store.create_global_rejection_hold(project_id="demo", trigger_statement="Stop everything", triggered_by="local_owner",
                                                       triggered_at_epoch=self.now, clarification_question="why?", wait_seconds=wait)

    def _hold_status(self) -> str:
        return self.store.get_active_global_rejection_hold("demo")["status"]

    def _codes(self) -> List[str]:
        return [a["alert_code"] for a in self.store.export_project_snapshot("demo")["operator_alerts"]]

    def _assert_held_for_good(self, files: Dict[str, Optional[str]]) -> None:
        """Confirmed, and neither more steps nor a restart writes, calls a model or lifts it."""
        calls = len(self.sol.calls)
        self.assertEqual(self._hold_status(), "HOLD_ACTIVE")
        self.assertEqual(self._go(), [self.HELD])
        self.store.recover_on_restart("demo", workspace_dir=self.ws)
        self.assertEqual(self._go(), [self.HELD])
        self.assertEqual((self._hold_status(), self._files(), len(self.sol.calls)), ("HOLD_ACTIVE", files, calls))

    def test_h01_hold_confirmed_before_the_lock_means_nothing_is_written(self) -> None:
        """Another process gets its confirmation after every earlier check has passed and right before promotion locks."""
        self._approved_work()
        real, engine_thread, seen = ProjectStateStore.approval_lock, threading.current_thread(), []

        def lock(store: ProjectStateStore, **kw: Any) -> Any:
            if threading.current_thread() is engine_thread and not seen and self.store.list_tasks("demo"):
                seen.append(self._line(self._child("say(hold(30.0))\n")))
            return real(store, **kw)

        with mock.patch.object(ProjectStateStore, "approval_lock", lock):
            out = self._go()
        self.assertEqual((seen, out[-1]), (["HOLD_ACTIVE"], self.HELD))
        self.assertEqual((self._task()["status"], self._journals()), ("QUIESCED_ON_GLOBAL_HOLD", []))
        self.assertTrue(self._task()["latest_artifact_id"])  # the proposal is kept
        self._assert_held_for_good(self.OLD)

    def test_h10_a_task_without_files_is_not_completed_after_a_confirmed_hold_either(self) -> None:
        self._approved_work()
        real, engine_thread, seen = ProjectStateStore.approval_lock, threading.current_thread(), []

        def lock(store: ProjectStateStore, **kw: Any) -> Any:
            if threading.current_thread() is engine_thread and not seen and self.store.list_tasks("demo"):
                seen.append(self._line(self._child("say(hold(30.0))\n")))
            return real(store, **kw)

        with mock.patch.object(ProjectStateStore, "approval_lock", lock):
            out = self._run(self.sol, limit=1)  # this verifier passes but returns no files
        self.assertEqual((seen, out, self._task()["status"]), (["HOLD_ACTIVE"], [self.HELD], "QUIESCED_ON_GLOBAL_HOLD"))

    def test_h02_hold_during_the_write_is_only_requested_until_the_task_is_recorded(self) -> None:
        self._approved_work()
        seen: List[Any] = []

        def mid_write(idx: int, _rel: str, _dest: Path) -> None:
            if idx == 0:  # one of two files is in place; the other process asks and gets its answer now
                seen.append((self._line(self._child("say(hold(0.2))\n")), self._hold_status()))

        def before_commit(_info: Dict[str, Any]) -> None:
            seen.append(self._hold_status())

        self._go(limit=1, promotion_after_file_hook=mid_write, after_promotion_before_commit_hook=before_commit)
        self.assertEqual(seen, [("HOLD_REQUESTED", "HOLD_REQUESTED"), "HOLD_REQUESTED"])
        # The write reached its safe boundary, the verified task is kept, and only then the hold became active.
        self.assertEqual((self._files(), self._task()["status"], self._journals()), (NEW_FILES, "COMPLETED", ["COMMITTED"]))
        self.assertEqual(self._codes().count("GLOBAL_HUMAN_REJECTION_HOLD_CONFIRMED"), 1)
        self._assert_held_for_good(NEW_FILES)

    def test_h03_hold_saved_while_promotion_prepares_under_the_lock_stops_it(self) -> None:
        self._approved_work()
        real = _FilesVerifier.build_promotion_manifest_and_backups
        seen: List[str] = []

        def slow_backup(*a: Any, **kw: Any) -> Any:
            out = real(*a, **kw)
            seen.append(self._hold()["status"])
            return out

        with mock.patch.object(_FilesVerifier, "build_promotion_manifest_and_backups", staticmethod(slow_backup)):
            out = self._go(limit=1)
        self.assertEqual((seen, out), (["HOLD_REQUESTED"], [self.HELD]))
        self.assertEqual((self._journals(), self._task()["status"]), ([], "QUIESCED_ON_GLOBAL_HOLD"))
        self._assert_held_for_good(self.OLD)

    def test_h04_contention_far_beyond_a_minute_never_turns_into_a_confirmation(self) -> None:
        self._approved_work()
        holder = self._lock_holder()
        now = [0.0]
        with mock.patch("integration.project_store.time") as clock:  # the waiting time passes without really waiting
            clock.monotonic.side_effect = lambda: now[0]
            clock.sleep.side_effect = lambda s: now.__setitem__(0, now[0] + max(s, 0.5))
            self.assertEqual(self._hold(wait=61.0)["status"], "HOLD_REQUESTED")
            self.assertGreaterEqual(now[0], 61.0)
            self.assertEqual(self.store.settle_requested_hold("demo", wait_seconds=3600.0)["status"], "HOLD_REQUESTED")
            self.assertGreaterEqual(now[0], 3661.0)
        # It is obeyed meanwhile, and can be neither released nor replanned.
        self.assertEqual((self._go(), self.sol.calls), ([self.HELD], []))
        hold_id = self.store.get_active_global_rejection_hold("demo")["hold_id"]
        with self.assertRaisesRegex(RuntimeError, "not confirmed yet"):
            self.store.authorize_global_rejection_hold_resume(project_id="demo", hold_id=hold_id, authorized_by="local_owner")
        self.assertEqual(self._hold_status(), "HOLD_REQUESTED")
        holder.stdin.write("\n")
        holder.stdin.flush()
        self.assertEqual(self._line(holder), "released")
        self.assertEqual(self._go(), [self.HELD])  # the worker's next look confirms it
        self._assert_held_for_good(self.OLD)

    def test_h05_a_killed_lock_holder_does_not_keep_the_hold_waiting(self) -> None:
        self._approved_work()
        holder = self._lock_holder()
        self.assertEqual(self._hold()["status"], "HOLD_REQUESTED")
        holder.kill()
        holder.wait()
        self.assertEqual(self.store.settle_requested_hold("demo")["status"], "HOLD_ACTIVE")
        self._assert_held_for_good(self.OLD)

    @unittest.skipUnless(hasattr(os, "fork"), "kills a forked worker at an exact point; Windows has no fork")
    def test_h06_worker_killed_after_one_of_two_files_with_the_stop_already_saved(self) -> None:
        for how in ("settle", "restart"):
            with self.subTest(how):
                self._approved_work()

                def ask_and_die(idx: int, _rel: str, _dest: Path) -> None:
                    if idx == 0:
                        self._hold()
                        os.kill(os.getpid(), signal.SIGKILL)

                pid = os.fork()
                if pid == 0:
                    try:
                        self._go(promotion_after_file_hook=ask_and_die)
                    finally:
                        os._exit(1)
                self.assertEqual(os.WTERMSIG(os.waitpid(pid, 0)[1]), signal.SIGKILL)
                self.assertEqual(self._files(), {**self.OLD, "src/a.py": NEW_FILES["src/a.py"]})  # half written
                self.assertEqual(self._hold_status(), "HOLD_REQUESTED")  # not claimed as stopped in this state
                if how == "settle":
                    self.store.settle_requested_hold("demo")
                else:
                    self.store.recover_on_restart("demo", workspace_dir=self.ws)
                self.assertEqual((self._files(), self._journals()), (self.OLD, ["ROLLED_BACK"]))
                self.assertEqual(self._task()["status"], "QUIESCED_ON_GLOBAL_HOLD")
                self.assertEqual(self.store.get_active_global_rejection_hold("demo")["quiesced_in_flight_tasks"], [self._task()["task_id"]])
                self._assert_held_for_good(self.OLD)
                self.tearDown(); self.doCleanups(); self.setUp()

    def test_h07_if_the_files_cannot_be_restored_the_stop_stays_requested_and_says_why(self) -> None:
        self._approved_work()

        def die(_info: Dict[str, Any]) -> None:
            raise _Crash()

        with self.assertRaises(_Crash):
            self._go(after_promotion_before_commit_hook=die)
        conn = self.store._connect()
        manifest = json.loads(conn.execute("SELECT file_manifest_json FROM promotion_journals").fetchone()[0])
        conn.close()
        backup = Path(manifest["src/a.py"]["backup_path"])
        backup.rename(backup.with_suffix(".away"))
        self.assertEqual(self._hold()["status"], "HOLD_REQUESTED")
        self.assertEqual(self._go(), [self.HELD])
        self.assertEqual((self._hold_status(), self._codes().count("GLOBAL_HOLD_WAITING_FOR_FILE_RESTORE")), ("HOLD_REQUESTED", 1))
        backup.with_suffix(".away").rename(backup)
        self.assertEqual(self.store.settle_requested_hold("demo")["status"], "HOLD_ACTIVE")
        self._assert_held_for_good(self.OLD)

    def test_h08_the_request_survives_the_death_of_the_process_that_made_it(self) -> None:
        self._approved_work()
        self.store.record_external_outcome(project_id="demo", task_id=None, role="sol", model_id="glm-5.4", attempt_id="a", reserved_micro_usd=5,
                                           outcome_status="UNRESOLVED_LIABILITY", details={"dispatched_to_network": True})
        child = self._child("real = s.settle_requested_hold\ndef stuck(*a, **kw):\n    say('saved')\n    sys.stdin.readline()\n"
                            "s.settle_requested_hold = stuck\nhold(0.0)\n")
        self.assertEqual(self._line(child), "saved")
        child.kill()
        child.wait()
        self.assertEqual(self._hold_status(), "HOLD_REQUESTED")
        self.assertEqual((self._go(), self.sol.calls), ([self.HELD], []))
        self.assertEqual(len(self.store.get_active_global_rejection_hold("demo")["preserved_external_outcomes"]), 1)
        self.assertEqual(len(self.store.list_blocking_liabilities("demo")), 1)  # a hold settles no charge
        self._assert_held_for_good(self.OLD)

    def test_h09_the_app_says_stopping_until_the_write_has_finished(self) -> None:
        self._approved_work()
        holder = self._lock_holder()
        su = self._step_up(self.client, self.csrf, self.priv, self.bkey, "trigger_global_human_rejection", "demo")
        r = self._post("/projects/demo/holds/trigger", {"owner_statement": "Stop everything", "step_up": su})
        self.assertEqual((r.status_code, r.json()["hold"]["status"]), (202, "HOLD_REQUESTED"), r.text)
        shown = lambda: self.client.get(f"{API}/projects/demo/holds", headers=self._headers(self.csrf)).json()["holds"][-1]["status"]
        self.assertEqual(shown(), "HOLD_REQUESTED")
        self.assertIn("GLOBAL_HUMAN_REJECTION_HOLD_REQUESTED", self._codes())
        self.assertNotIn("GLOBAL_HUMAN_REJECTION_HOLD_ENTERED", self._codes())
        holder.stdin.write("\n")
        holder.stdin.flush()
        self.assertEqual(self._line(holder), "released")
        self.assertEqual(shown(), "HOLD_ACTIVE")
        self._assert_held_for_good(self.OLD)


class NotionChangeTests(PromotionOrderTests):
    """Notion edits against file promotion, through the real worker cycle. An edit lands after every earlier check."""

    def setUp(self) -> None:
        super().setUp()
        self.project = self.fake.project("X", "Build X.")
        self.task = self._add("T1", "Do T1.")

    def _sources(self, **kw: Any) -> Any:
        return super()._sources(depends_on_property="Depends on", **kw)

    def _add(self, title: str, body: str, **kw: Any) -> str:
        return self.fake.task(self.project, title, body, **kw)

    def _worker(self, right_before_the_lock: Optional[Callable[[], Any]] = None, *, cycles: int = 8) -> List[str]:
        """Runs the worker. Returns what its steps did."""
        engine = LunaSolWorkflowEngine(config=self.cfg, store=self.store, transport=self.sol, verifier=_FilesVerifier(), replay_only=True,
                                       clock_fn=self._clock, operator_boundary=self.boundary)
        binding = NotionStateStore(self.store).load_active_binding("demo", boundary=self.boundary)
        self.sync = NotionProjectSync(store=self.store, project_id="demo", binding=binding, client=self._notion(), execution_mode="offline-demo",
                                      clock_fn=self._clock, boundary=self.boundary)
        svc = LocalExecutionService(config=ServiceConfig(project_id="demo", state_dir=self.root / "svc", workspace_dir=self.ws, mode="offline-demo",
                                                         require_valid_authorization=False), store=self.store, engine=engine, boundary=self.boundary,
                                    contract=ProjectVerificationContract.from_json_file(self.ws / "verification_contract.json"),
                                    clock_fn=self._clock, notion_sync=self.sync)
        real, engine_thread, fired = ProjectStateStore.approval_lock, threading.current_thread(), []

        def lock(store: ProjectStateStore, **kw: Any) -> Any:
            if right_before_the_lock and not fired and threading.current_thread() is engine_thread and self.store.list_tasks("demo"):
                fired.append(1)
                right_before_the_lock()
            return real(store, **kw)

        out: List[str] = []
        try:
            with mock.patch.object(ProjectStateStore, "approval_lock", lock):
                for _ in range(cycles):
                    self.now += binding.poll_interval_seconds  # every cycle is due for a Notion read
                    out.append((svc.run_single_cycle().get("step_result") or {}).get("action") or "IDLE")
        finally:
            svc.shutdown()
        self.assertEqual(bool(fired), right_before_the_lock is not None)
        return out

    def _alerts(self) -> List[str]:
        return [a["alert_code"] for a in self.store.export_project_snapshot("demo")["operator_alerts"]]

    def _relate(self, page: str, name: str, ids: List[str]) -> None:
        self.fake.pages[page]["properties"][name] = {"type": "relation", "relation": [{"id": i} for i in ids]}
        self.fake.touch(page, STRANGER)

    def test_n01_any_change_to_what_was_approved_stops_the_write(self) -> None:
        cases: Dict[str, Callable[[], Any]] = {
            "text, by someone else": lambda: self.fake.set_body(self.task, "Do something else.", editor=STRANGER),
            "text, by the owner": lambda: self.fake.set_body(self.task, "Do something else.", editor=OWNER),
            "text, already synced": lambda: (self.fake.set_body(self.task, "Do something else.", editor=OWNER), self.sync.run_cycle(force_intake=True)),
            "title": lambda: self.fake.pages[self.task]["properties"]["Name"]["title"][0].update(plain_text="T9"),
            "dependency": lambda: self._relate(self.task, "Depends on", [self.project]),
            "hold": lambda: self.fake.set_approval(self.task, "Hold"),
            "approval field, by someone else": lambda: self.fake.set_approval(self.task, "Approved", editor=STRANGER),
            "moved to another project": lambda: self._relate(self.task, "Project", []),
            "archived": lambda: self.fake.pages[self.task].update(in_trash=True),
            "no longer shared": lambda: self.fake.pages.pop(self.task),
            "project text": lambda: self.fake.set_body(self.project, "Build Y.", editor=OWNER),
            "project archived": lambda: self.fake.pages[self.project].update(in_trash=True),
        }
        for name, edit in cases.items():
            with self.subTest(name):
                self.doCleanups()
                self.setUp()
                self._approved(self.project)
                out = self._worker(edit)
                self.assertEqual((self._files(), self._task()["status"], self._journals()), (self.OLD, "SUPERSEDED", []))
                self.assertIn("SOURCE_CHANGED", out)
                self.assertEqual(self._alerts().count("NOTION_SOURCE_CHANGED"), 1)
                self.assertTrue(self._task()["latest_artifact_id"])  # the proposal is kept as evidence
                self.assertEqual(len(self.sol.calls), 2)  # one plan, one proposal, and nothing is paid for again
                self.assertNotIn("COMPLETED_VERIFIED", [i["status"] for i in self._items().values()])

    def test_n02_unchanged_work_is_written_even_after_deciplains_own_notion_writes(self) -> None:
        self._approved(self.project)
        out = self._worker(lambda: self.assertTrue(self.sync.run_cycle(force_intake=True)["writeback"]["applied"]))
        self.assertIn("TASK_COMPLETED", out)
        self.assertEqual((self._files(), self._items()["T1"]["status"]), (NEW_FILES, "COMPLETED_VERIFIED"))
        self.assertEqual(self._alerts(), [])

    def test_n03_the_last_look_happens_while_the_promotion_lock_is_held(self) -> None:
        self._approved(self.project)
        real, states = NotionProjectSync.why_not_current, []

        def look(sync: NotionProjectSync, item: Dict[str, Any]) -> Any:
            try:
                with ProjectStateStore.approval_lock(self.store, timeout_seconds=0.0):
                    states.append("free")
            except ApprovalLockBusyError:
                states.append("held")
            return real(sync, item)

        with mock.patch.object(NotionProjectSync, "why_not_current", look):
            self._worker()
        self.assertEqual(states, ["free", "held"])  # before planning, then before writing
        self.assertEqual(self._files(), NEW_FILES)

    def test_n04_a_task_approved_in_notion_is_not_written_after_its_hold(self) -> None:
        """Also when the stop is already recorded. 'Approved' in Notion adds nothing to the decision given in Deciplain."""
        for synced in (False, True):
            with self.subTest(synced=synced):
                self.doCleanups()
                self.setUp()
                self.fake.set_approval(self.task, "Approved", editor=OWNER)
                self._approved(self.project)
                self.assertEqual(self._items()["T1"]["approval"]["provenance"], "OWNER_CHAT_APPROVAL")
                out = self._worker(lambda: (self.fake.set_approval(self.task, "Hold"), synced and self.sync.run_cycle(force_intake=True)))
                self.assertIn("PROJECT_APPROVAL_ENDED" if synced else "SOURCE_CHANGED", out)
                self.assertEqual((self._files(), self._task()["status"], self._items()["T1"]["status"]), (self.OLD, "SUPERSEDED", "WITHDRAWN"))

    def test_n05_a_new_approval_runs_the_new_version_only(self) -> None:
        self._approved(self.project)
        self._worker(lambda: self.fake.set_body(self.task, "Do T1 better.", editor=STRANGER))
        calls = len(self.sol.calls)
        self._worker(cycles=3)
        self.assertEqual((len(self.sol.calls), self._files()), (calls, self.OLD))  # nothing by itself
        self._approved(self.project)
        self._worker()
        self.assertEqual((self._files(), self._items()["T1"]["status"]), (NEW_FILES, "COMPLETED_VERIFIED"))
        self.assertEqual(self._items()["T1"]["objective_text"], "Do T1 better.")

    def test_n06_a_task_edited_from_the_owners_account_and_kept_approved_waits_for_a_new_review(self) -> None:
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._approved(self.project)
        out = self._worker(lambda: self.fake.set_body(self.task, "Do T1 better.", editor=OWNER))
        self.assertEqual((out.count("SOURCE_CHANGED"), out.count("TASK_COMPLETED"), self._files()), (1, 0, self.OLD))
        self._approved(self.project)
        self.assertEqual(self._worker().count("TASK_COMPLETED"), 1)
        self.assertEqual((self._items()["T1"]["objective_text"], self._items()["T1"]["status"]), ("Do T1 better.", "COMPLETED_VERIFIED"))

    def test_n07_editing_a_draft_task_is_not_an_approval_even_by_the_owner(self) -> None:
        """Tools connected through the owner's Notion account also edit as the owner."""
        self._approved(self.project)
        self.fake.set_body(self.task, "Do something else.", editor=OWNER)
        self._sync()
        self.assertEqual((self._items()["T1"]["objective_text"], self._items()["T1"]["approval"]["provenance"]), ("Do T1.", "OWNER_CHAT_APPROVAL"))
        self._worker()
        self.assertEqual((self.sol.calls, self._files(), self._alerts()), ([], self.OLD, ["NOTION_SOURCE_CHANGED"]))  # before any model call

    def test_n08_a_project_edit_stops_all_of_its_approved_work_but_keeps_finished_tasks(self) -> None:
        self._add("T2", "Do T2.")
        self._add("T3", "Do T3.")
        self._approved(self.project)
        self.assertEqual(self._worker(cycles=1), ["TASK_COMPLETED"])
        self.fake.set_body(self.project, "Build Y.", editor=OWNER)
        calls = len(self.sol.calls)
        self._worker()
        self.assertEqual(sorted(i["status"] for i in self._items().values()), ["COMPLETED_VERIFIED", "WITHDRAWN", "WITHDRAWN"])
        self.assertEqual(self._alerts(), ["NOTION_SOURCE_CHANGED"])  # one message, not one per task
        self.assertEqual((len(self.sol.calls), self._files()), (calls, NEW_FILES))

    def test_n09_if_notion_cannot_be_read_nothing_is_written_or_paid_for_again(self) -> None:
        decision = self._approved(self.project)["decision_id"]
        down = {"on": True}
        route = self.fake._route
        self.fake._route = lambda *a: _chat_harness.httpx.Response(500, json={}) if down["on"] else route(*a)
        down["on"] = False
        out = self._worker(lambda: down.update(on=True))
        self.assertIn("SOURCE_UNCONFIRMED", out)
        self.assertEqual((self._files(), self._task()["status"], self._alerts().count("NOTION_SOURCE_UNCONFIRMED")), (self.OLD, "FAILED_ESCALATED", 1))
        self.assertEqual(len(self.sol.calls), 2)
        down["on"] = False
        self._worker(cycles=3)
        self.assertEqual((len(self.sol.calls), self._files()), (2, self.OLD))
        self._withdraw(decision)
        self._approved(self.project)
        self._worker()
        self.assertEqual((self._files(), self._items()["T1"]["status"]), (NEW_FILES, "COMPLETED_VERIFIED"))

    def test_n10_a_new_task_revision_or_scope_right_before_the_lock_stops_the_write(self) -> None:
        for column, value in (("task_revision", 99), ("scope_hash", "other")):
            with self.subTest(column):
                self.doCleanups()
                self.setUp()
                self._approved(self.project)

                def change() -> None:
                    conn = self.store._connect()
                    try:
                        conn.execute(f"UPDATE tasks SET {column} = ? WHERE project_id = 'demo'", (value,))
                    finally:
                        conn.close()

                out = self._worker(change, cycles=1)
                self.assertEqual((out[0], self._files(), self._journals()), ("TASK_CHANGED_BEFORE_PROMOTION", self.OLD, []))


for _cls in (PromotionOrderTests, HoldOrderTests, NotionChangeTests):
    for _name in dir(_cls):
        if _name.startswith("test_") and _name not in vars(_cls):
            setattr(_cls, _name, None)
del _cls  # or the loader would run the last class twice


if __name__ == "__main__":
    unittest.main()
