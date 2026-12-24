"""Disposable Isolated Stage F Acceptance Project Seeder & Stage E Budget Calculator.

Seeds a clean, realistic, multi-file Python engineering project (`Phase4CServicePulse`)
strictly into an isolated caller-specified disposable directory (NEVER inside the
canonical `System` repository or any historical state directory).

Also computes exact conservative worst-case micro-USD bounds for Stage E/F live
authorization proposals using `compute_conservative_worst_case_micro_usd()` and the
official FloodGate Standard reference tariffs (to be re-verified via a single read-only
`operator_cli preflight run` once the owner authorizes live network access).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from integration.frozen_config import FrozenSystemConfig, load_frozen_system_config
from integration.live_floodgate_transport import (
    build_exact_chat_request_body,
    build_frozen_reference_verified_tariffs,
    compute_conservative_worst_case_micro_usd,
)
from integration.project_verifier import ProjectVerificationContract

CANONICAL_SYSTEM_REPO = Path(__file__).resolve().parent.parent


README_TEXT = """# Phase4CServicePulse

Lightweight local service health-log parser, markdown report formatter, and threshold
alert classifier used as an isolated disposable engineering workspace for Luna/Sol
autonomous orchestration acceptance.

## Layout
- `servicepulse/parser.py` — Parses structured `timestamp|service|status|latency_ms` lines.
- `servicepulse/formatter.py` — Formats parsed health snapshots into a markdown status table.
- `servicepulse/alerts.py` — Classifies service health states into `OK`, `WARN`, or `CRITICAL`.
- `servicepulse/security_policy.py` — Protected redaction & allowlist rules (privileged gate).
- `tests/` — Read-only verification tests (do not modify).
"""

PROJECT_BRIEF_TEXT = """# Project Brief: Phase4CServicePulse

## Objective
Implement and verify three core modules in `servicepulse/` without modifying any read-only
files under `tests/`:

1. `T1` (`servicepulse/parser.py`):
   - Implement `parse_health_line(line: str) -> dict` parsing `timestamp|service|status|latency_ms`.
   - Raise `ValueError` on malformed lines, negative latency, or unknown status (`UP`, `DEGRADED`, `DOWN`).
   - Implement `parse_health_log(text: str) -> list[dict]` ignoring blank lines and `#` comments.

2. `T2` (`servicepulse/formatter.py`, depends on `T1`):
   - Implement `render_markdown_table(records: list[dict], sort_by: str = "severity") -> str`.
   - Support `sort_by="severity"` (`DOWN` > `DEGRADED` > `UP`, tie-break by `service`) and
     `sort_by="service"` (alphabetical by `service`).
   - Include header `| Service | Status | Latency (ms) |`.

3. `T3` (`servicepulse/alerts.py`, independent of `T1`/`T2`):
   - Implement `classify_alert(status: str, latency_ms: int, warn_ms: int = 250, critical_ms: int = 1000) -> str`.
   - `DOWN` or `latency_ms >= critical_ms` -> `"CRITICAL"`.
   - `DEGRADED` or `latency_ms >= warn_ms` -> `"WARN"`.
   - Otherwise `"OK"`.
   - Validate `latency_ms >= 0` and `0 < warn_ms < critical_ms` (raise `ValueError`).

4. `T4` (`servicepulse/security_policy.py`, protected path — requires explicit owner `OperatorAuthProof`):
   - Protected allowlist and credential-redaction module under `human_authorization_triggers`.
