import unittest
from signup import key


class Signup(unittest.TestCase):
    def test_one_per_address(self):
        self.assertEqual(key(1, "Ana", "a@example.org"), key(1, "Bo", "a@example.org"))
