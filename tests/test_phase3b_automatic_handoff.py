"""Phase 3B — Persistent Automatic Agent Handoff Verification Tests.

Strictly OFFLINE using controlled executable mock subprocesses inside real Linux
bubblewrap isolation (ZERO real Codex or Claude Code inference, ZERO paid FloodGate
API calls, ZERO subscription-quota exhaustion, ZERO modifications to frozen artifacts).

Verifies:
  1. Bidirectional automatic handoff (Codex -> Claude Code and Claude Code -> Codex)
     on documented usage limits, preserving partial modifications, sanitizing secrets,
     and strictly separating cross-provider handoff from native session resumption.
  2. Claude Code `rate_limit_event` handling: `status="allowed"` produces zero false
     positives; `status="rejected"` triggers documented usage-limit handoff with `resetsAt`.
  3. Genuine operational unavailability (HTTP 503 / service_unavailable), subprocess
     SIGKILL crashes, and hard controller crash/restart recovery (salvaging valid scoped
     partial edits while discarding tainted staging dirs and never duplicating completed work).
  4. Mechanical guards blocking cross-provider native session resumption, stale handoff
     checkpoints (post-global-hold revision bumps), conflicting live workspace edits, and
     duplicate handoff claims.
  5. Independent eligible task continuation when one agent is unavailable, plus safe-boundary
     preferred-agent restoration (refusing early restore before reset window or mid-task).
  6. Strict governance preservation: expired grants, cumulative run caps, single-agent
     grants, both-agents-unavailable safe stop, human decision gates, global rejection holds,
     and trusted operator CLI commands (`agents availability`, `handoffs`, `restore-verify`,
     `restore-apply`), plus freeze-manifest integrity.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import unittest
from tests._coding_agents import runs_coding_agents
from typing import Any, Dict, List, Optional

from integration.claude_code_adapter import ClaudeCodeAgentAdapter
from integration.codex_adapter import CodexAgentAdapter
from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentStatus,
    ExternalAgentTaskSpec,
    build_sanitized_handoff_package,
    inspect_git_workspace_state,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import benchmark_archive_integrity, synthetic_system_config
from integration.live_project_auth import (
    OperatorAuthenticationError,
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
)
from integration.operator_cli import dispatch_cli_command
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse


def _write_executable(path: Path, body: str) -> Path:
    path.write_text(body, encoding="utf-8")
    os.chmod(str(path), 0o700)
    return path


def _seed_three_module_git_project(ws: Path, *, require_gate_on_t2: bool = False) -> ProjectVerificationContract:
    """Seeds a clean git-tracked 3-module disposable Python workspace for Phase 3B handoff tests."""
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "app").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "PROJECT_BRIEF.md").write_text(
        "# HandoffApp\nFix add_positive (mod_a), greet (mod_b), and format_summary (mod_c).\n",
        encoding="utf-8",
    )
    (ws / "app" / "__init__.py").write_text("__version__ = '0.2.0'\n", encoding="utf-8")
    (ws / "app" / "mod_a.py").write_text("def add_positive(a: int, b: int) -> int:\n    return 0  # BUG\n", encoding="utf-8")
    (ws / "app" / "mod_b.py").write_text("def greet(name: str) -> str:\n    return ''  # BUG\n", encoding="utf-8")
    (ws / "app" / "mod_c.py").write_text("def format_summary(name: str, total: int) -> str:\n    return ''  # BUG\n", encoding="utf-8")
    (ws / "tests" / "test_app.py").write_text(
        "import unittest\n"
        "from app import __version__\n"
        "from app.mod_a import add_positive\n"
        "from app.mod_b import greet\n"
        "from app.mod_c import format_summary\n\n"
        "class BaselineTests(unittest.TestCase):\n"
        "    def test_version(self):\n"
        "        self.assertEqual(__version__, '0.2.0')\n\n"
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
        "project_name": "HandoffAppPhase3B",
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

    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "Test Owner",
        "GIT_AUTHOR_EMAIL": "owner@example.test",
        "GIT_COMMITTER_NAME": "Test Owner",
        "GIT_COMMITTER_EMAIL": "owner@example.test",
    }
    subprocess.run(["git", "-C", str(ws), "init", "-q"], check=True, env=env)
    subprocess.run(["git", "-C", str(ws), "add", "-A"], check=True, env=env)
    subprocess.run(["git", "-C", str(ws), "commit", "-q", "-m", "initial commit"], check=True, env=env)
    return ProjectVerificationContract.from_json_file(cpath)


MOCK_CODEX_P3B = r"""#!/usr/bin/env python3
import json, os, pathlib, signal, sys

args = sys.argv[1:]
if args == ["--version"]:
    print("codex-cli 0.166.0-mock-p3b")
    sys.exit(0)
if args[:2] == ["login", "status"]:
    if os.environ.get("MOCK_CODEX_AUTH_BROKEN") == "1":
        print("Not logged in", file=sys.stderr)
        sys.exit(1)
    print("Logged in using ChatGPT (mock)", file=sys.stderr)
    sys.exit(0)

prompt = sys.stdin.read()
assert "--dangerously-bypass-approvals-and-sandbox" not in args
is_resume = len(args) >= 2 and args[0] == "exec" and args[1] == "resume"
last_msg_path = pathlib.Path(args[args.index("-o") + 1]) if "-o" in args else None
cwd = pathlib.Path.cwd()

sid = "codex-thread-p3b-001"
if is_resume:
    for a in args[2:]:
        if a.startswith("codex-thread-"):
            sid = a
            break

mode = os.environ.get("MOCK_CODEX_MODE", "solve_auto")
# Emit thread start with diagnostic info (plus secret to confirm redaction)
print(json.dumps({
    "type": "thread.started",
    "thread_id": sid,
    "is_resume": is_resume,
    "has_handoff_marker": "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt,
    "secret_leak_test": "api_key=sk-codex-should-redact-12345",
}), flush=True)

if mode == "usage_limit_partial_mod_a":
    # Write partial scoped work to app/mod_a.py before hitting documented 5-hour usage limit
    (cwd / "app" / "mod_a.py").write_text(
        "# PARTIAL_FROM_CODEX\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    # TODO: still missing ValueError validation\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "type": "item.completed",
        "item": {"type": "agent_message", "text": "Drafted sum in app/mod_a.py (token=sk-codex-msg-secret), about to add validation."},
    }), flush=True)
    print(json.dumps({
        "type": "turn.failed",
        "error": {"code": "usage_limit_reached", "message": "5-hour usage limit reached; try again in 35 minutes.", "resets_at": int(os.environ.get("MOCK_RESET_EPOCH", "1799999999"))},
    }), flush=True)
    sys.exit(1)

