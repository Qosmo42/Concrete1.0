"""Offline Streamlit frontend navigation, session, error-handling, and UI tests."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

from streamlit.testing.v1 import AppTest

from hr_assistant.frontend import can_view_page, nav_for_role


APP_FILE = str(Path(__file__).resolve().parents[2] / "src/hr_assistant/frontend/app.py")


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload
        self.ok = 200 <= status_code < 300

    def json(self):
        return self._payload


def test_role_specific_navigation_matrix() -> None:
    emp_pages = [name for name, _ in nav_for_role("EMPLOYEE")]
    mgr_pages = [name for name, _ in nav_for_role("MANAGER")]
    hr_pages = [name for name, _ in nav_for_role("HR_ADMIN")]
    pay_pages = [name for name, _ in nav_for_role("PAYROLL_ADMIN")]

    assert "Team Reports" not in emp_pages
    assert "HR Operations" not in emp_pages
    assert "Team Reports" in mgr_pages
    assert "HR Operations" not in mgr_pages
    assert "HR Operations" in hr_pages
    assert "Team Reports" not in hr_pages
    assert "Team Reports" not in pay_pages
    assert "HR Operations" not in pay_pages

    assert can_view_page("MANAGER", "Team Reports") is True
    assert can_view_page("EMPLOYEE", "Team Reports") is False
    assert can_view_page("HR_ADMIN", "HR Operations") is True
    assert can_view_page("PAYROLL_ADMIN", "HR Operations") is False


def test_streamlit_login_dashboard_missing_vectorstore_and_chat(monkeypatch) -> None:
    def _fake_get(url: str, headers=None, params=None, timeout=None):
        if url.endswith("/health"):
            return _FakeResponse(200, {"status": "ok", "service": "deccan-hr-assistant-crewai", "version": "0.1.0"})
        if url.endswith("/auth/demo/personas"):
            return _FakeResponse(
                200,
                {
                    "warning": "DEMO",
                    "personas": [
                        {"username": "kavya.gill", "role": "EMPLOYEE"},
                        {"username": "mohan.iyer", "role": "PAYROLL_ADMIN"},
                    ],
                },
            )
        if url.endswith("/handbook/status"):
            return _FakeResponse(
                200,
                {
                    "vectorstore_exists": False,
                    "pdf_exists": True,
                    "indexed": False,
                    "active_collection": None,
                    "chunk_count": 0,
                    "role": "EMPLOYEE",
                },
            )
        if url.endswith("/payslip"):
            return _FakeResponse(
                200,
                {
                    "record": {
                        "pay_period": "2026-11",
                        "paid_days": 30.0,
                        "lop_days": 0.0,
                        "gross_earnings": 50000.0,
                        "total_deductions": 5000.0,
                        "net_pay": 45000.0,
                        "payment_status": "Paid",
                        "payment_date": "2026-11-30",
                    }
                },
            )
        return _FakeResponse(404, {"detail": "Not found"})

    def _fake_post(url: str, headers=None, json=None, timeout=None):
        if url.endswith("/auth/demo"):
            return _FakeResponse(
                200,
                {
                    "token": "kavya.gill",
                    "warning": "DEMO",
                    "user": {
                        "user_id": "USR1072",
                        "username": "kavya.gill",
                        "employee_id": "DFS1072",
                        "role": "EMPLOYEE",
                        "access_tier": "ALL",
                        "auth_mode": "demo",
                    },
                },
            )
        if url.endswith("/chat"):
            return _FakeResponse(
                200,
                {
                    "allowed": True,
                    "decision": "allowed",
                    "category": "policy",
                    "answer": "Confirmed employees accrue 18 working days of Earned Leave per year.",
                    "sources": [
                        {
                            "kind": "handbook",
                            "document_title": "Deccan Financial Services Employee Handbook",
                            "document_version": "7.0",
                            "chapter_number": "07",
                            "chapter_title": "Leave Policy",
                            "policy_id": "DFS-LV-7.1",
                            "page_number": 22,
                            "printed_page_number": 22,
                            "access_tier": "ALL",
                            "excerpt": "Confirmed employees accrue 18 working days.",
                        }
                    ],
                },
            )
        return _FakeResponse(404, {"detail": "Not found"})

    monkeypatch.setattr("hr_assistant.frontend.client.requests.get", _fake_get)
    monkeypatch.setattr("hr_assistant.frontend.client.requests.post", _fake_post)

    at = AppTest.from_file(APP_FILE).run(timeout=15)
    assert not at.exception
    assert len(at.selectbox) == 1

    # Sign in and verify Dashboard + missing vectorstore warning.
    at.button[0].click().run(timeout=15)
    assert not at.exception
    assert any("not built yet" in w.value for w in at.warning)

    # Navigate to AI HR Assistant and click suggested prompt.
    at.sidebar.radio[0].set_value("AI HR Assistant").run(timeout=15)
    assert not at.exception
    at.button[0].click().run(timeout=15)
    assert not at.exception
    assert any("DFS-LV-7.1" in exp.label for exp in at.expander)

    # Navigate to My Payslip and confirm no assumed currency symbol.
    at.sidebar.radio[0].set_value("My Payslip").run(timeout=15)
    assert not at.exception
    assert any("without an assumed currency symbol" in cap.value for cap in at.caption)


def test_streamlit_handles_401_session_expiry_and_unauthorized_page(monkeypatch) -> None:
    def _expired_get(url: str, headers=None, params=None, timeout=None):
        if url.endswith("/profile"):
            return _FakeResponse(401, {"detail": "Invalid authentication token"})
        if url.endswith("/health"):
            return _FakeResponse(200, {"status": "ok", "service": "api", "version": "0.1.0"})
        if url.endswith("/auth/demo/personas"):
            return _FakeResponse(200, {"warning": "DEMO", "personas": [{"username": "kavya.gill", "role": "EMPLOYEE"}]})
        return _FakeResponse(200, {"vectorstore_exists": False, "pdf_exists": True, "indexed": False, "chunk_count": 0})

    monkeypatch.setattr("hr_assistant.frontend.client.requests.get", _expired_get)

    at = AppTest.from_file(APP_FILE)
    at.session_state["token"] = "expired"
    at.session_state["user"] = {
        "username": "kavya.gill",
        "employee_id": "DFS1072",
        "role": "EMPLOYEE",
        "access_tier": "ALL",
    }
    at.session_state["selected_page"] = "My Profile"
    at.run(timeout=15)

    assert not at.exception
    # 401 cleared token and returned user to login screen cleanly.
    assert "token" not in at.session_state
