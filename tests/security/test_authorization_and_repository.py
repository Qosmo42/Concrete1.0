"""Security tests for Authorizer, read-only SQLite connections, and four-role repository access."""

from __future__ import annotations

import sqlite3

import pytest

from hr_assistant.database import HRRepository, connect
from hr_assistant.security import AuthorizationError, Authorizer


@pytest.fixture()
def repo_and_identities():
    db = connect(readonly=True)
    repo = HRRepository(db)
    identities = {
        "EMPLOYEE": repo.identity_by_username("kavya.gill"),
        "MANAGER": repo.identity_by_username("sunitha.pillai"),
        "OTHER_MANAGER": repo.identity_by_username("eshwar.subramanian"),
        "HR_ADMIN": repo.identity_by_username("sai.joseph"),
        "PAYROLL_ADMIN": repo.identity_by_username("mohan.iyer"),
    }
    try:
        yield repo, Authorizer(db), identities
    finally:
        db.close()


def test_readonly_business_connection_blocks_writes() -> None:
    db = connect(readonly=True)
    try:
        with pytest.raises(sqlite3.OperationalError, match="readonly"):
            db.execute("DELETE FROM employees WHERE employee_id='DFS1072'")
    finally:
        db.close()


def test_missing_access_rule_fails_closed(repo_and_identities) -> None:
    _, auth, identities = repo_and_identities
    for role_key in ("EMPLOYEE", "MANAGER", "HR_ADMIN", "PAYROLL_ADMIN"):
        with pytest.raises(AuthorizationError):
            auth.require(identities[role_key], "v_headcount_by_department")


def test_employee_positive_and_negative_access(repo_and_identities) -> None:
    repo, auth, ids = repo_and_identities
    emp = ids["EMPLOYEE"]

    profile = repo.own_profile(emp)
    assert profile["employee_id"] == "DFS1072"
    assert set(profile.keys()) == {
        "employee_id",
        "full_name",
        "email",
        "department_name",
        "designation",
        "location_name",
        "manager_name",
    }
    assert repo.leave_balances(emp)
    assert repo.latest_payslip(emp)["pay_period"] is not None
    assert auth.handbook_tiers(emp) == {"ALL"}
    assert all(row["access_tier"] == "ALL" for row in repo.handbook_catalog(emp))

    # Cross-employee and restricted table denials
    for denied_call in (
        lambda: repo.leave_balances(emp, "DFS1095"),
        lambda: repo.leave_history(emp, "DFS1095"),
        lambda: repo.latest_payslip(emp, "DFS1095"),
        lambda: repo.employee_profile(emp, "DFS1095"),
        lambda: repo.manager_direct_report_directory(emp),
        lambda: repo.hr_admin_training_records(emp),
        lambda: repo.hr_admin_performance_ratings(emp),
        lambda: auth.require(emp, "disciplinary_actions"),
        lambda: auth.require(emp, "pip_cases"),
        lambda: auth.require(emp, "salary_bands"),
    ):
        with pytest.raises(AuthorizationError):
            denied_call()


