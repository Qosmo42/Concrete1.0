"""Offline tests for the five CrewAI agents and role-scoped tools."""

from __future__ import annotations

import json

from crewai import BaseLLM
import pytest

from hr_assistant.agents import (
    build_classifier_agent,
    build_data_analyst_agent,
    build_policy_researcher_agent,
    build_response_coordinator_agent,
    build_response_validator_agent,
)
from hr_assistant.database import HRRepository, connect
from hr_assistant.rag import UnavailableHandbookRetriever
from hr_assistant.security import AuthorizationError
from hr_assistant.tools import build_handbook_tools, build_hr_data_tools


class _StubLLM(BaseLLM):
    def call(self, messages, tools=None, callbacks=None, available_functions=None, **kwargs):
        return "{}"

    def supports_function_calling(self) -> bool:
        return False


class _FakeRetriever:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str, str]] = []

    def search(self, query: str, identity, top_k: int = 5):
        self.calls.append(("search", identity.employee_id, query))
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
            },
            # Simulate an unexpected HR chunk; tool must filter it out for EMPLOYEE!
            {
                "text": "Restricted HR band info",
                "metadata": {
                    "document_id": "DFS-HR-HB-2027-V7",
                    "document_title": "Deccan Financial Services Employee Handbook",
                    "document_version": "7.0",
                    "effective_date": "2027-01-01",
                    "chapter_number": "28",
                    "chapter_title": "HR & Finance Only",
                    "section_title": "Salary Bands",
                    "policy_id": "DFS-HRF-28.2",
                    "page_number": 75,
                    "pdf_page_index": 74,
                    "printed_page_number": 75,
                    "source_file": "handbook.pdf",
                    "access_tier": "HR",
                },
            },
        ]

    def lookup_policy(self, policy_id: str, identity):
        self.calls.append(("lookup_policy", identity.employee_id, policy_id))
        return self.search(policy_id, identity)[:1]


@pytest.fixture()
def identities():
    db = connect(readonly=True)
    repo = HRRepository(db)
    try:
        return {
            "EMPLOYEE": repo.identity_by_username("kavya.gill"),
            "MANAGER": repo.identity_by_username("sunitha.pillai"),
            "HR_ADMIN": repo.identity_by_username("sai.joseph"),
            "PAYROLL_ADMIN": repo.identity_by_username("mohan.iyer"),
        }
    finally:
        db.close()


def test_five_agents_configuration_and_tool_restrictions(identities) -> None:
    llm = _StubLLM(model="stub-offline")
    emp = identities["EMPLOYEE"]
    policy_tools = build_handbook_tools(emp, _FakeRetriever())
    data_tools = build_hr_data_tools(emp)

    agents = [
        build_classifier_agent(llm),
        build_policy_researcher_agent(llm, policy_tools),
        build_data_analyst_agent(llm, data_tools),
        build_response_coordinator_agent(llm),
        build_response_validator_agent(llm),
    ]
    assert [a.role for a in agents] == [
        "HR Request Classifier",
        "HR Policy Researcher",
        "HR Data Analyst",
        "HR Response Coordinator",
        "HR Response Validator",
    ]
    for agent in agents:
        assert agent.allow_delegation is False
        assert not agent.memory

    assert agents[0].tools == []
    assert [t.name for t in agents[1].tools] == ["handbook_search", "policy_id_lookup"]
    assert agents[3].tools == []
    assert agents[4].tools == []


def test_role_scoped_hr_data_tools_least_privilege(identities) -> None:
    emp_names = {t.name for t in build_hr_data_tools(identities["EMPLOYEE"])}
    mgr_names = {t.name for t in build_hr_data_tools(identities["MANAGER"])}
    hr_names = {t.name for t in build_hr_data_tools(identities["HR_ADMIN"])}
    pay_names = {t.name for t in build_hr_data_tools(identities["PAYROLL_ADMIN"])}

    assert "own_latest_payslip" in emp_names
    assert "employee_profile" not in emp_names
    assert "manager_pending_leave" not in emp_names
    assert "hr_admin_training_records" not in emp_names

    assert "manager_pending_leave" in mgr_names
    assert "manager_direct_report_directory" in mgr_names
    assert "hr_admin_performance_ratings" not in mgr_names

    assert "hr_admin_training_records" in hr_names
    assert "hr_admin_performance_ratings" in hr_names
    assert "own_latest_payslip" in hr_names

    assert "own_latest_payslip" in pay_names
    assert "leave_application_history" not in pay_names
    assert "employee_profile" not in pay_names
    assert "hr_admin_training_records" not in pay_names


def test_handbook_tools_enforce_tier_and_handle_unavailable_retriever(identities) -> None:
    emp = identities["EMPLOYEE"]
    retriever = _FakeRetriever()
    tools = {t.name: t for t in build_handbook_tools(emp, retriever)}

    payload = json.loads(tools["handbook_search"]._run(query="annual leave"))
    assert payload["authorized_tiers"] == ["ALL"]
    assert len(payload["results"]) == 1
    assert payload["results"][0]["metadata"]["policy_id"] == "DFS-LV-7.1"

    # Restricted policy lookup is blocked before retriever.lookup_policy() is called.
    with pytest.raises(AuthorizationError):
        tools["policy_id_lookup"]._run(policy_id="DFS-HRF-28.2")
    assert ("lookup_policy", "DFS1072", "DFS-HRF-28.2") not in retriever.calls

    # Unavailable Phase 5 retriever returns controlled JSON error with zero fabricated citations.
    unavail = {t.name: t for t in build_handbook_tools(emp, UnavailableHandbookRetriever())}
    res = json.loads(unavail["handbook_search"]._run(query="annual leave"))
    assert res["results"] == []
    assert "Phase 5" in res["error"]


def test_repository_tools_return_only_authorized_data(identities) -> None:
    emp = identities["EMPLOYEE"]
    emp_tools = {t.name: t for t in build_hr_data_tools(emp)}
    payslip = json.loads(emp_tools["own_latest_payslip"]._run())
    assert payslip["table"] == "payroll"
    assert payslip["record_count"] == 1

    mgr = identities["MANAGER"]
    mgr_tools = {t.name: t for t in build_hr_data_tools(mgr)}
    # Manager cannot pass a non-report employee ID to leave_balance
    with pytest.raises(AuthorizationError):
        mgr_tools["leave_balance"]._run(employee_id="DFS1072")

    # HR_ADMIN own_latest_payslip accepts no foreign employee_id parameter at all
    hr_tools = {t.name: t for t in build_hr_data_tools(identities["HR_ADMIN"])}
    assert list(hr_tools["own_latest_payslip"].args_schema.model_fields.keys()) == []
