import unittest
from unittest.mock import patch
import app


class InterfaceTest(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()

    def test_health_and_local_config(self):
        self.assertEqual(self.client.get("/healthz").get_json(), {"status": "ok"})
        with patch("app.ALLOW_UPLOADS", True):
            self.assertTrue(self.client.get("/api/config").get_json()["allowUploads"])

    def test_demo_reproducible_and_held_out_families(self):
        response = self.client.get("/api/demo?seed=42")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        report = response.get_json()
        self.assertEqual(report, self.client.get("/api/demo?seed=42").get_json())
        self.assertGreater(report["random"]["overlapGroups"], 0)
        self.assertEqual(report["grouped"]["overlapGroups"], 0)
        self.assertEqual(report["grouped"]["overlapTestRows"], 0)

    def test_demo_csv_round_trip(self):
        with patch("app.ALLOW_UPLOADS", True):
            csv = self.client.get("/api/demo.csv")
            self.assertIn("attachment", csv.headers["Content-Disposition"])
            report = self.client.post("/api/analyze", json={
                "csv": csv.get_data(as_text=True), "seed": 42,
            })
            self.assertEqual(report.status_code, 200, report.get_data(as_text=True))
            self.assertEqual(report.get_json(), self.client.get("/api/demo").get_json())

    def test_untrusted_input_has_bounded_clear_errors(self):
        with patch("app.ALLOW_UPLOADS", True):
            self.assertEqual(self.client.get("/api/demo?seed=99999").status_code, 400)
            self.assertEqual(self.client.post("/api/analyze", json={"csv": "", "seed": True}).status_code, 400)
            self.assertEqual(self.client.post("/api/analyze", json={"csv": "wrong,header\nx,y"}).status_code, 400)
            self.assertEqual(self.client.post("/api/analyze", data=b"no").status_code, 415)
            self.assertEqual(self.client.post("/api/analyze", data=b"{" ,
                                             content_type="application/json").status_code, 400)
            self.assertEqual(self.client.post("/api/analyze", json={"csv": "x" * 540000}).status_code, 413)

    def test_hosted_demo_can_decline_uploads(self):
        with patch("app.ALLOW_UPLOADS", False):
            self.assertFalse(self.client.get("/api/config").get_json()["allowUploads"])
            self.assertEqual(self.client.post("/api/analyze", json={"csv": "no"}).status_code, 403)
            self.assertEqual(self.client.get("/api/demo").status_code, 200)
