"""Integration tests for views, uploads and the Gemini wrapper (Gemini calls are mocked / unconfigured)."""
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from analytics.forms import UploadForm
from analytics.models import Dataset


class PageTests(TestCase):
    def test_pages_render_without_data(self):
        for name in ["/", "/sales/", "/forecasting/", "/models/", "/customers/", "/products/",
                     "/anomalies/", "/assistant/", "/data/", "/reports/", "/history/"]:
            r = self.client.get(name)
            self.assertEqual(r.status_code, 200, name)

    def test_csp_header_and_no_inline_script(self):
        r = self.client.get("/")
        self.assertIn("script-src 'self'", r["Content-Security-Policy"])

    def test_unknown_chart_404(self):
        self.assertEqual(self.client.get("/api/chart/does_not_exist/").status_code, 404)


class UploadValidationTests(TestCase):
    def test_rejects_bad_extension(self):
        f = UploadForm(files={"file": SimpleUploadedFile("evil.exe", b"x" * 500)})
        self.assertFalse(f.is_valid())

    def test_rejects_empty(self):
        f = UploadForm(files={"file": SimpleUploadedFile("a.csv", b"x")})
        self.assertFalse(f.is_valid())

    def test_accepts_csv(self):
        f = UploadForm(files={"file": SimpleUploadedFile("a.csv", b"a,b,c\n" * 100)})
        self.assertTrue(f.is_valid())


class GeminiTests(TestCase):
    @override_settings(GEMINI_API_KEY="")
    def test_chat_without_key_returns_400(self):
        r = self.client.post("/api/assistant/chat/", data='{"message":"hi"}', content_type="application/json")
        self.assertEqual(r.status_code, 400)

    @override_settings(GEMINI_API_KEY="")
    def test_not_configured_flag(self):
        from analytics.services import gemini
        self.assertFalse(gemini.is_configured())
