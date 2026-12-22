"""Unit and integration tests for git-ai-lens."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from git_ai_lens.analyzer import analyze_repo
from git_ai_lens.cli import main
from git_ai_lens.demo import create_demo_repo
from git_ai_lens.detectors import classify_commit
from git_ai_lens.render_html import render_html_report
from git_ai_lens.render_svg import render_svg_card


class DetectorTests(unittest.TestCase):
    def test_verified_agents(self) -> None:
        cases = [
            ("Co-Authored-By: Claude <noreply@anthropic.com>", "Claude Code"),
            ("Co-Authored-By: Cursor <cursoragent@cursor.com>", "Cursor"),
            ("Co-Authored-By: GitHub Copilot <copilot@github.com>", "GitHub Copilot"),
            ("Co-Authored-By: OpenAI Codex <codex@openai.com>", "OpenAI Codex"),
            ("Co-Authored-By: Gemini <gemini-cli@google.com>", "Gemini CLI"),
            ("Co-Authored-By: aider <aider@aider.chat>", "Aider"),
            ("Co-Authored-By: Devin <devin@cognition.ai>", "Devin"),
        ]
        for msg, expected in cases:
            res = classify_commit("Dev", "dev@x.com", "Dev", "dev@x.com", f"feat: x\n\n{msg}", 20, 1)
            self.assertTrue(res.is_ai)
            self.assertEqual(res.agent, expected)
            self.assertEqual(res.confidence, "verified")

    def test_human_commit_default(self) -> None:
        res = classify_commit("Dev", "dev@x.com", "Dev", "dev@x.com", "fix: typo", 2, 1)
        self.assertFalse(res.is_ai)
        self.assertEqual(res.agent, "Human")
        self.assertEqual(res.confidence, "human")

    def test_heuristic_opt_in(self) -> None:
        off = classify_commit("Dev", "dev@x.com", "Dev", "dev@x.com", "feat: big", 250, 5, 60, include_heuristics=False)
        self.assertFalse(off.is_ai)
        on = classify_commit("Dev", "dev@x.com", "Dev", "dev@x.com", "feat: big", 250, 5, 60, include_heuristics=True)
        self.assertTrue(on.is_ai)
        self.assertEqual(on.confidence, "heuristic")


class EndToEndRepoTests(unittest.TestCase):
    def test_demo_repo_forensics_and_outputs(self) -> None:
        with create_demo_repo() as repo_path:
            report = analyze_repo(repo_path, survival_days=14)
            self.assertEqual(report.total_commits, 21)
            self.assertGreater(report.ai_commits, 10)
            self.assertGreater(report.human_commits, 4)
            self.assertIsNotNone(report.ai_survival_rate)
            self.assertIsNotNone(report.human_survival_rate)
            hotspot_paths = [h.path for h in report.hotspots]
            self.assertIn("src/auth/oauth.ts", hotspot_paths)
            self.assertIn("src/billing/webhook.ts", hotspot_paths)

            svg = render_svg_card(report, theme="dark")
            self.assertIn("<svg", svg)
            self.assertIn("acme-saas-api", svg)

            html = render_html_report(report)
            self.assertIn("<!DOCTYPE html>", html)
            self.assertIn("src/auth/oauth.ts", html)

            as_json = json.dumps(report.to_dict())
            self.assertIn("thrash_hotspots", as_json)

    def test_cli_demo_exports(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            svg_out = Path(tmp) / "card.svg"
            html_out = Path(tmp) / "report.html"
            rc = main(["--demo", "--no-color", "--svg", str(svg_out), "--html", str(html_out)])
            self.assertEqual(rc, 0)
            self.assertTrue(svg_out.exists() and svg_out.stat().st_size > 500)
            self.assertTrue(html_out.exists() and html_out.stat().st_size > 2000)


if __name__ == "__main__":
    unittest.main()
