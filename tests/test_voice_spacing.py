import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from voice import line_padding


class LineSpacingTests(unittest.TestCase):
    def test_counts_both_quiet_edges_but_not_internal_pauses(self):
        previous = [900, 0, -1200] + [40] * 12000
        current = [-70] * 24000 + [800, 0, 900]
        self.assertEqual(line_padding(previous, current), 60000)

    def test_no_padding_when_recording_already_has_long_gap(self):
        self.assertEqual(line_padding([800] + [0] * 97000, [1200]), 0)

    def test_no_quiet_edges(self):
        self.assertEqual(line_padding([-900], [1200]), 96000)

    def test_silent_line_needs_review(self):
        with self.assertRaisesRegex(ValueError, '干声'):
            line_padding([1200], [0, 0])
