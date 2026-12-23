import itertools
import unittest
from collections import deque

import tests.conftest_helpers  # noqa: F401
from flames_bot import flames


def reference(count: int) -> str:
    """Independent implementation: rotate-and-pop on a deque."""
    dq = deque("FLAMES")
    while len(dq) > 1:
        dq.rotate(-(count - 1))
        dq.popleft()
    return dq[0]


class Elimination(unittest.TestCase):
    def test_hand_verified_counts(self):
        # count 1 strikes F, L, A, M, E in turn -> S ; count 2: L, M, S, A, F -> E
        self.assertEqual(flames.eliminate(1), "S")
        self.assertEqual(flames.eliminate(2), "E")
        self.assertEqual(flames.eliminate(6), "M")

    def test_matches_independent_implementation_for_1_to_200(self):
        for n in range(1, 201):
            self.assertEqual(flames.eliminate(n), reference(n), n)

    def test_every_outcome_is_reachable(self):
        self.assertEqual({flames.eliminate(n) for n in range(1, 40)}, set("FLAMES"))

    def test_rejects_non_positive(self):
        with self.assertRaises(ValueError):
            flames.eliminate(0)


class Cancelling(unittest.TestCase):
    def test_duplicates_cancel_one_for_one(self):
        a, b = flames.clusters("Anna"), flames.clusters("Nana")
        self.assertEqual(flames.cancel(a, b), (4, 0))
        # 'aaa' vs 'a': only ONE a cancels
        self.assertEqual(flames.cancel(flames.clusters("aaa"), flames.clusters("a")), (1, 2))

    def test_surya_priya(self):
        r = flames.calculate("Surya", "Priya")      # r,y,a cancel -> s,u,p,i = 4
        self.assertEqual((r.common, r.remaining, r.letter), (3, 4, "E"))

    def test_case_spaces_and_symbols_do_not_matter(self):
        base = flames.calculate("Ram", "Sita")
        for a, b in [("RAM", "sita"), ("  r-a.m ", "S I T A"), ("r@a!m", "si7ta")]:
            r = flames.calculate(a, b)
            self.assertEqual((r.letter, r.remaining), (base.letter, base.remaining))

    def test_order_independent(self):
        for a, b in [("Surya", "Priya"), ("Ram", "Sita"), ("Kiran", "Anjali")]:
            self.assertEqual(flames.calculate(a, b), flames.calculate(b, a))

    def test_identical_names_fall_back_to_counting_all_letters(self):
        r = flames.calculate("Anu", "Anu")
        self.assertEqual((r.common, r.remaining), (3, 6))
        self.assertEqual(r.letter, flames.eliminate(6))

    def test_tamil_letters_are_whole_clusters(self):
        self.assertEqual(flames.clusters("பிரியா"), ["பி", "ரி", "யா"])
        r = flames.calculate("பிரியா", "ரியா")
        self.assertEqual(r.common, 2)

    def test_empty_input_raises(self):
        with self.assertRaises(ValueError):
            flames.calculate("", "x")
        with self.assertRaises(ValueError):
            flames.calculate("123", "x")


class NameCleaning(unittest.TestCase):
    def test_cleaning(self):
        c = flames.clean_name("  s@u!rya 123 ")
        self.assertEqual((c.display, c.removed_special), ("SURYA", True))
        self.assertFalse(flames.clean_name("Priya").removed_special)
        self.assertEqual(flames.clean_name("mary  ann").display, "MARY ANN")
        self.assertEqual(flames.clean_name("anne-marie").display, "ANNE MARIE")

    def test_no_letters(self):
        for bad in ("", "   ", "12345", "!!!", "😀😀", "❤️"):
            self.assertIsNone(flames.clean_name(bad), bad)

    def test_unicode_names_keep_their_letters(self):
        self.assertEqual(flames.clean_name("பிரியா").display, "பிரியா")
        self.assertEqual(flames.clean_name("José").display, "JOSÉ")


class Compatibility(unittest.TestCase):
    def test_deterministic_order_independent_and_in_range(self):
        for letter, (lo, hi) in flames.PCT_RANGE.items():
            for a, b in itertools.product(("Surya", "Ram", "Anu"), ("Priya", "Sita", "Anu")):
                x, y = flames.clusters(a), flames.clusters(b)
                p = flames.compatibility(letter, x, y)
                self.assertEqual(p, flames.compatibility(letter, y, x))
                self.assertTrue(lo <= p <= hi, (letter, p))