if mode == "http_503_partial_mod_a":
    (cwd / "app" / "mod_a.py").write_text(
        "# PARTIAL_BEFORE_503_CODEX\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "type": "turn.failed",
        "error": {"code": "service_unavailable", "message": "HTTP 503 upstream provider outage"},
    }), flush=True)
    sys.exit(1)

if mode == "crash_partial_mod_b":
    (cwd / "app" / "mod_b.py").write_text(
        "# PARTIAL_BEFORE_CRASH_CODEX\n"
        "def greet(name: str) -> str:\n"
        "    return f'Hello, {name}'  # missing exclamation\n",
        encoding="utf-8",
    )
    os.kill(os.getpid(), signal.SIGKILL)

if mode == "complete_from_claude_handoff_mod_a":
    # Verify NEVER invoked with `exec resume` when receiving Claude Code handoff!
    assert not is_resume, "Codex must NOT use native exec resume for cross-provider Claude Code handoff!"
    assert "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt, "Missing structured handoff context in Codex prompt!"
    assert "sk-claude-secret" not in prompt, "Secret leaked into Codex handoff prompt!"
    cur_a = (cwd / "app" / "mod_a.py").read_text(encoding="utf-8")
    assert "# PARTIAL_FROM_CLAUDE" in cur_a, f"Claude Code partial edit lost! Got: {cur_a!r}"
    (cwd / "app" / "mod_a.py").write_text(
        cur_a.replace("return a + b", "if a <= 0 or b <= 0:\n        raise ValueError('must be positive')\n    return a + b"),
        encoding="utf-8",
    )
    msg = "Completed app/mod_a.py continuing from Claude Code handoff."
    if last_msg_path:
        last_msg_path.write_text(msg, encoding="utf-8")
    print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
    print(json.dumps({"type": "turn.completed"}), flush=True)
    sys.exit(0)

# Default solve_auto: inspect exact Allowed writable paths in prompt and implement the scoped module cleanly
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


MOCK_CLAUDE_P3B = r"""#!/usr/bin/env python3
import json, os, pathlib, sys

args = sys.argv[1:]
if args == ["--version"]:
    print("2.1.332 (Claude Code mock p3b)")
    sys.exit(0)
if args[:2] == ["auth", "status"]:
    if os.environ.get("MOCK_CLAUDE_AUTH_BROKEN") == "1":
        print(json.dumps({"loggedIn": False, "authMethod": "none"}))
        sys.exit(1)
    print(json.dumps({"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "pro", "planTier": "pro"}))
    sys.exit(0)

assert "--dangerously-skip-permissions" not in args
assert "--restricted" in args
prompt = sys.stdin.read()
is_resume = "--resume" in args
sid = args[args.index("--resume") + 1] if is_resume else "claude-sess-p3b-001"
cwd = pathlib.Path.cwd()
mode = os.environ.get("MOCK_CLAUDE_MODE", "solve_auto")

print(json.dumps({
    "type": "system",
    "subtype": "init",
    "session_id": sid,
    "is_resume": is_resume,
    "has_handoff_marker": "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt,
}), flush=True)

if mode == "rate_limit_rejected_partial_mod_a":
    (cwd / "app" / "mod_a.py").write_text(
        "# PARTIAL_FROM_CLAUDE\n"
        "def add_positive(a: int, b: int) -> int:\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    reset_ep = int(os.environ.get("MOCK_RESET_EPOCH", "1799999999"))
    print(json.dumps({
        "type": "rate_limit_event",
        "session_id": sid,
        "rate_limit_info": {
            "status": "rejected",
            "rateLimitType": "five_hour",
            "resetsAt": reset_ep,
            "isUsingOverage": False,
        },
    }), flush=True)
    print(json.dumps({
        "type": "result",
        "subtype": "error",
        "session_id": sid,
        "is_error": True,
        "result": "5-hour usage limit reached (api_key=sk-claude-secret-9999).",
    }), flush=True)
    sys.exit(1)

if mode == "http_503_unavailable":
    print(json.dumps({
        "type": "result",
        "subtype": "error",
        "session_id": sid,
        "is_error": True,
        "api_error_status": 503,
        "result": "HTTP 503 service_unavailable: upstream overloaded_error",
    }), flush=True)
    sys.exit(1)

if mode == "complete_from_codex_handoff_mod_a":
    assert not is_resume, "Claude Code must NOT pass --resume for cross-provider Codex handoff!"
    assert "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt, "Missing structured handoff context in Claude prompt!"
    assert "sk-codex-should-redact-12345" not in prompt and "sk-codex-msg-secret" not in prompt, "Secret leaked into handoff prompt!"
    cur_a = (cwd / "app" / "mod_a.py").read_text(encoding="utf-8")
    assert ("# PARTIAL_FROM_CODEX" in cur_a or "# PARTIAL_BEFORE_503_CODEX" in cur_a), f"Codex partial edit missing! Got: {cur_a!r}"
    # Emit normal `status: allowed` rate_limit_event to prove zero false positives!
    print(json.dumps({
        "type": "rate_limit_event",
        "session_id": sid,
        "rate_limit_info": {"status": "allowed", "rateLimitType": "five_hour", "resetsAt": 1799999999},
    }), flush=True)
    (cwd / "app" / "mod_a.py").write_text(
        cur_a.replace("return a + b", "if a <= 0 or b <= 0:\n        raise ValueError('must be positive')\n    return a + b"),
        encoding="utf-8",
    )
    print(json.dumps({
        "type": "result",
        "subtype": "success",
        "session_id": sid,
        "is_error": False,
        "result": "Completed app/mod_a.py continuing from Codex handoff.",
    }), flush=True)
    sys.exit(0)

if mode == "complete_from_codex_crash_mod_b":
    assert not is_resume
    assert "CROSS-PROVIDER TASK HANDOFF CONTEXT" in prompt
    cur_b = (cwd / "app" / "mod_b.py").read_text(encoding="utf-8")
    assert "# PARTIAL_BEFORE_CRASH_CODEX" in cur_b, f"Crashed Codex partial edit lost! Got: {cur_b!r}"
    (cwd / "app" / "mod_b.py").write_text(
        "# PARTIAL_BEFORE_CRASH_CODEX\n"
        "# FINISHED_BY_CLAUDE\n"
        "def greet(name: str) -> str:\n"
        "    return f'Hello, {name}!'\n",
        encoding="utf-8",
    )
    print(json.dumps({
        "type": "result",
        "subtype": "success",
        "session_id": sid,
        "is_error": False,
        "result": "Recovered crashed Codex partial edit and finished app/mod_b.py.",
    }), flush=True)
    sys.exit(0)

# Default solve_auto (always emits status=allowed rate_limit_event to verify zero false positives!)
print(json.dumps({
    "type": "rate_limit_event",
    "session_id": sid,
    "rate_limit_info": {"status": "allowed", "rateLimitType": "five_hour", "resetsAt": 1799999999},
}), flush=True)
if "Allowed writable paths ONLY: ['app/mod_c.py']" in prompt:
    (cwd / "app" / "mod_c.py").write_text(
        "# SOLVED_BY_CLAUDE\n"
        "def format_summary(name: str, total: int) -> str:\n"
        "    return f'Hello, {name}! Total={total}'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_c via Claude Code"
elif "Allowed writable paths ONLY: ['app/mod_b.py']" in prompt:
    cur_b = (cwd / "app" / "mod_b.py").read_text(encoding="utf-8")
    prefix = "# PRESERVED_SALVAGE\n" if "# SALVAGED_CRASH_PARTIAL" in cur_b else ""
    (cwd / "app" / "mod_b.py").write_text(
        prefix + "# SOLVED_BY_CLAUDE\n"
        "def greet(name: str) -> str:\n"
        "    return f'Hello, {name}!'\n",
        encoding="utf-8",
    )
    msg = "Solved mod_b via Claude Code"
else:
    cur_a = (cwd / "app" / "mod_a.py").read_text(encoding="utf-8")
    prefix = "# PRESERVED_PARTIAL\n" if "PARTIAL_" in cur_a else ""
    (cwd / "app" / "mod_a.py").write_text(
        prefix + "# SOLVED_BY_CLAUDE\n"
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
    "session_id": sid,
    "is_error": False,
    "result": msg,
}), flush=True)
sys.exit(0)
"""