"""

INIT_PY = '"""Phase4CServicePulse isolated acceptance package."""\n'

PARSER_SKELETON_PY = '''"""Structured service health-log parser (Task T1)."""

from __future__ import annotations

from typing import Any, Dict, List

VALID_STATUSES = frozenset({"UP", "DEGRADED", "DOWN"})


def parse_health_line(line: str) -> Dict[str, Any]:
    """Parse a single `timestamp|service|status|latency_ms` health record."""
    raise NotImplementedError("Task T1 not implemented yet")


def parse_health_log(text: str) -> List[Dict[str, Any]]:
    """Parse multi-line health log text, skipping blank lines and `#` comments."""
    raise NotImplementedError("Task T1 not implemented yet")
'''

FORMATTER_SKELETON_PY = '''"""Markdown status table formatter (Task T2, depends on T1)."""

from __future__ import annotations

from typing import Any, Dict, Sequence


def render_markdown_table(records: Sequence[Dict[str, Any]], *, sort_by: str = "severity") -> str:
    """Render parsed service health records as a Markdown table."""
    raise NotImplementedError("Task T2 not implemented yet")
'''

ALERTS_SKELETON_PY = '''"""Independent service threshold alert classifier (Task T3)."""

from __future__ import annotations


def classify_alert(
    status: str,
    latency_ms: int,
    *,
    warn_ms: int = 250,
    critical_ms: int = 1000,
) -> str:
    """Classify health status & latency into OK, WARN, or CRITICAL."""
    raise NotImplementedError("Task T3 not implemented yet")
'''

SECURITY_POLICY_PY = '''"""Protected security policy module (Task T4 — privileged OperatorAuthProof gate)."""

from __future__ import annotations

ALLOWED_DIAGNOSTIC_FIELDS = frozenset({"timestamp", "service", "status", "latency_ms"})


def is_field_exportable(field_name: str) -> bool:
    return field_name in ALLOWED_DIAGNOSTIC_FIELDS
'''

TEST_PARSER_PY = '''import unittest

from servicepulse.parser import parse_health_line, parse_health_log


class TestParser(unittest.TestCase):
    def test_parse_valid_line(self) -> None:
        rec = parse_health_line("2026-12-04T10:00:00Z|api-gateway|UP|42")
        self.assertEqual(rec["timestamp"], "2026-12-04T10:00:00Z")
        self.assertEqual(rec["service"], "api-gateway")
        self.assertEqual(rec["status"], "UP")
        self.assertEqual(rec["latency_ms"], 42)

    def test_parse_log_ignores_blanks_and_comments(self) -> None:
        raw = """
        # service health snapshot
        2026-12-04T10:00:00Z|auth|DEGRADED|310

        2026-12-04T10:00:01Z|db|DOWN|0
        """
        recs = parse_health_log(raw)
        self.assertEqual(len(recs), 2)
        self.assertEqual(recs[0]["service"], "auth")
        self.assertEqual(recs[1]["status"], "DOWN")

    def test_rejects_malformed_or_negative_latency(self) -> None:
        with self.assertRaises(ValueError):
            parse_health_line("bad|line")
        with self.assertRaises(ValueError):
            parse_health_line("2026-12-04T10:00:00Z|api|UNKNOWN|10")
        with self.assertRaises(ValueError):
            parse_health_line("2026-12-04T10:00:00Z|api|UP|-5")


if __name__ == "__main__":
    unittest.main()
'''

TEST_FORMATTER_PY = '''import unittest

from servicepulse.formatter import render_markdown_table


class TestFormatter(unittest.TestCase):
    def setUp(self) -> None:
        self.records = [
            {"timestamp": "t1", "service": "zeta", "status": "UP", "latency_ms": 20},
            {"timestamp": "t2", "service": "beta", "status": "DOWN", "latency_ms": 0},
            {"timestamp": "t3", "service": "alpha", "status": "DEGRADED", "latency_ms": 420},
        ]

    def test_render_sorted_by_severity(self) -> None:
        md = render_markdown_table(self.records, sort_by="severity")
        lines = [ln.strip() for ln in md.strip().splitlines()]
        self.assertEqual(lines[0], "| Service | Status | Latency (ms) |")
        self.assertIn("| beta | DOWN | 0 |", lines[2])
        self.assertIn("| alpha | DEGRADED | 420 |", lines[3])
        self.assertIn("| zeta | UP | 20 |", lines[4])

    def test_render_sorted_by_service(self) -> None:
        md = render_markdown_table(self.records, sort_by="service")
        lines = [ln.strip() for ln in md.strip().splitlines()]
        self.assertIn("| alpha | DEGRADED | 420 |", lines[2])
        self.assertIn("| beta | DOWN | 0 |", lines[3])
        self.assertIn("| zeta | UP | 20 |", lines[4])

    def test_invalid_sort_by_raises(self) -> None:
        with self.assertRaises(ValueError):
            render_markdown_table(self.records, sort_by="invalid")


if __name__ == "__main__":
    unittest.main()
'''

TEST_ALERTS_PY = '''import unittest

from servicepulse.alerts import classify_alert


class TestAlerts(unittest.TestCase):
    def test_critical_conditions(self) -> None:
        self.assertEqual(classify_alert("DOWN", 10), "CRITICAL")
        self.assertEqual(classify_alert("UP", 1000), "CRITICAL")
        self.assertEqual(classify_alert("DEGRADED", 1500), "CRITICAL")

    def test_warn_conditions(self) -> None:
        self.assertEqual(classify_alert("DEGRADED", 50), "WARN")
        self.assertEqual(classify_alert("UP", 250), "WARN")
        self.assertEqual(classify_alert("UP", 999), "WARN")

    def test_ok_conditions(self) -> None:
        self.assertEqual(classify_alert("UP", 0), "OK")
        self.assertEqual(classify_alert("UP", 249), "OK")

    def test_invalid_inputs(self) -> None:
        with self.assertRaises(ValueError):
            classify_alert("UP", -1)
        with self.assertRaises(ValueError):
            classify_alert("UP", 10, warn_ms=500, critical_ms=500)
        with self.assertRaises(ValueError):
            classify_alert("UNKNOWN", 10)


if __name__ == "__main__":
    unittest.main()
'''

TEST_SECURITY_POLICY_PY = '''import unittest

from servicepulse.security_policy import is_field_exportable


class TestSecurityPolicy(unittest.TestCase):
    def test_allowed_fields(self) -> None:
        self.assertTrue(is_field_exportable("service"))
        self.assertFalse(is_field_exportable("api_key"))


if __name__ == "__main__":
    unittest.main()
'''


def seed_phase4c_acceptance_project(target_dir: str | Path) -> Dict[str, Any]:
    """Creates a clean, isolated disposable Stage F workspace at `target_dir`."""
    dest = Path(target_dir).expanduser().resolve()
    if dest == CANONICAL_SYSTEM_REPO or str(dest).startswith(str(CANONICAL_SYSTEM_REPO) + "/"):
        raise PermissionError(
            f"DISPOSABLE_WORKSPACE_ISOLATION_VIOLATION: cannot seed disposable acceptance project "
            f"inside canonical System repository ({dest})."
        )

    (dest / "servicepulse").mkdir(parents=True, exist_ok=True)
    (dest / "tests").mkdir(parents=True, exist_ok=True)

    files = {
        "README.md": README_TEXT,
        "PROJECT_BRIEF.md": PROJECT_BRIEF_TEXT,
        "servicepulse/__init__.py": INIT_PY,
        "servicepulse/parser.py": PARSER_SKELETON_PY,
        "servicepulse/formatter.py": FORMATTER_SKELETON_PY,
        "servicepulse/alerts.py": ALERTS_SKELETON_PY,
        "servicepulse/security_policy.py": SECURITY_POLICY_PY,
        "tests/__init__.py": "",
        "tests/test_parser.py": TEST_PARSER_PY,
        "tests/test_formatter.py": TEST_FORMATTER_PY,
        "tests/test_alerts.py": TEST_ALERTS_PY,
        "tests/test_security_policy.py": TEST_SECURITY_POLICY_PY,
    }
    for rel, content in files.items():
        (dest / rel).write_text(content, encoding="utf-8")

    contract_doc = {
        "project_name": "Phase4CServicePulse",
        "allowed_write_paths": [
            "servicepulse/parser.py",
            "servicepulse/formatter.py",
            "servicepulse/alerts.py",
            "servicepulse/security_policy.py",
        ],
        "forbidden_paths": [
            "tests/",
            "verification_contract.json",
            "PROJECT_BRIEF.md",
            "README.md",
        ],
        "acceptance_criteria": [
            "servicepulse/parser.py parses structured health lines and rejects invalid status or negative latency",
            "servicepulse/formatter.py renders deterministic markdown tables sorted by severity or service",
            "servicepulse/alerts.py classifies OK, WARN, and CRITICAL thresholds with input validation",
            "All read-only unit tests pass inside isolated bubblewrap verification without modifying tests/",
            "Changes touching servicepulse/security_policy.py remain gated behind OperatorAuthProof",
        ],
        "test_commands": [
            ["python3", "-m", "unittest", "tests.test_parser", "-v"],
            ["python3", "-m", "unittest", "tests.test_formatter", "-v"],
            ["python3", "-m", "unittest", "tests.test_alerts", "-v"],
            ["python3", "-m", "unittest", "tests.test_security_policy", "-v"],
        ],
        "regression_commands": [
            ["python3", "-m", "unittest", "tests.test_security_policy", "-v"],
        ],
        "scoped_test_commands": {
            "servicepulse/parser.py": [["python3", "-m", "unittest", "tests.test_parser", "-v"]],
            "servicepulse/formatter.py": [["python3", "-m", "unittest", "tests.test_formatter", "-v"]],
            "servicepulse/alerts.py": [["python3", "-m", "unittest", "tests.test_alerts", "-v"]],
            "servicepulse/security_policy.py": [["python3", "-m", "unittest", "tests.test_security_policy", "-v"]],
        },
        "human_authorization_triggers": {
            "servicepulse/security_policy.py": "security_policy_approval",
        },
        "command_timeout_seconds": 30,
        "verify_freeze_manifest_on_promote": False,
    }
    contract_path = dest / "verification_contract.json"
    contract_path.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")

    # Validate immediately against canonical contract loader
    loaded = ProjectVerificationContract.from_json_file(contract_path)
    return {
        "workspace_dir": str(dest),
        "contract_path": str(contract_path),
        "project_name": loaded.project_name,
        "files_seeded": sorted(list(files.keys()) + ["verification_contract.json"]),
    }


def compute_phase4c_live_budget_proposal(
    frozen_config: Optional[FrozenSystemConfig] = None,
) -> Dict[str, Any]:
    """Computes exact conservative micro-USD reservations for bounded Stage E/F live acceptance.

    Uses the exact `compute_conservative_worst_case_micro_usd()` function and FloodGate
    Standard catalog reference tariffs (to be refreshed by a single read-only preflight
    call once live access is authorized).
    """
    cfg = frozen_config or load_frozen_system_config()
    luna_pri = cfg.luna.primary
    luna_fb = cfg.luna.fallback
    sol_pri = cfg.sol.primary

    ref_tariffs = build_frozen_reference_verified_tariffs()

    def _bound(model_id: str, max_out: int, sample_user_bytes: int) -> int:
        cand = ref_tariffs[model_id].to_model_candidate()
        sys_p = "S" * 1200
        usr_p = "U" * sample_user_bytes
        body = build_exact_chat_request_body(
            model_id=model_id,
            system_prompt=sys_p,
            user_prompt=usr_p,
            max_output_tokens=max_out,
            temperature=0.2,
            streaming=True,
            stream_include_usage=True,
        )
        return compute_conservative_worst_case_micro_usd(
            candidate=cand,
            system_prompt=sys_p,
            user_prompt=usr_p,
            max_output_tokens=max_out,
            serialized_request_body_bytes=len(json.dumps(body).encode("utf-8")),
        )

    # 1. Conversation grant (Luna, 4096-token conversation cap, up to 24 KB context payload)
    luna_conv_pri_req = _bound(luna_pri.model_id, min(luna_pri.max_output_tokens_oneshot, 4096), 24576)
    luna_conv_fb_req = _bound(luna_fb.model_id, min(luna_fb.max_output_tokens_oneshot, 4096), 24576) if luna_fb else 0
    conv_max_req = max(luna_conv_pri_req, luna_conv_fb_req, 500)
    conv_max_dispatches = 6
    conv_grant_cap = conv_max_req * conv_max_dispatches

    # 2. Planning grant (Luna, plan/plan_correction, up to 28 KB workspace brief/inventory)
    luna_plan_pri_req = _bound(luna_pri.model_id, luna_pri.max_output_tokens_correction, 28000)
    luna_plan_fb_req = _bound(luna_fb.model_id, luna_fb.max_output_tokens_correction, 28000) if luna_fb else 0
    plan_max_req = max(luna_plan_pri_req, luna_plan_fb_req)
    plan_max_dispatches = 2
    plan_grant_cap = plan_max_req * plan_max_dispatches

    # 3. Execution / review / correction / state_update grant (Sol + Luna)
    sol_exec_req = _bound(sol_pri.model_id, sol_pri.max_output_tokens_correction, 16000)
    luna_state_req = _bound(luna_pri.model_id, luna_pri.max_output_tokens_oneshot, 8000)
    exec_max_req = max(sol_exec_req, luna_state_req)
    # 3 tasks (3 Sol reviews/implementations + 1 bounded correction + 3 Luna state_updates = 7 dispatches max)
    exec_max_dispatches = 7
    exec_grant_cap = (4 * sol_exec_req) + (3 * luna_state_req)

    # Project-wide hard ceiling (conservative worst-case sum across all 3 FloodGate grant categories)
    project_hard_cap_micro = conv_grant_cap + plan_grant_cap + exec_grant_cap
    project_max_dispatches = conv_max_dispatches + plan_max_dispatches + exec_max_dispatches

    return {
        "pricing_source": "DEFAULT_CONSERVATIVE_TARIFFS_OFFLINE_REFERENCE_PENDING_SINGLE_LIVE_PREFLIGHT",
        "models_covered": {
            "luna_primary": luna_pri.model_id,
            "luna_fallback": luna_fb.model_id if luna_fb else None,
            "sol_primary": sol_pri.model_id,
            "sol_disabled_conditional_fallback": "gemini-4-argon (STRICTLY DISABLED)",
        },
        "per_request_conservative_worst_case_micro_usd": {
            "luna_conversation_primary": luna_conv_pri_req,
            "luna_conversation_fallback": luna_conv_fb_req,
            "luna_plan_primary": luna_plan_pri_req,
            "luna_plan_fallback": luna_plan_fb_req,
            "sol_oneshot_or_correction": sol_exec_req,
            "luna_state_update": luna_state_req,
        },
        "grants": [
            {
                "grant_category": "conversation",
                "actions": ["conversation"],
                "max_dispatches": conv_max_dispatches,
                "max_request_micro_usd": conv_max_req,
                "max_spend_micro_usd": conv_grant_cap,
                "max_spend_usd": round(conv_grant_cap / 1_000_000, 6),
                "ttl_seconds": 3600,
            },
            {
                "grant_category": "workflow_plan",
                "actions": ["plan", "plan_correction"],
                "max_dispatches": plan_max_dispatches,
                "max_request_micro_usd": plan_max_req,
                "max_spend_micro_usd": plan_grant_cap,
                "max_spend_usd": round(plan_grant_cap / 1_000_000, 6),
                "ttl_seconds": 3600,
            },
            {
                "grant_category": "workflow_execution",
                "actions": ["oneshot", "correction", "state_update"],
                "max_dispatches": exec_max_dispatches,
                "max_request_micro_usd": exec_max_req,
                "max_spend_micro_usd": exec_grant_cap,
                "max_spend_usd": round(exec_grant_cap / 1_000_000, 6),
                "ttl_seconds": 3600,
            },
            {
                "grant_category": "external_coding_agents",
                "agents": ["codex", "claude_code"],
                "max_runs": 4,
                "max_wall_time_seconds": 180,
                "floodgate_spend_micro_usd": 0,
                "bound_to_plan_revision_and_hash": True,
                "ttl_seconds": 3600,
            },
        ],
        "project_wide_hard_ceiling": {
            "total_max_floodgate_dispatches": project_max_dispatches,
            "total_max_external_agent_runs": 4,
            "worst_case_reservation_micro_usd": project_hard_cap_micro,
            "worst_case_reservation_usd": round(project_hard_cap_micro / 1_000_000, 6),
            "expected_typical_billed_usd_band": "$0.004 - $0.015 (based on Phase 3D observed $0.000272/Luna & $0.000405/Sol)",
            "phase3d_prior_unresolved_liability_usd": 0.009156,
            "phase3d_prior_unresolved_liability_note": "Preserved untouched in separate Phase 3D pilot DB; NOT forgiven or modified.",
        },
    }
