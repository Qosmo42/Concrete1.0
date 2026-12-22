"""Automated unit tests for CareGesture SQLite schema, dedupe, and lifecycle."""

import unittest
import tempfile
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modules.database_manager import DatabaseManager


class TestDatabaseManager(unittest.TestCase):
    def test_insert_acknowledge_and_history(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db = DatabaseManager(Path(tmp) / "test.db")
            req_id = db.add_request("water", source="gesture", confidence=0.88, session_label="S1")
            self.assertIsNotNone(req_id)

            pending = db.list_requests(status="PENDING")
            self.assertEqual(len(pending), 1)
            self.assertEqual(pending[0]["request_type"], "water")
            self.assertEqual(pending[0]["session_label"], "S1")

            # Duplicate gesture request suppressed while PENDING
            dup = db.add_request("water", source="gesture", confidence=0.92, session_label="S1")
            self.assertIsNone(dup)

            # Different gesture request allowed while another is PENDING
            other = db.add_request("food", source="gesture", confidence=0.85, session_label="S1")
            self.assertIsNotNone(other)

            # Neutral must never create a request
            self.assertIsNone(db.add_request("neutral", source="gesture", confidence=0.99))

            # Acknowledge and verify timestamp recorded
            self.assertTrue(db.acknowledge_request(req_id))
            acked = db.list_requests(status="ACKNOWLEDGED")
            self.assertEqual(len(acked), 1)
            self.assertIsNotNone(acked[0]["acknowledged_at"])


if __name__ == "__main__":
    unittest.main()