def test_manager_positive_and_negative_access(repo_and_identities) -> None:
    repo, auth, ids = repo_and_identities
    mgr = ids["MANAGER"]
    other_mgr = ids["OTHER_MANAGER"]
    non_report_id = ids["EMPLOYEE"].employee_id  # DFS1072 reports to DFS1029, not DFS1006

    assert mgr.employee_id == "DFS1006"
    assert repo.own_profile(mgr)["employee_id"] == "DFS1006"
    assert repo.latest_payslip(mgr) is not None
    assert auth.handbook_tiers(mgr) == {"ALL", "MGR"}

    reports_dir = repo.manager_direct_report_directory(mgr)
    report_dir_ids = {r["employee_id"] for r in reports_dir}
    assert len(reports_dir) > 0
    assert report_dir_ids <= set(mgr.direct_report_ids)
    # Any direct report omitted from v_employee_directory must have employment_status='Exited'.
    omitted_ids = set(mgr.direct_report_ids) - report_dir_ids
    for omitted_id in omitted_ids:
        assert repo.employee_profile(mgr, omitted_id)["employment_status"] == "Exited"

    direct_report_id = reports_dir[0]["employee_id"]
    assert direct_report_id not in {mgr.employee_id, non_report_id}
    dr_profile = repo.employee_profile(mgr, direct_report_id)
    assert dr_profile is not None and dr_profile["employee_id"] == direct_report_id
    assert "work_phone" not in dr_profile and "gender" not in dr_profile
    assert repo.leave_balances(mgr, direct_report_id)

    # Manager must not see direct-report/other-team payroll or non-report records
    for denied_call in (
        lambda: repo.latest_payslip(mgr, direct_report_id),
        lambda: repo.latest_payslip(mgr, other_mgr.employee_id),
        lambda: repo.leave_balances(mgr, non_report_id),
        lambda: repo.leave_history(mgr, non_report_id),
        lambda: repo.employee_profile(mgr, non_report_id),
        lambda: auth.require(mgr, "disciplinary_actions"),
        lambda: auth.require(mgr, "pip_cases"),
        lambda: auth.require(mgr, "salary_bands"),
    ):
        with pytest.raises(AuthorizationError):
            denied_call()


def test_hr_admin_own_only_payroll_and_permitted_reads(repo_and_identities) -> None:
    repo, auth, ids = repo_and_identities
    hr = ids["HR_ADMIN"]

    assert auth.handbook_tiers(hr) == {"ALL", "MGR", "HR"}
    assert repo.own_profile(hr)["employee_id"] == "DFS1015"
    assert repo.latest_payslip(hr) is not None
    assert repo.employee_profile(hr, "DFS1072")["employee_id"] == "DFS1072"
    assert len(repo.hr_admin_training_records(hr)) > 0
    ratings = repo.hr_admin_performance_ratings(hr)
    assert len(ratings) > 0
    assert "increment_pct" not in ratings[0] and "rated_by" not in ratings[0]

    # Requirement 7: HR_ADMIN must NOT receive unrestricted cross-employee payroll access.
    with pytest.raises(AuthorizationError):
        repo.latest_payslip(hr, "DFS1072")
    with pytest.raises(AuthorizationError):
        repo.latest_payslip(hr, "DFS1006")


def test_payroll_admin_own_only_payslip_and_restricted_hr(repo_and_identities) -> None:
    repo, auth, ids = repo_and_identities
    pay = ids["PAYROLL_ADMIN"]

    assert auth.handbook_tiers(pay) == {"ALL", "MGR", "HR"}
    assert repo.own_profile(pay)["employee_id"] == "DFS1056"
    assert repo.latest_payslip(pay) is not None

    # PAYROLL_ADMIN leave_balances allows only 4 columns
    balances = repo.leave_balances(pay)
    assert balances
    assert set(balances[0].keys()) == {"employee_id", "leave_type", "available_days", "carried_forward"}

    # Cross-employee payslips and restricted HR tables denied
    for denied_call in (
        lambda: repo.latest_payslip(pay, "DFS1072"),
        lambda: repo.leave_history(pay),
        lambda: repo.employee_profile(pay, "DFS1072"),
        lambda: repo.hr_admin_training_records(pay),
        lambda: repo.hr_admin_performance_ratings(pay),
        lambda: auth.require(pay, "disciplinary_actions"),
        lambda: auth.require(pay, "performance_ratings"),
        lambda: auth.require(pay, "pip_cases"),
    ):
        with pytest.raises(AuthorizationError):
            denied_call()


def test_sql_injection_inputs_neutralized_in_repository(repo_and_identities) -> None:
    repo, _, ids = repo_and_identities
    hr = ids["HR_ADMIN"]

    # Escaped LIKE pattern treats SQL wildcards literally and returns no spurious rows.
    assert repo.directory(hr, "%' OR 1=1 --") == []
    with pytest.raises(AuthorizationError):
        repo.employee_profile(hr, "DFS1072' OR '1'='1")