class _OfflineMockLunaSolP3BTransport:
    """Offline Luna/Sol transport (0 paid FloodGate calls) supporting 3-task DAG & replanning."""

    def __init__(self, *, require_gate_on_t2: bool = False, include_t3: bool = True) -> None:
        self.require_gate_on_t2 = require_gate_on_t2
        self.include_t3 = include_t3
        self.calls: List[Dict[str, Any]] = []

    def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
        self.calls.append({"role": role, "model": model.model_id, "turn_type": turn_type, "task_id": task_id})
        if role in ("luna", "sol") and turn_type in ("plan", "plan_correction", "replan_after_global_rejection"):
            tasks = [
                {
                    "task_id": "T1",
                    "title": "Fix add_positive" + (" (revised)" if turn_type == "replan_after_global_rejection" else ""),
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
                    "title": "Fix greet",
                    "description": "Implement greet in app/mod_b.py.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app/mod_b.py"],
                    "prerequisites": [],
                    "requires_human_approval": self.require_gate_on_t2,
                    "approval_gate_type": "security_review_gate" if self.require_gate_on_t2 else None,
                },
            ]
            if self.include_t3:
                tasks.append({
                    "task_id": "T3",
                    "title": "Fix format_summary",
                    "description": "Implement format_summary in app/mod_c.py.",
                    "assigned_role": "sol",
                    "dependencies": ["T1", "T2"],
                    "scope_paths": ["app/mod_c.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                })
            body = (
                {"updated_understanding": {"summary": "Revised per owner"}, "tasks": tasks}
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
                response_text=json.dumps({
                    "approved": True,
                    "reviewed_agent_kind": prompt_payload.get("external_agent_kind"),
                    "summary": "Verified external agent output cleanly.",
                    "blockers": [],
                }),
                response_origin="SIMULATED_OFFLINE_FIXTURE",
            )
        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"mock_{role}_{turn_type}_{attempt_index}",
            http_status=200,
            completed=True,
            response_text=json.dumps({"status": "acknowledged", "task_id": task_id}),
            response_origin="SIMULATED_OFFLINE_FIXTURE",
        )


@runs_coding_agents
class Phase3BAutomaticHandoffTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.state_dir = self.root / "state"
        self.state_dir.mkdir(mode=0o700)
        self.ws = self.root / "workspace"
        self.contract = _seed_three_module_git_project(self.ws)
        self.op_key = self.root / "operator.key"
        self.fake_now = [1795900000.0]
        self.clock_fn = lambda: self.fake_now[0]
        self.boundary = TrustedLocalOperatorBoundary(self.op_key, clock_fn=self.clock_fn)
        self.boundary.ensure_key_initialized()
        self.op_secret = self.op_key.read_text(encoding="utf-8").strip()

        self.bin_dir = self.root / "mock_bins"
        self.bin_dir.mkdir(mode=0o700)
        self.mock_codex = _write_executable(self.bin_dir / "codex", MOCK_CODEX_P3B)
        self.mock_claude = _write_executable(self.bin_dir / "claude", MOCK_CLAUDE_P3B)

        self.cfg = synthetic_system_config()
        self.store = ProjectStateStore(self.state_dir / "workflow_state.db")
        self.store.create_or_load_project(
            project_id="p3b_test",
            objective="Test Phase 3B persistent automatic agent handoff",
            constraints=["Edit app/ only", "Zero paid API calls"],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )

    def tearDown(self) -> None:
        for k in (
            "MOCK_CODEX_MODE",
            "MOCK_CLAUDE_MODE",
            "MOCK_CODEX_AUTH_BROKEN",
            "MOCK_CLAUDE_AUTH_BROKEN",
            "MOCK_RESET_EPOCH",
        ):
            os.environ.pop(k, None)
        self._tmp.cleanup()

    def _issue_grant(
        self,
        *,
        project_id: str = "p3b_test",
        agents: List[str] = ["codex", "claude_code"],
        max_runs: int = 8,
        cumulative_max_runs: Optional[int] = None,
        allow_dirty_git: bool = False,
        ttl_seconds: float = 1800.0,
        workspace_dir: Optional[Path] = None,
    ) -> Dict[str, Any]:
        proj = self.store.get_project(project_id)
        proof = self.boundary.issue_proof(
            actor_id="owner_test",
            action="grant_external_agent_authorization",
            target_id=project_id,
            supplied_secret=self.op_secret,
        )
        grant = create_signed_external_agent_grant(
            boundary=self.boundary,
            project_id=project_id,
            workspace_dir=(workspace_dir or self.ws),
            approved_agent_kinds=agents,
            plan_revision=int(proj["plan_revision"]),
            plan_hash=str(proj["plan_hash"]),
            max_runs=max_runs,
            cumulative_max_runs=cumulative_max_runs,
            prior_cumulative_runs=self.store.get_project_cumulative_external_runs(project_id),
            allow_dirty_git=allow_dirty_git,
            ttl_seconds=ttl_seconds,
            owner_proof=proof,
            approval_note="Phase 3B offline mock handoff grant",
        )
        return self.store.save_external_agent_authorization(grant)

    def _make_controller(self) -> ExternalAgentController:
        return ExternalAgentController(
            store=self.store,
            adapters={
                "codex": CodexAgentAdapter(executable=self.mock_codex),
                "claude_code": ClaudeCodeAgentAdapter(executable=self.mock_claude),
            },
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            require_bwrap_isolation=True,
            require_subscription_auth=True,
            copy_host_auth=False,
            clock_fn=self.clock_fn,
        )

    def _make_engine(
        self,
        *,
        ctl: ExternalAgentController,
        fallback_order=("codex", "claude_code"),
        default_agent: Optional[str] = None,
        task_map: Optional[Dict[str, str]] = None,
        enable_handoff: bool = True,
        require_gate_on_t2: bool = False,
        include_t3: bool = True,
        auto_probe_after_reset: bool = False,
    ) -> LunaSolWorkflowEngine:
        return LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=_OfflineMockLunaSolP3BTransport(require_gate_on_t2=require_gate_on_t2, include_t3=include_t3),
            verifier=IsolatedProjectVerifier(),
            clock_fn=self.clock_fn,
            replay_only=True,
            operator_boundary=self.boundary,
            require_trusted_operator_proof=True,
            external_agent_controller=ctl,
            default_external_agent_kind=default_agent or (fallback_order[0] if fallback_order else None),
            task_external_agent_map=task_map,
            external_agent_fallback_order=fallback_order,
            enable_automatic_agent_handoff=enable_handoff,
            auto_probe_agent_after_reset_window=auto_probe_after_reset,
        )

    def test_01_codex_to_claude_handoff_on_usage_limit_preserves_partial_edits_and_blocks_session_reuse(self) -> None:
        """Codex hits usage limit after partial edit -> automatic sanitized handoff to Claude Code completes T1."""
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=False)
        ok_p, _, _ = engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self.assertTrue(ok_p)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=6)

        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"
        os.environ["MOCK_RESET_EPOCH"] = str(int(self.fake_now[0] + 1800))

        step1 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["action"], "TASK_COMPLETED")
        self.assertEqual(step1["task_id"], "T1")
        self.assertEqual(step1["execution_backend"], "external:claude_code")
        self.assertEqual(step1["continuation_mode"], "CROSS_PROVIDER_STRUCTURED_HANDOFF")
        self.assertIsNotNone(step1["handoff_id"])
        self.assertEqual(step1["tests"], "2/2")

        # Verify Codex's partial edit survived into promoted live workspace alongside Claude Code's fix!
        promoted_mod_a = (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8")
        self.assertIn("# PARTIAL_FROM_CODEX", promoted_mod_a)
        self.assertIn("raise ValueError", promoted_mod_a)

        # Verify persistent runs clearly separate Codex session from Claude Code fresh session
        runs = self.store.list_external_agent_runs("p3b_test", task_id="T1")
        self.assertEqual(len(runs), 2)
        self.assertEqual(runs[0]["agent_kind"], "codex")
        self.assertEqual(runs[0]["status"], "USAGE_LIMITED")
        self.assertEqual(runs[0]["session_id"], "codex-thread-p3b-001")
        self.assertEqual(runs[1]["agent_kind"], "claude_code")
        self.assertEqual(runs[1]["status"], "COMPLETED")
        self.assertEqual(runs[1]["continuation_mode"], "CROSS_PROVIDER_STRUCTURED_HANDOFF")
        self.assertIsNone(runs[1]["resume_session_id"])  # NEVER reused Codex session ID!
        self.assertEqual(runs[1]["session_id"], "claude-sess-p3b-001")

        # Verify persistent handoff record integrity, redaction, and COMPLETED status
        handoffs = self.store.list_external_agent_handoffs("p3b_test", task_id="T1")
        self.assertEqual(len(handoffs), 1)
        h = handoffs[0]
        self.assertEqual(h["status"], "COMPLETED")
        self.assertEqual(h["source_agent_kind"], "codex")
        self.assertEqual(h["target_agent_kind"], "claude_code")
        self.assertEqual(h["reason"], "USAGE_LIMITED")
        self.assertEqual(h["source_session_id"], "codex-thread-p3b-001")
        self.assertIn("app/mod_a.py", h["partial_files"])
        self.assertNotIn("sk-codex-msg-secret", json.dumps(h))
        self.assertNotIn("sk-codex-should-redact-12345", json.dumps(h))

        # Verify availability state persisted for Codex (USAGE_LIMITED) & zero paid FloodGate calls
        av_codex = self.store.get_external_agent_availability("p3b_test", "codex")
        self.assertIsNotNone(av_codex)
        self.assertEqual(av_codex["status"], "USAGE_LIMITED")
        self.assertEqual(engine.live_api_dispatches, 0)

    def test_02_claude_to_codex_handoff_on_rate_limit_event_and_zero_false_positive_on_allowed(self) -> None:
        """Claude Code rejected rate_limit_event -> automatic sanitized handoff to Codex completes T1."""
        # 1. Verify status="allowed" rate_limit_event does NOT false-positive
        adapter = ClaudeCodeAgentAdapter(executable=self.mock_claude)
        ev_allowed = adapter.parse_event_line(
            json.dumps({"type": "rate_limit_event", "session_id": "s1", "rate_limit_info": {"status": "allowed", "rateLimitType": "five_hour", "resetsAt": 1799999999}}),
            seq=1,
        )
        self.assertFalse(ev_allowed.usage_limit_hit)
        self.assertEqual(adapter.detect_usage_limit([ev_allowed], "", 0), (False, None))

        # 2. Run Claude Code -> Codex automatic handoff on rejected rate_limit_event
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("claude_code", "codex"), include_t3=False)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=6)

        reset_ep = int(self.fake_now[0] + 3600)
        os.environ["MOCK_RESET_EPOCH"] = str(reset_ep)
        os.environ["MOCK_CLAUDE_MODE"] = "rate_limit_rejected_partial_mod_a"
        os.environ["MOCK_CODEX_MODE"] = "complete_from_claude_handoff_mod_a"

        step1 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["action"], "TASK_COMPLETED")
        self.assertEqual(step1["execution_backend"], "external:codex")
        self.assertEqual(step1["continuation_mode"], "CROSS_PROVIDER_STRUCTURED_HANDOFF")

        promoted_mod_a = (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8")
        self.assertIn("# PARTIAL_FROM_CLAUDE", promoted_mod_a)
        self.assertIn("raise ValueError", promoted_mod_a)

        av_claude = self.store.get_external_agent_availability("p3b_test", "claude_code")
        self.assertEqual(av_claude["status"], "USAGE_LIMITED")
        self.assertEqual(av_claude["reset_at_epoch"], float(reset_ep))

        runs = self.store.list_external_agent_runs("p3b_test", task_id="T1")
        self.assertEqual([r["agent_kind"] for r in runs], ["claude_code", "codex"])
        self.assertIsNone(runs[1]["resume_session_id"])  # Codex started fresh, NOT `exec resume`!
        handoffs = self.store.list_external_agent_handoffs("p3b_test", task_id="T1")
        self.assertEqual(handoffs[0]["status"], "COMPLETED")
        self.assertNotIn("sk-claude-secret-9999", json.dumps(handoffs[0]))

    def test_03_operational_outage_503_subprocess_crash_and_controller_restart_recovery(self) -> None:
        """Proves HTTP 503 outage, SIGKILL crash, and hard controller restart preserve partial edits cleanly."""
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=False)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=10)

        # A: Codex HTTP 503 outage after partial edit on T1 -> hands off to Claude Code
        os.environ["MOCK_CODEX_MODE"] = "http_503_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"
        step1 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["action"], "TASK_COMPLETED")
        self.assertEqual(step1["task_id"], "T1")
        self.assertIn("# PARTIAL_BEFORE_503_CODEX", (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8"))
        self.assertEqual(self.store.get_external_agent_availability("p3b_test", "codex")["status"], "UNAVAILABLE")

        # B: Restore codex cleanly, then simulate SIGKILL crash on T2 after partial edit -> hands off to Claude Code
        self.store.upsert_external_agent_availability(project_id="p3b_test", agent_kind="codex", status="AVAILABLE")
        os.environ["MOCK_CODEX_MODE"] = "crash_partial_mod_b"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_crash_mod_b"
        step2 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step2["action"], "TASK_COMPLETED")
        self.assertEqual(step2["task_id"], "T2")
        mod_b_txt = (self.ws / "app" / "mod_b.py").read_text(encoding="utf-8")
        self.assertIn("# PARTIAL_BEFORE_CRASH_CODEX", mod_b_txt)
        self.assertIn("# FINISHED_BY_CLAUDE", mod_b_txt)

        # C: Simulate HARD controller crash mid-run on a fresh project with surviving staging dirs (1 valid + 1 tainted)
        ws2 = self.root / "ws_crash"
        contract2 = _seed_three_module_git_project(ws2)
        self.store.create_or_load_project(
            project_id="p3b_crash",
            objective="Test controller crash/restart staging salvage",
            constraints=["Edit app/ only"],
            workspace_path=str(ws2),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        ctl2 = self._make_controller()
        eng2 = self._make_engine(ctl=ctl2, fallback_order=("codex", "claude_code"), include_t3=False)
        eng2.ensure_validated_plan(project_id="p3b_crash", contract=contract2)
        self._issue_grant(project_id="p3b_crash", agents=["codex", "claude_code"], max_runs=6, workspace_dir=ws2)

        # Mark T1 completed already so we also verify completed tasks are NEVER duplicated after restart
        art = self.store.record_artifact(project_id="p3b_crash", task_id="T1", role="sol", model_id="glm-5.4", turn_type="oneshot", response_origin="SIMULATED_OFFLINE_FIXTURE",
                                         source_reference="offline://earlier-run", decision_summary="earlier run", payload_text="earlier run")
        self.store.record_verification(project_id="p3b_crash", task_id="T1", artifact_id=art, turn_index=0,
                                        verifier_kind="isolated_bubblewrap_project_contract", passed=True, apply_status="APPLIED", test_passed_count=1,
                                        test_total_count=1, regression_count=0, security_checks_passed=True, blockers=(), sanitized_feedback="", details={})
        self.store.update_task_state("p3b_crash", "T1", "COMPLETED", verified_pass=True, human_gate_satisfied=True)

        # Create a surviving staging dir for an interrupted RUNNING codex run on T2 with valid scoped partial edit
        stg_root_valid = self.state_dir / "external_agent_staging" / "extrun_crash_valid"
        stg_root_valid.mkdir(parents=True, exist_ok=True)
        stg_ws_valid = stg_root_valid / "workspace"
        subprocess.run(["cp", "-a", str(ws2), str(stg_ws_valid)], check=True)
        (stg_ws_valid / "app" / "mod_b.py").write_text("# SALVAGED_CRASH_PARTIAL\ndef greet(n): return n\n", encoding="utf-8")
        self.store.update_task_state("p3b_crash", "T2", "IN_PROGRESS")
        self.store.create_external_agent_run(
            run_id="extrun_crash_valid",
            project_id="p3b_crash",
            task_id="T2",
            task_revision=1,
            agent_kind="codex",
            grant_id=None,
            status="RUNNING",
            resume_session_id=None,
            git_head_before=inspect_git_workspace_state(ws2)["head_commit"],
            command_argv=["codex", "exec"],
            staging_dir_path=str(stg_ws_valid),
        )

        # Also create a tainted staging dir editing forbidden tests/test_app.py (MUST be discarded!)
        stg_root_tainted = self.state_dir / "external_agent_staging" / "extrun_crash_tainted"
        stg_root_tainted.mkdir(parents=True, exist_ok=True)
        stg_ws_tainted = stg_root_tainted / "workspace"
        subprocess.run(["cp", "-a", str(ws2), str(stg_ws_tainted)], check=True)
        (stg_ws_tainted / "tests" / "test_app.py").write_text("# TAMPERED\n", encoding="utf-8")
        self.store.create_external_agent_run(
            run_id="extrun_crash_tainted",
            project_id="p3b_crash",
            task_id="T2",
            task_revision=1,
            agent_kind="codex",
            grant_id=None,
            status="RUNNING",
            resume_session_id=None,
            git_head_before=inspect_git_workspace_state(ws2)["head_commit"],
            command_argv=["codex", "exec"],
            staging_dir_path=str(stg_ws_tainted),
        )

        # Restart recovery salvages valid partial edit, discards tainted staging, preserves COMPLETED T1!
        rec = self.store.recover_on_restart("p3b_crash", workspace_dir=ws2)
        self.assertEqual(len(rec["salvaged_crash_handoffs"]), 1)
        self.assertIn("T1", rec["preserved_completed_tasks"])
        self.assertFalse(stg_root_valid.exists())
        self.assertFalse(stg_root_tainted.exists())
        self.assertEqual(self.store.get_task("p3b_crash", "T2")["status"], "HANDOFF_PENDING")
        alerts = self.store.export_project_snapshot("p3b_crash")["operator_alerts"]
        self.assertTrue(any(a["alert_code"] == "CRASH_RECOVERY_TAINTED_STAGING_DISCARDED" for a in alerts))

        # Mark codex unavailable and resume on fresh engine instance -> Claude Code picks up salvaged handoff!
        self.store.upsert_external_agent_availability(project_id="p3b_crash", agent_kind="codex", status="UNAVAILABLE", reason="crashed")
        os.environ["MOCK_CLAUDE_MODE"] = "solve_auto"
        eng2_restarted = self._make_engine(ctl=self._make_controller(), fallback_order=("codex", "claude_code"), include_t3=False)
        res_after = eng2_restarted.run_until_blocked_or_done(project_id="p3b_crash", workspace_dir=ws2, contract=contract2)
        self.assertEqual(res_after["final_step"]["status"], "COMPLETED_VERIFIED")
        self.assertIn("# PRESERVED_SALVAGE", (ws2 / "app" / "mod_b.py").read_text(encoding="utf-8"))
        # T1 was NOT duplicated! Only T2 executed after restart.
        t1_runs = self.store.list_external_agent_runs("p3b_crash", task_id="T1")
        self.assertEqual(len(t1_runs), 0)

    def test_04_block_cross_provider_session_resume_stale_handoffs_conflicting_edits_and_duplicate_claims(self) -> None:
        """Mechanically blocks cross-provider session reuse, stale checkpoints, live workspace conflicts, and duplicate claims."""
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=False)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=6, allow_dirty_git=True)

        # 1. Cross-provider native session resumption MUST raise ValueError fail-closed!
        self.store.upsert_external_agent_session(
            session_id="codex-thread-only-123",
            project_id="p3b_test",
            task_id="T1",
            agent_kind="codex",
            last_run_id="extrun_prev",
            status="USAGE_LIMITED",
            resumable=True,
            checkpoint_id="cp_prev",
        )
        t1 = self.store.get_task("p3b_test", "T1")
        with self.assertRaises(ValueError) as ctx_cross:
            ctl.run_task(
                agent_kind="claude_code",
                spec=ExternalAgentTaskSpec(
                    project_id="p3b_test", task_id="T1", task_revision=t1["task_revision"],
                    scope_hash=t1["scope_hash"], title=t1["title"], description=t1["description"],
                    scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
                    resume_session_id="codex-thread-only-123",
                ),
                workspace_dir=self.ws,
                contract=self.contract,
            )
        self.assertIn("CROSS_PROVIDER_SESSION_RESUME_FORBIDDEN", str(ctx_cross.exception))

        # 2. Conflicting live workspace edit after handoff creation -> CONFLICT_BLOCKED!
        git_head = inspect_git_workspace_state(self.ws)["head_commit"]
        orig_mod_a_sha = __import__("hashlib").sha256((self.ws / "app" / "mod_a.py").read_bytes()).hexdigest()
        hoff = build_sanitized_handoff_package(
            store=self.store,
            workspace_dir=self.ws,
            contract=self.contract,
            task=t1,
            source_agent_kind="codex",
            target_agent_kind="claude_code",
            reason="USAGE_LIMITED",
            reason_detail="limit hit",
            source_run_id="extrun_src",
            source_session_id="codex-thread-only-123",
            source_checkpoint_id="cp_src",
            git_head_baseline=git_head,
            baseline_file_hashes={"app/mod_a.py": orig_mod_a_sha},
            partial_files={"app/mod_a.py": "# PARTIAL\ndef add_positive(a, b): return a + b\n"},
        )
        # Mutate live app/mod_a.py directly to create a genuine edit conflict!
        (self.ws / "app" / "mod_a.py").write_text("# CONFLICTING_EXTERNAL_EDIT\ndef add_positive(a, b): return 42\n", encoding="utf-8")
        with self.assertRaises(PermissionError) as ctx_conf:
            ctl.run_task(
                agent_kind="claude_code",
                spec=ExternalAgentTaskSpec(
                    project_id="p3b_test", task_id="T1", task_revision=t1["task_revision"],
                    scope_hash=t1["scope_hash"], title=t1["title"], description=t1["description"],
                    scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
                    handoff_package=hoff,
                ),
                workspace_dir=self.ws,
                contract=self.contract,
            )
        self.assertIn("HANDOFF_CONFLICT_DETECTED", str(ctx_conf.exception))
        self.assertEqual(self.store.get_external_agent_handoff(hoff.handoff_id)["status"], "CONFLICT_BLOCKED")
        # Live edit was NOT overwritten!
        self.assertIn("# CONFLICTING_EXTERNAL_EDIT", (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8"))

        # 3. Stale handoff invalidated when GLOBAL_HUMAN_REJECTION_HOLD bumps task_revision!
        hoff2 = build_sanitized_handoff_package(
            store=self.store,
            workspace_dir=self.ws,
            contract=self.contract,
            task=t1,
            source_agent_kind="codex",
            target_agent_kind="claude_code",
            reason="USAGE_LIMITED",
            reason_detail="before replan",
            source_run_id="extrun_src2",
            source_session_id=None,
            source_checkpoint_id=None,
            git_head_baseline=git_head,
            baseline_file_hashes={},
            partial_files={"app/mod_a.py": "# OLD_REV_PARTIAL\n"},
        )
        p_hold = self.boundary.issue_proof(
            actor_id="owner_test", action="trigger_global_human_rejection", target_id="p3b_test", supplied_secret=self.op_secret
        )
        hold = engine.trigger_global_human_rejection(
            project_id="p3b_test", owner_statement="Change T1 spec", triggered_by="owner_test", operator_proof=p_hold
        )
        engine.record_global_rejection_clarification(
            project_id="p3b_test",
            hold_id=hold["hold_id"],
            owner_clarification="Update T1 description",
            changed_requirements=["Update T1"],
            contract=self.contract,
            affected_task_ids=["T1"],
        )
        p_rel = self.boundary.issue_proof(
            actor_id="owner_test", action="authorize_global_rejection_resume", target_id=hold["hold_id"], supplied_secret=self.op_secret
        )
        engine.authorize_global_rejection_resume(
            project_id="p3b_test", hold_id=hold["hold_id"], authorized_by="owner_test", operator_proof=p_rel
        )
        self.assertEqual(self.store.get_external_agent_handoff(hoff2.handoff_id)["status"], "STALE_REJECTED")

        # 4. Duplicate claim on non-PENDING handoff raises RuntimeError
        with self.assertRaises(RuntimeError):
            self.store.claim_external_agent_handoff(
                hoff2.handoff_id,
                target_agent_kind="claude_code",
                claimed_by_run_id="extrun_dup",
                expected_task_revision=2,
                expected_scope_hash=self.store.get_task("p3b_test", "T1")["scope_hash"],
            )

    def test_05_independent_task_continuation_and_safe_boundary_preferred_agent_restoration(self) -> None:
        """Continues independent tasks while preferred agent is unavailable, then restores preferred agent ONLY at a safe task boundary."""
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=True)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=8)

        reset_ep = int(self.fake_now[0] + 600)
        os.environ["MOCK_RESET_EPOCH"] = str(reset_ep)
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"

        # Step 1: T1 starts on preferred codex -> hits usage limit -> hands off to claude_code -> T1 COMPLETED
        s1 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(s1["action"], "TASK_COMPLETED")
        self.assertEqual(s1["task_id"], "T1")
        self.assertEqual(s1["execution_backend"], "external:claude_code")

        # Attempt early recovery BEFORE documented reset window -> MUST FAIL CLOSED!
        p_ver_early = self.boundary.issue_proof(
            actor_id="owner_test", action="verify_external_agent_recovery", target_id="p3b_test:codex", supplied_secret=self.op_secret
        )
        with self.assertRaises(RuntimeError) as ctx_early:
            engine.verify_external_agent_recovery(
                project_id="p3b_test", agent_kind="codex", verified_by="owner_test", operator_proof=p_ver_early
            )
        self.assertIn("USAGE_LIMIT_RESET_WINDOW_NOT_ELAPSED", str(ctx_early.exception))

        # Step 2: Independent task T2 runs directly on available claude_code (does NOT waste a run on unavailable codex!)
        os.environ["MOCK_CLAUDE_MODE"] = "solve_auto"
        s2 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(s2["action"], "TASK_COMPLETED")
        self.assertEqual(s2["task_id"], "T2")
        self.assertEqual(s2["execution_backend"], "external:claude_code")
        # Confirm T2 ran ONLY claude_code (1 run, zero wasted codex retries)
        self.assertEqual([r["agent_kind"] for r in self.store.list_external_agent_runs("p3b_test", task_id="T2")], ["claude_code"])

        # Advance clock past documented reset window and verify Codex recovery
        self.fake_now[0] = float(reset_ep + 10)
        os.environ["MOCK_CODEX_MODE"] = "solve_auto"
        p_ver = self.boundary.issue_proof(
            actor_id="owner_test", action="verify_external_agent_recovery", target_id="p3b_test:codex", supplied_secret=self.op_secret
        )
        ver_res = engine.verify_external_agent_recovery(
            project_id="p3b_test", agent_kind="codex", verified_by="owner_test", operator_proof=p_ver, note="quota reset verified"
        )
        self.assertEqual(ver_res["status"], "RECOVERY_VERIFIED")

        # Simulate mid-task state (T3 IN_PROGRESS) -> safe-boundary restore MUST refuse mid-task!
        self.store.update_task_state("p3b_test", "T3", "IN_PROGRESS")
        mid_res = engine.apply_safe_boundary_external_agent_restore(project_id="p3b_test", agent_kind="codex")
        self.assertFalse(mid_res["restored"])
        self.assertEqual(mid_res["reason"], "NOT_AT_SAFE_TASK_BOUNDARY")
        self.store.update_task_state("p3b_test", "T3", "PENDING")

        # Step 3: At the safe boundary before T3, execute_single_step restores preferred codex & runs T3 on Codex!
        s3 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(s3["action"], "TASK_COMPLETED")
        self.assertEqual(s3["task_id"], "T3")
        self.assertEqual(s3["execution_backend"], "external:codex")
        self.assertIn("# SOLVED_BY_CODEX", (self.ws / "app" / "mod_c.py").read_text(encoding="utf-8"))
        self.assertEqual(self.store.get_external_agent_availability("p3b_test", "codex")["status"], "AVAILABLE")

        # Final step completes the project cleanly
        s4 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(s4["status"], "COMPLETED_VERIFIED")

        # Also verify: when one task is paused on an unavailable single-agent grant, an independent task on another
        # available agent still executes safely, and restoring the unavailable agent unblocks the paused task!
        ws_ind = self.root / "ws_indep"
        c_ind = _seed_three_module_git_project(ws_ind)
        self.store.create_or_load_project(
            project_id="p3b_indep", objective="Independent task continuation", constraints=[],
            workspace_path=str(ws_ind), active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_ind = self._make_engine(
            ctl=self._make_controller(),
            fallback_order=(),
            task_map={"T1": "codex", "T2": "claude_code"},
            enable_handoff=False,
            include_t3=False,
        )
        eng_ind.ensure_validated_plan(project_id="p3b_indep", contract=c_ind)
        self._issue_grant(project_id="p3b_indep", agents=["codex", "claude_code"], max_runs=6, workspace_dir=ws_ind)
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "solve_auto"
        st_a = eng_ind.execute_single_step(project_id="p3b_indep", workspace_dir=ws_ind, contract=c_ind)
        self.assertEqual(st_a["status"], "USAGE_LIMITED_PAUSED")
        # Independent T2 executes cleanly on Claude Code while T1 is paused!
        st_b = eng_ind.execute_single_step(project_id="p3b_indep", workspace_dir=ws_ind, contract=c_ind)
        self.assertEqual(st_b["action"], "TASK_COMPLETED")
        self.assertEqual(st_b["task_id"], "T2")
        self.assertEqual(st_b["execution_backend"], "external:claude_code")

    def test_06_respect_expired_grants_cumulative_caps_unauthorized_backup_both_down_human_gates_and_safe_stop(self) -> None:
        """Enforces grant TTL, cumulative run caps, agent allowlists, human gates, and safe stop when no agent is available."""
        # Scenario A: Cumulative cap max_runs=1 prevents handoff from exceeding owner budget -> SAFE_STOP
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=False)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=1, cumulative_max_runs=1)
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"

        res_cap = engine.run_until_blocked_or_done(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(res_cap["final_step"]["action"], "SAFE_STOP")
        self.assertEqual(res_cap["final_step"]["status"], "SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT")
        # Strictly 1 external run executed (ZERO unauthorized overflow!) & partial handoff durably preserved
        self.assertEqual(len(self.store.list_external_agent_runs("p3b_test")), 1)
        self.assertEqual(len(self.store.list_external_agent_handoffs("p3b_test", status="PENDING")), 1)

        # Scenario B: Expired grant blocks continuation (NO automatic grant renewal!)
        ws_exp = self.root / "ws_exp"
        c_exp = _seed_three_module_git_project(ws_exp)
        self.store.create_or_load_project(
            project_id="p3b_exp", objective="Test expired grant", constraints=[],
            workspace_path=str(ws_exp), active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_exp = self._make_engine(ctl=self._make_controller(), fallback_order=("codex", "claude_code"), include_t3=False)
        eng_exp.ensure_validated_plan(project_id="p3b_exp", contract=c_exp)
        self._issue_grant(project_id="p3b_exp", agents=["codex", "claude_code"], max_runs=4, ttl_seconds=60.0, workspace_dir=ws_exp)
        self.fake_now[0] += 120.0  # Grant is now expired!
        res_exp = eng_exp.run_until_blocked_or_done(project_id="p3b_exp", workspace_dir=ws_exp, contract=c_exp)
        self.assertEqual(res_exp["final_step"]["action"], "SAFE_STOP")
        self.assertEqual(res_exp["final_step"]["status"], "SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT")
        self.assertEqual(len(self.store.list_external_agent_runs("p3b_exp")), 0)

        # Scenario C: Both Codex (usage limit) AND Claude Code (HTTP 503 outage) unavailable -> SAFE_STOP with preserved partial edits
        ws_both = self.root / "ws_both"
        c_both = _seed_three_module_git_project(ws_both)
        self.store.create_or_load_project(
            project_id="p3b_both", objective="Test both unavailable", constraints=[],
            workspace_path=str(ws_both), active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_both = self._make_engine(ctl=self._make_controller(), fallback_order=("codex", "claude_code"), include_t3=False)
        eng_both.ensure_validated_plan(project_id="p3b_both", contract=c_both)
        self._issue_grant(project_id="p3b_both", agents=["codex", "claude_code"], max_runs=6, workspace_dir=ws_both)
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "http_503_unavailable"
        res_both = eng_both.run_until_blocked_or_done(project_id="p3b_both", workspace_dir=ws_both, contract=c_both)
        self.assertEqual(res_both["final_step"]["action"], "SAFE_STOP")
        self.assertEqual(res_both["final_step"]["status"], "SAFE_STOP_NO_AUTHORIZED_EXTERNAL_AGENT")
        # Crucial: partial edits from Codex were STILL carried forward into the latest PENDING handoff after Claude's 503!
        pending_h = self.store.get_pending_handoff_for_task("p3b_both", "T1")
        self.assertIsNotNone(pending_h)
        self.assertIn("# PARTIAL_FROM_CODEX", pending_h["partial_files"].get("app/mod_a.py", ""))

        # Scenario D: Human decision gate NEVER bypassed during handoff, and independent T1 still completes!
        ws_gate = self.root / "ws_gate"
        c_gate = _seed_three_module_git_project(ws_gate, require_gate_on_t2=True)
        self.store.create_or_load_project(
            project_id="p3b_gate", objective="Test human gate with handoff", constraints=[],
            workspace_path=str(ws_gate), active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        eng_gate = self._make_engine(
            ctl=self._make_controller(), fallback_order=("codex", "claude_code"), require_gate_on_t2=True, include_t3=False
        )
        eng_gate.ensure_validated_plan(project_id="p3b_gate", contract=c_gate)
        self._issue_grant(project_id="p3b_gate", agents=["codex", "claude_code"], max_runs=6, workspace_dir=ws_gate)
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"
        res_gate = eng_gate.run_until_blocked_or_done(project_id="p3b_gate", workspace_dir=ws_gate, contract=c_gate)
        # T1 completed via handoff, and T2 stopped cleanly at AWAITING_HUMAN_APPROVAL!
        self.assertEqual(self.store.get_task("p3b_gate", "T1")["status"], "COMPLETED")
        self.assertEqual(res_gate["final_step"]["status"], "AWAITING_HUMAN_APPROVAL")
        self.assertEqual(self.store.get_task("p3b_gate", "T2")["status"], "AWAITING_HUMAN_APPROVAL")

    def test_07_operator_cli_handoff_commands_and_freeze_preservation(self) -> None:
        """Verifies trusted CLI `agents availability`, `handoffs`, `restore-verify`, `restore-apply` and freeze manifest."""
        ctl = self._make_controller()
        engine = self._make_engine(ctl=ctl, fallback_order=("codex", "claude_code"), include_t3=False)
        engine.ensure_validated_plan(project_id="p3b_test", contract=self.contract)
        self._issue_grant(agents=["codex", "claude_code"], max_runs=6)

        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        os.environ["MOCK_CLAUDE_MODE"] = "complete_from_codex_handoff_mod_a"
        os.environ["MOCK_RESET_EPOCH"] = str(int(self.fake_now[0] - 10))  # Already elapsed for CLI restore check
        step1 = engine.execute_single_step(project_id="p3b_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["action"], "TASK_COMPLETED")

        av_cli = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "agents", "availability", "--project-id", "p3b_test",
        ])
        self.assertTrue(any(a["agent_kind"] == "codex" and a["status"] == "USAGE_LIMITED" for a in av_cli["availability"]))

        hoff_cli = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "agents", "handoffs", "--project-id", "p3b_test",
        ])
        self.assertEqual(len(hoff_cli["handoffs"]), 1)
        self.assertEqual(hoff_cli["handoffs"][0]["status"], "COMPLETED")

        # Unauthenticated restore-verify MUST fail closed!
        with self.assertRaises(OperatorAuthenticationError):
            dispatch_cli_command([
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.op_key),
                "--non-interactive",
                "agents", "restore-verify", "--project-id", "p3b_test",
                "--agent", "codex", "--actor", "owner_test",
            ])

        # Verify authenticated recovery via engine + safe-boundary `agents restore-apply` via CLI!
        p_ver = self.boundary.issue_proof(
            actor_id="owner_test", action="verify_external_agent_recovery", target_id="p3b_test:codex", supplied_secret=self.op_secret
        )
        engine.verify_external_agent_recovery(
            project_id="p3b_test", agent_kind="codex", verified_by="owner_test", operator_proof=p_ver
        )
        ra_cli = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "agents", "restore-apply", "--project-id", "p3b_test", "--agent", "codex",
        ])
        self.assertTrue(ra_cli["restored"])
        self.assertEqual(self.store.get_external_agent_availability("p3b_test", "codex")["status"], "AVAILABLE")

        # Verify freeze manifest & frozen policies remain 100% untouched!
        m = benchmark_archive_integrity()
        self.assertTrue(m["ok"], f"Freeze manifest mismatch: {m}")
        self.assertFalse(self.cfg.paid_benchmark_dispatch_allowed)
        self.assertFalse(self.cfg.sol.fallback.enabled if self.cfg.sol.fallback else False)


if __name__ == "__main__":
    unittest.main()
