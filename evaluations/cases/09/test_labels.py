import unittest
import terminal


class Labels(unittest.TestCase):
    def test_queue(self):
        self.assertEqual(terminal.label(0), "Queued")
