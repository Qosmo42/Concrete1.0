import json
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXAMPLE = HERE.parents[1] / "packages/contracts/align.example.json"


def run_worker(request: dict) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(HERE / "main.py")],
        input=json.dumps(request),
        text=True,
        capture_output=True,
        timeout=5,
    )


class WorkerTests(unittest.TestCase):
    def test_example_preserves_note_boundaries(self) -> None:
        result = run_worker(json.loads(EXAMPLE.read_text()))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            json.loads(result.stdout)["events"],
            [
                {"start": 2, "end": 17, "key": 64, "kana": "カ", "mora": 0},
                {"start": 17, "end": 32, "key": 64, "kana": "サ", "mora": 1},
            ],
        )

    def test_no_fit_requests_rewrite(self) -> None:
        request = json.loads(EXAMPLE.read_text())
        request["notes"][0]["end"] = 12
        result = run_worker(request)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {"status": "rewrite"})

    def test_invalid_input_is_not_a_rewrite(self) -> None:
        request = json.loads(EXAMPLE.read_text())
        request["notes"][0]["key"] = 128
        result = run_worker(request)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("Invalid notes", result.stderr)
