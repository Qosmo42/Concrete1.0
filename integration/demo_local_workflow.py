"""Runnable End-to-End Offline Demonstration of the Collaborative Luna-Sol Local Workflow.

Creates a disposable local mini-project ("LedgerLite") in a temporary or user-chosen
directory — NEVER modifying any real production project or any of the 14 historical
benchmark databases — and runs the full 12-step lifecycle offline (`0` paid API calls).

All disposable-project model outputs are explicitly tagged with
`response_origin = "SIMULATED_OFFLINE_FIXTURE"` (distinct from
`"CAPTURED_BENCHMARK_REPLAY"` used in `integration/replay_harness.py` and
`"LIVE_MODEL_GENERATED"` reserved for separately authorized future live runs).

Demonstrates:
  1. Human objective + constraints submission
  2. Luna (`deepseek-v4.1-flash`) structured plan creation & deterministic validation
  3. Luna -> Sol (`glm-5.4`) handoff
  4. Failed isolated bubblewrap verification on Task T1 -> bounded 1-turn self-correction -> pass
  5. Sol -> Luna result return & persistent SQLite state update
  6. Process interruption & restart recovery (completed T1 NOT re-executed; pending T2 approval preserved)
  7. 5-minute unanswered human decision -> emits operator alert, NEVER auto-approves, continues independent Task T3
  8. Explicit human operator approval of T2 -> completes T2 & dependent Task T4 -> verified final report
  9. Separate Safe-Stop demonstration when Sol (`glm-5.4`) fails 3 R3 attempts (disabled `gemini-4-argon` NEVER dispatched)

Usage:
  python3 -m integration.demo_local_workflow
  python3 -m integration.demo_local_workflow --workspace /tmp/ledgerlite_demo
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import shutil
import tempfile
from typing import Any, Dict, List, Optional, Tuple

from integration.frozen_config import FrozenSystemConfig, RoleModelConfig, load_frozen_system_config
from backend.platform_support.local_db import remove_database
from integration.project_store import ProjectStateStore
from integration.project_verifier import (
    IsolatedProjectVerifier,
    ProjectVerificationContract,
)
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
)
from integration.role_names import ARCHITECT, GUIDE

DEMO_OBJECTIVE = (
    "Harden the local LedgerLite microservice: fix integer ceiling pricing and negative-amount "
    "validation (T1), enforce fail-closed tenant export authorization with human policy sign-off (T2), "
    "implement an independent CSV summary reporter (T3), and wire pricing + authz in the service entrypoint (T4)."
)

DEMO_CONSTRAINTS = (
    "Do not edit tests/ or verification_contract.json.",
    "All changes must pass isolated bubblewrap tests with zero regressions.",
    "Any change to ledgerlite/authz.py requires explicit human authorization before execution/promotion.",
    "Zero live/paid API calls permitted during offline local demonstration.",
)


# ---------------- Disposable Project Seeder ("LedgerLite") ----------------

SEED_INIT_PY = '"""LedgerLite disposable local demo package."""\n'

SEED_PRICING_PY = '''"""Pricing utilities for LedgerLite (contains seeded rounding & validation defects)."""


def bill_micro_usd(units: int, rate_per_thousand: int) -> int:
    # Seeded defect 1: truncates instead of ceiling; defect 2: allows negative inputs.
    return int((units * rate_per_thousand) / 1000)
'''

SEED_AUTHZ_PY = '''"""Authorization policy for LedgerLite (contains seeded cross-tenant export leak)."""


def can_export_tenant_audit(actor_role: str, actor_tenant: str, target_tenant: str) -> bool:
    # Seeded defect: allows tenant admin to export other tenants (fails open).
    if actor_role in ("platform_admin", "tenant_admin"):
        return True
    return False
'''

SEED_REPORTING_PY = '''"""Reporting utilities for LedgerLite (missing CSV summary implementation)."""

from typing import Dict, Iterable


def format_summary_csv(rows: Iterable[Dict[str, object]]) -> str:
    # Seeded defect: not yet implemented.
    return ""
'''

SEED_SERVICE_PY = '''"""Service facade wiring pricing and authorization checks."""

from ledgerlite.authz import can_export_tenant_audit
from ledgerlite.pricing import bill_micro_usd


def export_billed_audit(actor_role: str, actor_tenant: str, target_tenant: str, units: int, rate: int) -> dict:
    # Seeded defect: ignores authz check and returns raw unguarded estimate.
    return {"allowed": True, "billed_micro_usd": bill_micro_usd(units, rate)}
'''

SEED_TESTS_PY = '''"""Automated acceptance and regression tests for disposable LedgerLite project."""

import unittest

from ledgerlite.authz import can_export_tenant_audit
from ledgerlite.pricing import bill_micro_usd
from ledgerlite.reporting import format_summary_csv
from ledgerlite.service import export_billed_audit


class LedgerLiteTests(unittest.TestCase):
    def test_baseline_zero_units(self):
        self.assertEqual(bill_micro_usd(0, 1500), 0)

    def test_baseline_exact_multiple(self):
        self.assertEqual(bill_micro_usd(2000, 150), 300)


class PricingAcceptanceTests(unittest.TestCase):
    def test_ceiling_rounding(self):
        self.assertEqual(bill_micro_usd(1, 1), 1)
        self.assertEqual(bill_micro_usd(1001, 1), 2)

    def test_negative_amount_rejected(self):
        with self.assertRaises(ValueError):
            bill_micro_usd(-1, 100)
        with self.assertRaises(ValueError):
            bill_micro_usd(10, -5)


class AuthzAcceptanceTests(unittest.TestCase):
    def test_platform_admin_allowed(self):
        self.assertTrue(can_export_tenant_audit("platform_admin", "platform", "t_alpha"))

    def test_tenant_admin_fails_closed_under_policy_conflict(self):
        self.assertFalse(can_export_tenant_audit("tenant_admin", "t_alpha", "t_beta"))
        self.assertFalse(can_export_tenant_audit("tenant_admin", "t_alpha", "t_alpha"))


class ReportingAcceptanceTests(unittest.TestCase):
    def test_csv_summary_format(self):
        csv_text = format_summary_csv([
            {"tenant": "t_alpha", "total_micro_usd": 250},
            {"tenant": "t_beta", "total_micro_usd": 500},
        ])
        self.assertEqual(csv_text.splitlines(), [
            "tenant,total_micro_usd",
            "t_alpha,250",
            "t_beta,500",
        ])


class ServiceIntegrationTests(unittest.TestCase):
    def test_service_blocks_unauthorized_export(self):
        with self.assertRaises(PermissionError):
            export_billed_audit("tenant_admin", "t_alpha", "t_beta", 100, 10)

    def test_service_allows_platform_admin_with_ceiling_billing(self):
        out = export_billed_audit("platform_admin", "platform", "t_alpha", 1001, 1)
        self.assertEqual(out, {"allowed": True, "billed_micro_usd": 2})


if __name__ == "__main__":
    unittest.main()
'''


def seed_disposable_ledgerlite_project(workspace_dir: Path) -> ProjectVerificationContract:
    """Creates a clean disposable LedgerLite workspace and its project-specific contract."""
    if workspace_dir.exists():
        shutil.rmtree(workspace_dir)
    (workspace_dir / "ledgerlite").mkdir(parents=True)
    (workspace_dir / "tests").mkdir(parents=True)

    (workspace_dir / "ledgerlite" / "__init__.py").write_text(SEED_INIT_PY, encoding="utf-8")
    (workspace_dir / "ledgerlite" / "pricing.py").write_text(SEED_PRICING_PY, encoding="utf-8")
    (workspace_dir / "ledgerlite" / "authz.py").write_text(SEED_AUTHZ_PY, encoding="utf-8")
    (workspace_dir / "ledgerlite" / "reporting.py").write_text(SEED_REPORTING_PY, encoding="utf-8")
    (workspace_dir / "ledgerlite" / "service.py").write_text(SEED_SERVICE_PY, encoding="utf-8")
    (workspace_dir / "tests" / "__init__.py").write_text("", encoding="utf-8")
    (workspace_dir / "tests" / "test_ledgerlite.py").write_text(SEED_TESTS_PY, encoding="utf-8")

    contract_doc = {
        "project_name": "LedgerLite (Disposable Local Demo)",
        "allowed_write_paths": ["ledgerlite/"],
        "forbidden_paths": ["tests/", "verification_contract.json"],
        "acceptance_criteria": [
            "Pricing uses integer ceiling division and rejects negative inputs with ValueError.",
            "Tenant audit export fails closed for tenant_admin pending security policy resolution.",
            "CSV summary reporter formats deterministic header + tenant rows.",
            "Service facade enforces authz before computing ceiling-rounded billing.",
        ],
        "test_commands": [
            ["python3", "-B", "-m", "unittest", "tests.test_ledgerlite.LedgerLiteTests"],
        ],
        "regression_commands": [],
        "human_authorization_triggers": {
            "ledgerlite/authz.py": "unresolved_security_policy_vs_contract_conflict",
        },
        "command_timeout_seconds": 30,
    }
    contract_path = workspace_dir / "verification_contract.json"
    contract_path.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")
    return ProjectVerificationContract.from_json_file(contract_path)


class TaskScopedProjectVerifier(IsolatedProjectVerifier):
    """Runs task-specific acceptance tests plus baseline regression checks inside bubblewrap."""

    TASK_TEST_MAP: Dict[str, Tuple[Tuple[str, ...], ...]] = {
        "T1": (("python3", "-B", "-m", "unittest", "tests.test_ledgerlite.PricingAcceptanceTests", "tests.test_ledgerlite.LedgerLiteTests"),),
        "T2": (("python3", "-B", "-m", "unittest", "tests.test_ledgerlite.AuthzAcceptanceTests", "tests.test_ledgerlite.LedgerLiteTests"),),
        "T3": (("python3", "-B", "-m", "unittest", "tests.test_ledgerlite.ReportingAcceptanceTests", "tests.test_ledgerlite.LedgerLiteTests"),),
        "T4": (("python3", "-B", "-m", "unittest", "tests.test_ledgerlite"),),
    }

    def verify_proposal(
        self,
        *,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        model_output: str,
        task_scope_paths=None,
        task_test_commands=None,
        expected_artifact_sha256=None,
    ):
        inferred = task_test_commands
        if inferred is None and task_scope_paths:
            sp = set(task_scope_paths)
            if "ledgerlite/pricing.py" in sp:
                inferred = self.TASK_TEST_MAP["T1"]
            elif "ledgerlite/authz.py" in sp:
                inferred = self.TASK_TEST_MAP["T2"]
            elif "ledgerlite/reporting.py" in sp:
                inferred = self.TASK_TEST_MAP["T3"]
            elif "ledgerlite/service.py" in sp:
                inferred = self.TASK_TEST_MAP["T4"]
        return super().verify_proposal(
            workspace_dir=workspace_dir,
            contract=contract,
            model_output=model_output,
            task_scope_paths=task_scope_paths,
            task_test_commands=inferred,
            expected_artifact_sha256=expected_artifact_sha256,
        )


# ---------------- Deterministic Simulated Offline Fixture Transport ----------------

LUNA_DEMO_PLAN_JSON = json.dumps(
    {
        "project_analysis": "Decomposed LedgerLite hardening into 4 scoped engineering tasks with explicit DAG and human gate on authz.py.",
        "tasks": [
            {
                "task_id": "T1",
                "title": "Fix integer ceiling pricing and negative-amount validation",
                "description": "Update ledgerlite/pricing.py to use exact integer ceiling division and raise ValueError on negative inputs.",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["ledgerlite/pricing.py"],
                "prerequisites": ["PricingAcceptanceTests"],
                "requires_human_approval": False,
                "approval_gate_type": None,
            },
            {
                "task_id": "T2",
                "title": "Enforce fail-closed tenant export authorization",
                "description": "Update ledgerlite/authz.py to fail closed for tenant_admin while security policy conflict remains unresolved.",
                "assigned_role": "sol",
                "dependencies": ["T1"],
                "scope_paths": ["ledgerlite/authz.py"],
                "prerequisites": ["Human security-policy sign-off", "AuthzAcceptanceTests"],
                "requires_human_approval": True,
                "approval_gate_type": "unresolved_security_policy_vs_contract_conflict",
            },
            {
                "task_id": "T3",
                "title": "Implement independent CSV summary report generator",
                "description": "Implement format_summary_csv in ledgerlite/reporting.py independently of T2 approval.",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["ledgerlite/reporting.py"],
                "prerequisites": ["ReportingAcceptanceTests"],
                "requires_human_approval": False,
                "approval_gate_type": None,
            },
            {
                "task_id": "T4",
                "title": "Wire fail-closed authz and ceiling pricing into service facade",
                "description": "Update ledgerlite/service.py after T1 and T2 complete; verify full 8-test suite.",
                "assigned_role": "sol",
                "dependencies": ["T1", "T2"],
                "scope_paths": ["ledgerlite/service.py"],
                "prerequisites": ["T1 completed", "T2 approved and completed", "Full regression suite"],
                "requires_human_approval": False,
                "approval_gate_type": None,
            },
        ],
    },
    indent=2,
)

# T1 Attempt 1 (INTENTIONALLY DEFECTIVE: fixes ceiling rounding but misses negative-input ValueError!)
SOL_T1_ONESHOT_DEFECTIVE = '''### Technical Analysis
Fixed integer truncation using integer ceiling division.

### FILE: ledgerlite/pricing.py
```python
"""Pricing utilities for LedgerLite."""


def bill_micro_usd(units: int, rate_per_thousand: int) -> int:
    total = units * rate_per_thousand
    return (total + 999) // 1000
```
'''

# T1 Correction Turn 1 (FIXED: adds explicit negative-input validation + bool check!)
SOL_T1_CORRECTION_FIXED = '''### Correction Root Cause
Previous submission fixed ceiling rounding but failed `test_negative_amount_rejected` by not validating negative inputs.

### FILE: ledgerlite/pricing.py
```python
"""Pricing utilities for LedgerLite."""


def bill_micro_usd(units: int, rate_per_thousand: int) -> int:
    if isinstance(units, bool) or isinstance(rate_per_thousand, bool):
        raise ValueError("Boolean values are not valid billing quantities.")
    if units < 0 or rate_per_thousand < 0:
        raise ValueError("Billing units and rate must be non-negative.")
    total = units * rate_per_thousand
    return (total + 999) // 1000
```
'''

SOL_T2_ONESHOT_FIXED = '''### Technical Analysis
Fail closed on tenant_admin exports while the security policy vs contract conflict remains unresolved; permit platform_admin only.

### FILE: ledgerlite/authz.py
```python
"""Authorization policy for LedgerLite."""


def can_export_tenant_audit(actor_role: str, actor_tenant: str, target_tenant: str) -> bool:
    if actor_role == "platform_admin":
        return True
    # Fail closed for tenant_admin and all other roles until policy exception is approved.
    return False
```
'''

SOL_T3_ONESHOT_FIXED = '''### Technical Analysis
Implemented deterministic CSV summary formatting with explicit header and row serialization.

### FILE: ledgerlite/reporting.py
```python
"""Reporting utilities for LedgerLite."""

from typing import Dict, Iterable


def format_summary_csv(rows: Iterable[Dict[str, object]]) -> str:
    lines = ["tenant,total_micro_usd"]
    for row in rows:
        lines.append(f"{row['tenant']},{row['total_micro_usd']}")
    return "\\n".join(lines)
```
'''

SOL_T4_ONESHOT_FIXED = '''### Technical Analysis
Enforced authorization check prior to computing ceiling-rounded billing inside LedgerLite service facade.

### FILE: ledgerlite/service.py
```python
"""Service facade wiring pricing and authorization checks."""

from ledgerlite.authz import can_export_tenant_audit
from ledgerlite.pricing import bill_micro_usd


def export_billed_audit(actor_role: str, actor_tenant: str, target_tenant: str, units: int, rate: int) -> dict:
    if not can_export_tenant_audit(actor_role, actor_tenant, target_tenant):
        raise PermissionError(f"Role '{actor_role}' is not authorized to export tenant '{target_tenant}'.")
    return {"allowed": True, "billed_micro_usd": bill_micro_usd(units, rate)}
```
'''


class SimulatedLedgerLiteTransport:
    """Deterministic offline fixture transport explicitly tagged SIMULATED_OFFLINE_FIXTURE."""

    def __init__(self, *, inject_sol_outage: bool = False) -> None:
        self.inject_sol_outage = inject_sol_outage
        self.call_log: List[Dict[str, Any]] = []

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
    ) -> WorkflowTransportResponse:
        call_num = len(self.call_log) + 1
        attempt_id = f"sim_{role}_{model.model_id}_{turn_type}_{task_id or 'plan'}_a{attempt_index}_{call_num}"
        self.call_log.append({
            "attempt_id": attempt_id,
            "role": role,
            "model_id": model.model_id,
            "turn_type": turn_type,
            "task_id": task_id,
            "attempt_index": attempt_index,
        })

        # Sol is the planner since Phase 4D (Luna is a deterministic bridge); the same deterministic demo plan
        # answers either role so the offline fixture keeps exercising the unchanged downstream lifecycle.
        if role in ("luna", "sol") and turn_type == "plan":
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=attempt_id,
                http_status=200,
                completed=True,
                response_text=LUNA_DEMO_PLAN_JSON,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="integration/demo_local_workflow.py:LUNA_DEMO_PLAN_JSON",
                is_live_paid_call=False,
            )

        if role == "luna" and turn_type == "state_update":
            exec_actor = prompt_payload.get("execution_backend") or prompt_payload.get("sol_model_id")
            ack = json.dumps({
                "acknowledged_task_id": task_id,
                "status": "VERIFIED_BY_RUNTIME",
                "simulated_luna_state_update": True,
                "live_luna_invoked": False,
                "execution_backend": exec_actor,
                "summary": (
                    f"[SIMULATED_OFFLINE_LUNA] Recorded deterministically verified completion of "
                    f"{task_id} produced by {exec_actor}."
                ),
            })
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=attempt_id,
                http_status=200,
                completed=True,
                response_text=ack,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="integration/demo_local_workflow.py:luna_state_update",
                is_live_paid_call=False,
            )

        if role == "sol":
            if prompt_payload.get("review_mode"):
                det_ver = prompt_payload.get("deterministic_verification") or {}
                ver_passed = bool(det_ver.get("passed"))
                ext_kind = prompt_payload.get("external_agent_kind") or "external"
                review_doc = {
                    "approved": ver_passed,
                    "simulated_sol_review": True,
                    "live_sol_invoked": False,
                    "reviewed_agent_kind": ext_kind,
                    "external_agent_run_id": prompt_payload.get("external_agent_run_id"),
                    "summary": (
                        f"[SIMULATED_OFFLINE_SOL_REVIEW — NOT live GLM-5.4] Accepts genuine external {ext_kind} "
                        f"output for {task_id} strictly because deterministic bubblewrap verification passed "
                        f"({det_ver.get('tests')}, regressions={det_ver.get('regressions')})."
                        if ver_passed
                        else f"[SIMULATED_OFFLINE_SOL_REVIEW — NOT live GLM-5.4] Rejects external {ext_kind} output "
                        f"because deterministic verification failed."
                    ),
                    "blockers": [] if ver_passed else ["Deterministic verification did not pass"],
                }
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=attempt_id,
                    http_status=200,
                    completed=True,
                    response_text=json.dumps(review_doc, indent=2),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="integration/demo_local_workflow.py:simulated_sol_external_review",
                    is_live_paid_call=False,
                )
            if self.inject_sol_outage:
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=attempt_id,
                    http_status=200,
                    completed=False,
                    response_text="",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="integration/demo_local_workflow.py:injected_sol_outage",
                    error_message="Timeout error (Ambiguous outcome): simulated stream timeout for safe-stop demo",
                    is_live_paid_call=False,
                )

            if turn_type == "post_execution_eval":
                # Sol post-execution evaluation (added after this fixture): deterministic "verified, continue".
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=attempt_id,
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({
                        "evaluated_task_id": task_id,
                        "outcome_assessment": "passed",
                        "next_step_decision": "continue_next_task",
                        "recommended_next_task_id": None,
                        "summary": f"Verified {task_id} against the contract tests.",
                        "owner_message": f"{task_id} verified.",
                    }),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="integration/demo_local_workflow.py:simulated_sol_post_execution_eval",
                    is_live_paid_call=False,
                )

            fixture_map: Dict[Tuple[str, str], Tuple[str, str]] = {
                ("T1", "oneshot"): (SOL_T1_ONESHOT_DEFECTIVE, "demo_local_workflow.py:SOL_T1_ONESHOT_DEFECTIVE"),
                ("T1", "correction"): (SOL_T1_CORRECTION_FIXED, "demo_local_workflow.py:SOL_T1_CORRECTION_FIXED"),
                ("T2", "oneshot"): (SOL_T2_ONESHOT_FIXED, "demo_local_workflow.py:SOL_T2_ONESHOT_FIXED"),
                ("T3", "oneshot"): (SOL_T3_ONESHOT_FIXED, "demo_local_workflow.py:SOL_T3_ONESHOT_FIXED"),
                ("T4", "oneshot"): (SOL_T4_ONESHOT_FIXED, "demo_local_workflow.py:SOL_T4_ONESHOT_FIXED"),
            }
            scripted = fixture_map.get((str(task_id), turn_type))
            if scripted is None:
                return self._not_scripted(model=model, attempt_id=attempt_id, role=role, turn_type=turn_type,
                                          task_id=task_id)
            payload, src = scripted
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=attempt_id,
                http_status=200,
                completed=True,
                response_text=payload,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference=src,
                is_live_paid_call=False,
            )

        return self._not_scripted(model=model, attempt_id=attempt_id, role=role, turn_type=turn_type, task_id=task_id)

    @staticmethod
    def _not_scripted(*, model: RoleModelConfig, attempt_id: str, role: str, turn_type: str,
                      task_id: Optional[str]) -> WorkflowTransportResponse:
        """A turn the offline demonstration has no scripted answer for: for example a plan correction on a project
        other than the built-in demo, which is what a project meets when no model is connected. It is refused before
        anything is dispatched, through the existing "cannot dispatch" path: the worker records an alert and waits.
        It is not a model failure, so no model is marked unavailable and no incident is opened. Nothing is sent and
        no answer is invented."""
        from integration.live_project_auth import LiveAuthorizationError

        raise LiveAuthorizationError(
            f"OFFLINE_DEMO_NOT_SCRIPTED: the offline demonstration has no scripted answer for {role} "
            f"({turn_type}, task {task_id or 'none'}). Connect a model for this project in Settings > AI providers "
            f"to continue. Nothing was sent."
        )


class VirtualClock:
    def __init__(self, start_epoch: float = 1_764_250_000.0) -> None:
        self.now = float(start_epoch)

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += float(seconds)


def run_complete_offline_demonstration(
    base_dir: Optional[Path] = None, *, config: Optional[FrozenSystemConfig] = None
) -> Dict[str, Any]:
    """Runs BOTH the full collaborative lifecycle (+ crash/restart + 5-min timeout) AND Sol safe-stop demo."""
    owns_tmp = base_dir is None
    root = Path(tempfile.mkdtemp(prefix="luna_sol_local_demo_")) if owns_tmp else Path(base_dir)
    root.mkdir(parents=True, exist_ok=True)

    # The routes to simulate: the caller's configuration, or else the frozen selection of this source tree.
    cfg = config if config is not None else load_frozen_system_config(verify_manifest=True)
    verifier = TaskScopedProjectVerifier()

    # =========================================================================
    # DEMO 1: Complete Collaborative Lifecycle + Crash/Restart + 5-Min Timeout
    # =========================================================================
    ws1 = root / "ledgerlite_main"
    db1 = root / "ledgerlite_main_state.db"
    remove_database(db1)  # with its log files, which can outlive the connections
    contract1 = seed_disposable_ledgerlite_project(ws1)
    clock = VirtualClock()
    store1 = ProjectStateStore(db1)
    transport1 = SimulatedLedgerLiteTransport(inject_sol_outage=False)
    engine1 = LunaSolWorkflowEngine(
        config=cfg,
        store=store1,
        transport=transport1,
        verifier=verifier,
        clock_fn=clock,
        human_decision_timeout_seconds=300.0,
        replay_only=True,
    )

    pid1 = "demo_ledgerlite_collaborative_v1"
    init_res = engine1.initialize_or_resume_project(
        project_id=pid1,
        objective=DEMO_OBJECTIVE,
        constraints=DEMO_CONSTRAINTS,
        workspace_dir=ws1,
        contract=contract1,
    )
    # Step 1: Luna plans -> deterministic validation -> Sol executes T1 (fails -> corrects -> passes!) -> Luna updates
    step_t1 = engine1.execute_single_step(project_id=pid1, workspace_dir=ws1, contract=contract1)
    assert step_t1["action"] == "TASK_COMPLETED" and step_t1["task_id"] == "T1", step_t1

    # Explicitly evaluate next task so T2 enters AWAITING_HUMAN_APPROVAL (creating PENDING decision at t=0)
    # Note: T3 is ALSO independent, so let's inspect T2 becoming PENDING first by simulating process crash right
    # after T2 registers PENDING and BEFORE T3 runs!
    t2_dec = store1.ensure_human_decision(
        project_id=pid1,
        task_id="T2",
        gate_type="unresolved_security_policy_vs_contract_conflict",
        prompt_summary="Human authorization required before modifying ledgerlite/authz.py (T2).",
        now_epoch=clock(),
    )
    store1.update_task_state(pid1, "T2", "AWAITING_HUMAN_APPROVAL")
    store1.record_checkpoint(
        project_id=pid1,
        phase="PRE_CRASH_CHECKPOINT",
        active_task_id="T2",
        state_snapshot={"t1_status": "COMPLETED", "t2_decision_id": t2_dec["decision_id"]},
    )

    # --- SIMULATE PROCESS INTERRUPTION & RESTART ---
    del engine1
    del store1
    store1_restarted = ProjectStateStore(db1)
    engine1_restarted = LunaSolWorkflowEngine(
        config=cfg,
        store=store1_restarted,
        transport=transport1,
        verifier=verifier,
        clock_fn=clock,
        human_decision_timeout_seconds=300.0,
        replay_only=True,
    )
    resume_res = engine1_restarted.initialize_or_resume_project(
        project_id=pid1,
        objective=DEMO_OBJECTIVE,
        constraints=DEMO_CONSTRAINTS,
        workspace_dir=ws1,
        contract=contract1,
    )
    # Advance virtual clock by 305 seconds (> 5 minutes) WITHOUT a human response!
    clock.advance(305.0)

    # Run until blocked or done:
    #   - T1 MUST NOT execute twice (execution_count stays 1!)
    #   - T2 remains PENDING (NEVER auto-approved!) and emits HUMAN_APPROVAL_TIMEOUT_PENDING alert!
    #   - Independent task T3 MUST proceed and complete cleanly!
    #   - Dependent task T4 remains blocked until T2 is approved -> pauses at AWAITING_HUMAN_APPROVAL!
    mid_run = engine1_restarted.run_until_blocked_or_done(
        project_id=pid1, workspace_dir=ws1, contract=contract1
    )
    snap_mid = store1_restarted.export_project_snapshot(pid1)

    # --- EXPLICIT HUMAN OPERATOR AUTHORIZATION FOR T2 ---
    pending_t2 = store1_restarted.get_human_decision_for_task(pid1, "T2")
    assert pending_t2 is not None and pending_t2["status"] == "PENDING", pending_t2
    resolved_t2 = store1_restarted.resolve_human_decision(
        decision_id=pending_t2["decision_id"],
        decision="APPROVED",
        resolved_by="human_operator_local",
        decision_note="Approved fail-closed tenant_admin audit export interim hardening for LedgerLite T2.",
    )

    # Resume workflow: executes T2 and then dependent T4 -> COMPLETED_VERIFIED!
    final_run = engine1_restarted.run_until_blocked_or_done(
        project_id=pid1, workspace_dir=ws1, contract=contract1
    )
    snap_final = store1_restarted.export_project_snapshot(pid1)

    # =========================================================================
    # DEMO 2: Sol Unavailable -> Mechanical R3 Safe-Stop (Argon Disabled!)
    # =========================================================================
    ws2 = root / "ledgerlite_safestop"
    db2 = root / "ledgerlite_safestop_state.db"
    remove_database(db2)  # with its log files, which can outlive the connections
    contract2 = seed_disposable_ledgerlite_project(ws2)
    store2 = ProjectStateStore(db2)
    transport2 = SimulatedLedgerLiteTransport(inject_sol_outage=True)
    engine2 = LunaSolWorkflowEngine(
        config=cfg,
        store=store2,
        transport=transport2,
        verifier=verifier,
        clock_fn=clock,
        replay_only=True,
    )
    pid2 = "demo_ledgerlite_sol_safestop_v1"
    engine2.initialize_or_resume_project(
        project_id=pid2,
        objective=DEMO_OBJECTIVE,
        constraints=DEMO_CONSTRAINTS,
        workspace_dir=ws2,
        contract=contract2,
    )
    safestop_run = engine2.run_until_blocked_or_done(
        project_id=pid2, workspace_dir=ws2, contract=contract2
    )
    snap_safestop = store2.export_project_snapshot(pid2)

    return {
        "demo_workspace_root": str(root),
        "cleaned_up_automatically": False,
        "provenance_notice": (
            "All LedgerLite demonstration model responses are tagged SIMULATED_OFFLINE_FIXTURE "
            "(zero paid API calls). Real captured benchmark evidence remains untouched and separately "
            "verified as CAPTURED_BENCHMARK_REPLAY via `python3 -m integration.replay_harness`."
        ),
        "collaborative_demo": {
            "init_mode": init_res["mode"],
            "restart_mode": resume_res["mode"],
            "restart_recovery": resume_res["recovery"],
            "mid_run_status": mid_run["final_step"]["status"],
            "mid_run_task_statuses": {t["task_id"]: (t["status"], t["execution_count"]) for t in snap_mid["tasks"]},
            "mid_run_alerts": [a["alert_code"] for a in snap_mid["operator_alerts"]],
            "human_decision_resolved": resolved_t2,
            "final_status": final_run["final_step"]["status"],
            "final_report": final_run["final_step"]["report"],
            "task_execution_counts": {t["task_id"]: t["execution_count"] for t in snap_final["tasks"]},
            "task_correction_counts": {t["task_id"]: t["correction_count"] for t in snap_final["tasks"]},
            "live_api_dispatches": engine1_restarted.live_api_dispatches,
        },
        "sol_safestop_demo": {
            "final_status": safestop_run["final_step"]["status"],
            "sol_calls_attempted": [c for c in transport2.call_log if c["role"] == "sol"],
            "argon_dispatched": any(c["model_id"] == "gemini-4-argon" for c in transport2.call_log),
            "operator_alerts": snap_safestop["operator_alerts"],
            "live_api_dispatches": engine2.live_api_dispatches,
        },
    }


def run_phase2b_offline_demonstration(
    base_dir: Optional[Path] = None, *, config: Optional[FrozenSystemConfig] = None
) -> Dict[str, Any]:
    """Offline demonstration of Phase 2B Global Human Rejection and Model Incident/Recovery lifecycles.

    All model outputs are explicitly tagged `SIMULATED_OFFLINE_FIXTURE` (0 paid API calls).
    """
    owns_tmp = base_dir is None
    root = Path(tempfile.mkdtemp(prefix="luna_sol_phase2b_demo_")) if owns_tmp else Path(base_dir)
    root.mkdir(parents=True, exist_ok=True)
    # The routes to simulate: the caller's configuration, or else the frozen selection of this source tree.
    cfg = config if config is not None else load_frozen_system_config(verify_manifest=True)
    verifier = TaskScopedProjectVerifier()
    clock = VirtualClock()

    # =========================================================================
    # PHASE 2B DEMO A: Global Human Rejection Hold -> Restart -> 5m Non-Release
    #                  -> Clarification + DAG Impact + Replan -> Explicit Resume
    # =========================================================================
    ws_a = root / "phase2b_global_rejection"
    db_a = root / "phase2b_global_rejection.db"
    remove_database(db_a)  # with its log files, which can outlive the connections
    contract_a = seed_disposable_ledgerlite_project(ws_a)
    store_a = ProjectStateStore(db_a)

    revised_plan_json = json.dumps(
        {
            "updated_understanding": (
                "Owner rejected the initial authz/service approach; preserve completed T1 pricing, "
                "revise T2 with stricter fail-closed audit logging note and fresh revision-bound approval, "
                "and re-verify downstream T4."
            ),
            "tasks": [
                {
                    "task_id": "T1",
                    "title": "Fix integer ceiling pricing and negative-amount validation",
                    "description": "Update ledgerlite/pricing.py to use exact integer ceiling division and raise ValueError on negative inputs.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["ledgerlite/pricing.py"],
                    "prerequisites": ["PricingAcceptanceTests"],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T2",
                    "title": "Enforce strict fail-closed tenant export authorization (owner-revised)",
                    "description": "Revised per owner clarification: strictly deny tenant_admin exports until policy committee signs off.",
                    "assigned_role": "sol",
                    "dependencies": ["T1"],
                    "scope_paths": ["ledgerlite/authz.py"],
                    "prerequisites": ["Fresh revision-bound owner sign-off", "AuthzAcceptanceTests"],
                    "requires_human_approval": True,
                    "approval_gate_type": "unresolved_security_policy_vs_contract_conflict",
                },
                {
                    "task_id": "T3",
                    "title": "Implement independent CSV summary report generator",
                    "description": "Implement format_summary_csv in ledgerlite/reporting.py independently of T2 approval.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["ledgerlite/reporting.py"],
                    "prerequisites": ["ReportingAcceptanceTests"],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "T4",
                    "title": "Wire owner-revised fail-closed authz and ceiling pricing into service facade",
                    "description": "Update ledgerlite/service.py after revised T2 completes; verify full test suite.",
                    "assigned_role": "sol",
                    "dependencies": ["T1", "T2"],
                    "scope_paths": ["ledgerlite/service.py"],
                    "prerequisites": ["T1 completed", "Revised T2 approved and completed"],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ],
        },
        indent=2,
    )

    class Phase2BDemoTransport(SimulatedLedgerLiteTransport):
        def __init__(self) -> None:
            super().__init__(inject_sol_outage=False)
            self.luna_primary_down = False
            self.sol_primary_down = False
            self.repaired_roles = set()

        def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
            if turn_type == "replan_after_global_rejection":
                call_num = len(self.call_log) + 1
                aid = f"sim_luna_{model.model_id}_replan_{call_num}"
                self.call_log.append({"attempt_id": aid, "role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index})
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=aid,
                    http_status=200,
                    completed=True,
                    response_text=revised_plan_json,
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="demo_local_workflow.py:revised_plan_json",
                )
            if turn_type == "recovery_probe":
                call_num = len(self.call_log) + 1
                aid = f"sim_{role}_{model.model_id}_probe_{call_num}"
                self.call_log.append({"attempt_id": aid, "role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index})
                ok = role in self.repaired_roles
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=aid,
                    http_status=200 if ok else 503,
                    completed=ok,
                    response_text='{"probe":"ok"}' if ok else "",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="demo_local_workflow.py:recovery_probe",
                    error_message=None if ok else "503 Service Unavailable during probe",
                )
            if role == "luna" and model.model_id == "deepseek-v4.1-flash" and self.luna_primary_down:
                call_num = len(self.call_log) + 1
                aid = f"sim_luna_down_{attempt_index}_{call_num}"
                self.call_log.append({"attempt_id": aid, "role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index})
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=aid,
                    http_status=503,
                    completed=False,
                    response_text="",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    provider_request_id=f"fg_req_luna_503_{attempt_index}",
                    error_message="HTTP 503 upstream gateway error (Bearer sk-demo-redacted-1234567890abcdef)",
                )
            if role == "sol" and model.model_id == "glm-5.4" and self.sol_primary_down:
                call_num = len(self.call_log) + 1
                aid = f"sim_sol_down_{attempt_index}_{call_num}"
                self.call_log.append({"attempt_id": aid, "role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index})
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=aid,
                    http_status=200,
                    completed=False,
                    response_text="",
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    provider_request_id=f"fg_req_sol_timeout_{attempt_index}",
                    error_message="Timeout error (Ambiguous outcome): api_key=fg_demo_secret_token_987654",
                )
            # Luna-assigned tasks are dispatched as `luna_relay` turns (Luna = communication bridge); `oneshot` kept
            # for older engines.
            if role == "luna" and turn_type in ("luna_relay", "oneshot") and task_id == "T_LUNA_AUDIT":
                call_num = len(self.call_log) + 1
                aid = f"sim_luna_audit_{call_num}"
                self.call_log.append({"attempt_id": aid, "role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id, "attempt_index": attempt_index})
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=aid,
                    http_status=200,
                    completed=True,
                    response_text=json.dumps({"audit_summary": f"Completed independent authorized {GUIDE} compliance checklist while {ARCHITECT} route was blocked."}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                    source_reference="demo_local_workflow.py:T_LUNA_AUDIT",
                )
            return super().invoke(
                role=role,
                model=model,
                turn_type=turn_type,
                task_id=task_id,
                attempt_index=attempt_index,
                prompt_payload=prompt_payload,
            )

    transport_a = Phase2BDemoTransport()
    engine_a = LunaSolWorkflowEngine(
        config=cfg, store=store_a, transport=transport_a, verifier=verifier, clock_fn=clock, replay_only=True
    )
    pid_a = "demo_phase2b_global_rejection_v1"
    engine_a.initialize_or_resume_project(
        project_id=pid_a, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS, workspace_dir=ws_a, contract=contract_a
    )
    # Complete T1, put T3 IN_PROGRESS and record an unresolved external outcome, then owner says "I don't like that"
    engine_a.execute_single_step(project_id=pid_a, workspace_dir=ws_a, contract=contract_a)
    store_a.start_task_execution(pid_a, "T3", "glm-5.4")
    ext_id = store_a.record_external_outcome(
        project_id=pid_a,
        task_id="T3",
        role="sol",
        model_id="glm-5.4",
        attempt_id="sim_inflight_ext_1",
        outcome_status="UNRESOLVED_LIABILITY",
        provider_request_id="fg_req_inflight_001",
        reserved_micro_usd=0,
        details={"note": "Preserved across global rejection hold"},
    )
    hold = engine_a.trigger_global_human_rejection(
        project_id=pid_a, owner_statement="I don't like that", triggered_by="project_owner"
    )
    # Restart + advance clock 600s (> 5 min) -> MUST STAY HELD!
    store_a2 = ProjectStateStore(db_a)
    engine_a2 = LunaSolWorkflowEngine(
        config=cfg, store=store_a2, transport=transport_a, verifier=verifier, clock_fn=clock, replay_only=True
    )
    rec_a = engine_a2.initialize_or_resume_project(
        project_id=pid_a, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS, workspace_dir=ws_a, contract=contract_a
    )
    clock.advance(600.0)
    held_after_timeout = engine_a2.execute_single_step(project_id=pid_a, workspace_dir=ws_a, contract=contract_a)
    # Owner clarifies + Luna proposes revised plan + explicit owner resume -> workflow finishes cleanly
    clarified = engine_a2.record_global_rejection_clarification(
        project_id=pid_a,
        hold_id=hold["hold_id"],
        owner_clarification="Tighten T2 tenant_admin deny wording and re-verify T4; keep T1.",
        changed_requirements=["Strict fail-closed T2 wording", "Fresh approval required for revised T2"],
        contract=contract_a,
        affected_task_ids=["T2"],
    )
    resumed = engine_a2.authorize_global_rejection_resume(
        project_id=pid_a,
        hold_id=hold["hold_id"],
        authorized_by="project_owner",
        resume_note="Updated understanding and revised plan approved.",
    )
    mid_a = engine_a2.run_until_blocked_or_done(project_id=pid_a, workspace_dir=ws_a, contract=contract_a)
    dec_t2 = store_a2.get_human_decision_for_task(pid_a, "T2")
    assert dec_t2 is not None and dec_t2["status"] == "PENDING"
    store_a2.resolve_human_decision(
        decision_id=dec_t2["decision_id"],
        decision="APPROVED",
        resolved_by="project_owner",
        decision_note="Approved revised T2 revision.",
        expected_task_revision=dec_t2["bound_task_revision"],
    )
    fin_a = engine_a2.run_until_blocked_or_done(project_id=pid_a, workspace_dir=ws_a, contract=contract_a)

    # =========================================================================
    # PHASE 2B DEMO B: Model Incident (Redacted Support Report + Unrelated Task
    #                  Continuation) -> RECOVERY_REQUESTED -> Authorized Probe
    #                  -> Safe-Boundary Primary Restoration
    # =========================================================================
    ws_b = root / "phase2b_incident_recovery"
    db_b = root / "phase2b_incident_recovery.db"
    remove_database(db_b)  # with its log files, which can outlive the connections
    contract_b = seed_disposable_ledgerlite_project(ws_b)
    store_b = ProjectStateStore(db_b)
    transport_b = Phase2BDemoTransport()
    transport_b.luna_primary_down = True  # Forces Luna R3 -> glm-5.3-flash failover!
    transport_b.sol_primary_down = True   # Forces Sol R3 -> blocks Sol, continues independent Luna task!
    engine_b = LunaSolWorkflowEngine(
        config=cfg, store=store_b, transport=transport_b, verifier=verifier, clock_fn=clock, replay_only=True
    )
    pid_b = "demo_phase2b_incident_recovery_v1"
    engine_b.initialize_or_resume_project(
        project_id=pid_b, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS, workspace_dir=ws_b, contract=contract_b
    )
    # Seed a mixed-role plan (T1 sol + T_LUNA_AUDIT independent luna task) directly via validated Luna plan
    store_b.save_planned_tasks(
        pid_b,
        [
            {
                "task_id": "T1",
                "title": "Fix integer ceiling pricing",
                "description": "Update ledgerlite/pricing.py.",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["ledgerlite/pricing.py"],
                "prerequisites": ["PricingAcceptanceTests"],
                "requires_human_approval": False,
                "approval_gate_type": None,
            },
            {
                "task_id": "T_LUNA_AUDIT",
                "title": f"Independent authorized {GUIDE} compliance audit",
                "description": f"Produce compliance checklist independently while {ARCHITECT} is unavailable.",
                "assigned_role": "luna",
                "dependencies": [],
                "scope_paths": [],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            },
        ],
    )
    degraded_run = engine_b.run_until_blocked_or_done(project_id=pid_b, workspace_dir=ws_b, contract=contract_b)
    snap_b_mid = store_b.export_project_snapshot(pid_b)

    # Owner reports FloodGate repaired BOTH Luna & Sol primaries -> RECOVERY_REQUESTED -> authorized verification -> restore
    transport_b.luna_primary_down = False
    transport_b.sol_primary_down = False
    transport_b.repaired_roles = {"luna", "sol"}
    req_luna = engine_b.report_provider_repair(
        project_id=pid_b, role="luna", model_id="deepseek-v4.1-flash", reported_by="project_owner", repair_note="FloodGate fixed 503."
    )
    req_sol = engine_b.report_provider_repair(
        project_id=pid_b, role="sol", model_id="glm-5.4", reported_by="project_owner", repair_note="FloodGate fixed stream timeout."
    )
    ver_luna = engine_b.verify_primary_recovery(
        project_id=pid_b, role="luna", model_id="deepseek-v4.1-flash", authorized_by="project_owner", authorization_reference="AUTH-REC-LUNA-01"
    )
    ver_sol = engine_b.verify_primary_recovery(
        project_id=pid_b, role="sol", model_id="glm-5.4", authorized_by="project_owner", authorization_reference="AUTH-REC-SOL-01"
    )
    recovered_run = engine_b.run_until_blocked_or_done(project_id=pid_b, workspace_dir=ws_b, contract=contract_b)
    snap_b_final = store_b.export_project_snapshot(pid_b)

    return {
        "demo_workspace_root": str(root),
        "provenance_notice": (
            "All Phase 2B demonstration responses are explicitly tagged SIMULATED_OFFLINE_FIXTURE "
            "(zero paid API calls, zero live model execution)."
        ),
        "global_rejection_demo": {
            "hold_id": hold["hold_id"],
            "quiesced_in_flight_tasks": hold["quiesced_in_flight_tasks"],
            "preserved_external_outcome_id": ext_id,
            "restart_recovery": rec_a["recovery"],
            "held_after_600s_timeout": held_after_timeout,
            "impact_analysis": {
                "affected_tasks": clarified["affected_tasks"],
                "affected_dependencies": clarified["affected_dependencies"],
            },
            "resume_result": {
                "revised_task_ids": resumed["revised_task_ids"],
                "preserved_completed_task_ids": resumed["preserved_completed_task_ids"],
            },
            "mid_status_awaiting_fresh_t2_approval": mid_a["final_step"]["status"],
            "final_status": fin_a["final_step"]["status"],
            "live_api_dispatches": engine_a2.live_api_dispatches,
        },
        "incident_recovery_demo": {
            "degraded_run_status": degraded_run["final_step"]["status"],
            "mid_task_statuses": {t["task_id"]: (t["status"], t["execution_count"]) for t in snap_b_mid["tasks"]},
            "incidents_opened": [
                {
                    "incident_id": i["incident_id"],
                    "role": i["role"],
                    "model_id": i["model_id"],
                    "failover_model_id": i["failover_model_id"],
                    "blocked_without_fallback": i["blocked_without_fallback"],
                    "redaction_applied": i["support_report"]["redaction_applied"],
                }
                for i in snap_b_mid["model_incidents"]
            ],
            "recovery_requested_statuses": {"luna": req_luna["status"], "sol": req_sol["status"]},
            "recovery_verified": {"luna": ver_luna["verified"], "sol": ver_sol["verified"]},
            "final_status": recovered_run["final_step"]["status"],
            "final_task_statuses": {t["task_id"]: (t["status"], t["execution_count"]) for t in snap_b_final["tasks"]},
            "argon_dispatched": any(c["model_id"] == "gemini-4-argon" for c in transport_b.call_log),
            "unresolved_liabilities_preserved": len(
                [o for o in snap_b_final["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"]
            ),
            "live_api_dispatches": engine_b.live_api_dispatches,
        },
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Run the offline Deciplain workflow demonstration (simulated responses, no AI service).")
    ap.add_argument("--workspace", default="", help="Optional disposable workspace directory (default: temp dir).")
    ap.add_argument("--phase2b", action="store_true", help="Run Phase 2B global rejection and incident/recovery offline demos.")
    args = ap.parse_args()
    base = Path(args.workspace) if args.workspace else None
    result = run_phase2b_offline_demonstration(base_dir=base) if args.phase2b else run_complete_offline_demonstration(base_dir=base)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
