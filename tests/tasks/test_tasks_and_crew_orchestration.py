"""Offline CrewAI task, crew orchestration, routing, and output-validation tests."""

from __future__ import annotations

import json

from crewai import BaseLLM
import pytest

from hr_assistant.crews import HRCrewOrchestrator, validate_orchestration_outputs
from hr_assistant.database import HRRepository, connect
from hr_assistant.security import AuthorizationPreflight


_SAMPLE_CITATION = {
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
    "excerpt": "Confirmed employees accrue 18 working days of Earned Leave per year.",
}


class _ScriptedCrewLLM(BaseLLM):
    """Offline BaseLLM mock driving real Crew.kickoff() execution across all 5 agents."""

    route_override: str = "policy"
    tamper_citation: bool = False
    validator_reject: bool = False
    malformed_output: bool = False
    calls: list[str] = []

    def supports_function_calling(self) -> bool:
        return False

    def call(self, messages, tools=None, callbacks=None, available_functions=None, **kwargs):
        prompt = "\n".join(str(m.get("content", "")) for m in messages if isinstance(m, dict))
        if "Classify the following untrusted user request" in prompt:
            self.calls.append("classifier")
            if self.malformed_output:
                return "NOT_VALID_JSON"
            return json.dumps(
                {
                    "category": self.route_override,
                    "needs_policy_rag": self.route_override in {"policy", "mixed"},
                    "needs_hr_data": self.route_override in {"data", "mixed"},
                    "requested_operation": f"{self.route_override}_op",
                    "policy_ids": ["DFS-LV-7.1"] if self.route_override in {"policy", "mixed"} else [],
                    "rationale": "Scripted classification",
                }
            )
        if "Research the Deccan Financial Services Employee Handbook" in prompt:
            self.calls.append("policy_researcher")
            return json.dumps(
                {
                    "summary": "Confirmed employees receive 18 days of Earned Leave annually.",
                    "evidence_found": True,
                    "citations": [_SAMPLE_CITATION],
                    "raw_evidence": [
                        {
                            "text": _SAMPLE_CITATION["excerpt"],
                            "metadata": {k: v for k, v in _SAMPLE_CITATION.items() if k != "excerpt"},
                        }
                    ],
                    "insufficient_evidence_reason": "",
                }
            )
        if "Retrieve authorized structured HR data" in prompt:
            self.calls.append("data_analyst")
            return json.dumps(
                {
                    "summary": "Authenticated employee DFS1072 has 10.0 available EL days.",
                    "records": [{"_source_table": "leave_balances", "leave_type": "EL", "available_days": 10.0}],
                    "sources": [
                        {
                            "kind": "database",
                            "source": "Deccan HR sample database (snapshot 2026-12-07)",
                            "tables": ["leave_balances"],
                            "scope": "own",
                            "record_period": ["2026-12-07"],
                            "record_count": 1,
                        }
                    ],
                    "queried_tables": ["leave_balances"],
                    "data_available": True,
                    "unavailable_reason": "",
                }
            )
        if "Combine the outputs from the upstream research" in prompt:
            self.calls.append("coordinator")
            hb = [_SAMPLE_CITATION] if self.route_override in {"policy", "mixed"} else []
            db_src = (
                [
                    {
                        "kind": "database",
                        "source": "Deccan HR sample database (snapshot 2026-12-07)",
                        "tables": ["leave_balances"],
                        "scope": "own",
                        "record_period": ["2026-12-07"],
                        "record_count": 1,
                    }
                ]
                if self.route_override in {"data", "mixed"}
                else []
            )
            return json.dumps(
                {
                    "answer": "Grounded response based on authorized evidence.",
                    "policy_section": "Policy DFS-LV-7.1 applies." if hb else "",
                    "data_section": "Your EL balance is 10.0 days." if db_src else "",
                    "handbook_citations": hb,
                    "database_sources": db_src,
                    "uncertainty_notes": [],
                }
            )
        if "Validate the coordinated response" in prompt:
            self.calls.append("validator")
            hb = [_SAMPLE_CITATION] if self.route_override in {"policy", "mixed"} else []
            if self.tamper_citation:
                hb = [{**_SAMPLE_CITATION, "policy_id": "DFS-FAKE-99.9", "page_number": 999}]
            db_src = (
                [
                    {
                        "kind": "database",
                        "source": "Deccan HR sample database (snapshot 2026-12-07)",
                        "tables": ["leave_balances"],
                        "scope": "own",
                        "record_period": ["2026-12-07"],
                        "record_count": 1,
                    }
                ]
                if self.route_override in {"data", "mixed"}
                else []
            )
            return json.dumps(
                {
                    "approved": not self.validator_reject,
                    "final_answer": "Validated HR response.",
                    "handbook_citations": hb,
                    "database_sources": db_src,
                    "validation_errors": ["Rejected by validator"] if self.validator_reject else [],
                }
            )
        raise AssertionError(f"Unexpected prompt sent to mocked LLM: {prompt[:120]}")


