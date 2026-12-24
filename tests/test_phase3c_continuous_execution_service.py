"""Phase 3C — Continuous Local Execution Service & Targeted Phase 3B Fix Tests.

Strictly OFFLINE using controlled executable mock subprocesses inside real Linux
bubblewrap isolation (ZERO real Codex or Claude Code inference, ZERO paid FloodGate
API calls, ZERO subscription-quota exhaustion, ZERO modifications to frozen artifacts).

Verifies:
  1. Trusted public interface, output schema, acceptance-criteria, and read-only
     test contract extraction into governed external-agent prompts, PLUS fail-closed
     escalation (`TASK_SPECIFICATION_ESCALATED`, 0 agent runs) when required output
     schemas are genuinely missing or requirements are contradictory.
  2. Fix for `LiveAuthorizationError` exception shadowing in `workflow_engine.py`,
     pre-correction remaining per-grant & cumulative execution limit enforcement
     in both auto-handoff and single-agent modes, distinction between
     `scheduled_correction_count` and dispatched `correction_count`, and structured
     pause/escalation responses instead of raw authorization exceptions.
  3. Continuous Local Execution Service (`LocalExecutionService`):
     - Mandatory idle state (`IDLE_NO_AUTHORIZATION`) with zero inference and zero
       automatic grant renewal whenever no valid authorization exists.
     - Event-driven waiting via kernel `select.select` + private `0600` AF_UNIX
       wakeup socket without busy polling; immediate wakeup on owner grant issuance.
     - Single-instance kernel `fcntl.flock` lock rejecting duplicate workers
       (`ServiceLockError`), plus crash/restart recovery marking stale workers
       `CRASHED`, salvaging valid partial edits, and never duplicating `COMPLETED` tasks.
     - Explicit pause, resume, stop controls, durable global human rejection holds,
       automatic independent-task continuation, and 5-minute unanswered human decision
       alerts (never auto-approving).
     - Automatic Codex -> Claude Code usage-limit handoff inside the service,
       credential-redacted `0600` `service.log` & `service_events`, operator CLI
       `service` subcommands (`run`, `status`, `logs`, `pause`, `resume`, `stop`,
       `wakeup`, `render-systemd`), and frozen-selection preservation.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import unittest
from tests._coding_agents import runs_coding_agents
from tests._private_files import assert_private
from typing import Any, Dict, List, Optional

from integration.claude_code_adapter import ClaudeCodeAgentAdapter
from integration.codex_adapter import CodexAgentAdapter
from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentTaskSpec,
    extract_trusted_task_specifications,
    format_governed_agent_prompt,
    validate_task_specification_completeness,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import benchmark_archive_integrity, synthetic_system_config
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
)
from integration.local_execution_service import (
    LocalExecutionService,
    ServiceConfig,
    ServiceLockError,
    inspect_local_service_status,
    inspect_service_lock,
    notify_local_service_wakeup,
    read_redacted_service_log_tail,
)
from integration.operator_cli import dispatch_cli_command
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse


def _write_executable(path: Path, body: str) -> Path:
    path.write_text(body, encoding="utf-8")
    os.chmod(str(path), 0o700)
    return path


def _git_init_and_commit(ws: Path) -> None:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "Phase3C Test Owner",
        "GIT_AUTHOR_EMAIL": "owner@example.test",
        "GIT_COMMITTER_NAME": "Phase3C Test Owner",
        "GIT_COMMITTER_EMAIL": "owner@example.test",
    }
    subprocess.run(["git", "-C", str(ws), "init", "-q"], check=True, env=env)
    subprocess.run(["git", "-C", str(ws), "add", "-A"], check=True, env=env)
    subprocess.run(["git", "-C", str(ws), "commit", "-q", "-m", "initial commit"], check=True, env=env)


def _seed_three_module_git_project(ws: Path, *, require_gate_on_t2: bool = False) -> ProjectVerificationContract:
    """Seeds a clean git-tracked 3-module workspace (T1=mod_a, T2=mod_b, T3=mod_c independent of T2)."""
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "app").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "PROJECT_BRIEF.md").write_text(
        "# ServiceAppPhase3C\nFix add_positive (mod_a), greet (mod_b), and format_summary (mod_c).\n",
        encoding="utf-8",
    )
    (ws / "app" / "__init__.py").write_text("__version__ = '0.3.0'\n", encoding="utf-8")
    (ws / "app" / "mod_a.py").write_text(
        "def add_positive(a: int, b: int) -> int:\n"
        '    """Return a + b for positive ints; raise ValueError otherwise."""\n'
        "    return 0  # BUG\n",
        encoding="utf-8",
    )
    (ws / "app" / "mod_b.py").write_text(
        "def greet(name: str) -> str:\n"
        '    """Return greeting string."""\n'
        "    return ''  # BUG\n",
        encoding="utf-8",
    )
    (ws / "app" / "mod_c.py").write_text(
        "def format_summary(name: str, total: int) -> str:\n"
        '    """Return formatted summary line."""\n'
        "    return ''  # BUG\n",
        encoding="utf-8",
    )
    (ws / "tests" / "test_app.py").write_text(
        "import unittest\n"
        "from app import __version__\n"
        "from app.mod_a import add_positive\n"
        "from app.mod_b import greet\n"
        "from app.mod_c import format_summary\n\n"
        "class BaselineTests(unittest.TestCase):\n"
        "    def test_version(self):\n"
        "        self.assertEqual(__version__, '0.3.0')\n\n"
        "class ModATests(unittest.TestCase):\n"
        "    def test_add_positive(self):\n"
        "        self.assertEqual(add_positive(2, 3), 5)\n"
        "        with self.assertRaises(ValueError):\n"
        "            add_positive(-1, 2)\n\n"
        "class ModBTests(unittest.TestCase):\n"
        "    def test_greet(self):\n"
        "        self.assertEqual(greet('World'), 'Hello, World!')\n\n"
        "class ModCTests(unittest.TestCase):\n"
        "    def test_summary(self):\n"
        "        self.assertEqual(format_summary('Ada', 7), 'Hello, Ada! Total=7')\n",
        encoding="utf-8",
    )
    triggers = {"app/mod_b.py": "security_review_gate"} if require_gate_on_t2 else {}
    contract_doc = {
        "project_name": "ServiceAppPhase3C",
        "allowed_write_paths": ["app/"],
        "forbidden_paths": ["tests/", "verification_contract.json", "PROJECT_BRIEF.md"],
        "acceptance_criteria": [
            "app/mod_a.py add_positive sums positive ints and rejects <=0 with ValueError",
            "app/mod_b.py greet returns 'Hello, <name>!'",
            "app/mod_c.py format_summary returns 'Hello, <name>! Total=<total>'",
        ],
        "test_commands": [["python3", "-B", "-m", "unittest", "discover", "-s", "tests"]],
        "scoped_test_commands": {
            "app/mod_a.py": [["python3", "-B", "-m", "unittest", "tests.test_app.ModATests"]],
            "app/mod_b.py": [["python3", "-B", "-m", "unittest", "tests.test_app.ModBTests"]],
            "app/mod_c.py": [["python3", "-B", "-m", "unittest", "tests.test_app.ModCTests"]],
        },
        "regression_commands": [["python3", "-B", "-m", "unittest", "tests.test_app.BaselineTests"]],
        "human_authorization_triggers": triggers,
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")
    _git_init_and_commit(ws)
    return ProjectVerificationContract.from_json_file(cpath)


def _seed_csv_reporting_git_project(ws: Path, *, include_schema_in_tests: bool) -> ProjectVerificationContract:
    """Seeds a LedgerLite-style reporting workspace to test trusted schema extraction vs missing-spec escalation."""
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "ledger").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "PROJECT_BRIEF.md").write_text(
        "# ReportingApp\nImplement deterministic CSV billing summaries in ledger/reporting.py.\n",
        encoding="utf-8",
    )
    (ws / "ledger" / "__init__.py").write_text("__version__ = '0.1.0'\n", encoding="utf-8")
    (ws / "ledger" / "reporting.py").write_text(
        "from typing import Dict, Iterable\n\n"
        "def format_summary_csv(rows: Iterable[Dict[str, object]]) -> str:\n"
        '    """Render deterministic CSV summary sorted by tenant."""\n'
        "    # BUG: stubbed\n"
        "    return ''\n",
        encoding="utf-8",
    )
    if include_schema_in_tests:
        (ws / "tests" / "test_reporting.py").write_text(
            "import unittest\n"
            "from ledger.reporting import format_summary_csv\n\n"
            "class ReportingTests(unittest.TestCase):\n"
            "    def test_csv_header_and_sorting(self):\n"
            "        out = format_summary_csv([\n"
            "            {'tenant': 'beta', 'micro_usd': 250},\n"
            "            {'tenant': 'alpha', 'micro_usd': 100},\n"
            "            {'tenant': 'alpha', 'micro_usd': 50},\n"
            "        ])\n"
            "        self.assertEqual(out, 'tenant,total_micro_usd\\nalpha,150\\nbeta,250\\n')\n",
            encoding="utf-8",
        )
    else:
        # No schema anywhere in tests or brief -> must fail-closed as TASK_SPECIFICATION_ESCALATED
        (ws / "tests" / "test_baseline.py").write_text(
            "import unittest\n"
            "from ledger import __version__\n"
            "class BaselineTests(unittest.TestCase):\n"
            "    def test_ver(self):\n"
            "        self.assertEqual(__version__, '0.1.0')\n",
            encoding="utf-8",
        )

    contract_doc = {
        "project_name": "ReportingApp",
        "allowed_write_paths": ["ledger/"],
        "forbidden_paths": ["tests/", "verification_contract.json", "PROJECT_BRIEF.md"],
        "acceptance_criteria": ["Implement deterministic CSV billing summary formatter."],
        "test_commands": [["python3", "-B", "-m", "unittest", "discover", "-s", "tests"]],
        "scoped_test_commands": (
            {"ledger/reporting.py": [["python3", "-B", "-m", "unittest", "tests.test_reporting.ReportingTests"]]}
            if include_schema_in_tests
            else {"ledger/reporting.py": [["python3", "-B", "-m", "unittest", "tests.test_baseline.BaselineTests"]]}
        ),
        "regression_commands": [["python3", "-B", "-m", "unittest", "discover", "-s", "tests"]],
        "human_authorization_triggers": {},
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")
    _git_init_and_commit(ws)
    return ProjectVerificationContract.from_json_file(cpath)


MOCK_CODEX_P3C = r"""#!/usr/bin/env python3
import json, os, pathlib, sys

