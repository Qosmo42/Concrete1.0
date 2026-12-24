"""After an account change no provider session of the earlier account is resumed, the work continues from Deciplain's own
records in a fresh session, and no account can change while a worker starts or an executor is dispatched.

Real engine, controller, bubblewrap sandbox, verifier and worker; the CLIs are the offline doubles, which keep each account's
sessions in that account's own folder and fail a run that resumes a session of another account."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import threading
import time
import types
import unittest
from tests._coding_agents import runs_coding_agents
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest import mock

from backend.account_service import AccountService
from integration.executor_accounts import (
    AccountChangeInProgress,
    AccountChangeRefused,
    AccountStore,
    official_sign_in_argv,
    official_sign_out_argv,
)
from integration.external_agent_controller import (
    CROSS_ACCOUNT_HANDOFF,
    CrossAccountSessionResumeForbidden,
    ExternalAgentTaskSpec,
)
from integration.live_project_auth import LiveAuthorizationError
from integration.local_execution_service import LocalExecutionService, ServiceConfig, ServiceLockError, inspect_service_lock
from tests import test_intelligent_execution as routed
from tests.test_intelligent_execution import A, B, GOOD

KINDS = ("codex", "claude_code", "antigravity")
REPO = Path(__file__).resolve().parent.parent


def _ok() -> None:
    return None


def _until(fn: Any, timeout: float = 30.0) -> bool:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if fn():
            return True
        time.sleep(0.02)
    return False


class _Accounts(routed.RoutedExecutionTests):
    """The routed-execution fixture with two signed-in accounts (A in use, B ready) for every tool."""

    def setUp(self) -> None:
        super().setUp()
        self.set_env(MOCK_ACCOUNTS="1")
        self.accounts = AccountStore(actor="local_owner", root=self.root / "profiles", legacy_antigravity_home=self.root / "profiles" / "antigravity")
        self.acct: Dict[str, Dict[str, str]] = {}
        for kind in KINDS:
            self.acct[kind] = {}
            for name in ("a", "b"):
                pid = self.accounts.create_profile(kind, name)["profile_id"]
                self.acct[kind][name] = pid
                self.sign_in(kind, pid, f"{name}@example.com")
            self.switch(kind, "a")

    def controller(self) -> Any:
        ctl = super().controller()
        ctl.account_store = self.accounts
        ctl.account_change_wait_seconds = 0.2
        return ctl

    def home(self, pid: str) -> Path:
        return Path(self.accounts.get_profile(pid)["home"])

    def sign_in(self, kind: str, pid: str, email: str) -> None:
        subprocess.run(official_sign_in_argv(kind, self.home(pid), str(self.bins[kind])), check=True, capture_output=True,
                       env={**os.environ, "MOCK_LOGIN_EMAIL": email})

    def switch(self, kind: str, name: str) -> None:
        self.accounts.activate(self.acct[kind][name], ensure_no_active_execution=_ok)

    def sessions(self, kind: str, name: str) -> List[Dict[str, Any]]:
        f = self.home(self.acct[kind][name]) / ".mock_sessions"
        return [json.loads(x) for x in f.read_text().splitlines()] if f.exists() else []

    def checkpoints(self, phase: str) -> List[Dict[str, Any]]:
        return [c for c in self.store.export_project_snapshot(self.PID)["recovery_checkpoints"] if c["phase"] == phase]

    def restart(self) -> None:
        self.store.recover_on_restart(self.PID, workspace_dir=self.ws)

    def first_attempt_fails_then_stop(self, kind: str) -> Any:
        """T1 gets one attempt on account A that fails verification; then Deciplain stops before the correction."""
        self.plan(**{kind: {A: ["write:a_bad", "write:a"], B: ["write:b"]}})
        eng = self.engine({"T1": kind, "T2": kind, "T3": kind})
        self.grant([kind])
        res = eng.execute_single_step(project_id=self.PID, workspace_dir=self.ws, contract=self.contract, max_correction_turns_override=0)
        self.assertEqual((res["task_id"], res["status"]), ("T1", "NEEDS_CORRECTION"), res)
        self.restart()
        self.assertEqual(self.store.get_task(self.PID, "T1")["status"], "PENDING")
        return eng


# The fixture's own tests run in their own module.
for _n in [n for n in dir(routed.RoutedExecutionTests) if n.startswith("test_")]:
    setattr(_Accounts, _n, None)


@runs_coding_agents
class SessionAfterAccountChangeTests(_Accounts):
    def _assert_fresh_handoff(self, kind: str, *, reason: str, files: Optional[List[str]] = None) -> Dict[str, Any]:
        runs = self.runs("T1")
        self.assertEqual([r["agent_kind"] for r in runs], [kind, kind])
        self.assertTrue(runs[0]["session_id"])
        self.assertIsNone(runs[1]["resume_session_id"])
        self.assertNotEqual(runs[1]["session_id"], runs[0]["session_id"])
        self.assertEqual(runs[1]["continuation_mode"], CROSS_ACCOUNT_HANDOFF)
        self.assertNotIn(runs[0]["session_id"], json.dumps(runs[1]["command_argv"]))
        h = self.store.list_external_agent_handoffs(self.PID, task_id="T1")[-1]
        self.assertEqual((h["status"], h["source_agent_kind"], h["source_run_id"], h["source_session_id"], h["completed_by_run_id"]),
                         ("COMPLETED", kind, runs[0]["run_id"], runs[0]["session_id"], runs[1]["run_id"]))
        self.assertEqual(sorted(h["partial_files"]), files if files is not None else [A])
        self.assertIn(reason, self.checkpoints("EXTERNAL_AGENT_SESSION_NOT_RESUMED")[-1]["state_snapshot"]["reason"])
        return h

    def _switch_case(self, kind: str) -> None:
        eng = self.first_attempt_fails_then_stop(kind)
        old_sessions = self.sessions(kind, "a")
        self.switch(kind, "b")
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        h = self._assert_fresh_handoff(kind, reason="another connected account")
        self.assertEqual(h["continuation_mode"], CROSS_ACCOUNT_HANDOFF)
        self.assertEqual(h["partial_files"][A], GOOD["a_bad"])  # the verified-and-failed proposal, from the hash-checked record
        self.assertIs(h["verification_summary"]["passed"], False)
        # B only ever saw its own session; A's record of sessions was not touched.
        self.assertEqual([(s["account"], s["resumed"]) for s in self.sessions(kind, "b")], [("b@example.com", False)])
        self.assertEqual(self.sessions(kind, "a"), old_sessions)
        # Provenance: which account did which run, without any email.
        started = [c["state_snapshot"]["account_profile_id"] for c in self.checkpoints("EXTERNAL_AGENT_STARTED")]
        self.assertEqual(started, [self.acct[kind]["a"], self.acct[kind]["b"]])
        prepared = self.checkpoints("EXTERNAL_AGENT_HANDOFF_PREPARED")[-1]["state_snapshot"]
        self.assertEqual((prepared["source_account_profile_id"], prepared["target_account_profile_id"]), tuple(started))
        self.assertNotIn("@example.com", json.dumps(self.store.export_project_snapshot(self.PID), default=str))
        self.assertEqual((self.ws / A).read_text(), GOOD["a"])

    def test_codex_never_resumes_the_earlier_accounts_session(self) -> None:
        self._switch_case("codex")

    def test_claude_code_never_resumes_the_earlier_accounts_session(self) -> None:
        self._switch_case("claude_code")

    def test_antigravity_never_resumes_the_earlier_accounts_session(self) -> None:
        self._switch_case("antigravity")

    def test_the_same_account_still_resumes_its_own_session(self) -> None:
        for kind in KINDS:
            with self.subTest(kind=kind):
                if kind != KINDS[0]:
                    self.tearDown()
                    self.setUp()
                eng = self.first_attempt_fails_then_stop(kind)
                self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
                runs = self.runs("T1")
                self.assertEqual((runs[1]["resume_session_id"], runs[1]["continuation_mode"]), (runs[0]["session_id"], "NATIVE_SESSION_RESUME"))
                own = self.sessions(kind, "a")
                self.assertEqual({s["sid"] for s in own}, {runs[0]["session_id"]})
                self.assertEqual([s["resumed"] for s in own], [False] + [True] * (len(runs) - 1))

    def test_switching_away_and_back_without_work_in_between_keeps_the_accounts_own_session(self) -> None:
        eng = self.first_attempt_fails_then_stop("claude_code")
        self.switch("claude_code", "b")
        self.switch("claude_code", "a")
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        self.assertEqual(self.runs("T1")[1]["continuation_mode"], "NATIVE_SESSION_RESUME")

    def test_another_person_signed_in_to_the_same_profile_is_another_account(self) -> None:
        for kind in KINDS:
            with self.subTest(kind=kind):
                if kind != KINDS[0]:
                    self.tearDown()
                    self.setUp()
                eng = self.first_attempt_fails_then_stop(kind)
                self.sign_in(kind, self.acct[kind]["a"], "someone.else@example.com")
                used = self.store.get_project_cumulative_external_runs(self.PID)
                self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
                self._assert_fresh_handoff(kind, reason="signed in")
                # The refusal at launch started no run and used no run slot.
                self.assertEqual(self.store.get_project_cumulative_external_runs(self.PID), used + 1)
                self.assertEqual(self.sessions(kind, "a")[-1]["resumed"], False)

    def test_a_session_without_a_recorded_account_is_never_resumed(self) -> None:
        eng = self.first_attempt_fails_then_stop("claude_code")
        conn = self.store._connect()
        try:  # what a run recorded before this version looks like
            for cid, raw in conn.execute("SELECT checkpoint_id, state_snapshot_json FROM recovery_checkpoints").fetchall():
                doc = json.loads(raw)
                if doc.pop("account_owner", None) is not None:
                    doc.pop("scoped_baseline_hashes")
                    conn.execute("UPDATE recovery_checkpoints SET state_snapshot_json = ? WHERE checkpoint_id = ?", (json.dumps(doc), cid))
            conn.commit()
        finally:
            conn.close()
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        self._assert_fresh_handoff("claude_code", reason="not recorded", files=[])

    def test_completed_tasks_stay_completed_and_are_not_run_again(self) -> None:
        self.plan(claude_code={A: ["write:a_bad", "write:a"], B: ["write:b"]})
        eng = self.engine({"T1": "claude_code", "T2": "claude_code"})
        self.grant(["claude_code"])
        self.assertEqual(eng.execute_single_step(project_id=self.PID, workspace_dir=self.ws, contract=self.contract,
                                                 max_correction_turns_override=0)["status"], "NEEDS_CORRECTION")
        self.store.update_task_state(self.PID, "T1", "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
        self.assertEqual((self.step(eng))["task_id"], "T2")
        done = self.store.get_task(self.PID, "T2")
        self.assertEqual(done["status"], "COMPLETED")
        self.store.update_task_state(self.PID, "T1", "PENDING")
        self.switch("claude_code", "b")
        self.assertEqual(self.step(eng)["task_id"], "T1")
        self.assertEqual(self.store.get_task(self.PID, "T2"), done)
        self.assertEqual(len(self.runs("T2")), 1)
        self.assertEqual((self.ws / B).read_text(), GOOD["b"])

    def test_a_handoff_waiting_since_the_usage_limit_continues_on_the_new_account(self) -> None:
        for kind in ("claude_code", "codex", "antigravity"):
            with self.subTest(kind=kind):
                if kind != "claude_code":
                    self.tearDown()
                    self.setUp()
                self.plan(**{kind: {A: ["quota_after:a_bad"]}})
                eng = self.engine({"T1": kind})
                self.grant([kind])
                self.assertEqual(self.step(eng)["status"], "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
                waiting = self.store.get_pending_handoff_for_task(self.PID, "T1")
                self.assertEqual(waiting["partial_files"], {A: GOOD["a_bad"]})
                self.switch(kind, "b")
                self.plan(**{kind: {A: ["write:a"]}})
                svc = self.service(eng)
                try:
                    svc.run_single_cycle()  # the worker queues the paused task again by itself and runs it
                finally:
                    svc.shutdown()
                self.assertEqual(self.store.get_task(self.PID, "T1")["status"], "COMPLETED")
                h = self._assert_fresh_handoff(kind, reason="another connected account")
                self.assertEqual(h["handoff_id"], waiting["handoff_id"])  # the waiting package itself, not a new one

    def service(self, eng: Any, **kw: Any) -> LocalExecutionService:
        return LocalExecutionService(
            config=ServiceConfig(project_id=self.PID, state_dir=self.root / "state", workspace_dir=self.ws, external_agent="antigravity",
                                 external_agent_fallback=("claude_code", "codex"), enable_automatic_agent_handoff=True,
                                 install_signal_handlers=False),
            store=self.store, engine=eng, contract=self.contract, boundary=self.boundary, clock_fn=lambda: self.now[0], **kw)

    def test_files_the_owner_changed_meanwhile_are_not_overwritten_by_the_carried_proposal(self) -> None:
        eng = self.first_attempt_fails_then_stop("claude_code")
        self.switch("claude_code", "b")
        (self.ws / A).write_text("# the owner's own edit\n" + (self.ws / A).read_text())
        subprocess.run(["git", "-C", str(self.ws), "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "owner edit"], check=True)
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        h = self._assert_fresh_handoff("claude_code", reason="another connected account", files=[])
        self.assertIn("files changed since", h["reason_detail"])

    def test_a_correction_stopped_midway_hands_over_the_last_checked_proposal(self) -> None:
        self.plan(codex={A: ["write:a_bad", "hang"]})
        eng = self.engine({"T1": "codex"})
        self.grant(["codex"])
        th = threading.Thread(target=lambda: self.step(eng), daemon=True)
        th.start()
        self.assertTrue(_until(lambda: len(self.runs("T1")) == 2 and self.runs("T1")[1]["status"] == "RUNNING" and len(self.sessions("codex", "a")) == 2))
        for rid in self.ctl.list_active_run_ids():  # what a worker does when it is stopped
            self.ctl.cancel_run(rid, reason="service_shutdown")
        th.join(30)
        self.assertEqual([(r["status"], r["resume_session_id"]) for r in self.runs("T1")][1], ("CANCELLED", self.runs("T1")[0]["session_id"]))
        self.switch("codex", "b")
        self.plan(codex={A: ["write:a_bad", "write:a"]})
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        first, _stopped, after = self.runs("T1")
        self.assertIsNone(after["resume_session_id"])
        h = self.store.list_external_agent_handoffs(self.PID, task_id="T1")[-1]
        self.assertEqual(h["partial_files"], {A: GOOD["a_bad"]})
        self.assertIn(first["run_id"], h["reason_detail"])
        self.assertEqual([s["resumed"] for s in self.sessions("codex", "b")], [False])

    def test_the_tool_must_still_be_authorized_on_the_new_account(self) -> None:
        eng = self.first_attempt_fails_then_stop("codex")
        self.switch("codex", "b")
        conn = self.store._connect()
        try:  # the owner withdrew Codex and approved only Claude Code
            conn.execute("UPDATE external_agent_authorizations SET status = 'REVOKED' WHERE project_id = ?", (self.PID,))
            conn.commit()
        finally:
            conn.close()
        self.grant(["claude_code"])
        self.plan(claude_code={A: ["write:a"]})
        self.step(eng)
        self.assertEqual([r["agent_kind"] for r in self.runs("T1")][:1], ["codex"])
        self.assertNotIn("codex", [r["agent_kind"] for r in self.runs("T1")][1:])
        self.assertEqual(self.sessions("codex", "b"), [])

    def _spec(self, sid: str) -> ExternalAgentTaskSpec:
        t = self.store.get_task(self.PID, "T1")
        return ExternalAgentTaskSpec(project_id=self.PID, task_id="T1", task_revision=int(t["task_revision"]), scope_hash=t["scope_hash"],
                                     title="T1", description="d", scope_paths=(A,), forbidden_paths=tuple(self.contract.forbidden_paths),
                                     resume_session_id=sid)

    def test_the_controller_itself_refuses_a_foreign_session_before_anything_is_launched(self) -> None:
        self.first_attempt_fails_then_stop("antigravity")
        sid = self.runs("T1")[0]["session_id"]
        used = self.store.get_project_cumulative_external_runs(self.PID)
        for prepare in (lambda: self.switch("antigravity", "b"),
                        lambda: (self.switch("antigravity", "a"), self.sign_in("antigravity", self.acct["antigravity"]["a"], "x@example.com"))):
            prepare()
            with self.assertRaises(CrossAccountSessionResumeForbidden):
                self.ctl.run_task(agent_kind="antigravity", spec=self._spec(sid), workspace_dir=self.ws, contract=self.contract)
        with self.assertRaises(CrossAccountSessionResumeForbidden):  # a session id Deciplain never recorded
            self.ctl.run_task(agent_kind="antigravity", spec=self._spec("agy-conv-unknown"), workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(len(self.runs("T1")), 1)
        self.assertEqual(self.store.get_project_cumulative_external_runs(self.PID), used)

    def test_the_new_session_is_not_told_the_old_session_id(self) -> None:
        eng = self.first_attempt_fails_then_stop("claude_code")
        old = self.runs("T1")[0]["session_id"]
        self.switch("claude_code", "b")
        seen: List[str] = []
        ad = self.ctl.adapters["claude_code"]
        real = ad.build_command

        def spy(**kw: Any) -> Any:
            argv, prompt = real(**kw)
            seen.append(prompt)
            return argv, prompt

        with mock.patch.object(ad, "build_command", spy):
            self.step(eng)
        self.assertEqual(len(seen), 1)
        self.assertIn("CROSS-ACCOUNT TASK HANDOFF CONTEXT", seen[0])
        self.assertNotIn(old, seen[0])


_LEASE_HOLDER = """
import sys, time
from pathlib import Path
from integration.executor_accounts import AccountStore
st = AccountStore(actor="local_owner", root=Path(sys.argv[1]), legacy_antigravity_home=Path(sys.argv[1]) / "antigravity")
lease = st.execution_lease(wait_seconds=0) if sys.argv[2] == "work" else st.change_lease()
print("held", flush=True)
sys.stdin.read()
lease.release()
"""

_WORKER_LOOP = """
import sys, time
from pathlib import Path
from integration.executor_accounts import AccountStore
st = AccountStore(actor="local_owner", root=Path(sys.argv[1]), legacy_antigravity_home=Path(sys.argv[1]) / "antigravity")
end = time.monotonic() + float(sys.argv[2]); n = bad = 0; seen = set()
while time.monotonic() < end:
    with st.execution_lease(wait_seconds=10):
        t = st.generation_token("codex"); seen.add(t); time.sleep(0.003); bad += st.generation_token("codex") != t; n += 1
    time.sleep(0.004)
