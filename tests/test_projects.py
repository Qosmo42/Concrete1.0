import tempfile
import unittest
from pathlib import Path
import json

from ahdh.core import Journal
from ahdh.projects import Projects
from ahdh.repository import git


class ProjectsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        repo = self.root / "repo"
        repo.mkdir()
        git(repo, "init", "-q")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "--allow-empty", "-qm", "Initial")
        self.registry = Projects(Journal(self.root / "state"))
        self.profile = {"name": "Demo", "repo": "repo", "verify": ["py.exe", "-3.12", "verify.py"]}

    def task(self, **fields):
        path = self.root / "task.json"
        path.write_text(json.dumps({"project": "demo", "version": 1, "objective": "Fix issue", **fields}),
                        encoding="utf-8")
        return self.registry.load_task(path)

    def test_persistent_profile_and_explicit_replacement(self):
        self.registry.save(self.profile, self.root)
        with self.assertRaisesRegex(ValueError, "ya existe"):
            self.registry.save({**self.profile, "name": "demo"}, self.root)
        self.registry = Projects(Journal(self.root / "state"))
        self.assertEqual(self.task().repo, (self.root / "repo").resolve())
        self.assertEqual(self.task().planner, "local")
        self.assertEqual(self.task().verify[-1], "verify.py")
        self.registry.save({**self.profile, "max_attempts": 3}, self.root, replace=True)
        self.assertEqual(self.task().max_attempts, 3)

    def test_persistent_project_references_are_read_only_and_can_be_replaced(self):
        from ahdh.lifecycle import preview_task

        repo = self.root / "repo"
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        (repo / "requirements.md").write_text("Preserve the rate contract.\n", encoding="utf-8")
        git(repo, "add", ".")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Rules")
        journal = Journal(self.root / "state")
        self.registry.save({**self.profile, "read_only": ["requirements.md"]}, self.root)
        self.registry = Projects(journal)

        current = preview_task(self.task(files=["rate.py"]), journal)
        self.assertEqual(current["editable"], ["rate.py"])
        self.assertFalse(current["context"]["requirements.md"]["editable"])
        self.assertEqual(current["context"]["requirements.md"]["reasons"], ["read_only"])

        override = preview_task(self.task(files=["rate.py"], read_only=[]), journal)
        self.assertNotIn("requirements.md", override["context"])
        self.assertNotEqual(current["sha256"], override["sha256"])
        with self.assertRaisesRegex(ValueError, "rutas distintas"):
            self.task(files=["requirements.md"])

    def test_task_can_lower_but_not_raise_project_attempt_limit(self):
        self.registry.save({**self.profile, "max_attempts": 2}, self.root)
        self.assertEqual(self.task().max_attempts, 2)
        self.assertEqual(self.task(max_attempts=1).max_attempts, 1)
        for limit in (0, 3, 1.0, True):
            with self.subTest(limit=limit), self.assertRaisesRegex(ValueError, "entre 1 y 2"):
                self.task(max_attempts=limit)

    def test_requirements_trace_to_deduplicated_committed_read_only_documents(self):
        from ahdh.lifecycle import preview_task, prepare

        repo = self.root / "repo"
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        (repo / "contract.md").write_text("Preserve the rate contract.\n", encoding="utf-8")
        git(repo, "add", ".")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Rules")
        journal = Journal(self.root / "state")
        requirements = {"REQ-001": "contract.md", "REQ-002": "contract.md"}
        self.registry.save({**self.profile, "requirements": requirements}, self.root)
        task = self.task(files=["rate.py"])
        self.assertEqual(task.requirements, requirements)
        self.assertEqual(task.read_only, ("contract.md",))
        preview = preview_task(task, journal)
        self.assertEqual(preview["requirements"], requirements)
        self.assertFalse(preview["context"]["contract.md"]["editable"])
        self.assertIn("sha256", preview["context"]["contract.md"])
        self.assertEqual(preview["context_order"].count("contract.md"), 1)
        run = prepare(task, journal, expected_preview=preview["sha256"])
        self.assertEqual(journal.events(run)[0]["task"]["requirements"], requirements)
        changed_ids = self.task(files=["rate.py"], requirements={"REQ-003": "contract.md"})
        with self.assertRaisesRegex(ValueError, "ya no coincide"):
            prepare(changed_ids, journal, expected_preview=preview["sha256"])
        with self.assertRaisesRegex(ValueError, "rutas distintas"):
            self.task(files=["contract.md"])

    def test_preview_pins_context_order_before_inference(self):
        from ahdh.core import execute
        from ahdh.lifecycle import prepare, preview_task

        repo = self.root / "repo"
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        (repo / "contract.md").write_text("Keep the rate contract.\n", encoding="utf-8")
        git(repo, "add", ".")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Rules")
        journal = Journal(self.root / "state")
        self.registry.save(self.profile, self.root)
        task = self.task(files=["rate.py"], read_only=["contract.md"])
        preview = preview_task(task, journal)
        submitted = prepare(task, journal, expected_preview=preview["sha256"])
        queued = journal.events(submitted)[0]
        self.assertEqual(preview["context_order"], ["rate.py", "contract.md"])
        self.assertEqual(queued["context_order"], preview["context_order"])

        run, status = execute(task, journal, expected_context=queued["context_sha256"],
                              expected_order=queued["context_order"][::-1])
        self.assertEqual(status, "failed")
        self.assertIn("orden del contexto", journal.events(run)[-1]["error"])
        self.assertFalse(any(e["event"] == "editing" for e in journal.events(run)))

    def test_cloud_requires_consent_and_task_cannot_override_profile(self):
        with self.assertRaisesRegex(ValueError, "allow_cloud"):
            self.registry.save({**self.profile, "planner": "codex-plus"}, self.root)
        self.registry.save(self.profile, self.root)
        with self.assertRaisesRegex(ValueError, "solo puede declarar"):
            self.task(planner="codex-plus")
        self.registry.save({**self.profile, "planner": "codex-plus", "allow_cloud": True},
                           self.root, replace=True)
        self.assertEqual(self.task().planner, "codex-plus")

    def test_cloud_editor_requires_explicit_source_consent(self):
        settings = {**self.profile, "editor": "codex-plus"}
        with self.assertRaisesRegex(ValueError, "allow_cloud_source"):
            self.registry.save(settings, self.root)
        self.registry.save({**settings, "allow_cloud_source": True}, self.root)
        self.assertEqual(self.task().editor, "codex-plus")
        with self.assertRaisesRegex(ValueError, "allow_cloud_source"):
            self.task(semantic_scope=".")

    def test_cloud_objective_credential_is_rejected_before_preview_and_queue(self):
        from ahdh.lifecycle import prepare, preview_task
        from ahdh.scheduler import tasks

        journal = Journal(self.root / "state")
        token = "ghp_" + "Z" * 36
        for settings in ({"planner": "codex-plus", "allow_cloud": True},
                         {"planner": "auto", "allow_cloud": True},
                         {"editor": "codex-plus", "allow_cloud_source": True}):
            with self.subTest(settings=settings):
                self.registry.save({**self.profile, **settings}, self.root, replace=True)
                task = self.task(objective=f"Update rate with {token}")
                for submit in (preview_task, prepare):
                    with self.assertRaisesRegex(ValueError, "posible credencial") as error:
                        submit(task, journal)
                    self.assertNotIn(token, str(error.exception))
                self.assertEqual(tasks(journal), [])

    def test_selects_named_verification_and_pins_order(self):
        from ahdh.lifecycle import prepare

        suite = [["py.exe", "unit.py"], ["py.exe", "contract.py"]]
        self.registry.save({**self.profile, "verification_profiles": {"full": suite}}, self.root)
        selected = self.task(verification_profile="full")
        self.assertEqual(selected.verify, tuple(suite[0]))
        self.assertEqual(selected.verify_additional, (tuple(suite[1]),))
        journal = Journal(self.root / "state")
        run = prepare(selected, journal)
        self.registry.save(self.profile, self.root, replace=True)
        self.assertEqual(journal.events(run)[0]["task"]["verify_additional"], [suite[1]])
        with self.assertRaisesRegex(ValueError, "no existe"):
            self.task(verification_profile="full")

    def test_routes_verification_by_editable_path_and_keeps_default_for_unmatched(self):
        from ahdh.lifecycle import prepare, preview_task
        from ahdh.scheduler import tasks

        repo = self.root / "repo"
        (repo / "src").mkdir()
        (repo / "src/fee.py").write_text("def calculate(): return 10\n", encoding="utf-8")
        (repo / "consumer.py").write_text("from src.fee import calculate\n", encoding="utf-8")
        (repo / "integration.py").write_text("import consumer\n", encoding="utf-8")
        (repo / "other.py").write_text("OTHER = 1\n", encoding="utf-8")
        git(repo, "add", ".")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "-qm", "Source")
        command = ["py.exe", "verify_fee.py"]
        integration = ["py.exe", "verify_integration.py"]
        self.registry.save({
            **self.profile, "verification_profiles": {"fee": [command], "integration": [integration]},
            "verification_paths": {"fee": ["src", "consumer.py"], "integration": ["integration.py"]},
        }, self.root)
        journal = Journal(self.root / "state")
        task = self.task(symbols=["calculate"])
        preview = preview_task(task, journal)
        self.assertEqual(preview["editable"], ["src/fee.py"])
        self.assertEqual(tasks(journal), [])
        with self.assertRaisesRegex(ValueError, "ya no coincide"):
            prepare(self.task(symbols=["calculate"], objective="Different objective"), journal,
                    expected_preview=preview["sha256"])
        self.assertEqual(tasks(journal), [])
        scoped = prepare(task, journal, expected_revision=preview["revision"], expected_preview=preview["sha256"])
        event = journal.events(scoped)[0]
        self.assertEqual(event["task"]["verify"], command)
        self.assertEqual(preview["revision"], event["revision"])
        self.assertEqual(preview["sha256"], event["preview_sha256"])
        self.assertEqual(preview["verification"], event["verification"])
        self.assertEqual(preview["verify"], [tuple(command), tuple(integration)])
        self.assertEqual(event["verification"]["profiles"], {
            "fee": ["src/fee.py", "consumer.py"], "integration": ["integration.py"],
        })
        self.assertEqual(event["verification"]["consumers"], ["consumer.py", "integration.py"])
        self.assertEqual(event["task"]["verify_additional"], [integration])
        mixed = prepare(self.task(files=["src/fee.py", "other.py"]), journal)
        event = journal.events(mixed)[0]
        self.assertTrue(event["verification"]["default_included"])
        self.assertEqual(event["task"]["verify_additional"], [command, integration])

    def test_verification_policy_keeps_default_when_editable_web_source_is_unindexed(self):
        from types import SimpleNamespace
        from unittest.mock import patch
        from ahdh.lifecycle import preview_task

        repo = self.root / "repo"
        (repo / "rate.ts").write_text("export const rate = 5;\n", encoding="utf-8")
        git(repo, "add", ".")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "TS source")
        narrow = ["node.exe", "verify_rate.mjs"]
        self.registry.save({**self.profile, "verification_profiles": {"rate": [narrow]},
                            "verification_paths": {"rate": ["rate.ts"]}}, self.root)
        journal = Journal(self.root / "state")
        with patch("ahdh.web_index.os", SimpleNamespace(environ={})):
            preview = preview_task(self.task(files=["rate.ts"]), journal)
        self.assertEqual(preview["verification"]["unindexed_editable"], ["rate.ts"])
        self.assertTrue(preview["verification"]["default_included"])
        self.assertEqual(preview["verify"], [tuple(self.profile["verify"]), tuple(narrow)])

    def test_stale_preview_does_not_enqueue(self):
        from ahdh.lifecycle import prepare, revision_at
        from ahdh.scheduler import tasks

        self.registry.save(self.profile, self.root)
        task = self.task()
        previous = revision_at(task.repo)
        git(task.repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "--allow-empty", "-qm", "Advance HEAD")
        journal = Journal(self.root / "state")
        with self.assertRaisesRegex(ValueError, "no coincide"):
            prepare(task, journal, expected_revision=previous)
        self.assertEqual(tasks(journal), [])

    def test_preview_fingerprint_rejects_modified_verifier_on_same_revision(self):
        from ahdh.lifecycle import prepare, preview_task
        from ahdh.scheduler import tasks

        repo = self.root / "repo"
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        git(repo, "add", "rate.py")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "-qm", "Add rate")
        journal = Journal(self.root / "state")
        self.registry.save(self.profile, self.root)
        prior = preview_task(self.task(files=["rate.py"]), journal)
        self.assertEqual(prior["objective"], "Fix issue")
        self.registry.save({**self.profile, "verify": ["py.exe", "other.py"]}, self.root, replace=True)
        changed = self.task(files=["rate.py"])
        self.assertEqual(preview_task(changed, journal)["revision"], prior["revision"])
        with self.assertRaisesRegex(ValueError, "ya no coincide"):
            prepare(changed, journal, expected_preview=prior["sha256"])
        self.assertEqual(tasks(journal), [])

    def test_worker_stops_when_approved_structural_context_drifted(self):
        from unittest.mock import patch
        from ahdh.lifecycle import execute_queued, prepare, preview_task

        repo = self.root / "repo"
        (repo / "rate.py").write_text("RATE = 5\n", encoding="utf-8")
        git(repo, "add", "rate.py")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
            "commit", "-qm", "Add rate")
        journal = Journal(self.root / "state")
        self.registry.save(self.profile, self.root)
        task = self.task(files=["rate.py"])
        preview = preview_task(task, journal)
        run = prepare(task, journal, expected_preview=preview["sha256"])
        with patch("ahdh.core.structural_context_digest", return_value="changed"), patch("ahdh.core.Ollama") as ollama:
            _, status = execute_queued(journal, run)
        self.assertEqual(status, "failed")
        self.assertIn("estructural", journal.events(run)[-1]["error"])
        ollama.assert_not_called()

    def test_auto_escalates_only_after_matching_local_failure_and_consent(self):
        from ahdh.lifecycle import prepare, recover

        journal = Journal(self.root / "state")
        config = {**self.profile, "planner": "auto", "allow_cloud": True}
        self.registry.save(config, self.root)

        def queued(**fields):
            run = prepare(self.task(**fields), journal)
            return run, journal.events(run)[0]

        local, event = queued()
        self.assertEqual(event["routing"]["reason"], "no_comparable_local_failure")
        journal.record(local, "verification_failed")

        _, different = queued(objective="Different task")
        self.assertEqual(different["task"]["planner"], "local")
        for field in ({"files": ["rate.py"]}, {"symbols": ["rate"]}):
            with self.subTest(field=field):
                _, different = queued(**field)
                self.assertEqual(different["routing"]["reason"], "no_comparable_local_failure")
                self.assertEqual(different["task"]["planner"], "local")
        self.registry.save({**config, "verify": ["py.exe", "different_check.py"]}, self.root, replace=True)
        _, different = queued()
        self.assertEqual(different["routing"]["reason"], "no_comparable_local_failure")
        self.assertEqual(different["task"]["planner"], "local")
        self.registry.save(config, self.root, replace=True)
        hybrid, event = queued()
        self.assertEqual(event["task"]["planner"], "codex-plus")
        self.assertEqual(event["routing"]["evidence"]["local"]["run"], local)
        journal.record(hybrid, "verification_failed")
        _, compared = queued()
        self.assertEqual(compared["routing"]["reason"], "hybrid_also_failed")

        recovered = recover(journal, local)
        self.assertEqual(journal.events(recovered)[0]["task"]["planner"], "local")
        self.assertEqual(recover(journal, local), recovered)
        journal.record(recovered, "verification_failed")
        subsequent = recover(journal, local)
        self.assertNotEqual(subsequent, recovered)
        self.assertEqual(journal.events(subsequent)[0]["recovered_from"], local)

        self.registry.save({**config, "allow_cloud": False}, self.root, replace=True)
        _, denied = queued()
        self.assertEqual(denied["routing"]["reason"], "cloud_not_authorized")
        self.assertEqual(denied["task"]["planner"], "local")

    def test_profile_time_budget_allows_only_a_reduction_for_each_task(self):
        self.registry.save({**self.profile, "max_seconds": 30}, self.root)
        self.assertEqual(self.task().max_seconds, 30)
        self.assertEqual(self.task(max_seconds=5).max_seconds, 5)
        for limit in (0, 31, None, True):
            with self.subTest(limit=limit), self.assertRaises(ValueError):
                self.task(max_seconds=limit)

    def test_auto_distinguishes_exhausted_model_proposals_from_environment_failures(self):
        from ahdh.lifecycle import prepare

        journal = Journal(self.root / "state")
        self.registry.save({**self.profile, "planner": "auto", "allow_cloud": True}, self.root)

        def queued():
            run = prepare(self.task(), journal)
            return run, journal.events(run)[0]["routing"]

        first, _ = queued()
        journal.record(first, "failed", error="Environment unavailable")
        local, routing = queued()
        self.assertEqual(routing["reason"], "no_comparable_local_failure")
        journal.record(local, "failed", reason="proposal_rejected")
        hybrid, routing = queued()
        self.assertEqual(routing["planner"], "codex-plus")
        self.assertEqual(routing["reason"], "local_proposal_rejected")
        journal.record(hybrid, "failed", reason="proposal_rejected")
        _, routing = queued()
        self.assertEqual(routing["reason"], "hybrid_also_failed")
        self.assertEqual(routing["planner"], "local")

    def test_worker_blocks_queued_and_recovered_cloud_tasks_after_revocation(self):
        from ahdh.lifecycle import prepare, recover, run_job

        journal = Journal(self.root / "state")
        for cloud_settings in (
            {"planner": "codex-plus", "allow_cloud": True},
            {"editor": "codex-plus", "allow_cloud_source": True},
        ):
            with self.subTest(cloud_settings=cloud_settings):
                self.registry.save({**self.profile, **cloud_settings}, self.root, replace=True)
                run = prepare(self.task(), journal)
                self.registry.save(self.profile, self.root, replace=True)
                self.assertEqual(run_job(journal, run), "planner_blocked")
                child = recover(journal, run)
                self.assertEqual(run_job(journal, child), "planner_blocked")
                for blocked in (run, child):
                    events = journal.events(blocked)
                    self.assertNotIn("started", [event["event"] for event in events])
                    self.assertIn("ya no autoriza", events[-1]["error"])

    def test_worker_rechecks_cloud_permission_before_retry(self):
        from unittest.mock import patch
        from ahdh.lifecycle import execute_queued, prepare, scratch_path
        from ahdh.metrics import read_metrics

        repo = self.root / "repo"
        (repo / "rate.py").write_bytes(b"RATE = 5\n")
        git(repo, "add", "rate.py")
        git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Add rate")
        self.registry.save({**self.profile, "editor": "codex-plus", "allow_cloud_source": True,
                            "max_attempts": 2}, self.root)
        journal = Journal(self.root / "state")
        run = prepare(self.task(files=["rate.py"]), journal)
        scratch_path(journal, run).mkdir(parents=True)

        def verify(_, __, ___, attempt, *args):
            if attempt == 1:
                self.registry.save(self.profile, self.root, replace=True)
            return 1, "Incorrect rate"

        with (patch("ahdh.core.verify_task", side_effect=verify),
              patch("ahdh.core.propose_with_codex", return_value=(
                  [{"path": "rate.py", "content": "RATE = 6\n"}], {}
              )) as editor):
            self.assertEqual(execute_queued(journal, run), (run, "planner_blocked"))
        editor.assert_called_once()
        metrics = read_metrics(journal, run)
        self.assertEqual(metrics["codex"]["calls"], 1)
        self.assertEqual(metrics["context"]["editor_prepared_bytes"], len(b"RATE = 5\n"))
        self.assertIn("ya no autoriza", journal.events(run)[-1]["error"])
        self.assertEqual(git(repo, "status", "--porcelain").stdout, b"")
