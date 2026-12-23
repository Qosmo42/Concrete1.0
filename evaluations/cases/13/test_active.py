import unittest
from active import count, visible


class TestArchive(unittest.TestCase):
    def test_views(self):
        rows = [{"age_days": n} for n in (0, 29, 30, 31)]
        expected = [r for r in rows if r["age_days"] <= 30]
        self.assertEqual(visible(rows), expected)
        self.assertEqual(count(rows), len(expected))
