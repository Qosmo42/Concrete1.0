"""CrewAI multi-agent crew orchestration and deterministic post-validation."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
from pathlib import Path
import sqlite3
from typing import Any, TypeVar

from crewai import Crew, Process, Task
from pydantic import BaseModel

from hr_assistant.agents import (
    build_classifier_agent,
    build_data_analyst_agent,
    build_default_llm,
    build_policy_researcher_agent,
    build_response_coordinator_agent,
    build_response_validator_agent,
)
from hr_assistant.rag import ChromaHandbookRetriever, HandbookRetrieverProtocol
from hr_assistant.security import (
    AuthorizationError,
    Authorizer,
    Identity,
    PreflightDecision,
    validate_database_records,
    validate_handbook_evidence,
)
from hr_assistant.tasks import (
    ClassificationOutput,
    CoordinatedResponseOutput,
    DataAnalysisOutput,
    HandbookCitation,
    PolicyResearchOutput,
    ValidatedResponseOutput,
    build_classification_task,
    build_coordination_task,
    build_data_analysis_task,
    build_policy_research_task,
    build_validation_task,
)
from hr_assistant.tools import build_handbook_tools, build_hr_data_tools
from hr_assistant.observability.local_tracing import operation_span


_T = TypeVar("_T", bound=BaseModel)


def extract_pydantic_output(task: Task, schema: type[_T]) -> _T:
    """Extract and validate a structured Pydantic output from a finished CrewAI Task."""
    output = getattr(task, "output", None)
    if output is None:
        raise ValueError(f"Task '{task.description[:40]}' produced no output")
    parsed = getattr(output, "pydantic", None)
    if isinstance(parsed, schema):
        return parsed
    raw = getattr(output, "raw", None)
    if isinstance(raw, str) and raw.strip():
        return schema.model_validate_json(raw)
    raise ValueError(f"Task output could not be validated as {schema.__name__}")


@dataclass(frozen=True)
class CrewExecutionResult:
    """Complete structured output from a guarded CrewAI run."""

    route: str
    classification: ClassificationOutput
    policy_output: PolicyResearchOutput | None = None
    data_output: DataAnalysisOutput | None = None
    coordinated_output: CoordinatedResponseOutput | None = None
    validated_output: ValidatedResponseOutput | None = None
    tool_handbook_evidence: tuple[dict[str, Any], ...] = field(default_factory=tuple)
    tool_database_records: tuple[tuple[str, list[dict[str, Any]]], ...] = field(default_factory=tuple)
    unsupported_reason: str = ""


def _verify_handbook_citations_against_sqlite(
    db: sqlite3.Connection,
    identity: Identity,
    citations: list[HandbookCitation],
) -> None:
    allowed_tiers = Authorizer(db).handbook_tiers(identity)
    chapters = {
        str(r[0]): (str(r[1]), str(r[2]))
        for r in db.execute("SELECT chapter_no, title, access_tier FROM handbook_chapters")
    }
    sections = {
        str(r[0]): (str(r[1]), str(r[2]))
        for r in db.execute("SELECT policy_id, chapter_no, access_tier FROM handbook_sections")
    }
    for citation in citations:
        if citation.access_tier not in allowed_tiers:
            raise AuthorizationError("Handbook citation tier exceeds caller authorization")
        chapter = chapters.get(citation.chapter_number)
        if chapter is None or citation.chapter_title != chapter[0]:
            raise AuthorizationError("Handbook citation chapter metadata is invalid")
        if citation.policy_id != "unmatched":
            sec = sections.get(citation.policy_id)
            if sec is None or sec[0] != citation.chapter_number or sec[1] not in allowed_tiers:
                raise AuthorizationError("Handbook citation policy ownership or tier is invalid")


def validate_orchestration_outputs(
    db: sqlite3.Connection,
    identity: Identity,
    result: CrewExecutionResult,
) -> list[str]:
    """Deterministically verify CrewAI outputs and citations against Phase 3 security rules."""
    errors: list[str] = []
    if result.route == "unsupported":
        return errors

    validated = result.validated_output
    if validated is None:
        return ["Missing final validator output"]
    if not validated.approved:
        return list(validated.validation_errors) or ["Response validator rejected the output"]
    if not validated.final_answer.strip():
        return ["Final validated answer is empty"]

    # Check policy citations if policy branch ran, or reject unexpected citations if not.
    if result.route in {"policy", "mixed"}:
        policy_out = result.policy_output
        if policy_out is None:
            return ["Missing policy researcher output"]
        expected_keys = {
            (c.policy_id, c.page_number, c.chapter_number, c.access_tier)
            for c in policy_out.citations
        }
        for citation in validated.handbook_citations:
            key = (citation.policy_id, citation.page_number, citation.chapter_number, citation.access_tier)
            if key not in expected_keys:
                errors.append(f"Fabricated or unverified handbook citation: {citation.policy_id}")
        if not errors and result.tool_handbook_evidence:
            raw_list = list(result.tool_handbook_evidence)
            sources = [
                {"kind": "handbook", **item["metadata"], "excerpt": item.get("text", "")[:240]}
                for item in raw_list
            ]
            try:
                validate_handbook_evidence(db, identity, raw_list, sources)
            except AuthorizationError as exc:
                errors.append(str(exc))
        if not errors and validated.handbook_citations:
            try:
                _verify_handbook_citations_against_sqlite(db, identity, validated.handbook_citations)
            except AuthorizationError as exc:
                errors.append(str(exc))
    elif validated.handbook_citations:
        errors.append("Handbook citations included when policy researcher did not run")

    # Check database records and source citations if data branch ran.
    if result.route in {"data", "mixed"}:
        data_out = result.data_output
        if data_out is None:
            return errors + ["Missing data analyst output"]
        tool_tables = {table for table, _ in result.tool_database_records}
        allowed_tables = set(data_out.queried_tables) | {
            table for src in data_out.sources for table in src.tables
        } | tool_tables
        for src in validated.database_sources:
            if not src.tables or not set(src.tables) <= allowed_tables:
                errors.append(f"Unverified database table citation: {src.tables}")
        if result.tool_database_records:
            for table, table_rows in result.tool_database_records:
                try:
                    validate_database_records(db, identity, table, table_rows)
                except AuthorizationError as exc:
                    errors.append(str(exc))
        else:
            for table in allowed_tables:
                try:
                    validate_database_records(db, identity, table, [])
                except AuthorizationError as exc:
                    errors.append(str(exc))
    elif validated.database_sources:
        errors.append("Database sources included when data analyst did not run")

    return errors


class HRCrewOrchestrator:
    """Builds and runs CrewAI crews for preflight-approved requests."""

    def __init__(
        self,
        *,
        identity: Identity,
        preflight: PreflightDecision,
        retriever: HandbookRetrieverProtocol | None = None,
        llm: Any | None = None,
        db_path: Path | None = None,
        audit_db_path: Path | None = None,
    ) -> None:
        if not preflight.allowed:
            raise AuthorizationError("HRCrewOrchestrator requires an allowed PreflightDecision")
        self.identity = identity
        self.preflight = preflight
        self.retriever = retriever or ChromaHandbookRetriever(db_path=db_path)
        self.llm = llm if llm is not None else build_default_llm()
        self.db_path = db_path
        self.audit_db_path = audit_db_path
        self._recorded_handbook_evidence: list[dict[str, Any]] = []
        self._recorded_database_records: list[tuple[str, list[dict[str, Any]]]] = []

    def _instrument_tools(self, policy_tools: list[Any], data_tools: list[Any]) -> None:
        for tool in policy_tools:
            orig = tool._run

            def _wrap_policy(fn, tool_name=tool.name):
                def _inner(*args, **kwargs):
                    with operation_span(
                        "tool.execution", "tool_execution", tool=tool_name, tool_call_count=1
                    ) as trace:
                        raw = fn(*args, **kwargs)
                        try:
                            payload = json.loads(raw)
                            rows = payload.get("results", [])
                            count = payload.get("record_count", len(rows) if isinstance(rows, list) else 0)
                            trace.count(count if type(count) is int else 0)
                        except Exception:
                            pass
                    try:
                        parsed = json.loads(raw)
                        for item in parsed.get("results", []):
                            if isinstance(item, dict) and isinstance(item.get("metadata"), dict):
                                self._recorded_handbook_evidence.append(item)
                    except Exception:
                        pass
                    return raw
                return _inner

            object.__setattr__(tool, "_run", _wrap_policy(orig))

        for tool in data_tools:
            orig = tool._run

            def _wrap_data(fn, tool_name=tool.name):
                def _inner(*args, **kwargs):
                    with operation_span(
                        "tool.execution", "tool_execution", tool=tool_name, tool_call_count=1
                    ) as trace:
                        raw = fn(*args, **kwargs)
                        try:
                            payload = json.loads(raw)
                            rows = payload.get("records", [])
                            count = payload.get("record_count", len(rows) if isinstance(rows, list) else 0)
                            trace.count(count if type(count) is int else 0)
                        except Exception:
                            pass
                    try:
                        parsed = json.loads(raw)
                        table = parsed.get("table")
                        rows = parsed.get("records", [])
                        if isinstance(table, str) and isinstance(rows, list):
                            self._recorded_database_records.append((table, rows))
                    except Exception:
                        pass
                    return raw
                return _inner

            object.__setattr__(tool, "_run", _wrap_data(orig))

    def build_classification_crew(self, question: str) -> tuple[Crew, Task]:
        classifier = build_classifier_agent(self.llm)
        task = build_classification_task(classifier, question, self.preflight)
        crew = Crew(
            agents=[classifier],
            tasks=[task],
            process=Process.sequential,
            memory=False,
            tracing=True,
            verbose=False,
        )
        return crew, task

    def build_execution_crew(
        self,
        question: str,
        classification: ClassificationOutput,
    ) -> tuple[Crew, dict[str, Task]]:
        route = classification.category
        agents = []
        tasks: list[Task] = []
        upstream: list[Task] = []
        task_map: dict[str, Task] = {}

        policy_tools_used: list[Any] = []
        data_tools_used: list[Any] = []

        if route in {"policy", "mixed"}:
            policy_tools = build_handbook_tools(
                self.identity,
                self.retriever,
                db_path=self.db_path,
                audit_db_path=self.audit_db_path,
            )
            policy_tools_used.extend(policy_tools)
            researcher = build_policy_researcher_agent(self.llm, policy_tools)
            policy_ids = tuple(
                dict.fromkeys([*self.preflight.requested_policy_ids, *classification.policy_ids])
            )
            policy_task = build_policy_research_task(researcher, question, policy_ids)
            agents.append(researcher)
            tasks.append(policy_task)
            upstream.append(policy_task)
            task_map["policy"] = policy_task

        if route in {"data", "mixed"}:
            data_tools = build_hr_data_tools(
                self.identity,
                db_path=self.db_path,
                audit_db_path=self.audit_db_path,
            )
            data_tools_used.extend(data_tools)
            analyst = build_data_analyst_agent(self.llm, data_tools)
            data_task = build_data_analysis_task(analyst, question, self.identity, self.preflight)
            agents.append(analyst)
            tasks.append(data_task)
            upstream.append(data_task)
            task_map["data"] = data_task

        self._instrument_tools(policy_tools_used, data_tools_used)

        coordinator = build_response_coordinator_agent(self.llm)
        coord_task = build_coordination_task(coordinator, question, upstream)
        agents.append(coordinator)
        tasks.append(coord_task)
        task_map["coordinate"] = coord_task

        validator = build_response_validator_agent(self.llm)
        val_task = build_validation_task(validator, question, coord_task, upstream, role=self.identity.role)
        agents.append(validator)
        tasks.append(val_task)
        task_map["validate"] = val_task

        crew = Crew(
            agents=agents,
            tasks=tasks,
            process=Process.sequential,
            memory=False,
            tracing=True,
            verbose=False,
        )
        return crew, task_map

    def run(self, question: str) -> CrewExecutionResult:
        if not self.preflight.allowed:
            raise AuthorizationError("Preflight authorization failed")

        cls_crew, cls_task = self.build_classification_crew(question)
        with operation_span(
            "crew.classification", "classification",
            agent="HR Request Classifier", task="classification",
        ):
            cls_crew.kickoff()
        classification = extract_pydantic_output(cls_task, ClassificationOutput)

        if classification.category == "unsupported":
            return CrewExecutionResult(
                route="unsupported",
                classification=classification,
                unsupported_reason=classification.rationale
                or "This request is not supported by an authorized HR workflow.",
            )

        self._recorded_handbook_evidence.clear()
        self._recorded_database_records.clear()
        exec_crew, task_map = self.build_execution_crew(question, classification)
        # CrewAI exposes these sequential specialist/coordinator/validator runs as one
        # Crew kickoff here. Keep a truthful aggregate span rather than adding task
        # callbacks that could alter task execution or capture outputs.
        with operation_span("crew.execution", "execution"):
            exec_crew.kickoff()

        policy_out = extract_pydantic_output(task_map["policy"], PolicyResearchOutput) if "policy" in task_map else None
        data_out = extract_pydantic_output(task_map["data"], DataAnalysisOutput) if "data" in task_map else None
        coord_out = extract_pydantic_output(task_map["coordinate"], CoordinatedResponseOutput)
        val_out = extract_pydantic_output(task_map["validate"], ValidatedResponseOutput)

        return CrewExecutionResult(
            route=classification.category,
            classification=classification,
            policy_output=policy_out,
            data_output=data_out,
            coordinated_output=coord_out,
            validated_output=val_out,
            tool_handbook_evidence=tuple(self._recorded_handbook_evidence),
            tool_database_records=tuple(self._recorded_database_records),
        )
