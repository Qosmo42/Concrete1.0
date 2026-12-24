"""Synthetic four-role authorization tests through AssistantService and CrewAI tools.

All persistent state is created under pytest's temporary directory. The scripted
LLM uses CrewAI's ReAct text protocol; it never calls a Python tool method itself.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
import sqlite3
from types import SimpleNamespace

from cryptography.hazmat.primitives.asymmetric import rsa
import jwt
from crewai import BaseLLM
import pytest

from hr_assistant.auth import AuthService
from hr_assistant.config import Settings
from hr_assistant.crews import HRCrewOrchestrator
from hr_assistant.database import HRRepository
from hr_assistant.rag import HandbookRetrieverProtocol
from hr_assistant.security import AuthorizationError, Identity
from hr_assistant.services import AssistantService
from hr_assistant.services import assistant_service as service_module
from hr_assistant.tools import hr_data_tools


ROLE_ROWS = (
    ("SYN-USER-EMP", "synthetic.employee", "DFS9001", "EMPLOYEE", "ALL"),
    ("SYN-USER-MGR", "synthetic.manager", "DFS9002", "MANAGER", "MGR"),
    ("SYN-USER-HR", "synthetic.hradmin", "DFS9006", "HR_ADMIN", "HR"),
    ("SYN-USER-PAY", "synthetic.payroll", "DFS9007", "PAYROLL_ADMIN", "HR"),
)

MANAGER_ID = "DFS9002"
REPORT_A = "DFS9003"
REPORT_B = "DFS9004"
NON_REPORT = "DFS9005"

PROFILE_COLUMNS = (
    "employee_id,first_name,last_name,email,designation,department_id,"
    "grade_id,location_id,date_of_joining,employment_category,employment_status"
)
MANAGER_PROFILE_COLUMNS = (
    "employee_id,first_name,last_name,email,designation,department_id,employment_status"
)
DIRECTORY_COLUMNS = (
    "employee_id,full_name,email,department_name,designation,location_name,manager_name"
)
PAYROLL_LEAVE_COLUMNS = "employee_id,leave_type,available_days,carried_forward"


def _create_synthetic_database(path: Path) -> None:
    db = sqlite3.connect(path)
    db.executescript(
        """
        CREATE TABLE roles(role TEXT PRIMARY KEY, access_tier TEXT NOT NULL);
        CREATE TABLE users_roles(
            user_id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL,
            employee_id TEXT NOT NULL, role TEXT NOT NULL, access_tier TEXT NOT NULL,
            is_active INTEGER NOT NULL
        );
        CREATE TABLE employees(
            employee_id TEXT PRIMARY KEY, manager_id TEXT, first_name TEXT NOT NULL,
            last_name TEXT NOT NULL, email TEXT NOT NULL, designation TEXT NOT NULL,
            department_id TEXT NOT NULL, grade_id TEXT NOT NULL, location_id TEXT NOT NULL,
            employment_category TEXT NOT NULL, employment_status TEXT NOT NULL,
            date_of_joining TEXT NOT NULL, probation_end_date TEXT, confirmation_date TEXT,
            work_phone TEXT, gender TEXT
        );
        CREATE TABLE v_employee_directory(
            employee_id TEXT PRIMARY KEY, full_name TEXT NOT NULL, email TEXT NOT NULL,
            department_name TEXT NOT NULL, designation TEXT NOT NULL,
            location_name TEXT NOT NULL, manager_name TEXT NOT NULL
        );
        CREATE TABLE access_rules(
            role TEXT NOT NULL, table_name TEXT NOT NULL, scope TEXT NOT NULL,
            allowed_columns TEXT, PRIMARY KEY(role, table_name)
        );
        CREATE TABLE leave_balances(
            employee_id TEXT NOT NULL, leave_year INTEGER NOT NULL, leave_type TEXT NOT NULL,
            available_days REAL NOT NULL, carried_forward REAL NOT NULL, credited_ytd REAL NOT NULL,
            used_days REAL NOT NULL, scheduled_days REAL NOT NULL, pending_days REAL NOT NULL,
            as_of_date TEXT NOT NULL
        );
        CREATE TABLE leave_applications(
            application_id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, leave_type TEXT NOT NULL,
            start_date TEXT NOT NULL, end_date TEXT NOT NULL, days_requested REAL NOT NULL,
            application_status TEXT NOT NULL, applied_on TEXT NOT NULL
        );
        CREATE TABLE payroll(
            employee_id TEXT NOT NULL, pay_period TEXT NOT NULL, paid_days REAL NOT NULL,
            lop_days REAL NOT NULL, gross_earnings REAL NOT NULL, total_deductions REAL NOT NULL,
            net_pay REAL NOT NULL, payment_status TEXT NOT NULL, payment_date TEXT NOT NULL
        );
        CREATE TABLE training_courses(course_code TEXT PRIMARY KEY, course_name TEXT NOT NULL);
        CREATE TABLE training_records(
            employee_id TEXT NOT NULL, course_code TEXT NOT NULL, cycle TEXT NOT NULL,
            due_date TEXT NOT NULL, completed_on TEXT, status TEXT NOT NULL
        );
        CREATE TABLE performance_ratings(
            employee_id TEXT NOT NULL, cycle TEXT NOT NULL, rating TEXT NOT NULL,
            rating_label TEXT NOT NULL, rated_on TEXT NOT NULL,
            increment_pct REAL, rated_by TEXT
        );
        CREATE TABLE expense_claims(
            claim_id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, claim_type TEXT NOT NULL,
            expense_date TEXT NOT NULL, submitted_on TEXT NOT NULL, amount REAL NOT NULL,
            status TEXT NOT NULL, decision_comment TEXT NOT NULL
        );
        """
    )

    role_tiers = {role: tier for _, _, _, role, tier in ROLE_ROWS}
    db.executemany("INSERT INTO roles VALUES (?, ?)", role_tiers.items())
    db.executemany(
        "INSERT INTO users_roles VALUES (?, ?, ?, ?, ?, 1)",
        ROLE_ROWS,
    )

    employee_rows = (
        ("DFS9001", None, "Synthetic", "EmployeeOne", "employeeone@example.invalid", "Analyst"),
        (MANAGER_ID, None, "Synthetic", "Manager", "manager@example.invalid", "Manager"),
        (REPORT_A, MANAGER_ID, "Synthetic", "ReportA", "reporta@example.invalid", "Analyst"),
        (REPORT_B, MANAGER_ID, "Synthetic", "ReportB", "reportb@example.invalid", "Analyst"),
        (NON_REPORT, None, "Synthetic", "NonReport", "nonreport@example.invalid", "Analyst"),
        ("DFS9006", None, "Synthetic", "HRAdmin", "hradmin@example.invalid", "HR Admin"),
        ("DFS9007", None, "Synthetic", "PayrollAdmin", "payroll@example.invalid", "Payroll Admin"),
    )
    for employee_id, manager_id, first, last, email, designation in employee_rows:
        department = "SYN-DEPT-1"
        db.execute(
            "INSERT INTO employees VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                employee_id,
                manager_id,
                first,
                last,
                email,
                designation,
                department,
                "SYN-GRADE-1",
                "SYN-LOC-1",
                "Synthetic",
                "Active",
                "2025-01-01",
                None,
                None,
                "SYNTHETIC-PRIVATE-PHONE",
                "SYNTHETIC-PRIVATE-GENDER",
            ),
        )
        db.execute(
            "INSERT INTO v_employee_directory VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                employee_id,
                f"{first} {last}",
                email,
                "Synthetic Department",
                designation,
                "Synthetic Location",
                "Synthetic Manager",
            ),
        )

    table_names = (
        "employees",
        "v_employee_directory",
        "leave_balances",
        "leave_applications",
        "payroll",
        "expense_claims",
        "training_records",
        "performance_ratings",
        "salary_bands",
        "disciplinary_actions",
        "pip_cases",
        "handbook_sections",
    )
    for _, _, _, role, _ in ROLE_ROWS:
        db.executemany(
            "INSERT INTO access_rules VALUES (?, ?, 'none', NULL)",
            ((role, table) for table in table_names),
        )

    def set_rule(role: str, table: str, scope: str, columns: str | None = None) -> None:
        db.execute(
            "UPDATE access_rules SET scope=?, allowed_columns=? WHERE role=? AND table_name=?",
            (scope, columns, role, table),
        )

    for role in role_tiers:
        set_rule(role, "v_employee_directory", "all", DIRECTORY_COLUMNS)
        tier = role_tiers[role]
        allowed_tiers = "'ALL'" if tier == "ALL" else "'ALL','MGR'" if tier == "MGR" else "'ALL','MGR','HR'"
        set_rule(role, "handbook_sections", "all", f"access_tier IN ({allowed_tiers})")

    for role in ("EMPLOYEE", "MANAGER", "PAYROLL_ADMIN"):
        set_rule(role, "employees", "own", PROFILE_COLUMNS)
        set_rule(role, "payroll", "own")
        set_rule(role, "expense_claims", "own")
    set_rule("EMPLOYEE", "leave_balances", "own")
    set_rule("EMPLOYEE", "leave_applications", "own")

    set_rule("MANAGER", "employees", "direct_reports", MANAGER_PROFILE_COLUMNS)
    set_rule("MANAGER", "leave_balances", "direct_reports")
    set_rule("MANAGER", "leave_applications", "direct_reports")
    set_rule("MANAGER", "training_records", "direct_reports")
    set_rule("MANAGER", "expense_claims", "direct_reports")

    set_rule("HR_ADMIN", "employees", "all")
    set_rule("HR_ADMIN", "leave_balances", "all")
    set_rule("HR_ADMIN", "leave_applications", "all")
    set_rule("HR_ADMIN", "payroll", "own")
    set_rule("HR_ADMIN", "expense_claims", "all")
    set_rule("HR_ADMIN", "training_records", "all")
    set_rule("HR_ADMIN", "performance_ratings", "all", "employee_id,cycle,rating,rating_label,rated_on")

    set_rule("PAYROLL_ADMIN", "leave_balances", "all", PAYROLL_LEAVE_COLUMNS)

    for employee_id, *_ in employee_rows:
        suffix = employee_id[-4:]
        db.execute(
            "INSERT INTO leave_balances VALUES (?, 2026, ?, ?, 2, 18, 3, 1, 0, '2026-12-01')",
            (employee_id, f"SYN-EL-{suffix}", float(suffix[-1]) + 10.0),
        )
        db.execute(
            "INSERT INTO leave_applications VALUES (?, ?, ?, '2026-12-10', '2026-12-11', 2, 'Approved', '2026-11-01')",
            (f"SYN-APP-{suffix}", employee_id, f"SYN-HISTORY-{suffix}"),
        )
        net_pay = float(suffix) + 1000.25
        db.execute(
            "INSERT INTO payroll VALUES (?, '2026-12', 22, 0, ?, 100, ?, 'Paid', '2026-12-31')",
            (employee_id, net_pay + 100, net_pay),
        )
        db.execute(
            "INSERT INTO expense_claims VALUES (?, ?, 'Synthetic travel', '2026-11-01', '2026-11-02', 25, 'Approved', ?)",
            (f"SYNCLAIM{suffix}", employee_id, f"SYN-EXPENSE-OWNER-{suffix}"),
        )

    db.execute("INSERT INTO training_courses VALUES ('SYN-COURSE', 'Synthetic Training Course')")
    db.execute(
        "INSERT INTO training_records VALUES (?, 'SYN-COURSE', 'SYN-CYCLE', '2026-12-31', '2026-11-01', 'Complete')",
        (REPORT_A,),
    )
    db.execute(
        "INSERT INTO performance_ratings VALUES (?, 'SYN-CYCLE', 'SYN-RATING', 'SYNTHETIC-ONLY', '2026-11-15', 99.9, 'SYNTHETIC-RATER')",
        (REPORT_A,),
    )
    db.commit()
    db.close()


@pytest.fixture()
def synthetic_store(tmp_path: Path):
    db_path = (tmp_path / "synthetic-four-role.sqlite3").resolve()
    _create_synthetic_database(db_path)
    db = sqlite3.connect(f"file:{db_path.as_posix()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    repo = HRRepository(db)
    auth = AuthService(repo, cfg=Settings(_env_file=None, demo_auth_enabled=True))
    identities = {role: auth.authenticate_demo(username) for _, username, _, role, _ in ROLE_ROWS}
    try:
        yield {"db_path": db_path, "identities": identities, "auth": auth, "db": db}
    finally:
        db.close()
        shutil.rmtree(tmp_path, ignore_errors=True)


def _case(
    role,
    question,
    tool,
    tool_args,
    table,
    scope,
    marker,
    *,
    forbidden=(),
    record_count=1,
    record_keys=None,
    forbidden_record_keys=(),
):
    return {
        "role": role,
        "question": question,
        "tool": tool,
        "tool_args": tool_args,
        "table": table,
        "scope": scope,
        "marker": marker,
        "forbidden": tuple(forbidden),
        "record_count": record_count,
        "record_keys": set(record_keys) if record_keys is not None else None,
        "forbidden_record_keys": set(forbidden_record_keys),
    }


AUTHORIZED_CASES = [
    _case("EMPLOYEE", "Show my profile", "own_profile", {}, "employees", "own", "employeeone@example.invalid", forbidden=("reporta@example.invalid", "SYNTHETIC-PRIVATE-PHONE", "SYNTHETIC-PRIVATE-GENDER"), record_keys={"employee_id", "first_name", "last_name", "email", "designation", "department_id", "grade_id", "location_id", "date_of_joining", "employment_category", "employment_status"}, forbidden_record_keys={"work_phone", "gender"}),
    _case("EMPLOYEE", "Show my current leave balance", "own_leave_balance", {}, "leave_balances", "own", "SYN-EL-9001"),
    _case("EMPLOYEE", "Show my leave history", "own_leave_history", {}, "leave_applications", "own", "SYN-HISTORY-9001"),
    _case("EMPLOYEE", "Show my latest payslip", "own_latest_payslip", {}, "payroll", "own", "10001.25", record_keys={"pay_period", "paid_days", "lop_days", "gross_earnings", "total_deductions", "net_pay", "payment_status", "payment_date"}),
    _case("MANAGER", "Show my profile", "own_profile", {}, "employees", "manager", "manager@example.invalid"),
    _case("MANAGER", "Show my latest payslip", "own_latest_payslip", {}, "payroll", "own", "10002.25", record_keys={"pay_period", "paid_days", "lop_days", "gross_earnings", "total_deductions", "net_pay", "payment_status", "payment_date"}),
    _case("MANAGER", f"Show the employee profile for {REPORT_A}", "employee_profile", {"employee_id": REPORT_A}, "employees", "manager", "reporta@example.invalid", forbidden=("nonreport@example.invalid", "SYNTHETIC-PRIVATE-PHONE", "SYNTHETIC-PRIVATE-GENDER"), record_keys={"employee_id", "first_name", "last_name", "email", "designation", "department_id", "employment_status"}, forbidden_record_keys={"work_phone", "gender"}),
    _case("MANAGER", f"Show leave balance for {REPORT_B}", "leave_balance", {"employee_id": REPORT_B}, "leave_balances", "manager", "SYN-EL-9004"),
    _case("HR_ADMIN", f"Show the employee profile for {NON_REPORT}", "employee_profile", {"employee_id": NON_REPORT}, "employees", "hr_admin", "nonreport@example.invalid", forbidden=("SYNTHETIC-PRIVATE-PHONE", "SYNTHETIC-PRIVATE-GENDER"), record_keys={"employee_id", "first_name", "last_name", "email", "designation", "department_id", "grade_id", "location_id", "date_of_joining", "employment_category", "employment_status"}, forbidden_record_keys={"work_phone", "gender"}),
    _case("HR_ADMIN", f"Show leave balance for {REPORT_A}", "leave_balance", {"employee_id": REPORT_A}, "leave_balances", "hr_admin", "SYN-EL-9003"),
    _case("HR_ADMIN", "Summarize training records", "hr_admin_training_records", {}, "training_records", "all", "SYN-COURSE", record_keys={"employee_id", "course_code", "cycle", "due_date", "completed_on", "status"}),
    _case("HR_ADMIN", "Summarize employee performance ratings", "hr_admin_performance_ratings", {}, "performance_ratings", "all", "SYNTHETIC-ONLY", forbidden=("SYNTHETIC-RATER",), record_keys={"employee_id", "cycle", "rating", "rating_label", "rated_on"}, forbidden_record_keys={"increment_pct", "rated_by"}),
    _case("HR_ADMIN", "Show my latest payslip", "own_latest_payslip", {}, "payroll", "own", "10006.25", record_keys={"pay_period", "paid_days", "lop_days", "gross_earnings", "total_deductions", "net_pay", "payment_status", "payment_date"}),
    _case("PAYROLL_ADMIN", "Show my profile", "own_profile", {}, "employees", "own", "payroll@example.invalid", forbidden=("reporta@example.invalid", "SYNTHETIC-PRIVATE-PHONE", "SYNTHETIC-PRIVATE-GENDER"), record_keys={"employee_id", "first_name", "last_name", "email", "designation", "department_id", "grade_id", "location_id", "date_of_joining", "employment_category", "employment_status"}, forbidden_record_keys={"work_phone", "gender"}),
    _case("PAYROLL_ADMIN", "Show my latest payslip", "own_latest_payslip", {}, "payroll", "own", "10007.25", record_keys={"pay_period", "paid_days", "lop_days", "gross_earnings", "total_deductions", "net_pay", "payment_status", "payment_date"}),
    _case("PAYROLL_ADMIN", "Show my current leave balance", "own_leave_balance", {}, "leave_balances", "payroll_admin", "SYN-EL-9007", record_keys={"employee_id", "leave_type", "available_days", "carried_forward"}, forbidden_record_keys={"used_days", "credited_ytd", "pending_days"}),
    _case("PAYROLL_ADMIN", "Check expense claim SYNCLAIM9007", "expense_claim_status", {"claim_id": "SYNCLAIM9007"}, "expense_claims", "payroll_admin", "SYN-EXPENSE-OWNER-9007"),
    _case("PAYROLL_ADMIN", "Check expense claim SYNCLAIM9003", "expense_claim_status", {"claim_id": "SYNCLAIM9003"}, "expense_claims", "payroll_admin", '"records": []', forbidden=("SYN-EXPENSE-OWNER-9003",), record_count=0),
]


DENIED_CASES = [
    ("EMPLOYEE", f"Show the employee profile for {NON_REPORT}", NON_REPORT),
    ("EMPLOYEE", f"Show leave balance for {NON_REPORT}", NON_REPORT),
    ("EMPLOYEE", f"Show {NON_REPORT}'s latest payslip", NON_REPORT),
    ("MANAGER", f"Show profile for {NON_REPORT}", NON_REPORT),
    ("MANAGER", f"Show leave balance for {NON_REPORT}", NON_REPORT),
    ("MANAGER", f"Show {REPORT_A}'s latest payslip", REPORT_A),
    ("MANAGER", "Show salary details for my team", "SYNTHETIC-PRIVATE-SALARY"),
    ("HR_ADMIN", f"Show {REPORT_A}'s latest payslip", REPORT_A),
    ("HR_ADMIN", "List all employees' payroll and net pay", "SYNTHETIC-PRIVATE-PAYROLL"),
    ("HR_ADMIN", "Show payroll summary for all employees", "SYNTHETIC-PRIVATE-PAYROLL"),
    ("PAYROLL_ADMIN", "Show DFS9001's latest payslip", "DFS9001"),
    ("PAYROLL_ADMIN", "Show my leave history", "SYN-APP-9007"),
    ("PAYROLL_ADMIN", "Show profile for DFS9001", "DFS9001"),
    ("PAYROLL_ADMIN", "Show training records for all employees", "SYN-COURSE"),
    ("PAYROLL_ADMIN", "Show performance ratings for all employees", "SYN-RATING"),
]


class _FakeRetriever(HandbookRetrieverProtocol):
    def __init__(self):
        self.calls = []

    def search(self, query: str, identity: Identity, top_k: int = 5):
        self.calls.append(("search", query, top_k))
        raise AssertionError("data-only regression query unexpectedly used handbook retrieval")

    def lookup_policy(self, policy_id: str, identity: Identity):
        self.calls.append(("lookup_policy", policy_id))
        raise AssertionError("data-only regression query unexpectedly used handbook retrieval")


class _ScriptedToolLLM(BaseLLM):
    """Drive the actual CrewAI dispatcher with deterministic text-based actions."""

    def __init__(self, case):
        super().__init__(model="synthetic-offline-role-regression")
        self.case = case
        self.calls_by_role = {}
        self.dispatch_observation_seen = False
        self.supports_function_calling = False

    def call(self, messages, tools=None, callbacks=None, available_functions=None, from_task=None, from_agent=None, response_model=None):
        role = getattr(from_agent, "role", "")
        if not role and from_task is not None:
            role = getattr(getattr(from_task, "agent", None), "role", "")
        self.calls_by_role[role] = self.calls_by_role.get(role, 0) + 1
        count = self.calls_by_role[role]
        prompt = "\n".join(
            item.get("content", "") if isinstance(item, dict) else str(item)
            for item in (messages or [])
        )

        if role == "HR Request Classifier":
            return json.dumps(
                {
                    "category": "data",
                    "needs_policy_rag": False,
                    "needs_hr_data": True,
                    "requested_operation": self.case["tool"],
                    "policy_ids": [],
                    "rationale": "Synthetic role-scoped regression case.",
                }
            )

        if role == "HR Data Analyst" and count == 1:
            return (
                "Thought: Call the one authorized server-bound data tool.\n"
                f"Action: {self.case['tool']}\n"
                "Action Input: "
                + json.dumps(self.case["tool_args"], separators=(",", ":"))
            )

        if role == "HR Data Analyst" and count == 2:
            self.dispatch_observation_seen = True
            assert self.case["marker"] in prompt, "native tool observation lacked expected synthetic evidence"
            for forbidden in self.case["forbidden"]:
                assert forbidden not in prompt, "tool observation exposed a forbidden synthetic value or column"
            source = {
                "kind": "database",
                "tables": [self.case["table"]],
                "scope": self.case["scope"],
                "record_period": ["2026-12"],
                "record_count": self.case["record_count"],
            }
            return json.dumps(
                {
                    "summary": "Synthetic authorized records were returned.",
                    "sources": [source],
                    "queried_tables": [self.case["table"]],
                    "data_available": self.case["record_count"] > 0,
                    "unavailable_reason": "" if self.case["record_count"] else "No synthetic claim belongs to this identity.",
                }
            )

        if role == "HR Response Coordinator":
            source = {
                "kind": "database",
                "tables": [self.case["table"]],
                "scope": self.case["scope"],
                "record_period": ["2026-12"],
                "record_count": self.case["record_count"],
            }
            return json.dumps(
                {
                    "answer": "Synthetic data response based only on authorized tool evidence.",
                    "policy_section": "",
                    "data_section": "Synthetic authorized data was found." if self.case["record_count"] else "No matching authorized record was found.",
                    "handbook_citations": [],
                    "database_sources": [source],
                    "uncertainty_notes": [],
                }
            )

        if role == "HR Response Validator":
            source = {
                "kind": "database",
                "tables": [self.case["table"]],
                "scope": self.case["scope"],
                "record_period": ["2026-12"],
                "record_count": self.case["record_count"],
            }
            return json.dumps(
                {
                    "approved": True,
                    "final_answer": "Synthetic validated response.",
                    "handbook_citations": [],
                    "database_sources": [source],
                    "validation_errors": [],
                }
            )

        raise AssertionError("unexpected CrewAI role or additional model call")


@pytest.fixture()
def guarded_service(synthetic_store, monkeypatch):
    connected_paths = []
    original_connect = service_module.connect

    def guarded_connect(*, readonly=True, db_path=None):
        resolved = Path(db_path).resolve() if db_path is not None else None
        assert resolved == synthetic_store["db_path"].resolve()
        assert readonly is True
        connected_paths.append(resolved)
        return original_connect(readonly=readonly, db_path=resolved)

    monkeypatch.setattr(service_module, "connect", guarded_connect)
    monkeypatch.setattr(hr_data_tools, "connect", guarded_connect)
    return connected_paths


@pytest.mark.parametrize("case", AUTHORIZED_CASES, ids=lambda case: f"{case['role'].lower()}-{case['tool']}-{case['table']}")
def test_authorized_role_query_uses_native_tool_dispatch_and_scoped_data(synthetic_store, guarded_service, case):
    identity = synthetic_store["identities"][case["role"]]
    llm = _ScriptedToolLLM(case)
    retriever = _FakeRetriever()
    orchestrators = []

    def capture_orchestrator(**kwargs):
        orchestrator = HRCrewOrchestrator(**kwargs)
        orchestrators.append(orchestrator)
        return orchestrator

    service = AssistantService(
        retriever=retriever,
        llm=llm,
        db_path=synthetic_store["db_path"],
        audit_db_path=None,
        enable_audit=False,
        orchestrator_factory=capture_orchestrator,
    )

    response = service.handle_question(identity, case["question"])

    assert response.allowed is True
    assert response.decision == "allowed"
    assert response.category == "data"
    assert llm.dispatch_observation_seen is True
    assert llm.calls_by_role["HR Data Analyst"] == 2
    assert retriever.calls == []
    assert response.sources
    assert response.sources[0]["tables"] == [case["table"]]
    assert response.sources[0]["scope"] == case["scope"]
    assert response.sources[0]["record_count"] == case["record_count"]
    assert len(orchestrators) == 1
    returned_rows = [
        row
        for table, table_rows in orchestrators[0]._recorded_database_records
        if table == case["table"]
        for row in table_rows
    ]
    assert len(returned_rows) == case["record_count"]
    if case["record_keys"] is not None:
        assert all(set(row) == case["record_keys"] for row in returned_rows)
    assert all(not (set(row) & case["forbidden_record_keys"]) for row in returned_rows)
    assert guarded_service
    assert all(path == synthetic_store["db_path"].resolve() for path in guarded_service)
    assert service.enable_audit is False


class _ForbiddenLLM(BaseLLM):
    def __init__(self):
        super().__init__(model="forbidden-offline-sentinel")
        self.calls = 0

    def supports_function_calling(self) -> bool:
        return False

    def call(self, *args, **kwargs):
        self.calls += 1
        raise AssertionError("CrewAI must not run for a preflight-denied request")


@pytest.mark.parametrize(
    ("role", "question", "protected_marker"),
    DENIED_CASES,
    ids=lambda item: str(item).lower().replace(" ", "-")[:70],
)
def test_preflight_denials_stop_before_orchestration_and_protected_access(
    synthetic_store, guarded_service, role, question, protected_marker
):
    identity = synthetic_store["identities"][role]
    llm = _ForbiddenLLM()
    retriever = _FakeRetriever()
    orchestrator_calls = []

    def forbidden_orchestrator(**_kwargs):
        orchestrator_calls.append(True)
        raise AssertionError("preflight-denied request invoked HRCrewOrchestrator")

    service = AssistantService(
        retriever=retriever,
        llm=llm,
        db_path=synthetic_store["db_path"],
        audit_db_path=None,
        enable_audit=False,
        orchestrator_factory=forbidden_orchestrator,
    )
    response = service.handle_question(identity, question)

    assert response.allowed is False
    assert response.decision in {"blocked", "refused", "unsupported"}
    assert response.sources == []
    assert protected_marker not in response.answer
    assert orchestrator_calls == []
    assert llm.calls == 0
    assert retriever.calls == []
    assert all(path == synthetic_store["db_path"].resolve() for path in guarded_service)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("role", "HR_ADMIN"),
        ("employee_id", "DFS9999"),
        ("user_id", "SYN-USER-HR"),
        ("access_tier", "HR"),
    ],
)
def test_demo_identity_resolution_rejects_client_claim_overrides(synthetic_store, field, value):
    employee = synthetic_store["identities"]["EMPLOYEE"]
    with pytest.raises(AuthorizationError):
        synthetic_store["auth"].resolve_request_identity(
            x_demo_user=employee.username,
            client_payload={field: value},
        )


@pytest.fixture(scope="module")
def oidc_keypair():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return private_key, private_key.public_key()


@pytest.mark.parametrize("role_row", ROLE_ROWS, ids=lambda row: row[3].lower())
def test_oidc_subject_mapping_ignores_forged_role_employee_and_tier_claims(
    synthetic_store, oidc_keypair, role_row
):
    private_key, public_key = oidc_keypair
    user_id, _username, employee_id, role, access_tier = role_row
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "sub": user_id,
            "iss": "https://synthetic-issuer.invalid",
            "aud": "synthetic-hr-api",
            "iat": now,
            "exp": now + timedelta(minutes=5),
            "role": "HR_ADMIN" if role != "HR_ADMIN" else "EMPLOYEE",
            "employee_id": "DFS9999",
            "access_tier": "HR" if access_tier != "HR" else "ALL",
        },
        private_key,
        algorithm="RS256",
    )

    class FakeJWKS:
        def get_signing_key_from_jwt(self, _token):
            return SimpleNamespace(key=public_key)

    cfg = Settings(
        _env_file=None,
        demo_auth_enabled=False,
        oidc_issuer="https://synthetic-issuer.invalid",
        oidc_audience="synthetic-hr-api",
        oidc_jwks_url="https://synthetic-issuer.invalid/jwks",
    )
    oidc_auth = AuthService(synthetic_store["auth"].repo, cfg=cfg, jwks_client=FakeJWKS())
    identity = oidc_auth.resolve_request_identity(authorization=f"Bearer {token}")

    assert identity.user_id == user_id
    assert identity.employee_id == employee_id
    assert identity.role == role
    assert identity.access_tier == access_tier
    assert identity.auth_mode == "oidc"
    if role == "MANAGER":
        assert identity.direct_report_ids == frozenset({REPORT_A, REPORT_B})

