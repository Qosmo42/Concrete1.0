"""Unit tests for the textbook pipeline (standard library only).
Run from the project root:  python -m unittest discover -s pipeline/tests -v
"""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
os.environ.setdefault("TNPSC_WORK", os.path.join(HERE, "_work"))
os.makedirs(os.environ["TNPSC_WORK"], exist_ok=True)
with open(os.path.join(os.environ["TNPSC_WORK"], "manifest.json"), "w") as f:
    f.write("[]")

from tamilfix import fix_tamil  # noqa: E402
import segment as S  # noqa: E402
from chapters import numtok  # noqa: E402


class TamilFix(unittest.TestCase):
    def test_known_breakages(self):
        cases = {
            "ப\ufffdொருந்தியது": "பொருந்தியது",
            "கவிதைப்்பபேழை": "கவிதைப்பேழை",
            "விருந்தோம்்பல்": "விருந்தோம்பல்",
            "முதன்்மமையானதாகும்": "முதன்மையானதாகும்",
            "இல்்லலாவிட்்டடாலும்": "இல்லாவிட்டாலும்",
            "இைணயச் ெசயல்பாடுகள்": "இணையச் செயல்பாடுகள்",
            "தமிழ்த்தாாய்": "தமிழ்த்தாய்",
        }
        for broken, good in cases.items():
            self.assertEqual(fix_tamil(broken), good)


class Exercises(unittest.TestCase):
    def test_split_numbered_prefers_line_starts(self):
        text = "1. Who founded X?\n(a) A (b) B (c) C (d) D\n2. Match: A. P - 1. Q B. R - 2. S\n3. Pick one\n(a) x (b) y (c) z (d) w"
        items = S.split_numbered(text)
        self.assertEqual(len(items), 3)
        self.assertTrue(items[2].startswith("Pick one"))

    def test_parse_mcq(self):
        stem, opts = S.parse_mcq("The soil rich in iron oxides is ____. a) Alluvial b) Black c) Red d) Alkaline")
        self.assertIn("iron oxides", stem)
        self.assertEqual(opts, ["Alluvial", "Black", "Red", "Alkaline"])

    def test_parse_mcq_tamil_letters(self):
        stem, opts = S.parse_mcq("எந்தமிழ்நா என்பதைப் பிரித்தால் அ) எந் + தமிழ் + நா ஆ) எந்த + தமிழ் + நா இ) எம் + தமிழ் + நா ஈ) எந்தம் + தமிழ் + நா")
        self.assertEqual(len(opts), 4)
        self.assertEqual(opts[2], "எம் + தமிழ் + நா")

    def test_answer_key(self):
        m = S.KEY_RX.search("Answers: 1. (d) 2. (d) 3. (c) 4. (a) 5. (c)")
        self.assertIsNotNone(m)

    def test_heading_kinds(self):
        self.assertEqual(S.heading_kind("I. Choose the correct answer"), "mcq")
        self.assertEqual(S.heading_kind("Do You Know?"), "box")
        self.assertEqual(S.heading_kind("நூல் வெளி"), "author")
        self.assertEqual(S.heading_kind("ICT CORNER"), "skip")
        self.assertEqual(S.heading_kind("Multiple Choice Questions"), "mcq")


class Generated(unittest.TestCase):
    def test_year_items(self):
        items = S.gen_year_items(["Mahatma Gandhi arrived in India in 1915 from South Africa after twenty years there."])
        self.assertEqual(items[0]["ans"], "1915")
        self.assertIn("______", items[0]["q"])

    def test_definition_items(self):
        items = S.gen_definition_items(["The comparison of an unknown quantity with a known quantity is known as measurement."])
        self.assertEqual(items[0]["ans"], "measurement")

    def test_numtok(self):
        self.assertEqual(numtok("௩"), 3)
        self.assertEqual(numtok("ஒன்று"), 1)
        self.assertEqual(numtok("Unit -III"), 3)


if __name__ == "__main__":
    unittest.main()
