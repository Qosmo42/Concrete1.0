import unittest
from shipping import fee


class Shipping(unittest.TestCase):
    def test_prices(self):
        self.assertEqual(fee(4999), 350)
        self.assertEqual(fee(5001), 0)
