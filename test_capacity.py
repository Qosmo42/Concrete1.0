import unittest
from capacity import compare


class WindowTest(unittest.TestCase):
    a = [(0, 20, 20), (1800, 40, 20), (3600, 60, 20)]

    def test_interpolation_and_sign(self):
        b = [(0, 30, -20), (1620, 50, -20), (3240, 70, -20)]
        self.assertEqual(compare(self.a, b), (30, 60, 15, 13.5, .9))

    def test_irregular_sampling(self):
        b = [(0, 20, 0), (900, 30, 20), (3600, 60, 10)]
        self.assertAlmostEqual(compare(self.a, b)[-1], .625)

    def test_invalid(self):
        for b in [[(0, 45, 1), (10, 80, 1)], [(0, 20, 1), (0, 60, 1)],
                  [(0, 20, 1), (10, 20, 1)], [(0, 20, 0), (10, 60, 0)]]:
            with self.assertRaises(ValueError):
                compare(self.a, b)
