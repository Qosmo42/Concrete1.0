import unittest
from booking import expired


class Bookings(unittest.TestCase):
    def test_late(self):
        self.assertTrue(expired(9, 8))
