import unittest
from export import recent


class Export(unittest.TestCase):
    def test_exact_page(self):
        self.assertEqual(recent(lambda token, size: (["A", "B"], "more"), 2), ["A", "B"])

    def test_end(self):
        self.assertEqual(recent(lambda token, size: (["X"], None), 2), ["X"])
