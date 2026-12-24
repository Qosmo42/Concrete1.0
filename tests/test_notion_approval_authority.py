"""Who may authorize work that comes from Notion.

A project approved in Deciplain Chat runs only what that signed decision covers, plus routine tasks Sol derives from it.
Nothing written in Notion adds to that, whoever made the last edit: an AI tool connected to the owner's account looks
exactly like the owner. Projects that never had such a decision keep the older Notion path (the P2 contract).

Simulated Notion, scripted models, real worker cycle, real intake, real approval records. No network, no paid call.
"""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

from integration.notion_integration import NotionStateStore
from integration.project_store import ProjectStateStore
from integration.work_backlog import WorkBacklog
from tests import test_dispatch_and_promotion_safety as _safety
from tests.test_notion_intake_backlog import BOT, OWNER, STRANGER

NEW_FILES = _safety.NEW_FILES


class ApprovalAuthorityTests(_safety.NotionChangeTests):
    UNSEEN = "Do something the owner never saw."

    def _all(self) -> List[Dict[str, Any]]:
        return WorkBacklog(self.store).list("demo")

    def _state(self, title: str = "T1") -> Tuple[str, str, str]:
        i = self._items()[title]
        return i["status"], i["objective_text"], i["approval"]["provenance"]

    def _older_path(self) -> None:
        """A project linked by the owner on the command line, as in P2: no decision in Deciplain Chat."""
        NotionStateStore(self.store).save_binding(
            self._sources().binding(project_id="demo", notion_project_page_id=self.project, created_by="local_owner"), boundary=self.boundary)

    def _rows(self, table: str) -> List[Tuple[Any, ...]]:
        conn = self.store._connect()
        try:
            return [tuple(r) for r in conn.execute(f"SELECT * FROM {table} ORDER BY rowid")]
        finally:
            conn.close()

    def _seen_by_owner(self) -> int:
        return self.client.get(f"{_safety.API}/projects/demo/notion-approval", headers=self._headers()).json()["new_or_changed_in_notion"]

    # ---- what must keep working

    def test_o01_one_approval_runs_the_approved_and_the_derived_tasks(self) -> None:
        follow = {"title": "Add rounding", "objective": "Round to two decimals.", "kind": "implement", "scope_paths": ["src/"]}
        self.sol = _safety._chat_harness.FollowUpSol([follow], plan_scope="src/")
        decision = self._approved(self.project)["decision_id"]
        self._worker(cycles=12)
        self.assertEqual(self._state(), ("COMPLETED_VERIFIED", "Do T1.", "OWNER_CHAT_APPROVAL"))
        item = self._items()["Add rounding"]
        self.assertEqual((item["status"], item["approval"]["provenance"], item["approval"]["decision_id"]), ("COMPLETED_VERIFIED", "INHERITED_PROJECT_DELEGATION", decision))
        self.assertEqual(len(self._aps().list_decisions("demo")), 1)  # the owner was asked once
        self.assertEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")

    def test_o02_marking_a_covered_task_approved_changes_nothing(self) -> None:
        """From the owner's account it is no reason to stop the task, and it is not what authorizes it either."""
        self._approved(self.project)
        out = self._worker(lambda: self.fake.set_approval(self.task, "Approved", editor=OWNER))
        self.assertIn("TASK_COMPLETED", out)
        self.assertEqual((self._files(), self._state()[2]), (NEW_FILES, "OWNER_CHAT_APPROVAL"))

    def test_o03_a_new_review_covers_the_added_and_the_changed_task(self) -> None:
        """Also if the replaced version is still queued and nothing was read from Notion in between."""
        self._approved(self.project)
        self.fake.set_body(self.task, "Do T1 better.", editor=OWNER)
        self._add("T2", "Do T2.", approval="Approved", editor=OWNER)
        self._approved(self.project)
        self.assertEqual((self._state()[0], self._state()[1]), ("QUEUED", "Do T1 better."))
        self._worker(cycles=12)
        for title, text in (("T1", "Do T1 better."), ("T2", "Do T2.")):
            self.assertEqual(self._state(title), ("COMPLETED_VERIFIED", text, "OWNER_CHAT_APPROVAL"))
        self.assertEqual([i["status"] for i in self._all() if i["objective_text"] == "Do T1."], ["WITHDRAWN"])

    # ---- what Notion can no longer do

    def test_o04_a_task_added_after_the_approval_never_runs(self) -> None:
        for editor in (OWNER, STRANGER, BOT):
            with self.subTest(editor=editor):
                self.doCleanups()
                self.setUp()
                self._approved(self.project)
                self._add("Injected", self.UNSEEN, approval="Approved", editor=editor)
                self._worker()
                self.assertEqual(set(self._items()), {"T1"})
                self.assertNotIn(self.UNSEEN, str(self.sol.calls))
                self.assertEqual(self._state()[0], "COMPLETED_VERIFIED")  # the approved work is not disturbed
                self.assertEqual(self._seen_by_owner(), 1)

    def test_o05_changed_instructions_never_run(self) -> None:
        """Whatever the task's field said at approval time, and whoever edits."""
        for before in ("Draft", "Approved"):
            for change in ("text", "title", "dependency"):
                with self.subTest(before=before, change=change):
                    self.doCleanups()
                    self.setUp()
                    self.fake.set_approval(self.task, before, editor=OWNER)
                    other = self._add("T2", "Do T2.")
                    self._approved(self.project)
                    if change == "text":
                        self.fake.set_body(self.task, self.UNSEEN, editor=OWNER)
                    elif change == "title":
                        self.fake.pages[self.task]["properties"]["Name"]["title"][0].update(plain_text=self.UNSEEN)
                    else:
                        self._relate(self.task, "Depends on", [other])
                    self.fake.set_approval(self.task, "Approved", editor=OWNER)
                    self._worker(cycles=10)
                    self.assertNotIn(self.UNSEEN, str(self.sol.calls))
                    self.assertEqual(self._state(), ("WITHDRAWN", "Do T1.", "OWNER_CHAT_APPROVAL"))
                    self.assertEqual(self._state("T2")[0], "COMPLETED_VERIFIED")
                    self.assertEqual(self._alerts().count("NOTION_SOURCE_CHANGED"), 1)
                    self.assertNotEqual(self.store.get_project("demo")["status"], "COMPLETED_VERIFIED")

    def test_o06_tasks_the_owner_did_not_include_stay_out(self) -> None:
        """On hold, reserved, or finished elsewhere at approval time: 'Approved' in Notion does not bring them in later."""
        held = self._add("Held", "Do H.", approval="Hold")
        reserved = self._add("Deploy", "Deploy it to production.")
        rv = self._review(self.project)
        self.assertEqual({t["title"]: t["state"] == "INCLUDED" for t in rv["tasks"]}, {"T1": True, "Held": False, "Deploy": False})
        self.assertEqual(self._approve(rv).status_code, 201)
        for page in (held, reserved):
            self.fake.set_approval(page, "Approved", editor=OWNER)
        self._worker()
        self.assertEqual({t: i["status"] for t, i in self._items().items()}, {"T1": "COMPLETED_VERIFIED"})

    def test_o07_a_stopped_task_is_not_restarted_from_notion(self) -> None:
        self._approved(self.project)
        self.fake.set_approval(self.task, "Hold")
        self._sync()
        for value in ("Draft", "Approved"):
            self.fake.set_approval(self.task, value, editor=OWNER)
            self._worker(cycles=3)
        self.assertEqual((self._state()[0], self.sol.calls, self._files()), ("WITHDRAWN", [], self.OLD))

    def test_o08_a_row_made_for_a_derived_task_gives_no_second_approval(self) -> None:
        follow = {"title": "Add rounding", "objective": "Round to two decimals.", "kind": "implement", "scope_paths": ["src/"]}
        self.sol = _safety._chat_harness.FollowUpSol([follow], plan_scope="src/")
        self._approved(self.project)
        while "Add rounding" not in self._items():
            self._worker(cycles=1)
        self._sync()
        (row,) = [r["id"] for r in self.fake.rows(_safety._chat_harness.TASKS) if self.fake.title_of(r) == "Add rounding"]
        self._worker()
        self.fake.set_body(row, self.UNSEEN, editor=OWNER)
        self.fake.set_approval(row, "Approved", editor=OWNER)
        self._worker()
        self.assertEqual([i["status"] for i in self._all()], ["COMPLETED_VERIFIED"] * 2)
        self.assertNotIn(self.UNSEEN, str(self.sol.calls))

    # ---- withdrawal, replay, replaced versions, restarts

    def test_o09_withdrawing_does_not_reopen_the_older_path(self) -> None:
        decision = self._approved(self.project)["decision_id"]
        self._withdraw(decision)
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._add("Injected", self.UNSEEN, approval="Approved", editor=OWNER)
        self.store = ProjectStateStore(self.store.db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)  # a restart
        self._worker()
        self.assertEqual({t: i["status"] for t, i in self._items().items()}, {"T1": "WITHDRAWN"})
        self.assertEqual((self.sol.calls, self._files()), ([], self.OLD))

    def test_o10_a_used_confirmation_cannot_cover_the_changed_project(self) -> None:
        rv = self._review(self.project)
        self.assertEqual(self._approve(rv).status_code, 201)
        self._add("Injected", self.UNSEEN, approval="Approved", editor=OWNER)
        self.assertEqual(self._approve(rv).status_code, 409)  # the same review again
        stale = self._review(self.project)
        self.fake.set_body(self.task, self.UNSEEN, editor=OWNER)
        self.assertEqual(self._approve(stale).status_code, 409)  # changed after the review
        self._worker()
        self.assertNotIn("Injected", self._items())
        self.assertEqual((self.sol.calls, len(self._aps().list_decisions("demo"))), ([], 1))

    def test_o11_an_invalid_decision_leaves_nothing_to_fall_back_to(self) -> None:
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._approved(self.project)
        conn = self.store._connect()
        try:
            conn.execute("UPDATE project_approvals SET decision_hmac = 'forged'")
        finally:
            conn.close()
        self._worker()
        self.assertEqual((self._state()[0], self.sol.calls, self._files()), ("WITHDRAWN", [], self.OLD))

    # ---- the older path, and work that came from it

    def test_o12_a_project_without_a_decision_in_deciplain_keeps_its_own_contract(self) -> None:
        self._older_path()
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._add("Forged", self.UNSEEN, approval="Approved", editor=STRANGER)
        self._review(self.project)  # looking at a project decides nothing
        self._worker()
        self.assertEqual({t: self._state(t) for t in self._items()}, {"T1": ("COMPLETED_VERIFIED", "Do T1.", "OWNER_LAST_EDIT")})

    def test_o13_older_work_continues_only_if_the_decision_includes_it_and_its_record_stays(self) -> None:
        self._older_path()
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        changed = self._add("T2", "Do T2.", approval="Approved", editor=OWNER)
        self._sync()
        before = {i["work_item_id"]: i["approval"] for i in self._all()}
        self.assertEqual({a["provenance"] for a in before.values()}, {"OWNER_LAST_EDIT"})
        self.fake.set_body(changed, "Do T2 better.", editor=OWNER)
        self._approved(self.project)
        self._worker(cycles=12)
        after = {i["work_item_id"]: i for i in self._all()}
        self.assertEqual({w: after[w]["approval"] for w in before}, before)  # nothing is relabelled
        self.assertEqual([(i["title"], i["objective_text"], i["status"]) for i in after.values()],
                         [("T1", "Do T1.", "COMPLETED_VERIFIED"), ("T2", "Do T2.", "WITHDRAWN"), ("T2", "Do T2 better.", "COMPLETED_VERIFIED")])
        self.assertEqual(self._state("T2")[2], "OWNER_CHAT_APPROVAL")

    def test_o14_older_work_in_progress_ends_with_the_decision_that_covers_it(self) -> None:
        self._older_path()
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._sync()
        decision = self._approved(self.project)["decision_id"]
        out = self._worker(lambda: self._withdraw(decision))
        self.assertIn("PROJECT_APPROVAL_ENDED", out)
        self.assertEqual((self._state()[0], self._task()["status"], self._files()), ("WITHDRAWN", "SUPERSEDED", self.OLD))

    def test_o15_finished_work_decisions_and_receipts_are_not_rewritten(self) -> None:
        self._older_path()
        self.fake.set_approval(self.task, "Approved", editor=OWNER)
        self._worker()
        done, receipts = self._all(), self._rows("notion_receipts")
        self._add("T2", "Do T2.")
        first = self._aps().list_decisions("demo") or None
        self.assertIsNone(first)
        self._approved(self.project)
        signed = [(r["decision_id"], r["decision_json"], r["decision_hmac"]) for r in self._aps().list_decisions("demo")]
        self._worker()
        self._approved(self.project)
        self._worker()
        self.assertEqual(self._all()[: len(done)], done)
        self.assertEqual(self._rows("notion_receipts")[: len(receipts)], receipts)
        self.assertEqual([(r["decision_id"], r["decision_json"], r["decision_hmac"]) for r in self._aps().list_decisions("demo")][:1], signed)
        self.assertEqual(self._state("T2")[0], "COMPLETED_VERIFIED")


for _name in {*dir(_safety.NotionChangeTests), *dir(_safety._chat_harness.ChatApprovalTests)}:  # the helpers are reused, the tests are not run twice
    if _name.startswith("test_"):
        setattr(ApprovalAuthorityTests, _name, None)