print(n, bad, len(seen))
"""


class SwitchRaceTests(_Accounts):
    service = SessionAfterAccountChangeTests.service

    def _proc(self, code: str, *args: str) -> subprocess.Popen:
        env = {**os.environ, "PYTHONPATH": str(REPO), "PYTHONDONTWRITEBYTECODE": "1"}
        p = subprocess.Popen([sys.executable, "-c", code, str(self.root / "profiles"), *args], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, text=True, env=env)

        def end() -> None:
            if p.poll() is None:
                p.kill()
            p.communicate()

        self.addCleanup(end)
        return p

    def _holder(self, what: str) -> subprocess.Popen:
        p = self._proc(_LEASE_HOLDER, what)
        self.assertEqual(p.stdout.readline().strip(), "held")
        return p

    def _account_service(self) -> AccountService:
        svc = AccountService(actor="local_owner", state_root=self.root / "ui", registry=types.SimpleNamespace(list_projects=lambda: []),
                             operator_boundary=self.boundary, profiles_root=self.root / "profiles",
                             controller_factory=lambda st: self.controller())
        svc.store.legacy_antigravity_home = self.root / "profiles" / "antigravity"
        return svc

    @runs_coding_agents
    def test_no_switch_while_a_dispatched_run_is_working(self) -> None:
        self.plan(codex={A: ["hang"]})
        eng = self.engine({"T1": "codex"})
        self.grant(["codex"])
        th = threading.Thread(target=lambda: self.step(eng), daemon=True)
        th.start()
        self.assertTrue(_until(lambda: any(r["status"] == "RUNNING" for r in self.runs("T1"))))
        with self.assertRaises(AccountChangeRefused):  # the lease alone refuses, whatever the run records say
            self.switch("codex", "b")
        with self.assertRaises(AccountChangeRefused):
            self.accounts.remove(self.acct["codex"]["a"], ensure_no_active_execution=_ok)
        self.assertEqual(self.accounts.resolve_active("codex").profile_id, self.acct["codex"]["a"])
        for rid in self.ctl.list_active_run_ids():
            self.ctl.cancel_run(rid, reason="test")
        th.join(30)
        self.assertFalse(th.is_alive())
        self.switch("codex", "b")  # free again

    @runs_coding_agents
    def test_no_switch_between_choosing_the_account_and_launching(self) -> None:
        self.plan(claude_code={A: ["write:a"]})
        eng = self.engine({"T1": "claude_code"})
        self.grant(["claude_code"])
        outcome: List[str] = []
        real = self.ctl.verify_subscription_auth_in_sandbox

        def during_check(kind: str, account: Any = None) -> Any:
            info = real(kind, account=account)
            try:
                self.switch("claude_code", "b")
                outcome.append("switched")
            except AccountChangeRefused:
                outcome.append("refused")
            return info

        with mock.patch.object(self.ctl, "verify_subscription_auth_in_sandbox", during_check):
            self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        self.assertTrue(outcome)
        self.assertEqual(set(outcome), {"refused"})
        self.assertEqual([s["account"] for s in self.sessions("claude_code", "a")], ["a@example.com"])
        self.assertEqual(self.sessions("claude_code", "b"), [])

    @runs_coding_agents
    def test_no_dispatch_while_an_account_is_changing(self) -> None:
        self.plan(codex={A: ["write:a"]})
        eng = self.engine({"T1": "codex"})
        self.grant(["codex"])
        holder = self._holder("change")
        with self.assertRaises(LiveAuthorizationError) as cm:
            self.step(eng)
        self.assertIn("ACCOUNT_CHANGE_IN_PROGRESS", str(cm.exception))
        self.assertEqual(self.runs("T1"), [])
        self.assertEqual(self.store.get_task(self.PID, "T1")["status"], "PENDING")
        holder.communicate("")
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")

    def test_worker_startup_and_switch_exclude_each_other(self) -> None:
        eng = self.engine({"T1": "codex"})
        svc = self.service(eng)
        inside: List[str] = []

        def no_work_yet() -> None:
            # The classic gap: nothing is running at this check, and a worker starts before the switch is saved.
            svc.account_change_wait_seconds = 0.1
            try:
                svc.start()
                inside.append("started")
            except ServiceLockError:
                inside.append("refused")

        self.accounts.activate(self.acct["codex"]["b"], ensure_no_active_execution=no_work_yet)
        self.assertEqual(inside, ["refused"])
        self.assertFalse(inspect_service_lock(self.root / "state")["locked"])
        self.assertIsNone(self.store.get_latest_service_worker(self.PID))
        alerts = self.store.export_project_snapshot(self.PID)["operator_alerts"]
        self.assertTrue(any(a["alert_code"] == "ACCOUNT_CHANGE_IN_PROGRESS" for a in alerts))

        svc.start()
        with self.assertRaises(AccountChangeRefused):  # an idle worker holds the accounts from start to stop
            self.switch("codex", "a")
        svc.shutdown()
        self.switch("codex", "a")

    def test_a_worker_waits_for_a_change_under_way_and_then_uses_the_new_account(self) -> None:
        eng = self.engine({"T1": "codex"})
        svc = self.service(eng)
        svc.account_change_wait_seconds = 20
        holder = self._holder("change")
        th = threading.Thread(target=svc.start, daemon=True)
        th.start()
        time.sleep(0.4)
        self.assertFalse(inspect_service_lock(self.root / "state")["locked"])
        holder.communicate("")
        th.join(20)
        self.assertTrue(inspect_service_lock(self.root / "state")["locked"])
        svc.shutdown()

    def test_a_second_worker_that_is_turned_away_keeps_no_hold_on_the_accounts(self) -> None:
        eng = self.engine({"T1": "codex"})
        first, second = self.service(eng), self.service(eng)
        first.start()
        with self.assertRaises(ServiceLockError):
            second.start()
        first.shutdown()
        self.switch("codex", "b")

    def test_a_killed_worker_leaves_no_lock_behind(self) -> None:
        holder = self._holder("work")
        with self.assertRaises(AccountChangeRefused):
            self.switch("codex", "b")
        holder.kill()  # SIGKILL on POSIX, TerminateProcess on Windows
        holder.wait(10)
        self.switch("codex", "b")

    def test_many_processes_never_see_the_account_change_under_them(self) -> None:
        workers = [self._proc(_WORKER_LOOP, "3") for _ in range(4)]
        switched = refused = 0
        names = ["b", "a"]
        while any(w.poll() is None for w in workers):
            try:
                self.switch("codex", names[switched % 2])
                switched += 1
            except AccountChangeRefused:
                refused += 1
            time.sleep(0.001)
        results = [tuple(int(x) for x in w.stdout.read().split()) for w in workers]
        self.assertEqual([bad for _n, bad, _seen in results], [0, 0, 0, 0], results)
        self.assertTrue(all(n > 0 for n, _bad, _seen in results))
        self.assertGreater(switched, 0)
        self.assertGreater(refused, 0)

    def test_disconnect_keeps_work_out_from_the_sign_out_until_the_profile_is_gone(self) -> None:
        svc = self._account_service()
        seen: List[str] = []
        real = subprocess.run

        def watched(argv: Any, *a: Any, **kw: Any) -> Any:
            if list(argv)[-3:] == official_sign_out_argv("claude_code", Path("/x"), str(self.bins["claude_code"]))[-3:]:
                try:
                    self.accounts.execution_lease(wait_seconds=0).release()
                    seen.append("work could start")
                except AccountChangeInProgress:
                    seen.append("work kept out")
            return real(argv, *a, **kw)

        with mock.patch("backend.account_service.subprocess.run", watched):
            out = svc.disconnect(self.acct["claude_code"]["a"])
        self.assertTrue(out["sign_out"]["ok"], out)
        self.assertEqual(seen, ["work kept out"])
        # An account that is not in use can still be disconnected while work runs, but not switched to meanwhile.
        with self.accounts.execution_lease(wait_seconds=0):
            self.assertFalse(svc.disconnect(self.acct["claude_code"]["b"])["removed"]["was_active"])

    @runs_coding_agents
    def test_an_open_sign_in_window_keeps_work_and_switches_out(self) -> None:
        svc = self._account_service()
        windows: List[subprocess.Popen] = []
        slow = self.root / "bin" / "slow_claude"
        slow.write_text("#!/bin/sh\necho signing-in\nread _line\n")
        slow.chmod(0o755)

        def launcher(argv: List[str]) -> int:
            p = subprocess.Popen(argv[argv.index("-e") + 1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            windows.append(p)
            self.addCleanup(lambda: (p.poll() is None and p.kill(), p.communicate()))
            self.assertEqual(p.stdout.readline().strip(), "signing-in")
            return p.pid

        svc.terminal_launcher = launcher
        with mock.patch.object(svc, "_binary", lambda kind: str(slow)), \
                mock.patch("backend.account_service.terminal_argv", lambda inner, title: ["term", "-e", *inner]):
            self.assertTrue(svc.sign_in(self.acct["claude_code"]["a"], "code")["sign_in"]["launched"])  # the account in use
            with self.assertRaises(AccountChangeInProgress):
                self.accounts.execution_lease(wait_seconds=0.1)
            with self.assertRaises(AccountChangeRefused):
                self.switch("claude_code", "b")
            windows[0].communicate("\n")
            with self.accounts.execution_lease(wait_seconds=1):
                with self.assertRaises(AccountChangeRefused):  # and the other way round
                    svc.sign_in(self.acct["claude_code"]["a"], "code")
                self.assertTrue(svc.sign_in(self.acct["claude_code"]["b"], "code")["sign_in"]["launched"])  # not in use: no conflict
            with self.assertRaises(AccountChangeRefused):
                self.switch("claude_code", "b")  # its sign-in is not finished
            windows[1].communicate("\n")
        self.switch("claude_code", "b")


if __name__ == "__main__":
    unittest.main()
