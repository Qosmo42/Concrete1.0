import unittest

from cloud_lyrics import arrange


class CloudLyricsTest(unittest.TestCase):
    def test_expands_repeated_phrases_and_uses_score_times(self):
        notes = [
            [{"key": 60, "start_frame": i, "end_frame": i + 12}] for i in (0, 15, 30)
        ]
        lines = arrange("ネ|Sleep\nカ|Mosquito", notes, [[0, 2], [1]])
        self.assertEqual([line["ja"] for line in lines], ["ネ", "カ", "ネ"])
        self.assertEqual(lines[2]["start"], 0.32)
        self.assertEqual(lines[0]["end"], 0.128)
        with self.assertRaises(ValueError):
            arrange("ネコ|Cat\nカ|Mosquito", notes, [[0, 2], [1]])

    def test_grammar_requires_one_mora_per_note_even_across_rests(self):
        from cloud_lyrics import line_rule

        rule = line_rule(3)
        self.assertIn(']{2} "|"', rule)
        self.assertNotIn("{0,2}", rule)

    def test_unarranged_has_no_invented_timing(self):
        result = arrange("ネコ|Cat\nイヌ|Dog\nカ|Mosquito\nヒト|Person", [], [])
        self.assertEqual(result[0], {"ja": "ネコ", "en": "Cat"})
        with self.assertRaises(ValueError):
            arrange("ネコ|Cat", [], [])
