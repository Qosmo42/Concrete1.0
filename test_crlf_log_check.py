import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name('crlf_log_check.py')


class LogTest(unittest.TestCase):
    def run_cli(self, data, *args):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / 'sample.log'
            log.write_bytes(data)
            run = subprocess.run([sys.executable, SCRIPT, log, *args], capture_output=True)
            self.assertEqual(log.read_bytes(), data)
            return run

    def test_real_blank_line_not_flagged(self):
        self.assertEqual(self.run_cli(b'a\r\n\r\nb\n').returncode, 0)

    def test_reports_exact_positions(self):
        run = self.run_cli(b'a\nabc\r\r\nb\nxx\r\r\r\n')
        self.assertEqual(run.returncode, 1)
        self.assertIn(b'line 2, byte 5: 2 CR', run.stdout)
        self.assertIn(b'line 4, byte 12: 3 CR', run.stdout)

    def test_repair_leaves_intentional_blanks_and_bare_cr(self):
        run = self.run_cli(b'a\r\n\r\nb\r\r\n\r\nend\rprogress', '--repair')
        self.assertEqual(run.returncode, 0)
        self.assertEqual(run.stdout, b'a\r\n\r\nb\r\n\r\nend\rprogress')

    def test_repair_does_not_reencode_text(self):
        self.assertEqual(self.run_cli(b'caf\xc3\xa9\r\r\nlast', '--repair').stdout, b'caf\xc3\xa9\r\nlast')

    def test_binary_and_utf16_refused(self):
        for data in (b'a\0\r\r\n', b'\xff\xfea'):
            run = self.run_cli(data, '--repair')
            self.assertEqual((run.returncode, run.stdout), (2, b''))

    @unittest.skipUnless(os.name == 'nt', 'Windows textwriter reproduction')
    def test_windows_retranslation(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / 'translated.log'
            with log.open('w', encoding='utf-8', newline=None) as f:
                f.write('first\r\nsecond\r\n')
            self.assertEqual(log.read_bytes(), b'first\r\r\nsecond\r\r\n')
            self.assertEqual(self.run_cli(log.read_bytes(), '--repair').stdout, b'first\r\nsecond\r\n')


if __name__ == '__main__':
    unittest.main()
