import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from ahdh.codex_planner import CloudPreflightBlocked, PlannerUnavailable, included_usage, plan, run_structured
from ahdh.core import propose_with_codex
from ahdh.credentials import redact_credentials


class CodexQuotaTests(unittest.TestCase):
    def setUp(self):
        self.bucket = {"credits": {"hasCredits": False}, "primary": {"usedPercent": 24}}

    def test_included_usage_without_paid_credits(self):
        flags = included_usage({"rateLimits": self.bucket, "rateLimitsByLimitId": {
            "additional": {"credits": None},
        }})
        self.assertFalse(flags["paid_credits"])
        self.assertEqual(flags["used_percent"], {"primary": 24})

    def test_refuses_unavailable_or_unconfirmed_allowance(self):
        for changes in ({"credits": {}}, {"credits": {"hasCredits": True}},
                        {"credits": {"hasCredits": False, "unlimited": True}},
                        {"primary": {"usedPercent": 100}}, {"primary": {"usedPercent": False}},
                        {"primary": []}, {"rateLimitReachedType": "limit"}):
            with self.subTest(changes=changes), self.assertRaises(PlannerUnavailable):
                included_usage({"rateLimits": {**self.bucket, **changes}})

    def test_refuses_paid_or_unconfirmed_additional_credits(self):
        for credits in ({"hasCredits": True}, {"hasCredits": False, "unlimited": True}, {}, []):
            with self.subTest(credits=credits), self.assertRaises(PlannerUnavailable):
                included_usage({"rateLimits": self.bucket, "rateLimitsByLimitId": {
                    "additional": {"credits": credits},
                }})

    def test_distinguishes_exhausted_allowance_from_unknown_allowance(self):
        for value, expected in ((100, "está agotado"), (None, "No se pudo comprobar"),
                                (101, "No se pudo comprobar")):
            with self.subTest(value=value), self.assertRaisesRegex(PlannerUnavailable, expected):
                included_usage({"rateLimits": {**self.bucket, "primary": {"usedPercent": value}}})
        with self.assertRaisesRegex(PlannerUnavailable, "límite de uso activo"):
            included_usage({"rateLimits": {**self.bucket, "rateLimitReachedType": "limit"}})

    def test_quota_block_prevents_inference_subprocess(self):
        with (patch("ahdh.codex_planner.executable", return_value="codex.exe"),
              patch("ahdh.codex_planner.account_status", side_effect=PlannerUnavailable("Unavailable")),
              patch("ahdh.codex_planner.subprocess.run") as launch):
            with self.assertRaises(PlannerUnavailable):
                run_structured("Synthetic task", {})
        launch.assert_not_called()

    def test_codex_preflight_and_inference_receive_filtered_environment(self):
        variables = {
            "OPENAI_API_KEY": "synthetic",
            "AZURE_OPENAI_API_KEY": "synthetic",
            "CODEX_API_KEY": "synthetic",
            "CHATGPT_TOKEN": "synthetic",
            "OLLAMA_API_KEY": "synthetic",
            "CODEX_HOME": "profile-location",
            "PATH": "runtime-location",
        }
        with (patch("ahdh.codex_planner.os", SimpleNamespace(environ=variables)),
              patch("ahdh.codex_planner.executable", return_value="codex.exe"),
              patch("ahdh.codex_planner.account_status", return_value={}) as preflight,
              patch("ahdh.codex_planner.subprocess.run", side_effect=TimeoutError) as infer,
              self.assertRaises(TimeoutError)):
            run_structured("Synthetic task", {})
        allowed = {key: variables[key] for key in ("CODEX_HOME", "PATH")}
        self.assertEqual(preflight.call_args.args[1], allowed)
        self.assertEqual(infer.call_args.kwargs["env"], allowed)

    def test_blocks_recognizable_credentials_before_any_codex_process(self):
        markers = {
            "ssh": "-----BEGIN OPENSSH PRIVATE KEY-----",
            "github": "ghp_" + "Z" * 36,
            "openai": "sk-proj-" + "Z" * 40,
            "header": "Bearer " + "Z" * 32 + "==",
            "aws": "AKIA" + "Z" * 16,
            "google": "AIza" + "Z" * 35,
            "slack": "xoxb-" + "1" * 20,
            "jwt": f"eyJ{'A' * 12}.eyJ{'B' * 12}.{'C' * 24}",
        }
        for kind, marker in markers.items():
            with (self.subTest(kind=kind),
                  patch("ahdh.codex_planner.executable") as find_binary):
                source = f'headers = {{"Authorization": "{marker}"}}\n'
                with self.assertRaises(CloudPreflightBlocked) as planning:
                    plan(f"Objective containing {marker}", {})
                with self.assertRaises(CloudPreflightBlocked) as editing:
                    propose_with_codex("Update price", {"price.py": source}, ["price.py"], None)
                find_binary.assert_not_called()
                self.assertNotIn(marker, str(planning.exception))
                self.assertNotIn(marker, str(editing.exception))
                self.assertNotIn(marker, redact_credentials(source))

    def test_cloud_editor_does_not_send_raw_verification_output(self):
        files = {"price.py": "PRICE = 1\n"}
        diagnostic = {"exit_code": 1, "output": r"Failure at C:\private\path with a synthetic secret"}
        with patch("ahdh.core.run_structured", return_value=({"edits": []}, {})) as send:
            propose_with_codex("Update price", files, files, diagnostic)
        prompt = send.call_args.args[0]
        self.assertNotIn(diagnostic["output"], prompt)
        request = json.loads(prompt.split("\n", 1)[1])
        self.assertEqual(request["verification_failure"], {"exit_code": 1})
        self.assertEqual(request["files"], files)
