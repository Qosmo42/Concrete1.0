"""Offline tests of the same membership checks and dispatch rules used by the skill."""

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import quota

# Load team.py with this test interpreter without running its virtualenv launcher.
with patch.object(sys, "prefix", str(quota.ROOT / "venv")):
    import team


class PlanChecks(unittest.TestCase):
    def test_worker_environment(self):
        for name in (
            "OPENAI_API_KEY",
            "KIMI_API_KEY",
            "GEMINI_API_KEY",
            "MINIMAX_API_KEY",
        ):
            self.assertNotIn(name, quota.ENV)
        self.assertIs(json.loads(quota.AGY_SETTINGS)["useG1Credits"], False)

    def test_cli_missing(self):
        with patch.object(quota.shutil, "which", return_value=None):
            for name in quota.CLI:
                self.assertFalse(quota.probe(name)["ready"])

    def test_codex_provider_override_stops_before_request(self):
        with (
            patch.dict(os.environ, {"OPENAI_BASE_URL": "https://example.invalid"}),
            patch.object(quota.subprocess, "Popen") as process,
            self.assertRaises(quota.Blocked),
        ):
            quota.codex()
        process.assert_not_called()

    def test_minimax_requires_token_plan(self):
        info = json.dumps({"minimaxModelSource": "api_key", "providers": []})
        with (
            patch.object(quota, "mm_model"),
            patch.object(quota, "output", return_value=info),
            patch.object(quota, "panel") as panel,
            self.assertRaises(quota.Blocked),
        ):
            quota.minimax()
        panel.assert_not_called()

    def test_least_remaining_window_and_unknown_quota(self):
        with (
            patch.object(quota.shutil, "which", return_value="/mock/client"),
            patch.object(quota, "CHECKS") as directory,
            patch.dict(quota.CHECKS_BY_ID, {"kimi": Mock()}),
        ):
            directory.is_dir.return_value = True
            directory.is_symlink.return_value = False
            directory.iterdir.return_value = []
            for limits, expected in [
                ({"5h": 99, "weekly": 9}, False),
                ({"5h": 10, "weekly": 99}, True),
                ({}, False),
                ({"5h": 101}, False),
            ]:
                with self.subTest(limits=limits):
                    quota.CHECKS_BY_ID["kimi"].return_value = ("OAuth", limits)
                    self.assertIs(quota.probe("kimi")["ready"], expected)


class Dispatch(unittest.TestCase):
    def test_unverified_coordinator_blocks_everyone(self):
        jobs = dict.fromkeys(team.WORKERS, "sample")
        with patch.object(team, "invoke") as invoke:
            results = team.send(jobs, {"codex": {"ready": False}})
            invoke.assert_not_called()
            self.assertEqual(set(results), team.WORKERS)
            self.assertTrue(all(not r["ok"] for r in results.values()))

    def test_one_unavailable_worker_does_not_repeat_the_rest(self):
        jobs = dict.fromkeys(team.WORKERS, "sample")
        checks = {name: {"ready": True} for name in quota.CLI}
        checks["antigravity"] = {"ready": False, "reason": "unavailable"}
        with patch.object(team, "invoke", return_value={"ok": True}) as invoke:
            results = team.send(jobs, checks)
            self.assertCountEqual(
                [c.args[0] for c in invoke.call_args_list], ["kimi", "minimax-code"]
            )
            self.assertTrue(results["kimi"]["ok"])
            self.assertTrue(results["minimax-code"]["ok"])
            self.assertFalse(results["antigravity"]["ok"])


if __name__ == "__main__":
    unittest.main()