args = sys.argv[1:]
if args == ["--version"]:
    print("codex-cli 0.166.0-mock-p3c")
    sys.exit(0)
if args[:2] == ["login", "status"]:
    print("Logged in using ChatGPT (mock)", file=sys.stderr)
    sys.exit(0)

prompt = sys.stdin.read()
last_msg_path = pathlib.Path(args[args.index("-o") + 1]) if "-o" in args else None
cwd = pathlib.Path.cwd()
mode = os.environ.get("MOCK_CODEX_MODE", "solve_auto")

print(json.dumps({
    "type": "thread.started",
    "thread_id": "codex-thread-p3c-001",
    "secret_leak_test": "api_key=sk-codex-should-redact-99999",
}), flush=True)

if mode == "fail_verification_mod_a":
    (cwd / "app" / "mod_a.py").write_text(
        "# INTENTIONAL_BUG_FROM_CODEX\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    return a + b  # Missing ValueError check\n",
        encoding="utf-8",
    )
    msg = "Wrote buggy mod_a to trigger verification failure."
    if last_msg_path:
        last_msg_path.write_text(msg, encoding="utf-8")
    print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
    print(json.dumps({"type": "turn.completed"}), flush=True)
    sys.exit(0)

if mode == "usage_limit_mod_a":
    (cwd / "app" / "mod_a.py").write_text(
        "# PARTIAL_FROM_CODEX_P3C\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "type": "item.completed",
        "item": {"type": "agent_message", "text": "Drafted sum (secret=sk-codex-should-redact-99999)"},
    }), flush=True)
    print(json.dumps({
        "type": "turn.failed",
        "error": {
            "code": "usage_limit_reached",
            "message": "5-hour usage limit reached; try again later (token=sk-codex-should-redact-99999).",
            "resets_at": int(os.environ.get("MOCK_RESET_EPOCH", "1899999999")),
        },
    }), flush=True)
    sys.exit(1)

if mode == "solve_csv_asserting_schema":
    assert "tenant,total_micro_usd" in prompt, f"Expected extracted CSV schema in prompt!\n{prompt}"
    assert "def format_summary_csv(" in prompt, f"Expected extracted interface signature in prompt!\n{prompt}"
    (cwd / "ledger" / "reporting.py").write_text(
        "from typing import Dict, Iterable\n\n"
        "def format_summary_csv(rows: Iterable[Dict[str, object]]) -> str:\n"
        "    totals: Dict[str, int] = {}\n"
        "    for r in rows:\n"
        "        t = str(r['tenant'])\n"
        "        totals[t] = totals.get(t, 0) + int(r['micro_usd'])\n"
        "    lines = ['tenant,total_micro_usd']\n"
        "    for t in sorted(totals):\n"
        "        lines.append(f'{t},{totals[t]}')\n"
        "    return '\\n'.join(lines) + '\\n'\n",
        encoding="utf-8",
    )
    msg = "Implemented format_summary_csv matching trusted schema."
    if last_msg_path:
        last_msg_path.write_text(msg, encoding="utf-8")
    print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
    print(json.dumps({"type": "turn.completed"}), flush=True)
    sys.exit(0)

