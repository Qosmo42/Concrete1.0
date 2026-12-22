import io
import json
import os
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
from importlib.resources import files
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest.mock import Mock, patch

from bolidiff import Case, Chunk, minimize
from bolidiff.adapters import booking, local_agent, transcribe
from bolidiff.cli import main, render


def example(language="hinglish"):
    path = files("bolidiff").joinpath("cases", language + ".json")
    return Case.load(json.loads(path.read_text(encoding="utf-8")))


class ReductionTests(unittest.TestCase):
    def test_all_examples(self):
        for language in ["hinglish", "en", "hi"]:
            with self.subTest(language=language):
                case = example(language)
                result = minimize(case, booking)
                self.assertEqual(result["status"], "reproduced")
                self.assertEqual(result["calls"], 18)
                smaller = Case.load(result["reduced"])
                self.assertEqual(smaller.chunks, case.chunks[2:4])
                self.assertEqual(booking(smaller.transcript), {"day": 15})
                self.assertEqual(
                    booking(smaller.transcript, fixed=True), smaller.expected
                )

    def test_different_failure_does_not_match(self):
        case = Case(
            "test", "en", (Chunk("trigger"), Chunk("intent", True)), {"day": 16}
        )
        result = minimize(case, lambda text: {"day": 15 if "trigger" in text else 14})
        self.assertEqual(result["original"], result["reduced"])

    def test_pinned_phrases_are_never_cut(self):
        result = minimize(example(), lambda _: {"day": 0})
        self.assertEqual(Case.load(result["reduced"]).chunks, (example().chunks[3],))

    def test_budget(self):
        agent = Mock(return_value={"day": 15})
        result = minimize(example(), agent, repeats=3, budget=8)
        self.assertEqual(result["status"], "budget_limited")
        self.assertEqual(agent.call_count, 6)
        with self.assertRaises(ValueError):
            minimize(example(), agent, repeats=4, budget=2)

    def test_unstable_original(self):
        agent = Mock(side_effect=[{"day": 15}, {"day": 16}, {"day": 15}])
        result = minimize(example(), agent)
        self.assertEqual(result["status"], "unstable")
        self.assertFalse(result["trials"])

    def test_passing_original(self):
        result = minimize(example(), lambda _: {"day": 16})
        self.assertEqual(result["status"], "passed")
        self.assertEqual(result["calls"], 3)

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            Case("name", "en", (Chunk("hello"),), {"day": 16})
        with self.assertRaises(ValueError):
            Case.load({"chunks": [{}]})
        with self.assertRaises(ValueError):
            minimize(example(), lambda _: {})

    def test_report_escapes_input(self):
        case = Case("<script>", "en", (Chunk("<img src=x>", True),), {"x": "<tag>"})
        report = render(minimize(case, lambda _: {"x": "<script>"}))
        self.assertNotIn("<script>", report)
        self.assertIn("&lt;img src=x&gt;", report)


class InterfaceTests(unittest.TestCase):
    def test_demo_and_exit_codes(self):
        with (
            TemporaryDirectory() as tmp,
            redirect_stdout(io.StringIO()),
            redirect_stderr(io.StringIO()),
        ):
            folder = Path(tmp) / "test"
            self.assertEqual(main(["demo", "--out", str(folder)]), 0)
            self.assertTrue((folder / "report.html").exists())
            self.assertEqual(main(["demo", "--out", str(folder)]), 2)
            args = ["check", str(folder / "regression.json"), "--agent"]
            self.assertEqual(main(args + ["buggy"]), 1)
            self.assertEqual(main(args + ["fixed"]), 0)

    def test_reject_external_endpoint(self):
        for url in [
            "https://example.com",
            "http://localhost@example.org",
            "http://127.0.0.1/?key=test",
        ]:
            with self.assertRaises(ValueError):
                local_agent(url)

    def test_http_replay(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                request = json.loads(
                    self.rfile.read(int(self.headers["Content-Length"]))
                )
                self.send_response(200)
                self.end_headers()
                self.wfile.write(
                    json.dumps({"state": booking(request["transcript"])}).encode()
                )

            def log_message(self, *args):
                pass

        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            agent = local_agent(f"http://127.0.0.1:{server.server_port}/replay")
            thread = Thread(target=server.handle_request, daemon=True)
            thread.start()
            self.assertEqual(agent("15 or 16"), {"day": 15})
            thread.join(timeout=2)

    def test_sarvam_import_offline(self):
        client = Mock()
        client.post.return_value.status_code = 200
        client.post.return_value.json.return_value = {
            "transcript": "hello",
            "words": [],
        }
        with (
            patch.dict("sys.modules", {"requests": client}),
            TemporaryDirectory() as tmp,
        ):
            clip = Path(tmp) / "test.wav"
            clip.write_bytes(b"example")
            self.assertEqual(transcribe(clip, "example")["transcript"], "hello")
            self.assertFalse(client.post.call_args.kwargs["allow_redirects"])
            client.post.return_value.status_code = 401
            with self.assertRaisesRegex(ValueError, "401"):
                transcribe(clip, "example")

    def test_upload_requires_opt_in(self):
        with patch.dict(os.environ, {}, clear=True), redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit):
                main(["transcribe", "clip.wav"])
            with self.assertRaises(ValueError):
                transcribe(Path("clip.wav"), "")
