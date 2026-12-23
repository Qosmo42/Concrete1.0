import unittest
from fit import Note, align, morae


class Tests(unittest.TestCase):
    def test_kana(self):
        self.assertEqual(
            morae("きょう キャット コーヒー"),
            ["キョ", "ウ", "キャ", "ッ", "ト", "コ", "オ", "ヒ", "イ"],
        )

    def test_bad_reading(self):
        with self.assertRaises(ValueError):
            morae("傘")

    def test_hook(self):
        ns = [Note(i * 18, (i + 1) * 18, 62) for i in range(14)]
        cost, slots = align("か か か かさのしたしたした", ns)
        self.assertEqual(cost, 4)
        self.assertEqual([n for n, _, _ in slots], ns)
        self.assertEqual(len(set(i for _, _, i in slots)), 12)

    def test_split(self):
        self.assertEqual(
            [n for n, _, _ in align("カサ", [Note(2, 32, 64)])[1]],
            [Note(2, 17, 64), Note(17, 32, 64)],
        )

    def test_gap(self):
        self.assertIsNone(align("カ", [Note(0, 12, 64), Note(20, 32, 65)]))

    def test_no_fit(self):
        self.assertIsNone(align("カサ", [Note(0, 10, 64)]))

    def test_overlap(self):
        with self.assertRaises(ValueError):
            align("ウタ", [Note(0, 18, 64), Note(17, 29, 65)])
