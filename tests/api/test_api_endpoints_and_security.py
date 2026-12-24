"""Offline FastAPI endpoint, validation, error-handling, and 4-role security tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from hr_assistant.api import create_app
from hr_assistant.api.dependencies import (
    get_assistant_service,
    get_handbook_retriever,
    get_portal_service,
)
from hr_assistant.database import HRRepository, connect
from hr_assistant.rag import HandbookRetrieverUnavailableError
from hr_assistant.services import AssistantService, HRPortalService
from tests.tasks.test_tasks_and_crew_orchestration import _ScriptedCrewLLM


class _FakeAPIHandbookRetriever:
    def search(self, query: str, identity, top_k: int = 5):
        return [
            {
                "text": "Confirmed employees accrue 18 working days of Earned Leave per year.",
                "metadata": {
                    "document_id": "DFS-HR-HB-2027-V7",
                    "document_title": "Deccan Financial Services Employee Handbook",
                    "document_version": "7.0",
                    "effective_date": "2027-01-01",
                    "chapter_number": "07",
                    "chapter_title": "Leave Policy",
                    "section_title": "Annual / Earned Leave (EL)",
                    "policy_id": "DFS-LV-7.1",
                    "page_number": 22,
                    "pdf_page_index": 21,
                    "printed_page_number": 22,
                    "source_file": "handbook.pdf",
                    "access_tier": "ALL",
                },
                "score": 0.91,
            }
        ]

    def lookup_policy(self, policy_id: str, identity):
        return self.search(policy_id, identity)


@pytest.fixture()
def client():
    app = create_app()
    app.dependency_overrides[get_portal_service] = lambda: HRPortalService(enable_audit=False)
    app.dependency_overrides[get_assistant_service] = lambda: AssistantService(
        retriever=_FakeAPIHandbookRetriever(),
        llm=_ScriptedCrewLLM(model="scripted-api", route_override="policy", calls=[]),
        enable_audit=False,
    )
    app.dependency_overrides[get_handbook_retriever] = lambda: _FakeAPIHandbookRetriever()
    with TestClient(app, raise_server_exceptions=False) as tc:
        yield tc, app


def test_health_auth_status_and_demo_login(client) -> None:
    tc, _ = client
    health = tc.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    auth_status = tc.get("/auth/status")
    assert auth_status.status_code == 200
    assert auth_status.json()["demo_auth_enabled"] is True

    personas = tc.get("/auth/demo/personas")
    assert personas.status_code == 200
    roles = {p["role"] for p in personas.json()["personas"]}
    assert roles == {"EMPLOYEE", "MANAGER", "HR_ADMIN", "PAYROLL_ADMIN"}

    login = tc.post("/auth/demo", json={"username": "kavya.gill"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "EMPLOYEE"
    assert login.json()["user"]["employee_id"] == "DFS1072"

    # Unauthenticated /me fails closed with 401.
    assert tc.get("/me").status_code == 401
    assert tc.get("/me", headers={"X-Demo-User": "unknown.user"}).status_code == 401

    me = tc.get("/me", headers={"X-Demo-User": "kavya.gill"})
    assert me.status_code == 200
    assert me.json()["employee_id"] == "DFS1072"


def test_identity_override_rejected_with_403(client) -> None:
    tc, _ = client
    resp = tc.post(
        "/chat",
        headers={"X-Demo-User": "kavya.gill"},
        json={"question": "Show my profile", "role": "HR_ADMIN"},
    )
    assert resp.status_code == 403
    assert resp.json()["error"] == "authorization_denied"

    login_override = tc.post("/auth/demo", json={"username": "kavya.gill", "role": "HR_ADMIN"})
    assert login_override.status_code == 403

    blank_q = tc.post("/chat", headers={"X-Demo-User": "kavya.gill"}, json={"question": "   "})
    assert blank_q.status_code == 422


def test_employee_endpoints_and_four_role_restrictions(client) -> None:
    tc, _ = client

    # EMPLOYEE: own profile, balances, history, payslip, directory allowed; foreign employee profile denied.
    emp_headers = {"X-Demo-User": "kavya.gill"}
    assert tc.get("/profile", headers=emp_headers).json()["employee_id"] == "DFS1072"
    assert len(tc.get("/leave/balances", headers=emp_headers).json()["records"]) > 0
    assert len(tc.get("/leave/history", headers=emp_headers).json()["records"]) > 0
    assert tc.get("/payslip", headers=emp_headers).json()["record"] is not None
    dir_rows = tc.get("/directory?q=Kavya+Gill", headers=emp_headers).json()["records"]
    assert len(dir_rows) == 1
    assert dir_rows[0]["employee_id"] == "DFS1072"
    assert tc.get("/employees/DFS1095", headers=emp_headers).status_code == 403
    assert tc.get("/manager/direct-reports", headers=emp_headers).status_code == 403
    assert tc.get("/hr-admin/training", headers=emp_headers).status_code == 403

    # MANAGER: direct reports allowed, non-report denied.
    mgr_headers = {"X-Demo-User": "sunitha.pillai"}
    reports = tc.get("/manager/direct-reports", headers=mgr_headers).json()["records"]
    assert len(reports) > 0
    direct_report_id = reports[0]["employee_id"]
    assert tc.get(f"/employees/{direct_report_id}", headers=mgr_headers).status_code == 200
    assert tc.get("/employees/DFS1072", headers=mgr_headers).status_code == 403
    assert tc.get("/manager/pending-leave", headers=mgr_headers).status_code == 200
    assert tc.get("/manager/training", headers=mgr_headers).status_code == 200
    assert tc.get("/manager/leave-balances", headers=mgr_headers).status_code == 200
    assert tc.get("/hr-admin/performance", headers=mgr_headers).status_code == 403

    # HR_ADMIN: target employee profile, training, performance allowed; own payslip allowed.
    hr_headers = {"X-Demo-User": "sai.joseph"}
    assert tc.get("/employees/DFS1072", headers=hr_headers).status_code == 200
    assert tc.get("/hr-admin/training", headers=hr_headers).status_code == 200
    assert tc.get("/hr-admin/performance", headers=hr_headers).status_code == 200
    assert tc.get("/payslip", headers=hr_headers).status_code == 200
    assert tc.get("/manager/direct-reports", headers=hr_headers).status_code == 403

    # PAYROLL_ADMIN: own payslip & leave balances allowed; leave history & employee profile lookup denied.
    pay_headers = {"X-Demo-User": "mohan.iyer"}
    assert tc.get("/payslip", headers=pay_headers).status_code == 200
    assert tc.get("/leave/balances", headers=pay_headers).status_code == 200
    assert tc.get("/leave/history", headers=pay_headers).status_code == 403
    assert tc.get("/employees/DFS1072", headers=pay_headers).status_code == 403


def test_handbook_status_catalog_tiers_and_missing_vectorstore(client) -> None:
    tc, app = client

    emp_status = tc.get("/handbook/status", headers={"X-Demo-User": "kavya.gill"})
    assert emp_status.status_code == 200
    assert emp_status.json()["pdf_exists"] is True

    emp_cat = tc.get("/handbook/catalog", headers={"X-Demo-User": "kavya.gill"}).json()
    mgr_cat = tc.get("/handbook/catalog", headers={"X-Demo-User": "sunitha.pillai"}).json()
    hr_cat = tc.get("/handbook/catalog", headers={"X-Demo-User": "sai.joseph"}).json()

    assert emp_cat["authorized_tiers"] == ["ALL"]
    assert mgr_cat["authorized_tiers"] == ["ALL", "MGR"]
    assert hr_cat["authorized_tiers"] == ["ALL", "HR", "MGR"]
    assert len(emp_cat["sections"]) < len(mgr_cat["sections"]) < len(hr_cat["sections"])

    # EMPLOYEE is denied restricted HR policy ID before retriever is touched.
    assert tc.get("/handbook/search?policy_id=DFS-HRF-28.2", headers={"X-Demo-User": "kavya.gill"}).status_code == 403
    assert tc.get("/handbook/search?q=annual+leave", headers={"X-Demo-User": "kavya.gill"}).status_code == 200

    # Missing vectorstore fails gracefully with HTTP 503.
    class _UnavailableRetriever:
        def search(self, query: str, identity, top_k: int = 5):
            raise HandbookRetrieverUnavailableError("Handbook vector store is not ingested yet.")

        def lookup_policy(self, policy_id: str, identity):
            raise HandbookRetrieverUnavailableError("Handbook vector store is not ingested yet.")

    app.dependency_overrides[get_handbook_retriever] = lambda: _UnavailableRetriever()
    unavail = tc.get("/handbook/search?q=annual+leave", headers={"X-Demo-User": "kavya.gill"})
    assert unavail.status_code == 503
    assert unavail.json()["error"] == "handbook_unavailable"


def test_chat_preflight_blocks_before_crew_and_allows_verified_flow(client) -> None:
    tc, _ = client

    # Denied before CrewAI: HR_ADMIN asking for another employee's payslip.
    denied = tc.post(
        "/chat",
        headers={"X-Demo-User": "sai.joseph"},
        json={"question": "Show me DFS1072's latest payslip."},
    )
    assert denied.status_code == 200
    assert denied.json()["allowed"] is False
    assert denied.json()["decision"] == "blocked"
    assert denied.json()["sources"] == []

    # Allowed mocked CrewAI response returns verified citation.
    allowed = tc.post(
        "/chat",
        headers={"X-Demo-User": "kavya.gill"},
        json={"question": "What is the annual leave policy?"},
    )
    assert allowed.status_code == 200
    payload = allowed.json()
    assert payload["allowed"] is True
    assert payload["sources"][0]["policy_id"] == "DFS-LV-7.1"


def test_unhandled_error_never_leaks_secrets(client) -> None:
    tc, app = client

    class _BoomService:
        def handle_question(self, identity, question):
            raise RuntimeError("OpenAI error sk-secretkey1234567890")

    app.dependency_overrides[get_assistant_service] = lambda: _BoomService()
    resp = tc.post(
        "/chat",
        headers={"X-Demo-User": "kavya.gill"},
        json={"question": "What is the annual leave policy?"},
    )
    assert resp.status_code == 500
    assert "sk-secretkey" not in resp.text
    assert resp.json()["error"] == "internal_error"
