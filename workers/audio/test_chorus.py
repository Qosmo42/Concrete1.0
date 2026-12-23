import unittest

from chorus import build_notes, change_line, splice


def note(start, end, kana):
    return dict(start_frame=start, end_frame=end, key=60, kana=kana)


class ChorusTests(unittest.TestCase):
    def test_absolute_frame_clock_preserves_rests(self):
        notes = [note(3, 11, "カ"), note(15, 26, "サ")]
        self.assertEqual(
            build_notes(notes, 32),
            [
                (3, "", None),
                (8, "カ", 60),
                (4, "", None),
                (11, "サ", 60),
                (6, "", None),
            ],
        )

    def test_overlaps_are_rejected(self):
        with self.assertRaises(ValueError):
            build_notes([note(3, 11, "カ"), note(10, 26, "サ")], 32)

    def test_change_preserves_timing_and_source(self):
        notes = [note(3, 11, "カ"), note(11, 26, "サ")]
        self.assertEqual(
            change_line(notes, "キャク"), [note(3, 11, "キャ"), note(11, 26, "ク")]
        )
        self.assertEqual(notes[0]["kana"], "カ")

    def test_mismatched_reading_is_rejected(self):
        with self.assertRaises(ValueError):
            change_line([note(3, 11, "カ")], "カサ")

    def test_splice_only_replaces_selected_range(self):
        original = [1, 2, 3, 4, 5]
        self.assertEqual(splice(original, [9, 8], 2, 4), [1, 2, 9, 8, 5])
        self.assertEqual(original, [1, 2, 3, 4, 5])
        with self.assertRaises(ValueError):
            splice(original, [9], 2, 4)
