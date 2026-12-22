import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

class LineCheckTests(unittest.TestCase):
    def test_exit_codes(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.txt"
            for data, expected in [(None, 2), (b"plain\n", 0), (b"windows\r\n", 1)]:
                with self.subTest(data=data):
                    if data is not None:
                        path.write_bytes(data)
                    result = subprocess.run(
                        [sys.executable, str(Path(__file__).with_name("linecheck.py")), str(path)],
                        capture_output=True,
                    )
                    self.assertEqual(result.returncode, expected, result.stderr)

    def test_mixed_endings_across_read_boundary(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "mixed.txt"
            path.write_bytes(b"x" * 65535 + b"\r\nplain\nold\r")
            result = subprocess.run(
                [sys.executable, str(Path(__file__).with_name("linecheck.py")), "--details", str(path)],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertEqual(result.stdout.splitlines(), [
                "2 carriage return(s)", "LF: 1, CRLF: 1, bare CR: 1",
            ])
