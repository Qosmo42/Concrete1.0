"""Local regression checks. All mutations are confined to temporary copies."""

import io
import json
import os
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import evaluate
import validate


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.root = self.home / "plugin"
        shutil.copytree(evaluate.PLUGIN, self.root)
        shutil.copy(evaluate.PLUGIN.parent / "CHANGELOG.md", self.home)
        shutil.copytree(evaluate.PLUGIN.parent / ".agents/plugins", self.home / ".agents/plugins")
        change = patch.object(validate, "ROOT", self.root)
        change.start()
        self.addCleanup(change.stop)

    def test_reject_version_mismatch(self):
        (self.home / "CHANGELOG.md").write_text("## 0.0.0\n")
        with self.assertRaisesRegex(ValueError, "Changelog"):
            validate.release()

    def test_reject_stale_marketplace(self):
        file = self.home / ".agents/plugins/marketplace.json"
        data = json.loads(file.read_text())
        data["plugins"][0]["source"]["path"] = "./moved"
        file.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, "marketplace"):
            validate.release()

    def test_reject_duplicate_name(self):
        file = self.root / "skills" / evaluate.CODE / "SKILL.md"
        file.write_text(file.read_text().replace(evaluate.CODE, evaluate.DOMAIN))
        with self.assertRaisesRegex(ValueError, "mismatched name"):
            validate.skills()

    def test_reject_missing_link(self):
        (self.home / "README.md").write_text("[missing](absent.md)")
        with self.assertRaisesRegex(ValueError, "broken link"):
            validate.links(self.home)

    def test_reject_links_outside_installed_package(self):
        (self.root / "README.md").write_text("[works only in checkout](../CHANGELOG.md)")
        with self.assertRaisesRegex(ValueError, "broken link"):
            validate.links(self.home)

    def test_reject_missing_rubric_row(self):
        (self.home / "RUBRIC.md").write_text("")
        with patch.object(evaluate, "HERE", self.home), self.assertRaisesRegex(ValueError, "rubric"):
            validate.evaluations()

    def test_reject_stale_cache(self):
        version, market = validate.release()
        name = evaluate.COORDINATOR
        cache = self.home / "plugins/cache" / market / name / version
        shutil.copytree(self.root, cache)
        state = {"installed": [{"pluginId": f"{name}@{market}", "enabled": True, "installed": True,
                               "version": version, "source": {"path": str(self.root)}}]}
        with patch.dict(os.environ, CODEX_HOME=str(self.home)), patch(
                "validate.subprocess.check_output", return_value=json.dumps(state)):
            (cache / "README.md").write_text("old copy")
            with self.assertRaisesRegex(ValueError, "contents differ"):
                validate.installed(version, market)

    def test_activation_hides_key_and_copies_just_one_project(self):
        for case, (fixture, _, request) in evaluate.ACTIVATION.items():
            with self.subTest(case=case), tempfile.TemporaryDirectory() as dest, patch(
                    "evaluate.tempfile.mkdtemp", return_value=dest), redirect_stdout(io.StringIO()) as output:
                evaluate.prepare(case)
                work = Path(dest) / "workspace"
                self.assertEqual(output.getvalue().splitlines(), [f"Open only {work} in a fresh session.", request])
                self.assertEqual(evaluate.snapshot(work), evaluate.snapshot(evaluate.CASES / fixture))

    def test_report_covers_both_modes(self):
        with redirect_stdout(io.StringIO()) as output:
            evaluate.report()
        for case in (*evaluate.ACTIVATION, *evaluate.REQUESTS):
            self.assertEqual(output.getvalue().count(f"| {case} |"), 1)


if __name__ == "__main__":
    unittest.main()
