"""Offline regressions. Run with python -m unittest discover -s tests."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import install
import clip
import match
import translate


class WorkflowTests(unittest.TestCase):
    def test_antigravity_skill_directory(self):
        expected = Path.home() / ".gemini/config/skills/bilingual-video"
        for client in ("gemini", "antigravity"):
            self.assertEqual(install.skill_directory(client), expected)

    def test_invalid_ranges_and_timelines(self):
        self.assertEqual(clip.seconds("1:02:03.25"), 3723.25)
        for bad in ["-1", "nan", "1:61", "1:2:3:4"]:
            with self.assertRaises(ValueError):
                clip.seconds(bad)
        first = dict(id=1, start=0, end=1, en="Hello")
        for second in [dict(id=1, start=1, end=2), dict(id=2, start=.95, end=2),
                       dict(id=2, start=1, end=2.1), dict(id=2, start=1, end=1)]:
            with self.assertRaises(ValueError):
                clip.validate([first, dict(second, en="World")], 2)

    def test_translation_ids_and_content(self):
        english = {"1": "Why?", "2": "This works."}
        result = translate.parse_translation('{"2":"这行得通。","1":"为什么？"}', english)
        self.assertEqual(list(result.values()), ["为什么？", "这行得通。"])
        for bad in ['{"1":"对"}', '{"1":"对","1":"好","2":"好"}', '{"1":"对","2":"[中文待翻译]"}',
                    '{"1":"Yes","2":"好"}', '{"1":"对","3":"好"}', '{"1":"好","2":null}']:
            with self.assertRaises(ValueError):
                translate.parse_translation(bad, english)

    @patch.dict(os.environ, {"OPENAI_API_KEY": "openai-test", "ANTHROPIC_API_KEY": "claude-test",
                            "GEMINI_API_KEY": "gemini-test", "DEEPSEEK_API_KEY": "deepseek-test",
                            "VIDEO_BASE_URL": "https://example.invalid/v1"}, clear=True)
    @patch("translate.requests.post")
    def test_provider_contracts_and_cache(self, post):
        for provider in translate.PROVIDERS:
            with self.subTest(provider=provider), tempfile.TemporaryDirectory() as tmp:
                answer = '{"1":"你好！"}'
                if provider == "anthropic":
                    body = {"content": [{"type": "text", "text": answer}]}
                else:
                    body = {"choices": [{"message": {"content": answer}}]}
                post.reset_mock()
                post.return_value = Mock(status_code=200, json=lambda: body)
                for _ in range(2):
                    values = translate.translate({"1": "Hello!"}, Path(tmp), provider, "test")
                    self.assertEqual(values["1"], "你好！")
                post.assert_called_once()
                headers = post.call_args.kwargs["headers"]
                endpoint = post.call_args.args[0]
                if provider == "anthropic":
                    self.assertTrue(endpoint.endswith("/v1/messages"))
                    self.assertEqual(headers["x-api-key"], "claude-test")
                else:
                    self.assertTrue(endpoint.endswith("/chat/completions"))
                if provider in ("ollama", "compatible"):
                    self.assertEqual(headers, {})
                self.assertNotIn("-test", next(Path(tmp).glob("*.json")).read_text(encoding="utf-8"))

    @patch("translate.time.sleep")
    @patch("translate.requests.post")
    def test_resume_after_partial_translation(self, post, sleep):
        def success(start, stop):
            reply = json.dumps({str(n): "已译" for n in range(start, stop)})
            body = {"choices": [{"message": {"content": reply}}]}
            return Mock(status_code=200, json=lambda: body)

        post.side_effect = [success(1, 25), Mock(status_code=401), Mock(status_code=429), success(25, 26)]
        english = {str(i): f"Line {i}" for i in range(1, 26)}
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(RuntimeError, "401"):
                translate.translate(english, Path(tmp), "ollama", "local")
            self.assertEqual(len(translate.translate(english, Path(tmp), "ollama", "local")), 25)
            self.assertEqual(post.call_count, 4)
            sleep.assert_called_once()

    def test_match_recovers_splice_and_rejects_silence(self):
        source = np.random.default_rng(7).standard_normal(12 * match.RATE)
        ref = np.concatenate([source[match.RATE:4*match.RATE], source[7*match.RATE:]]) * .4
        groups = list(match.ranges(match.matches(source, ref)))
        self.assertEqual([g[0][1] for g in groups], [1.0, 4.0])
        self.assertEqual(list(match.matches(source, ref * 0)), [])
