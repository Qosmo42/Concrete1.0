import unittest

from director import check, fitted, romanize
from test_chorus import note


class DirectorTests(unittest.TestCase):
    def test_split_and_hold_keep_the_clock(self):
        notes = [note(5, 35, "ラ"), note(35, 45, "ラ")]
        self.assertEqual(
            fitted(notes, "キョ"), [note(5, 35, "キョ"), note(35, 45, "オ")]
        )
        self.assertEqual(
            fitted(notes, "カナデ"),
            [note(5, 20, "カ"), note(20, 35, "ナ"), note(35, 45, "デ")],
        )

    def test_hook_must_fit_every_occurrence(self):
        a = [note(5, 35, "ラ"), note(35, 45, "ラ")]
        b = [note(50, 60, "ラ"), note(60, 70, "ラ")]
        self.assertEqual(
            check([a, b], "カナデ")["reason"], "3 mora; aim for 2 (maximum 2)"
        )
        self.assertEqual(check([a, b], "カナ")["cost"], 0)
        self.assertIn("reason", check([a, b], "hello"))
        self.assertIn("reason", check([a, b], "アャ"))
        self.assertIn("reason", check([a, b], "ッ"))

    def test_singer_uses_phonetic_equivalents_for_unsupported_kana(self):
        notes = [note(1, 16, "ア"), note(16, 31, "ア"), note(31, 46, "ア")]
        self.assertEqual(
            [n["kana"] for n in fitted(notes, "ヲヂヅ")], ["オ", "ジ", "ズ"]
        )

    def test_reading_aid(self):
        self.assertEqual(romanize("チョットマッテネー"), "chottomattenee")
