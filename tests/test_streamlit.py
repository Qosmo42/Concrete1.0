"""Deployment entrypoint and session-isolation regressions."""
import unittest
from pathlib import Path
from unittest.mock import patch

from app.cloud_workspace import Workspace
from app.providers import ModelGateway

ROOT = Path(__file__).resolve().parents[1]


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.g = ModelGateway()
        self.g.gemini_key = ""
        self.g.ollama = ""
        self.g.embed_id = "hash:v1"
        self.a, self.b = Workspace(self.g), Workspace(self.g)

    def tearDown(self):
        self.a.close()
        self.b.close()

    def test_workspace_isolation(self):
        d = self.a.upload("policy.txt", b"Nova warranty lasts 24 months.")["document"]
        self.assertEqual(self.b.documents(), [])
        with self.assertRaises(ValueError):
            self.b.ask("Nova warranty?", [d["id"]])
        result = self.a.ask("Nova warranty?", [d["id"]])
        self.assertIn("24 months", result["answer"])
        self.assertTrue(result["citations"])

    def test_no_disk_index_or_remote_upload(self):
        result = self.a.upload("sample.txt", b"Maintenance every 90 days.")
        self.assertEqual(result["vector_index"], "sqlite")
        with self.a.store.connect() as c:
            self.assertEqual(c.execute("PRAGMA database_list").fetchone()[2], "")

    def test_delete_and_clear(self):
        d = self.a.upload("notes.txt", b"PROJECTS\n- QueryCanvas\n- DocuMind AI")["document"]
        r = self.a.ask("Give all the names in the projects section", [d["id"]])
        self.assertIn("QueryCanvas", r["answer"])
        self.assertIn("DocuMind AI", r["answer"])
        self.a.delete(d["id"])
        self.assertEqual(self.a.documents(), [])
        self.assertEqual(self.a.store.previous(self.a.id), "")

    def test_cloud_consent(self):
        d = self.a.upload("sample.txt", b"Warranty lasts two years.")["document"]
        self.g.gemini_key = "test-only"
        with patch.object(self.g, "generate", side_effect=AssertionError("Must not call provider")):
            with self.assertRaisesRegex(ValueError, "consent"):
                self.a.ask("Warranty?", [d["id"]], provider="gemini")

    def test_model_request_limit(self):
        d = self.a.upload("sample.txt", b"Warranty lasts two years.")["document"]
        self.a.model_requests = 30
        self.g.gemini_key = "test-only"
        with self.assertRaisesRegex(ValueError, "limit"):
            self.a.ask("Warranty?", [d["id"]], provider="gemini", consent=True)


class StreamlitTests(unittest.TestCase):
    def test_demo_question_and_reset(self):
        from streamlit.testing.v1 import AppTest
        with patch.dict("os.environ", {"OLLAMA_URL":"", "GEMINI_API_KEY":""}):
            at = AppTest.from_file(str(ROOT / "streamlit_app.py"), default_timeout=20).run()
            self.assertFalse(at.exception)
            next(b for b in at.button if b.label == "Try sample documents").click().run()
            self.assertFalse(at.exception)
            self.assertEqual(len(at.multiselect[0].value), 2)
            at.text_area[0].set_value("Compare warranty terms across both documents")
            next(b for b in at.button if b.label == "Ask DocuMind").click().run()
            self.assertFalse(at.exception)
            result = at.session_state["history"][-1]["result"]
            self.assertFalse(result["abstained"])
            self.assertIn("12 months", result["answer"])
            self.assertIn("24 months", result["answer"])
            self.assertEqual(len(result["citations"]), 2)
            next(b for b in at.button if b.label == "Clear entire workspace").click().run()
            self.assertFalse(at.exception)
            self.assertEqual(len(at.multiselect[0].value), 0)
            self.assertEqual(at.session_state["history"], [])
            at.session_state["workspace"].close()

    def test_independent_streamlit_sessions(self):
        from streamlit.testing.v1 import AppTest
        with patch.dict("os.environ", {"OLLAMA_URL":"", "GEMINI_API_KEY":""}):
            a = AppTest.from_file(str(ROOT / "streamlit_app.py")).run()
            next(b for b in a.button if b.label == "Try sample documents").click().run()
            b = AppTest.from_file(str(ROOT / "streamlit_app.py")).run()
            self.assertEqual(len(a.session_state["workspace"].documents()), 2)
            self.assertEqual(b.session_state["workspace"].documents(), [])
            self.assertFalse(b.exception)
            a.session_state["workspace"].close()
            b.session_state["workspace"].close()