# Default solve_auto
if "Allowed writable paths ONLY: ['app/mod_c.py']" in prompt:
    (cwd / "app" / "mod_c.py").write_text(
        "# SOLVED_BY_CODEX\n"
        "def format_summary(name: str, total: int) -> str:\n"
        "    return f'Hello, {name}! Total={total}'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_c via Codex"
elif "Allowed writable paths ONLY: ['app/mod_b.py']" in prompt:
    (cwd / "app" / "mod_b.py").write_text(
        "# SOLVED_BY_CODEX\n"
        "def greet(name: str) -> str:\n"
        "    return f'Hello, {name}!'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_b via Codex"
else:
    (cwd / "app" / "mod_a.py").write_text(
        "# SOLVED_BY_CODEX\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    if a <= 0 or b <= 0:\n"
        "        raise ValueError('must be positive')\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    msg = "Solved mod_a via Codex"

if last_msg_path:
    last_msg_path.write_text(msg, encoding="utf-8")
print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
print(json.dumps({"type": "turn.completed"}), flush=True)
sys.exit(0)
"""


MOCK_CLAUDE_P3C = r"""#!/usr/bin/env python3
import json, os, pathlib, sys

args = sys.argv[1:]
if args == ["--version"]:
    print("2.2.0-mock-p3c (Claude Code)")
    sys.exit(0)
if args[:2] == ["auth", "status"]:
    print(json.dumps({"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "firstParty"}))
    sys.exit(0)

prompt = sys.stdin.read()
cwd = pathlib.Path.cwd()
sid = "claude-sess-p3c-001"
print(json.dumps({"type": "system", "subtype": "init", "session_id": sid}), flush=True)

if "Allowed writable paths ONLY: ['app/mod_c.py']" in prompt:
    (cwd / "app" / "mod_c.py").write_text(
        "# SOLVED_BY_CLAUDE\n"
        "def format_summary(name: str, total: int) -> str:\n"
        "    return f'Hello, {name}! Total={total}'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_c via Claude Code"
elif "Allowed writable paths ONLY: ['app/mod_b.py']" in prompt:
    (cwd / "app" / "mod_b.py").write_text(
        "# SOLVED_BY_CLAUDE\n"
        "def greet(name: str) -> str:\n"
        "    return f'Hello, {name}!'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_b via Claude Code"
else:
    if "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt:
        assert "sk-codex-should-redact-99999" not in prompt, "Secret leaked into handoff prompt!"
    (cwd / "app" / "mod_a.py").write_text(
        "# SOLVED_BY_CLAUDE_HANDOFF\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    if a <= 0 or b <= 0:\n"
        "        raise ValueError('must be positive')\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    msg = "Solved mod_a via Claude Code"

print(json.dumps({
    "type": "result",
    "subtype": "success",
    "is_error": False,
    "session_id": sid,
    "result": msg,
}), flush=True)
sys.exit(0)
"""


class _ThreeModuleMockTransport:
    """Offline Luna/Sol transport for 3-task DAG (T1->T2, T3 independent) and single-task CSV reporting."""

    def __init__(
        self,
        *,
        mode: str = "three_module",
        contradictory: bool = False,
        require_gate_on_t2: bool = False,
    ) -> None:
        self.mode = mode
        self.contradictory = contradictory
        self.require_gate_on_t2 = require_gate_on_t2
        self.calls: List[Dict[str, Any]] = []

    def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
        self.calls.append({"role": role, "model": model.model_id, "turn_type": turn_type, "task_id": task_id})
        if role in ("luna", "sol") and turn_type in ("plan", "plan_correction", "replan_after_global_rejection"):
            if self.mode == "csv_reporting":
                desc = "Implement format_summary_csv in ledger/reporting.py."
                if self.contradictory:
                    desc = (
                        "format_summary_csv must output JSON only versus must output CSV only "
                        "(contradictory requirements; TBD: exact column schema unspecified)."
                    )
                tasks = [
                    {
                        "task_id": "T1",
                        "title": "Implement CSV reporter",
                        "description": desc,
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["ledger/reporting.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    }
                ]
            else:
                tasks = [
                    {
                        "task_id": "T1",
                        "title": "Fix mod_a",
                        "description": "Implement positive-only add_positive in app/mod_a.py.",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["app/mod_a.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                    {
                        "task_id": "T2",
                        "title": "Fix mod_b" + (" (revised)" if turn_type == "replan_after_global_rejection" else ""),
                        "description": "Implement greet in app/mod_b.py.",
                        "assigned_role": "sol",
                        "dependencies": ["T1"],
                        "scope_paths": ["app/mod_b.py"],
                        "prerequisites": [],
                        "requires_human_approval": self.require_gate_on_t2,
                        "approval_gate_type": "security_review_gate" if self.require_gate_on_t2 else None,
                    },
                    {
                        "task_id": "T3",
                        "title": "Fix mod_c (independent)",
                        "description": "Implement format_summary in app/mod_c.py.",
                        "assigned_role": "sol",
                        "dependencies": [],
                        "scope_paths": ["app/mod_c.py"],
                        "prerequisites": [],
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                ]
            body = (
                {"updated_understanding": {"summary": "Revised per owner clarification"}, "tasks": tasks}
                if turn_type == "replan_after_global_rejection"
                else {"tasks": tasks}
            )
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=f"mock_luna_{turn_type}_{attempt_index}",
                http_status=200,
                completed=True,
                response_text=json.dumps(body),
                response_origin="SIMULATED_OFFLINE_FIXTURE",
            )

        if role == "sol" and prompt_payload.get("review_mode"):
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=f"mock_sol_review_{attempt_index}",
                http_status=200,
                completed=True,
                response_text=json.dumps(
                    {
                        "approved": True,
                        "reviewed_agent_kind": prompt_payload.get("external_agent_kind"),
                        "summary": f"Reviewed external proposal for {task_id}.",
                        "blockers": [],
                    }
                ),
                response_origin="SIMULATED_OFFLINE_FIXTURE",
            )

        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"mock_state_{turn_type}_{attempt_index}",
            http_status=200,
            completed=True,
            response_text=json.dumps({"summary": f"Recorded completion of {task_id}."}),
            response_origin="SIMULATED_OFFLINE_FIXTURE",
        )


@runs_coding_agents
class Phase3CContinuousExecutionServiceTests(unittest.TestCase):
    """Comprehensive offline verification for Phase 3C fixes and continuous local execution service."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="phase3c_test_")
        self.root = Path(self._tmp.name)
        self.state_dir = self.root / "state"
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.ws = self.root / "workspace"
        self.bin_dir = self.root / "bin"
        self.bin_dir.mkdir(parents=True, exist_ok=True)
        self.mock_codex = _write_executable(self.bin_dir / "mock_codex", MOCK_CODEX_P3C)
        self.mock_claude = _write_executable(self.bin_dir / "mock_claude", MOCK_CLAUDE_P3C)
        self.key_path = self.root / "operator.key"
        self.boundary = TrustedLocalOperatorBoundary(self.key_path)
        self.boundary.ensure_key_initialized()
        self.secret = self.key_path.read_text(encoding="utf-8").strip()
        self.cfg = synthetic_system_config()
        self._saved_env: Dict[str, Optional[str]] = {}
        for k in ("MOCK_CODEX_MODE", "MOCK_RESET_EPOCH", "LUNA_SOL_OPERATOR_SECRET"):
            self._saved_env[k] = os.environ.get(k)

    def tearDown(self) -> None:
        for k, v in self._saved_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        self._tmp.cleanup()

    def _issue_ext_grant(
        self,
        store: ProjectStateStore,
        project_id: str,
        workspace_dir: Path,
        *,
        agents: List[str],
        max_runs: int,
        cumulative_max_runs: int,
        ttl_seconds: float = 1800.0,
    ) -> Dict[str, Any]:
        proj = store.get_project(project_id)
        assert proj is not None
        proof = self.boundary.issue_proof(
            actor_id="owner_p3c",
            action="grant_external_agent_authorization",
            target_id=project_id,
            supplied_secret=self.secret,
        )
        grant = create_signed_external_agent_grant(
            boundary=self.boundary,
            project_id=project_id,
            workspace_dir=workspace_dir,
            approved_agent_kinds=agents,
            plan_revision=int(proj["plan_revision"]),
            plan_hash=str(proj["plan_hash"]),
            max_runs=max_runs,
            cumulative_max_runs=cumulative_max_runs,
            prior_cumulative_runs=store.get_project_cumulative_external_runs(project_id),
            ttl_seconds=ttl_seconds,
            owner_proof=proof,
            approval_note="phase3c offline test grant",
        )
        return store.save_external_agent_authorization(grant)

    def _make_engine(
        self,
        store: ProjectStateStore,
        *,
        transport: Optional[_ThreeModuleMockTransport] = None,
        enable_handoff: bool = True,
        default_agent: str = "codex",
        fallback_order: tuple = ("codex", "claude_code"),
        clock_fn=None,
    ) -> LunaSolWorkflowEngine:
        effective_clock = clock_fn or time.time
        ctl = ExternalAgentController(
            store=store,
            adapters={
                "codex": CodexAgentAdapter(executable=str(self.mock_codex)),
                "claude_code": ClaudeCodeAgentAdapter(executable=str(self.mock_claude)),
            },
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            clock_fn=effective_clock,
        )
        return LunaSolWorkflowEngine(
            config=self.cfg,
            store=store,
            transport=transport or _ThreeModuleMockTransport(),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            require_trusted_operator_proof=True,
            external_agent_controller=ctl,
            default_external_agent_kind=default_agent,
            external_agent_fallback_order=fallback_order if enable_handoff else (),
            enable_automatic_agent_handoff=enable_handoff,
            clock_fn=effective_clock,
        )

    # ------------------------------------------------------------------
    # Test 1: Trusted Interface/Schema Extraction & Missing/Contradictory Escalation
    # ------------------------------------------------------------------
    def test_01_trusted_interface_and_schema_extraction_plus_missing_and_contradictory_spec_escalation(self) -> None:
        # Part A: Workspace WITH trusted test contract asserting CSV header `tenant,total_micro_usd`
        ws_ok = self.root / "ws_csv_ok"
        contract_ok = _seed_csv_reporting_git_project(ws_ok, include_schema_in_tests=True)
        store_ok = ProjectStateStore(self.root / "csv_ok.db")
        store_ok.create_or_load_project(
            project_id="csv_ok_v1",
            objective="Implement CSV reporting summary",
            constraints=["Do not edit tests/."],
            workspace_path=str(ws_ok),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine_ok = self._make_engine(
            store_ok, transport=_ThreeModuleMockTransport(mode="csv_reporting"), enable_handoff=False
        )
        ok_plan, _tasks, _ = engine_ok.ensure_validated_plan(project_id="csv_ok_v1", contract=contract_ok)
        self.assertTrue(ok_plan)
        self._issue_ext_grant(store_ok, "csv_ok_v1", ws_ok, agents=["codex"], max_runs=2, cumulative_max_runs=2)

        # Verify extractor finds both public interface and exact schema from read-only tests
        t1_ok = store_ok.get_task("csv_ok_v1", "T1")
        assert t1_ok is not None
        sol_ctx_ok = engine_ok._collect_sol_task_context(
            project_id="csv_ok_v1",
            workspace_dir=ws_ok,
            contract=contract_ok,
            claimed_task=t1_ok,
            human_decision=None,
        )
        extracted = extract_trusted_task_specifications(
            workspace_dir=ws_ok,
            scope_paths=["ledger/reporting.py"],
            contract=contract_ok,
            sol_task_ctx=sol_ctx_ok,
            task=t1_ok,
        )
        self.assertTrue(any("format_summary_csv" in s for s in extracted["interface_specifications"]))
        self.assertTrue(any("tenant,total_micro_usd" in s for s in extracted["output_schemas"]))
        self.assertIn("tests/test_reporting.py", extracted["read_only_contract_excerpts"])

        # Execute with mock Codex asserting both interface and exact CSV schema are present in prompt
        os.environ["MOCK_CODEX_MODE"] = "solve_csv_asserting_schema"
        step_ok = engine_ok.execute_single_step(project_id="csv_ok_v1", workspace_dir=ws_ok, contract=contract_ok)
        self.assertEqual(step_ok["action"], "TASK_COMPLETED")
        self.assertEqual(step_ok["promoted_files"], ["ledger/reporting.py"])
        self.assertEqual(step_ok["tests"], "2/2")
        # Read-only test file untouched
        self.assertIn("tenant,total_micro_usd", (ws_ok / "tests" / "test_reporting.py").read_text())

        # Part B: Workspace MISSING any output schema evidence (stubbed CSV formatter + no schema in tests/brief)
        ws_missing = self.root / "ws_csv_missing"
        contract_missing = _seed_csv_reporting_git_project(ws_missing, include_schema_in_tests=False)
        store_missing = ProjectStateStore(self.root / "csv_missing.db")
        store_missing.create_or_load_project(
            project_id="csv_missing_v1",
            objective="Implement CSV reporting summary",
            constraints=["Do not edit tests/."],
            workspace_path=str(ws_missing),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine_missing = self._make_engine(
            store_missing, transport=_ThreeModuleMockTransport(mode="csv_reporting"), enable_handoff=False
        )
        engine_missing.ensure_validated_plan(project_id="csv_missing_v1", contract=contract_missing)
        self._issue_ext_grant(
            store_missing, "csv_missing_v1", ws_missing, agents=["codex"], max_runs=2, cumulative_max_runs=2
        )
        step_missing = engine_missing.execute_single_step(
            project_id="csv_missing_v1", workspace_dir=ws_missing, contract=contract_missing
        )
        self.assertEqual(step_missing["action"], "TASK_SPECIFICATION_ESCALATED")
        self.assertEqual(step_missing["status"], "FAILED_ESCALATED")
        self.assertGreaterEqual(len(step_missing["missing_specifications"]), 1)
        # ZERO agent runs consumed when spec is missing!
        self.assertEqual(store_missing.get_project_cumulative_external_runs("csv_missing_v1"), 0)

        # Part C: Contradictory requirements -> fail-closed escalation with 0 agent runs
        ws_contra = self.root / "ws_csv_contra"
        contract_contra = _seed_csv_reporting_git_project(ws_contra, include_schema_in_tests=True)
        store_contra = ProjectStateStore(self.root / "csv_contra.db")
        store_contra.create_or_load_project(
            project_id="csv_contra_v1",
            objective="Implement CSV reporting summary",
            constraints=[],
            workspace_path=str(ws_contra),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine_contra = self._make_engine(
            store_contra,
            transport=_ThreeModuleMockTransport(mode="csv_reporting", contradictory=True),
            enable_handoff=False,
        )
        engine_contra.ensure_validated_plan(project_id="csv_contra_v1", contract=contract_contra)
        self._issue_ext_grant(
            store_contra, "csv_contra_v1", ws_contra, agents=["codex"], max_runs=2, cumulative_max_runs=2
        )
        step_contra = engine_contra.execute_single_step(
            project_id="csv_contra_v1", workspace_dir=ws_contra, contract=contract_contra
        )
        self.assertEqual(step_contra["action"], "TASK_SPECIFICATION_ESCALATED")
        self.assertGreaterEqual(len(step_contra["contradictions"]), 1)
        self.assertEqual(store_contra.get_project_cumulative_external_runs("csv_contra_v1"), 0)

    # ------------------------------------------------------------------
    # Test 2: LiveAuthorizationError Shadowing Fix & Pre-Correction Grant Cap
    # ------------------------------------------------------------------
    def test_02_live_auth_error_shadowing_fix_and_pre_correction_grant_cap_distinguishes_scheduled_vs_dispatched(self) -> None:
        os.environ["MOCK_CODEX_MODE"] = "fail_verification_mod_a"

        # Part A: Auto-handoff mode with 1-run grant -> verification fails -> structured pause (NOT raw LiveAuthorizationError)
        ws_auto = self.root / "ws_cap_auto"
        contract_auto = _seed_three_module_git_project(ws_auto)
        store_auto = ProjectStateStore(self.root / "cap_auto.db")
        store_auto.create_or_load_project(
            project_id="cap_auto_v1",
            objective="Fix modules",
            constraints=[],
            workspace_path=str(ws_auto),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine_auto = self._make_engine(store_auto, enable_handoff=True)
        engine_auto.ensure_validated_plan(project_id="cap_auto_v1", contract=contract_auto)
        self._issue_ext_grant(
            store_auto,
            "cap_auto_v1",
            ws_auto,
            agents=["codex", "claude_code"],
            max_runs=1,
            cumulative_max_runs=1,
        )

        res_auto = engine_auto.execute_single_step(
            project_id="cap_auto_v1", workspace_dir=ws_auto, contract=contract_auto
        )
        self.assertEqual(res_auto["action"], "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
        self.assertEqual(res_auto["status"], "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
        self.assertIn("EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED", str(res_auto["reason"]))
        self.assertTrue(res_auto["correction_scheduled"])
        self.assertFalse(res_auto["correction_dispatched"])
        self.assertEqual(res_auto["scheduled_correction_count"], 1)
        self.assertEqual(res_auto["dispatched_correction_count"], 0)
        self.assertIsNotNone(res_auto.get("handoff_id"))
        self.assertEqual(store_auto.get_project_cumulative_external_runs("cap_auto_v1"), 1)
        t1_auto = store_auto.get_task("cap_auto_v1", "T1")
        assert t1_auto is not None
        self.assertEqual(t1_auto["scheduled_correction_count"], 1)
        self.assertEqual(t1_auto["correction_count"], 0)  # Dispatched count MUST be 0!

        # Part B: Single-agent mode with 1-run grant -> verification fails -> structured TASK_ESCALATED
        ws_single = self.root / "ws_cap_single"
        contract_single = _seed_three_module_git_project(ws_single)
        store_single = ProjectStateStore(self.root / "cap_single.db")
        store_single.create_or_load_project(
            project_id="cap_single_v1",
            objective="Fix modules",
            constraints=[],
            workspace_path=str(ws_single),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine_single = self._make_engine(store_single, enable_handoff=False)
        engine_single.ensure_validated_plan(project_id="cap_single_v1", contract=contract_single)
        self._issue_ext_grant(
            store_single, "cap_single_v1", ws_single, agents=["codex"], max_runs=1, cumulative_max_runs=1
        )

        res_single = engine_single.execute_single_step(
            project_id="cap_single_v1", workspace_dir=ws_single, contract=contract_single
        )
        self.assertEqual(res_single["action"], "TASK_ESCALATED")
        self.assertIn("EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED", str(res_single["reason"]))
        self.assertTrue(res_single["correction_scheduled"])
        self.assertFalse(res_single["correction_dispatched"])
        self.assertEqual(res_single["scheduled_correction_count"], 1)
        self.assertEqual(res_single["dispatched_correction_count"], 0)
        self.assertEqual(store_single.get_project_cumulative_external_runs("cap_single_v1"), 1)
        t1_single = store_single.get_task("cap_single_v1", "T1")
        assert t1_single is not None
        self.assertEqual(t1_single["scheduled_correction_count"], 1)
        self.assertEqual(t1_single["correction_count"], 0)

        # Part C: Expired grant right at dispatch time -> caught cleanly (NOT shadowed by `except PermissionError`)!
        ws_exp = self.root / "ws_exp_shadow"
        contract_exp = _seed_three_module_git_project(ws_exp)
        store_exp = ProjectStateStore(self.root / "exp_shadow.db")
        store_exp.create_or_load_project(
            project_id="exp_shadow_v1",
            objective="Fix modules",
            constraints=[],
            workspace_path=str(ws_exp),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        fake_now = [time.time()]
        engine_exp = self._make_engine(store_exp, enable_handoff=False, clock_fn=lambda: fake_now[0])
        engine_exp.ensure_validated_plan(project_id="exp_shadow_v1", contract=contract_exp)
        self._issue_ext_grant(
            store_exp,
            "exp_shadow_v1",
            ws_exp,
            agents=["codex"],
            max_runs=2,
            cumulative_max_runs=2,
            ttl_seconds=60.0,
        )
        fake_now[0] += 120.0  # Grant is now expired!
        res_exp = engine_exp.execute_single_step(
            project_id="exp_shadow_v1", workspace_dir=ws_exp, contract=contract_exp
        )
        self.assertEqual(res_exp["action"], "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
        self.assertIn("expired", str(res_exp.get("error", "")).lower())
        self.assertEqual(store_exp.get_project_cumulative_external_runs("exp_shadow_v1"), 0)

    # ------------------------------------------------------------------
    # Test 3: Service Idle Without Valid Auth & Event-Driven Wakeup on Grant
    # ------------------------------------------------------------------
    def test_03_service_remains_idle_without_valid_authorization_and_wakes_event_driven_on_grant(self) -> None:
        os.environ["MOCK_CODEX_MODE"] = "solve_auto"
        contract = _seed_three_module_git_project(self.ws)
        store = ProjectStateStore(self.state_dir / "workflow_state.db")
        store.create_or_load_project(
            project_id="svc_auth_v1",
            objective="Run continuously when authorized",
            constraints=[],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine = self._make_engine(store, enable_handoff=True)
        engine.ensure_validated_plan(project_id="svc_auth_v1", contract=contract)

        svc_cfg = ServiceConfig(
            project_id="svc_auth_v1",
            state_dir=self.state_dir,
            workspace_dir=self.ws,
            mode="offline-demo",
            external_agent="codex",
            external_agent_fallback=("codex", "claude_code"),
            enable_automatic_agent_handoff=True,
            require_valid_authorization=True,
            max_idle_wait_seconds=5.0,
            install_signal_handlers=False,
        )
        service = LocalExecutionService(
            config=svc_cfg, store=store, engine=engine, contract=contract, boundary=self.boundary
        )

        result_holder: Dict[str, Any] = {}

        def _runner() -> None:
            result_holder["out"] = service.run_forever()

        t = threading.Thread(target=_runner, daemon=True)
        t.start()
        try:
            # Wait briefly with NO grant -> must stay strictly IDLE_NO_AUTHORIZATION with minimal select() waits
            deadline = time.time() + 3.0
            while time.time() < deadline:
                w = store.get_latest_service_worker("svc_auth_v1")
                if w and w["status"] == "IDLE_NO_AUTHORIZATION":
                    break
                time.sleep(0.03)
            time.sleep(0.20)
            w_idle = store.get_latest_service_worker("svc_auth_v1")
            assert w_idle is not None
            self.assertEqual(w_idle["status"], "IDLE_NO_AUTHORIZATION")
            self.assertEqual(store.get_project_cumulative_external_runs("svc_auth_v1"), 0)
            self.assertLessEqual(service._wait_calls, 2)  # Kernel select(), NOT busy spinning!

            # Issue 1-run owner grant and wake immediately via AF_UNIX socket (< 5.0s idle timeout!)
            t_grant = time.time()
            grant1 = self._issue_ext_grant(
                store,
                "svc_auth_v1",
                self.ws,
                agents=["codex", "claude_code"],
                max_runs=1,
                cumulative_max_runs=1,
            )
            self.assertTrue(notify_local_service_wakeup(self.state_dir, reason="external_grant_issued"))

            # Service should wake immediately, execute 1 task (T1), then return to IDLE_NO_AUTHORIZATION!
            deadline = time.time() + 10.0
            while time.time() < deadline:
                t1 = store.get_task("svc_auth_v1", "T1")
                w = store.get_latest_service_worker("svc_auth_v1")
                if t1 and t1["status"] == "COMPLETED" and w and w["status"] == "IDLE_NO_AUTHORIZATION":
                    break
                time.sleep(0.05)
            elapsed_first = time.time() - t_grant
            self.assertLess(elapsed_first, 4.5, "Service should wake promptly on AF_UNIX event instead of waiting 5s!")
            self.assertEqual(store.get_project_cumulative_external_runs("svc_auth_v1"), 1)
            self.assertEqual(store.get_task("svc_auth_v1", "T1")["status"], "COMPLETED")
            self.assertEqual(store.get_latest_service_worker("svc_auth_v1")["status"], "IDLE_NO_AUTHORIZATION")

            # Explicitly revoke exhausted Grant 1, then issue Grant 2 covering remaining 2 tasks!
            store.update_external_agent_authorization_status(grant1["grant_id"], "REVOKED")
            self._issue_ext_grant(
                store,
                "svc_auth_v1",
                self.ws,
                agents=["codex", "claude_code"],
                max_runs=2,
                cumulative_max_runs=3,
            )
            self.assertTrue(notify_local_service_wakeup(self.state_dir, reason="external_grant_2_issued"))

            deadline = time.time() + 15.0
            while time.time() < deadline:
                proj = store.get_project("svc_auth_v1")
                if proj and proj["status"] == "COMPLETED_VERIFIED":
                    break
                time.sleep(0.05)
            self.assertEqual(store.get_project("svc_auth_v1")["status"], "COMPLETED_VERIFIED")
            self.assertEqual(store.get_project_cumulative_external_runs("svc_auth_v1"), 3)
        finally:
            service.request_shutdown("test_done")
            t.join(timeout=5.0)

        self.assertFalse(t.is_alive())
        self.assertFalse(inspect_service_lock(self.state_dir)["locked"])
        self.assertEqual(result_holder["out"]["shutdown"]["status"], "STOPPED")
        cps = store.export_project_snapshot("svc_auth_v1")["recovery_checkpoints"]
        self.assertTrue(any(cp["phase"] == "SERVICE_SAFE_SHUTDOWN" for cp in cps))

    # ------------------------------------------------------------------
    # Test 4: Single-Instance Lock Contention & Crash/Restart Recovery
    # ------------------------------------------------------------------
    def test_04_single_instance_lock_blocks_duplicate_worker_and_crash_restart_recovers_cleanly(self) -> None:
        os.environ["MOCK_CODEX_MODE"] = "solve_auto"
        contract = _seed_three_module_git_project(self.ws)
        store = ProjectStateStore(self.state_dir / "workflow_state.db")
        store.create_or_load_project(
            project_id="svc_lock_v1",
            objective="Test single-instance lock & restart recovery",
            constraints=[],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine = self._make_engine(store, enable_handoff=True)
        engine.ensure_validated_plan(project_id="svc_lock_v1", contract=contract)
        self._issue_ext_grant(
            store, "svc_lock_v1", self.ws, agents=["codex", "claude_code"], max_runs=5, cumulative_max_runs=5
        )

        cfg1 = ServiceConfig(
            project_id="svc_lock_v1",
            state_dir=self.state_dir,
            workspace_dir=self.ws,
            mode="offline-demo",
            external_agent="codex",
            external_agent_fallback=("codex", "claude_code"),
            enable_automatic_agent_handoff=True,
            install_signal_handlers=False,
        )
        svc1 = LocalExecutionService(
            config=cfg1, store=store, engine=engine, contract=contract, boundary=self.boundary, worker_id="svc_worker_1"
        )
        svc2 = LocalExecutionService(
            config=cfg1, store=store, engine=engine, contract=contract, boundary=self.boundary, worker_id="svc_worker_2"
        )

        svc1.start()
        lock_info = inspect_service_lock(self.state_dir)
        self.assertTrue(lock_info["locked"])
        self.assertTrue(lock_info["pid_alive"])
        self.assertEqual(lock_info["holder"]["worker_id"], "svc_worker_1")

        # Duplicate worker MUST fail closed with ServiceLockError!
        with self.assertRaises(ServiceLockError) as ctx:
            svc2.start()
        self.assertIn("SINGLE_INSTANCE_LOCK_HELD", str(ctx.exception))
        events = store.list_service_events("svc_lock_v1", limit=20)
        self.assertTrue(any(e["event_type"] == "LOCK_CONTENTION_REJECTED" for e in events))

        # Execute T1 to COMPLETED via svc1
        c1 = svc1.run_single_cycle()
        self.assertEqual(c1["step_result"]["action"], "TASK_COMPLETED")
        self.assertEqual(store.get_task("svc_lock_v1", "T1")["status"], "COMPLETED")

        # Simulate sudden hard crash of svc1 while T2 is IN_PROGRESS (release lock & wakeup without shutdown!)
        store.start_task_execution("svc_lock_v1", "T2", "codex")
        svc1._teardown_wakeup_channels()
        svc1._lock.release()
        svc1._started = False

        # Start fresh Worker 3 -> must mark svc_worker_1 CRASHED, recover T2, never duplicate T1, finish project!
        svc3 = LocalExecutionService(
            config=cfg1, store=store, engine=engine, contract=contract, boundary=self.boundary, worker_id="svc_worker_3"
        )
        out3 = svc3.run_forever(stop_when_idle=True, max_cycles=10)
        self.assertIn("svc_worker_1", out3["startup"]["stale_workers"])
        self.assertIn("T2", out3["startup"]["recovery"]["recovered_interrupted_tasks"])
        workers_by_id = {w["worker_id"]: w for w in store.list_service_workers("svc_lock_v1")}
        self.assertEqual(workers_by_id["svc_worker_1"]["status"], "CRASHED")
        self.assertEqual(workers_by_id["svc_worker_3"]["status"], "STOPPED")
        self.assertEqual(store.get_project("svc_lock_v1")["status"], "COMPLETED_VERIFIED")
        # T1 MUST NOT be re-executed after crash recovery!
        self.assertEqual(store.get_task("svc_lock_v1", "T1")["execution_count"], 1)

    # ------------------------------------------------------------------
    # Test 5: Pause, Resume, Stop, Global Hold, Independent Task Continuation & 5-Min Alert
    # ------------------------------------------------------------------
    def test_05_pause_resume_stop_global_hold_independent_continuation_and_five_minute_human_alert(self) -> None:
        os.environ["MOCK_CODEX_MODE"] = "solve_auto"
        os.environ["LUNA_SOL_OPERATOR_SECRET"] = self.secret
        contract = _seed_three_module_git_project(self.ws, require_gate_on_t2=True)
        store = ProjectStateStore(self.state_dir / "workflow_state.db")
        store.create_or_load_project(
            project_id="svc_gov_v1",
            objective="Verify human gate, 5-min alert, pause/resume/stop, and global hold",
            constraints=[],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        fake_now = [time.time()]
        engine = self._make_engine(
            store,
            transport=_ThreeModuleMockTransport(require_gate_on_t2=True),
            enable_handoff=True,
            clock_fn=lambda: fake_now[0],
        )
        engine.ensure_validated_plan(project_id="svc_gov_v1", contract=contract)
        g_gov_1 = self._issue_ext_grant(
            store,
            "svc_gov_v1",
            self.ws,
            agents=["codex", "claude_code"],
            max_runs=6,
            cumulative_max_runs=6,
            ttl_seconds=7200.0,
        )

        svc_cfg = ServiceConfig(
            project_id="svc_gov_v1",
            state_dir=self.state_dir,
            workspace_dir=self.ws,
            mode="offline-demo",
            external_agent="codex",
            external_agent_fallback=("codex", "claude_code"),
            enable_automatic_agent_handoff=True,
            install_signal_handlers=False,
        )
        service = LocalExecutionService(
            config=svc_cfg,
            store=store,
            engine=engine,
            contract=contract,
            boundary=self.boundary,
            clock_fn=lambda: fake_now[0],
        )
        service.start()
        try:
            # 1. Explicit Pause via CLI -> cycle MUST stay PAUSED with 0 executions
            pause_res = dispatch_cli_command(
                [
                    "--state-dir", str(self.state_dir),
                    "--operator-key-path", str(self.key_path),
                    "--non-interactive",
                    "service", "pause",
                    "--project-id", "svc_gov_v1",
                    "--actor", "owner_p3c",
                ]
            )
            self.assertEqual(pause_res["status"], "PAUSED")
            c_pause = service.run_single_cycle()
            self.assertEqual(c_pause["cycle_state"], "PAUSED")
            self.assertEqual(store.get_project_cumulative_external_runs("svc_gov_v1"), 0)

            # 2. Explicit Resume via CLI -> T1 completes, T2 enters AWAITING_HUMAN_APPROVAL, independent T3 completes!
            resume_res = dispatch_cli_command(
                [
                    "--state-dir", str(self.state_dir),
                    "--operator-key-path", str(self.key_path),
                    "--non-interactive",
                    "service", "resume",
                    "--project-id", "svc_gov_v1",
                    "--actor", "owner_p3c",
                ]
            )
            self.assertEqual(resume_res["status"], "RUNNING")

            # Run cycles until awaiting human approval (T1 + T3 complete; T2 awaits human decision!)
            for _ in range(5):
                cyc = service.run_single_cycle()
                if cyc["cycle_state"] == "AWAITING_HUMAN_APPROVAL":
                    break
            self.assertEqual(store.get_task("svc_gov_v1", "T1")["status"], "COMPLETED")
            self.assertEqual(store.get_task("svc_gov_v1", "T3")["status"], "COMPLETED")  # Independent task continued!
            self.assertEqual(store.get_task("svc_gov_v1", "T2")["status"], "AWAITING_HUMAN_APPROVAL")

            # 3. Advance clock past 5-minute threshold (305s) -> alert emitted, decision STILL PENDING (never auto-approved!)
            fake_now[0] += 305.0
            c_alert = service.run_single_cycle()
            self.assertEqual(len(c_alert["due_alerts"]), 1)
            dec_t2 = store.get_human_decision_for_task("svc_gov_v1", "T2")
            assert dec_t2 is not None
            self.assertEqual(dec_t2["status"], "PENDING")
            self.assertTrue(dec_t2["timeout_alert_emitted"])

            # 4. Trigger GLOBAL_HUMAN_REJECTION_HOLD -> timeout NEVER releases hold!
            hold_proof = self.boundary.issue_proof(
                actor_id="owner_p3c",
                action="trigger_global_human_rejection",
                target_id="svc_gov_v1",
                supplied_secret=self.secret,
            )
            hold = engine.trigger_global_human_rejection(
                project_id="svc_gov_v1",
                owner_statement="Hold everything for review.",
                triggered_by=hold_proof.actor_id,
                operator_proof=hold_proof,
            )
            fake_now[0] += 600.0
            c_hold = service.run_single_cycle()
            self.assertEqual(c_hold["cycle_state"], "GLOBAL_HOLD")
            self.assertEqual(c_hold["hold_id"], hold["hold_id"])

            # Clarify and release hold with trusted operator proof
            engine.record_global_rejection_clarification(
                project_id="svc_gov_v1",
                hold_id=hold["hold_id"],
                owner_clarification="Keep current plan and proceed with T2 approval.",
                changed_requirements=["Proceed with T2 after explicit approval."],
                contract=contract,
                affected_task_ids=["T2"],
            )
            rel_proof = self.boundary.issue_proof(
                actor_id="owner_p3c",
                action="authorize_global_rejection_resume",
                target_id=hold["hold_id"],
                supplied_secret=self.secret,
            )
            engine.authorize_global_rejection_resume(
                project_id="svc_gov_v1",
                hold_id=hold["hold_id"],
                authorized_by=rel_proof.actor_id,
                resume_note="Owner approves resume",
                operator_proof=rel_proof,
            )
            # Revoke old plan_revision grant and re-issue grant bound to revised plan_revision after hold release
            store.update_external_agent_authorization_status(g_gov_1["grant_id"], "REVOKED")
            self._issue_ext_grant(
                store,
                "svc_gov_v1",
                self.ws,
                agents=["codex", "claude_code"],
                max_runs=3,
                cumulative_max_runs=9,
                ttl_seconds=3600.0,
            )
            # Run T2 to re-generate proposal under revised plan & approve it
            service.run_single_cycle()
            dec_t2_new = store.get_human_decision_for_task("svc_gov_v1", "T2")
            assert dec_t2_new is not None
            if dec_t2_new["status"] == "PENDING":
                store.resolve_human_decision(
                    decision_id=dec_t2_new["decision_id"],
                    decision="APPROVED",
                    resolved_by="owner_p3c",
                    decision_note="Approved after review",
                )
            for _ in range(4):
                cyc = service.run_single_cycle()
                if cyc["cycle_state"] == "COMPLETED_VERIFIED":
                    break
            self.assertEqual(store.get_project("svc_gov_v1")["status"], "COMPLETED_VERIFIED")

            # 5. Explicit Stop via CLI -> next cycle observes OPERATOR_STOPPED & requests clean shutdown
            stop_res = dispatch_cli_command(
                [
                    "--state-dir", str(self.state_dir),
                    "--operator-key-path", str(self.key_path),
                    "--non-interactive",
                    "service", "stop",
                    "--project-id", "svc_gov_v1",
                    "--actor", "owner_p3c",
                ]
            )
            self.assertEqual(stop_res["status"], "STOPPED")
            c_stop = service.run_single_cycle()
            self.assertEqual(c_stop["cycle_state"], "OPERATOR_STOPPED")
            self.assertTrue(c_stop["should_stop"])
        finally:
            sh = service.shutdown()
            self.assertEqual(sh["status"], "STOPPED")
            self.assertIsNotNone(sh["checkpoint_id"])

    # ------------------------------------------------------------------
    # Test 6: Automatic Usage-Limit Handoff in Service, Redacted Logs, CLI & Freeze Preservation
    # ------------------------------------------------------------------
    def test_06_service_automatic_handoff_redacted_logs_cli_systemd_and_freeze_manifest(self) -> None:
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_mod_a"
        os.environ["LUNA_SOL_OPERATOR_SECRET"] = self.secret
        contract = _seed_three_module_git_project(self.ws)
        store = ProjectStateStore(self.state_dir / "workflow_state.db")
        store.create_or_load_project(
            project_id="svc_handoff_v1",
            objective="Verify automatic handoff, redacted logs, CLI, systemd unit, and freeze preservation",
            constraints=[],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        engine = self._make_engine(store, enable_handoff=True)
        engine.ensure_validated_plan(project_id="svc_handoff_v1", contract=contract)
        self._issue_ext_grant(
            store,
            "svc_handoff_v1",
            self.ws,
            agents=["codex", "claude_code"],
            max_runs=6,
            cumulative_max_runs=6,
        )

        svc_cfg = ServiceConfig(
            project_id="svc_handoff_v1",
            state_dir=self.state_dir,
            workspace_dir=self.ws,
            mode="offline-demo",
            external_agent="codex",
            external_agent_fallback=("codex", "claude_code"),
            enable_automatic_agent_handoff=True,
            install_signal_handlers=False,
        )
        service = LocalExecutionService(
            config=svc_cfg, store=store, engine=engine, contract=contract, boundary=self.boundary
        )
        out = service.run_forever(stop_when_idle=True, max_cycles=10)
        self.assertEqual(store.get_project("svc_handoff_v1")["status"], "COMPLETED_VERIFIED")
        self.assertEqual(out["shutdown"]["status"], "STOPPED")

        # Verify Codex -> Claude Code handoff succeeded and secret was completely redacted from service.log!
        handoffs = store.list_external_agent_handoffs("svc_handoff_v1")
        self.assertGreaterEqual(len(handoffs), 1)
        self.assertEqual(handoffs[0]["source_agent_kind"], "codex")
        self.assertEqual(handoffs[0]["target_agent_kind"], "claude_code")
        self.assertEqual(handoffs[0]["status"], "COMPLETED")

        log_path = self.state_dir / "service.log"
        self.assertTrue(log_path.exists())
        assert_private(self, log_path, 0o600)
        raw_log = log_path.read_text(encoding="utf-8")
        self.assertNotIn("sk-codex-should-redact-99999", raw_log)
        tail = read_redacted_service_log_tail(self.state_dir, limit=50)
        self.assertGreaterEqual(len(tail), 3)

        # Verify operator CLI `service status`, `service logs`, `service wakeup`, `service render-systemd`
        status_out = dispatch_cli_command(
            [
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.key_path),
                "service", "status",
                "--project-id", "svc_handoff_v1",
            ]
        )
        self.assertEqual(status_out["project_status"], "COMPLETED_VERIFIED")
        self.assertFalse(status_out["service_running"])
        self.assertEqual(len(status_out["tasks_summary"]), 3)

        logs_out = dispatch_cli_command(
            [
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.key_path),
                "service", "logs",
                "--project-id", "svc_handoff_v1",
                "--limit", "20",
            ]
        )
        self.assertGreaterEqual(len(logs_out["log_entries"]), 3)
        self.assertNotIn("sk-codex-should-redact-99999", json.dumps(logs_out))

        wake_out = dispatch_cli_command(
            [
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.key_path),
                "service", "wakeup",
                "--project-id", "svc_handoff_v1",
            ]
        )
        self.assertEqual(wake_out["project_id"], "svc_handoff_v1")

        unit_out = dispatch_cli_command(
            [
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.key_path),
                "service", "render-systemd",
                "--project-id", "svc_handoff_v1",
                "--mode", "live",
                "--external-agent", "codex",
                "--external-agent-fallback", "codex,claude_code",
            ]
        )
        self.assertEqual(unit_out["unit_name"], "luna-sol-svc_handoff_v1.service")
        self.assertIn("UMask=0077", unit_out["unit_content"])
        self.assertIn("NoNewPrivileges=true", unit_out["unit_content"])
        self.assertIn("KillSignal=SIGTERM", unit_out["unit_content"])
        self.assertNotIn(self.secret, unit_out["unit_content"])
        self.assertGreaterEqual(len(unit_out["install_commands"]), 4)

        # CLI `service run --once` on a fresh project without any grant MUST stay IDLE_NO_AUTHORIZATION
        idle_state = self.root / "idle_cli_state"
        idle_ws = self.root / "idle_cli_ws"
        _seed_three_module_git_project(idle_ws)
        idle_store = ProjectStateStore(idle_state / "workflow_state.db")
        idle_store.create_or_load_project(
            project_id="idle_cli_v1",
            objective="Idle CLI check",
            constraints=[],
            workspace_path=str(idle_ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        once_out = dispatch_cli_command(
            [
                "--state-dir", str(idle_state),
                "--operator-key-path", str(self.key_path),
                "--non-interactive",
                "service", "run",
                "--project-id", "idle_cli_v1",
                "--mode", "offline-demo",
                "--external-agent", "codex",
                "--once",
            ]
        )
        self.assertEqual(once_out["last_cycle"]["cycle_state"], "IDLE_NO_AUTHORIZATION")
        self.assertEqual(idle_store.get_project_cumulative_external_runs("idle_cli_v1"), 0)

        # Freeze manifest preservation
        freeze_res = benchmark_archive_integrity()
        self.assertTrue(freeze_res["ok"], f"Freeze manifest verification failed: {freeze_res}")


if __name__ == "__main__":
    unittest.main()
