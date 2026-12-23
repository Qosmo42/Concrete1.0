import unittest
from badges import names


class Badges(unittest.TestCase):
    def test_sheet(self):
        self.assertEqual(names([" Lee ", "", " \t", "Áda", "Lee"]), ["Lee", "Áda", "Lee"])

    def test_empty(self):
        self.assertEqual(names([]), [])
