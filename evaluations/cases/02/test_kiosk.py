import unittest
from unittest.mock import Mock
from kiosk import refresh


class Kiosk(unittest.TestCase):
    def test_offline(self):
        self.assertEqual(refresh(Mock(side_effect=TimeoutError), 17), 17)

    def test_recovery(self):
        self.assertEqual(refresh(Mock(side_effect=[TimeoutError, 20]), 17), 20)