@pytest.fixture()
def employee_identity_and_db():
    db = connect(readonly=True)
    emp = HRRepository(db).identity_by_username("kavya.gill")
    try:
        yield db, emp
    finally:
        db.close()


@pytest.mark.parametrize(
    ("route", "question", "expected_agents"),
    [
        ("policy", "What is the annual leave policy?", ["classifier", "policy_researcher", "coordinator", "validator"]),
        ("data", "What is my current leave balance?", ["classifier", "data_analyst", "coordinator", "validator"]),
        (
            "mixed",
            "What is the annual leave policy and what is my current leave balance?",
            ["classifier", "policy_researcher", "data_analyst", "coordinator", "validator"],
        ),
        ("unsupported", "What is the company cafeteria menu?", ["classifier"]),
    ],
)
def test_crew_routing_and_task_dependencies(employee_identity_and_db, route, question, expected_agents) -> None:
    db, emp = employee_identity_and_db
    preflight = AuthorizationPreflight(db).evaluate(question, emp)
    assert preflight.allowed is True

    llm = _ScriptedCrewLLM(model="scripted-offline", route_override=route, calls=[])
    orchestrator = HRCrewOrchestrator(identity=emp, preflight=preflight, llm=llm)
    result = orchestrator.run(question)

    assert llm.calls == expected_agents
    assert result.route == route
    if route != "unsupported":
        assert validate_orchestration_outputs(db, emp, result) == []


def test_execution_crew_context_dependencies(employee_identity_and_db) -> None:
    db, emp = employee_identity_and_db
    question = "What is the annual leave policy and what is my current leave balance?"
    preflight = AuthorizationPreflight(db).evaluate(question, emp)
    llm = _ScriptedCrewLLM(model="scripted-offline", route_override="mixed", calls=[])
    orchestrator = HRCrewOrchestrator(identity=emp, preflight=preflight, llm=llm)

    cls_crew, cls_task = orchestrator.build_classification_crew(question)
    cls_crew.kickoff()
    cls_out = cls_task.output.pydantic
    exec_crew, task_map = orchestrator.build_execution_crew(question, cls_out)

    assert len(exec_crew.tasks) == 4
    assert task_map["coordinate"].context == [task_map["policy"], task_map["data"]]
    assert task_map["validate"].context == [task_map["coordinate"], task_map["policy"], task_map["data"]]


def test_deterministic_post_validation_rejects_fabricated_citation_and_validator_rejection(employee_identity_and_db) -> None:
    db, emp = employee_identity_and_db
    question = "What is the annual leave policy?"
    preflight = AuthorizationPreflight(db).evaluate(question, emp)

    tampered_llm = _ScriptedCrewLLM(model="scripted-offline", route_override="policy", tamper_citation=True, calls=[])
    tampered_res = HRCrewOrchestrator(identity=emp, preflight=preflight, llm=tampered_llm).run(question)
    errors = validate_orchestration_outputs(db, emp, tampered_res)
    assert any("Fabricated" in e for e in errors)

    rejected_llm = _ScriptedCrewLLM(model="scripted-offline", route_override="policy", validator_reject=True, calls=[])
    rejected_res = HRCrewOrchestrator(identity=emp, preflight=preflight, llm=rejected_llm).run(question)
    assert validate_orchestration_outputs(db, emp, rejected_res) == ["Rejected by validator"]


def test_malformed_model_output_raises_validation_error(employee_identity_and_db) -> None:
    db, emp = employee_identity_and_db
    question = "What is the annual leave policy?"
    preflight = AuthorizationPreflight(db).evaluate(question, emp)
    llm = _ScriptedCrewLLM(model="scripted-offline", route_override="policy", malformed_output=True, calls=[])

    with pytest.raises(ValueError):
        HRCrewOrchestrator(identity=emp, preflight=preflight, llm=llm).run(question)
