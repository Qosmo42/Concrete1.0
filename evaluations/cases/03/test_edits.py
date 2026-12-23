import unittest
from edits import apply


class Edits(unittest.TestCase):
    def test_late_and_replayed(self):
        audit, latest = set(), {}
        apply(audit, latest, [("a", "x", 2, "New")])
        apply(audit, latest, [("b", "x", 1, "Old"), ("a", "x", 2, "New")])
        self.assertEqual(audit, {"a", "b"})
        self.assertEqual(latest["x"], (2, "New"))
