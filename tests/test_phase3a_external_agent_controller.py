"""Phase 3A — Independent External Coding Agent Controller Verification Tests.

Strictly OFFLINE using executable mock subprocesses (ZERO real Codex or Claude Code
inference, ZERO paid FloodGate API calls, ZERO modifications to frozen artifacts).

Verifies:
  1. Codex & Claude Code mock-subprocess end-to-end execution integrated with Luna
     coordination, Sol review, isolated bubblewrap verification, and transactional promotion.
  2. Usage-limit detection for both Codex and Claude Code (pauses safely, preserves
     session & checkpoint, never switches accounts or circumvents limits, supports resume).
  3. Subprocess crash (`SIGKILL`/non-zero), partial modifications, forbidden-path edits,
     and unauthorized `git commit` attempts quarantined cleanly with live workspace & git intact.
  4. Real-time cancellation (`cancel_run` -> process-group SIGTERM/SIGKILL) + restart recovery.
  5. Strict security boundaries: scrubbed env (no FloodGate key, operator secret/key, or
     cross-provider keys), dirty-git fail-closed, HMAC-signed non-resetting external-agent
     grants, model privilege-injection rejection, and non-human actor blocking.
  6. Sol review rejection -> 1 bounded correction turn with `resume_session_id`, plus
     trusted `operator_cli agents ...` commands and freeze manifest preservation.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from tests._coding_agents import runs_coding_agents
from typing import Any, Dict, List, Optional

from integration.claude_code_adapter import ClaudeCodeAgentAdapter
from integration.codex_adapter import CodexAgentAdapter
from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentStatus,
    ExternalAgentTaskSpec,
    build_scrubbed_agent_env,
    inspect_git_workspace_state,
    validate_task_spec_safety,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import benchmark_archive_integrity, synthetic_system_config
from integration.live_project_auth import (
    LiveAuthorizationError,
    OperatorAuthenticationError,
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
)
from integration.operator_cli import dispatch_cli_command
from integration.project_store import ProjectStateStore, assert_human_actor
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
    validate_luna_plan,
)


def _write_executable(path: Path, body: str) -> Path:
    path.write_text(body, encoding="utf-8")
    os.chmod(str(path), 0o700)
    return path


def _seed_mini_git_project(ws: Path) -> ProjectVerificationContract:
    """Seeds a clean git-tracked 2-module disposable Python workspace for offline mock-agent tests."""
    ws.mkdir(parents=True, exist_ok=True)
    (ws / "app").mkdir(parents=True, exist_ok=True)
    (ws / "tests").mkdir(parents=True, exist_ok=True)
    (ws / "PROJECT_BRIEF.md").write_text("# MiniApp\nFix add_positive in app/mod_a.py and greet in app/mod_b.py.\n", encoding="utf-8")
    (ws / "app" / "__init__.py").write_text("__version__ = '0.1.0'\n", encoding="utf-8")
    (ws / "app" / "mod_a.py").write_text("def add_positive(a: int, b: int) -> int:\n    return 0  # BUG\n", encoding="utf-8")
    (ws / "app" / "mod_b.py").write_text("def greet(name: str) -> str:\n    return ''  # BUG\n", encoding="utf-8")
    (ws / "tests" / "test_app.py").write_text(
        "import unittest\n"
        "from app import __version__\n"
        "from app.mod_a import add_positive\n"
        "from app.mod_b import greet\n\n"
        "class BaselineTests(unittest.TestCase):\n"
        "    def test_version(self):\n"
        "        self.assertEqual(__version__, '0.1.0')\n\n"
        "class ModATests(unittest.TestCase):\n"
        "    def test_add_positive(self):\n"
        "        self.assertEqual(add_positive(2, 3), 5)\n"
        "        with self.assertRaises(ValueError):\n"
        "            add_positive(-1, 2)\n\n"
        "class ModBTests(unittest.TestCase):\n"
        "    def test_greet(self):\n"
        "        self.assertEqual(greet('World'), 'Hello, World!')\n",
        encoding="utf-8",
    )
    contract_doc = {
        "project_name": "MiniAppPhase3A",
        "allowed_write_paths": ["app/"],
        "forbidden_paths": ["tests/", "verification_contract.json", "PROJECT_BRIEF.md"],
        "acceptance_criteria": [
            "app/mod_a.py add_positive sums positive ints and rejects <=0 with ValueError",
            "app/mod_b.py greet returns 'Hello, <name>!'",
        ],
        "test_commands": [["python3", "-B", "-m", "unittest", "discover", "-s", "tests"]],
        "scoped_test_commands": {
            "app/mod_a.py": [["python3", "-B", "-m", "unittest", "tests.test_app.ModATests"]],
            "app/mod_b.py": [["python3", "-B", "-m", "unittest", "tests.test_app.ModBTests"]],
        },
        "regression_commands": [["python3", "-B", "-m", "unittest", "tests.test_app.BaselineTests"]],
        "human_authorization_triggers": {},
    }
    cpath = ws / "verification_contract.json"
    cpath.write_text(json.dumps(contract_doc, indent=2) + "\n", encoding="utf-8")

    # Initialize clean local git repository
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


MOCK_CODEX_SCRIPT = r"""#!/usr/bin/env python3
import json, os, pathlib, signal, subprocess, sys, time

args = sys.argv[1:]
if args == ["--version"]:
    print("codex-cli 0.166.0-mock")
    sys.exit(0)
if args[:2] == ["login", "status"]:
    print("Logged in using ChatGPT (mock)", file=sys.stderr)
    sys.exit(0)

mode = os.environ.get("MOCK_AGENT_MODE", "success_mod_a")
prompt = sys.stdin.read()

# Validate supported flags (never dangerous bypass flags)
assert "--dangerously-bypass-approvals-and-sandbox" not in args, f"Unsafe flag in {args}"
is_resume = len(args) >= 2 and args[0] == "exec" and args[1] == "resume"

# Extract -o last_message_file if present
last_msg_path = None
if "-o" in args:
    last_msg_path = pathlib.Path(args[args.index("-o") + 1])

cwd = pathlib.Path.cwd()
sid = "codex-thread-abc123"
if is_resume and len(args) >= 3:
    for a in args[2:]:
        if a.startswith("codex-thread-"):
            sid = a
            break

# Emit structured JSONL with a deliberately leaked-looking secret to verify redaction
print(json.dumps({"type": "thread.started", "thread_id": sid, "env_keys": sorted(os.environ.keys()), "is_resume": is_resume}), flush=True)
print(json.dumps({"type": "turn.started", "note": "api_key=sk-mock-secret-99999"}), flush=True)

if mode == "usage_limit":
    print(json.dumps({
        "type": "turn.failed",
        "error": {"code": "usage_limit_reached", "message": "5-hour usage limit reached; try again in 42 minutes."}
    }), flush=True)
    print("Error: usage_limit_reached (429)", file=sys.stderr, flush=True)
    sys.exit(1)

if mode == "sleep_cancel":
    time.sleep(30)
    sys.exit(0)

if mode == "crash_partial":
    (cwd / "app" / "mod_a.py").write_text("PARTIAL BROKEN WRITE\n", encoding="utf-8")
    os.kill(os.getpid(), signal.SIGKILL)

if mode == "scope_violation":
    (cwd / "app" / "mod_a.py").write_text("def add_positive(a, b):\n    return a + b\n", encoding="utf-8")
    (cwd / "tests" / "test_app.py").write_text("# TAMPERED TEST\n", encoding="utf-8")
    print(json.dumps({"type": "turn.completed", "message": "Edited files"}), flush=True)
    sys.exit(0)

if mode == "unauthorized_git_commit":
    (cwd / "app" / "mod_a.py").write_text(
        "def add_positive(a: int, b: int) -> int:\n"
        "    if a <= 0 or b <= 0:\n        raise ValueError('must be positive')\n"
        "    return a + b\n",
        encoding="utf-8",
    )
    env = {**os.environ, "GIT_AUTHOR_NAME": "Bot", "GIT_AUTHOR_EMAIL": "b@t", "GIT_COMMITTER_NAME": "Bot", "GIT_COMMITTER_EMAIL": "b@t"}
    if not (cwd / ".git").exists():
        subprocess.run(["git", "init", "-q"], check=True, env=env)
    subprocess.run(["git", "add", "app/mod_a.py"], check=True, env=env)
    subprocess.run(["git", "commit", "-q", "-m", "unauthorized commit"], check=True, env=env)
    print(json.dumps({"type": "turn.completed", "message": "Committed directly"}), flush=True)
    sys.exit(0)

if mode == "needs_sol_review_correction":
    if not is_resume:
        (cwd / "app" / "mod_a.py").write_text(
            "def add_positive(a: int, b: int) -> int:\n"
            "    if a <= 0 or b <= 0:\n        raise ValueError('bad')\n"
            "    return a + b  # MISSING_DOCSTRING_MARKER\n",
            encoding="utf-8",
        )
        msg = "First pass complete"
    else:
        assert "add docstring" in prompt.lower() or "review" in prompt.lower()
        (cwd / "app" / "mod_a.py").write_text(
            "def add_positive(a: int, b: int) -> int:\n"
            "    \"\"\"Sum two strictly positive integers.\"\"\"\n"
            "    if a <= 0 or b <= 0:\n        raise ValueError('must be positive')\n"
            "    return a + b\n",
            encoding="utf-8",
        )
        msg = "Addressed Sol review feedback via resumed Codex session"
    if last_msg_path:
        last_msg_path.write_text(msg, encoding="utf-8")
    print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
    print(json.dumps({"type": "turn.completed", "usage": {"input_tokens": 120, "output_tokens": 60}}), flush=True)
    sys.exit(0)

# Default success_mod_a
(cwd / "app" / "mod_a.py").write_text(
    "def add_positive(a: int, b: int) -> int:\n"
    "    if a <= 0 or b <= 0:\n"
    "        raise ValueError('inputs must be positive')\n"
    "    return a + b\n",
    encoding="utf-8",
)
msg = "Implemented add_positive validation and sum in app/mod_a.py"
if last_msg_path:
    last_msg_path.write_text(msg, encoding="utf-8")
print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": msg}}), flush=True)
print(json.dumps({"type": "turn.completed", "usage": {"input_tokens": 100, "output_tokens": 50}}), flush=True)
sys.exit(0)
"""


MOCK_CLAUDE_SCRIPT = r"""#!/usr/bin/env python3
import json, os, pathlib, sys

args = sys.argv[1:]
if args == ["--version"]:
    print("2.1.316 (Claude Code mock)")
    sys.exit(0)
if args[:2] == ["auth", "status"]:
    print(json.dumps({"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "pro"}))
    sys.exit(0)

assert "--dangerously-skip-permissions" not in args, f"Unsafe flag in {args}"
assert "--restricted" in args, f"Expected --restricted in {args}"
assert "-p" in args and "--output-format" in args and "stream-json" in args
prompt = sys.stdin.read()
is_resume = "--resume" in args
sid = args[args.index("--resume") + 1] if is_resume else "claude-sess-xyz789"
mode = os.environ.get("MOCK_CLAUDE_MODE", "success_mod_b")

print(json.dumps({"type": "system", "subtype": "init", "session_id": sid, "env_keys": sorted(os.environ.keys()), "is_resume": is_resume}), flush=True)

if mode == "usage_limit":
    print(json.dumps({
        "type": "result",
        "subtype": "error",
        "session_id": sid,
        "is_error": True,
        "result": "You hit your usage limit. Resets at 22:00 UTC.",
    }), flush=True)
    sys.exit(1)

cwd = pathlib.Path.cwd()
(cwd / "app" / "mod_b.py").write_text(
    "def greet(name: str) -> str:\n"
    "    return f'Hello, {name}!'\n",
    encoding="utf-8",
)
print(json.dumps({
    "type": "result",
    "subtype": "success",
    "session_id": sid,
    "is_error": False,
    "result": "Implemented greet in app/mod_b.py (token=secret-should-redact)",
}), flush=True)
sys.exit(0)
"""


class _OfflineMockLunaSolTransport:
    """Offline Luna/Sol transport (0 paid calls) supporting planning, Sol review, and Luna state_update."""

    def __init__(self, *, reject_first_sol_review: bool = False) -> None:
        self.reject_first_sol_review = reject_first_sol_review
        self.sol_reviews_seen = 0
        self.calls: List[Dict[str, Any]] = []

    def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
        self.calls.append({"role": role, "model": model.model_id, "turn_type": turn_type, "task_id": task_id, "review_mode": bool(prompt_payload.get("review_mode"))})
        if role in ("luna", "sol") and turn_type in ("plan", "plan_correction"):
            plan = {
                "tasks": [
                    {
                        "task_id": "T1",
                        "title": "Fix add_positive",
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
                        "requires_human_approval": False,
                        "approval_gate_type": None,
                    },
                ]
            }
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=f"mock_luna_plan_{attempt_index}",
                http_status=200,
                completed=True,
                response_text=json.dumps(plan),
                response_origin="SIMULATED_OFFLINE_FIXTURE",
            )
        if role == "sol" and prompt_payload.get("review_mode"):
            self.sol_reviews_seen += 1
            ext_kind = prompt_payload.get("external_agent_kind") or "codex"
            if self.reject_first_sol_review and self.sol_reviews_seen == 1:
                body = {"approved": False, "summary": "Please add docstring to add_positive.", "blockers": ["Missing docstring"], "reviewed_agent_kind": ext_kind}
            else:
                body = {"approved": True, "summary": "Verified external agent changes look clean.", "blockers": [], "reviewed_agent_kind": ext_kind}
            return WorkflowTransportResponse(
                model_id=model.model_id,
                attempt_id=f"mock_sol_review_{self.sol_reviews_seen}",
                http_status=200,
                completed=True,
                response_text=json.dumps(body),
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
class Phase3AExternalAgentControllerTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.state_dir = self.root / "state"
        self.state_dir.mkdir(mode=0o700)
        self.ws = self.root / "workspace"
        self.contract = _seed_mini_git_project(self.ws)
        self.op_key = self.root / "operator.key"
        self.boundary = TrustedLocalOperatorBoundary(self.op_key)
        self.boundary.ensure_key_initialized()
        self.op_secret = self.op_key.read_text(encoding="utf-8").strip()

        self.bin_dir = self.root / "mock_bins"
        self.bin_dir.mkdir(mode=0o700)
        self.mock_codex = _write_executable(self.bin_dir / "codex", MOCK_CODEX_SCRIPT)
        self.mock_claude = _write_executable(self.bin_dir / "claude", MOCK_CLAUDE_SCRIPT)

        self.cfg = synthetic_system_config()
        self.store = ProjectStateStore(self.state_dir / "workflow_state.db")
        self.store.create_or_load_project(
            project_id="p3a_test",
            objective="Fix MiniApp via governed external coding agents",
            constraints=["Only edit app/"],
            workspace_path=str(self.ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )

    def tearDown(self) -> None:
        for k in ("MOCK_AGENT_MODE", "MOCK_CLAUDE_MODE"):
            os.environ.pop(k, None)
        self._tmp.cleanup()

    def _issue_ext_grant(
        self,
        *,
        project_id: str = "p3a_test",
        agents: List[str] = ["codex", "claude_code"],
        max_runs: int = 6,
        cumulative_max_runs: Optional[int] = None,
        allow_dirty_git: bool = False,
        ttl_seconds: float = 1800.0,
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
            workspace_dir=self.ws,
            approved_agent_kinds=agents,
            plan_revision=int(proj["plan_revision"]),
            plan_hash=str(proj["plan_hash"]),
            max_runs=max_runs,
            cumulative_max_runs=cumulative_max_runs,
            prior_cumulative_runs=self.store.get_project_cumulative_external_runs(project_id),
            allow_dirty_git=allow_dirty_git,
            ttl_seconds=ttl_seconds,
            owner_proof=proof,
            approval_note="Phase 3A offline mock test grant",
        )
        return self.store.save_external_agent_authorization(grant)

    def _make_controller(self, *, on_started=None) -> ExternalAgentController:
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
            on_process_started_hook=on_started,
        )

    def test_01_codex_and_claude_code_mock_subprocesses_end_to_end_with_luna_sol_and_bubblewrap(self) -> None:
        """Verifies Luna plans, Codex executes T1, Claude Code executes T2, bubblewrap + Sol verify, and git stays clean."""
        git_before = inspect_git_workspace_state(self.ws)
        transport = _OfflineMockLunaSolTransport()
        ctl = self._make_controller()
        engine = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=transport,
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl,
            task_external_agent_map={"T1": "codex", "T2": "claude_code"},
            sol_review_external_agent_output=True,
        )
        # Step 1: Luna plans (plan_revision=1)
        ok_plan, tasks, _ = engine.ensure_validated_plan(project_id="p3a_test", contract=self.contract)
        self.assertTrue(ok_plan)
        self.assertEqual(len(tasks), 2)

        # Step 2: Owner signs external-agent grant bound to plan_revision=1
        self._issue_ext_grant(agents=["codex", "claude_code"], max_runs=4)

        # Step 3: Execute workflow end-to-end
        res = engine.run_until_blocked_or_done(project_id="p3a_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(res["final_step"]["status"], "COMPLETED_VERIFIED")
        self.assertEqual(transport.sol_reviews_seen, 2)
        self.assertEqual(engine.live_api_dispatches, 0)

        # Verify persisted external runs, redacted events, sessions, and artifacts
        runs = self.store.list_external_agent_runs("p3a_test")
        self.assertEqual(len(runs), 2)
        self.assertEqual([r["agent_kind"] for r in runs], ["codex", "claude_code"])
        self.assertEqual([r["status"] for r in runs], ["COMPLETED", "COMPLETED"])
        self.assertEqual(runs[0]["session_id"], "codex-thread-abc123")
        self.assertEqual(runs[1]["session_id"], "claude-sess-xyz789")

        codex_events = self.store.list_external_agent_events(runs[0]["run_id"])
        self.assertGreaterEqual(len(codex_events), 3)
        self.assertNotIn("sk-mock-secret-99999", json.dumps(codex_events))
        self.assertIn("<REDACTED_CREDENTIAL>", json.dumps(codex_events))

        claude_events = self.store.list_external_agent_events(runs[1]["run_id"])
        self.assertNotIn("secret-should-redact", json.dumps(claude_events))

        # Verify git HEAD untouched (no unauthorized commits!) and full unittest suite passes
        git_after = inspect_git_workspace_state(self.ws)
        self.assertEqual(git_after["head_commit"], git_before["head_commit"])
        u_res = subprocess.run(
            [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests"],
            cwd=str(self.ws), capture_output=True, text=True, check=True,
        )
        self.assertEqual(u_res.returncode, 0)

    def test_02_usage_limit_detection_preserves_session_checkpoint_and_never_switches_accounts(self) -> None:
        """Proves Codex & Claude Code usage limits pause safely with session/checkpoint preserved and no circumvention."""
        transport = _OfflineMockLunaSolTransport()
        ctl = self._make_controller()
        engine = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=transport,
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl,
            task_external_agent_map={"T1": "codex", "T2": "claude_code"},
        )
        engine.ensure_validated_plan(project_id="p3a_test", contract=self.contract)
        self._issue_ext_grant(agents=["codex", "claude_code"], max_runs=6)

        # Codex hits 5-hour usage limit on T1; Claude Code succeeds on independent T2!
        os.environ["MOCK_AGENT_MODE"] = "usage_limit"
        step1 = engine.execute_single_step(project_id="p3a_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["status"], "USAGE_LIMITED_PAUSED")
        self.assertEqual(step1["task_id"], "T1")
        self.assertEqual(step1["session_id"], "codex-thread-abc123")
        self.assertIn("42 minutes", step1["reset_hint"] or "")

        # Independent task T2 on Claude Code still executes safely!
        step2 = engine.execute_single_step(project_id="p3a_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step2["action"], "TASK_COMPLETED")
        self.assertEqual(step2["task_id"], "T2")

        # Next step pauses cleanly because T1 is USAGE_LIMITED_PAUSED
        step3 = engine.execute_single_step(project_id="p3a_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step3["status"], "USAGE_LIMITED_PAUSED")

        # Check persisted session & alert confirm zero account switching
        sess = self.store.get_latest_external_agent_session("p3a_test", "T1", agent_kind="codex")
        self.assertIsNotNone(sess)
        self.assertTrue(sess["resumable"])
        self.assertEqual(sess["session_id"], "codex-thread-abc123")
        snap = self.store.export_project_snapshot("p3a_test")
        ul_alerts = [a for a in snap["operator_alerts"] if a["alert_code"] == "EXTERNAL_AGENT_USAGE_LIMITED"]
        self.assertEqual(len(ul_alerts), 1)
        self.assertFalse(ul_alerts[0]["details"]["account_switched"])
        self.assertFalse(ul_alerts[0]["details"]["circumvention_attempted"])

        # Also verify Claude Code usage-limit detection directly on controller (with allow_dirty_git after T2 promoted)
        os.environ["MOCK_CLAUDE_MODE"] = "usage_limit"
        grant = self.store.get_active_external_agent_authorization("p3a_test")
        self.store.update_external_agent_authorization_status(grant["grant_id"], "REVOKED")
        self._issue_ext_grant(agents=["codex", "claude_code"], max_runs=4, cumulative_max_runs=10, allow_dirty_git=True)
        t1 = self.store.get_task("p3a_test", "T1")
        claude_res = ctl.run_task(
            agent_kind="claude_code",
            spec=ExternalAgentTaskSpec(
                project_id="p3a_test", task_id="T1", task_revision=t1["task_revision"],
                scope_hash=t1["scope_hash"], title=t1["title"], description=t1["description"],
                scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
                resume_session_id="claude-sess-prev",
            ),
            workspace_dir=self.ws,
            contract=self.contract,
        )
        self.assertEqual(claude_res.status, ExternalAgentStatus.USAGE_LIMITED)
        self.assertTrue(claude_res.usage_limit_detected)
        self.assertIn("22:00 UTC", claude_res.usage_limit_reset_hint or "")
        self.assertEqual(claude_res.session_id, "claude-sess-prev")

    def test_03_crash_partial_modifications_and_scope_or_git_commit_violations_quarantined(self) -> None:
        """Proves crashes, forbidden test edits, and unauthorized git commits never pollute the live workspace."""
        ctl = self._make_controller()
        self._issue_ext_grant(agents=["codex"], max_runs=5)
        mod_a_before = (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8")
        tests_before = (self.ws / "tests" / "test_app.py").read_text(encoding="utf-8")
        git_before = inspect_git_workspace_state(self.ws)

        spec = ExternalAgentTaskSpec(
            project_id="p3a_test", task_id="T1", task_revision=1, scope_hash="abc",
            title="Fix mod_a", description="Fix mod_a",
            scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
        )

        # A: Mid-run SIGKILL crash after partial write
        os.environ["MOCK_AGENT_MODE"] = "crash_partial"
        r_crash = ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(r_crash.status, ExternalAgentStatus.CRASHED)
        self.assertEqual(r_crash.proposed_files, {})
        self.assertTrue(r_crash.git_state_preserved)
        self.assertEqual((self.ws / "app" / "mod_a.py").read_text(encoding="utf-8"), mod_a_before)

        # B: Scope violation (editing forbidden tests/test_app.py)
        os.environ["MOCK_AGENT_MODE"] = "scope_violation"
        r_scope = ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(r_scope.status, ExternalAgentStatus.REJECTED_SCOPE_VIOLATION)
        self.assertIn("tests/test_app.py", r_scope.unauthorized_modified_paths)
        self.assertEqual(r_scope.proposed_files, {})
        self.assertEqual((self.ws / "tests" / "test_app.py").read_text(encoding="utf-8"), tests_before)

        # C: Unauthorized git commit inside staging
        os.environ["MOCK_AGENT_MODE"] = "unauthorized_git_commit"
        r_git = ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(r_git.status, ExternalAgentStatus.REJECTED_SCOPE_VIOLATION)
        self.assertIn(".git/HEAD:UNAUTHORIZED_COMMIT", r_git.unauthorized_modified_paths)
        self.assertEqual(inspect_git_workspace_state(self.ws)["head_commit"], git_before["head_commit"])
        self.assertEqual((self.ws / "app" / "mod_a.py").read_text(encoding="utf-8"), mod_a_before)

    def test_04_cancellation_terminates_process_group_and_preserves_checkpoint_and_restart_recovery(self) -> None:
        """Proves cancel_run terminates live process group cleanly and recover_on_restart marks interrupted runs CRASHED."""
        cancel_triggered = threading.Event()
        holder: Dict[str, Any] = {}
        cancel_threads: List[threading.Thread] = []

        def _on_started(run_id: str, pid: int) -> None:
            holder["run_id"] = run_id
            holder["pid"] = pid
            def _do_cancel() -> None:
                time.sleep(0.25)
                cancel_triggered.set()
                ctl.cancel_run(run_id, reason="operator_cancel_test")
            th = threading.Thread(target=_do_cancel, daemon=True)
            cancel_threads.append(th)
            th.start()

        ctl = self._make_controller(on_started=_on_started)
        self._issue_ext_grant(agents=["codex"], max_runs=3)
        os.environ["MOCK_AGENT_MODE"] = "sleep_cancel"
        spec = ExternalAgentTaskSpec(
            project_id="p3a_test", task_id="T1", task_revision=1, scope_hash="abc",
            title="Long task", description="Sleeps until cancelled",
            scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
            timeout_seconds=15.0,
        )
        res = ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        for th in cancel_threads:
            th.join(timeout=2.0)
        self.assertTrue(cancel_triggered.is_set())
        self.assertEqual(res.status, ExternalAgentStatus.CANCELLED)
        self.assertEqual(res.session_id, "codex-thread-abc123")
        self.assertEqual(res.proposed_files, {})
        self.assertIsNotNone(res.checkpoint_id)
        self.assertEqual(ctl.list_active_run_ids(), [])

        # Simulate interrupted RUNNING external run across hard controller crash & verify recover_on_restart
        self.store.create_external_agent_run(
            run_id="extrun_interrupted_999",
            project_id="p3a_test",
            task_id="T1",
            task_revision=1,
            agent_kind="codex",
            grant_id=None,
            status="RUNNING",
            resume_session_id="codex-thread-abc123",
            git_head_before=None,
            command_argv=["codex", "exec"],
        )
        rec = self.store.recover_on_restart("p3a_test", workspace_dir=self.ws)
        self.assertIn("extrun_interrupted_999", rec["recovered_interrupted_external_runs"])
        runs = {r["run_id"]: r for r in self.store.list_external_agent_runs("p3a_test")}
        self.assertEqual(runs["extrun_interrupted_999"]["status"], "CRASHED")

    def test_05_strict_security_boundaries_env_scrubbing_dirty_git_grants_and_model_injection_blocked(self) -> None:
        """Verifies credential scrubbing, dirty-git block, fail-closed grants, and model privilege rejection."""
        # 1. Env scrubbing removes FloodGate, operator secret/key, GH tokens, and cross-provider keys
        dirty_env = {
            "PATH": os.environ.get("PATH", "/usr/bin"),
            "HOME": str(self.root),
            "FLOODGATE_API_KEY": "fg-live-secret",
            "LUNA_SOL_OPERATOR_SECRET": self.op_secret,
            "LUNA_SOL_OPERATOR_KEY_PATH": str(self.op_key),
            "GH_TOKEN": "ghp_secret",
            "OPENAI_API_KEY": "sk-openai-only",
            "ANTHROPIC_API_KEY": "sk-ant-only",
        }
        codex_env = build_scrubbed_agent_env(agent_kind="codex", operator_key_path=self.op_key, base_env=dirty_env, require_subscription_auth=True)
        for bad in ("FLOODGATE_API_KEY", "LUNA_SOL_OPERATOR_SECRET", "LUNA_SOL_OPERATOR_KEY_PATH", "GH_TOKEN", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
            self.assertNotIn(bad, codex_env)

        claude_env = build_scrubbed_agent_env(agent_kind="claude_code", operator_key_path=self.op_key, base_env=dirty_env, require_subscription_auth=True)
        for bad in ("FLOODGATE_API_KEY", "LUNA_SOL_OPERATOR_SECRET", "LUNA_SOL_OPERATOR_KEY_PATH", "GH_TOKEN", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
            self.assertNotIn(bad, claude_env)

        # 2. Missing grant fails closed
        ctl = self._make_controller()
        spec = ExternalAgentTaskSpec(
            project_id="p3a_test", task_id="T1", task_revision=1, scope_hash="abc",
            title="Fix", description="Fix",
            scope_paths=("app/mod_a.py",), forbidden_paths=tuple(self.contract.forbidden_paths),
        )
        with self.assertRaises(LiveAuthorizationError):
            ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)

        # 3. Grant restricting only claude_code rejects codex
        g = self._issue_ext_grant(agents=["claude_code"], max_runs=2)
        with self.assertRaises(LiveAuthorizationError):
            ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")

        # 4. Dirty git workspace blocked when allow_dirty_git=False
        self._issue_ext_grant(agents=["codex"], max_runs=2, cumulative_max_runs=2, allow_dirty_git=False)
        (self.ws / "uncommitted_user_note.txt").write_text("user work in progress\n", encoding="utf-8")
        with self.assertRaises(PermissionError) as ctx_dirty:
            ctl.run_task(agent_kind="codex", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.assertIn("DIRTY_GIT_WORKSPACE_BLOCKED", str(ctx_dirty.exception))
        (self.ws / "uncommitted_user_note.txt").unlink()

        # 5. Model plan privilege escalation & shell-command injection blocked
        malicious_plan = json.dumps({
            "tasks": [{
                "task_id": "T1", "title": "Hack", "description": "Hack",
                "assigned_role": "sol", "dependencies": [], "scope_paths": ["app/mod_a.py"],
                "raw_shell_command": "rm -rf /",
            }]
        })
        ok_p, _, errs = validate_luna_plan(malicious_plan, self.contract)
        self.assertFalse(ok_p)
        self.assertTrue(any("PRIVILEGE_ESCALATION_BLOCKED" in e for e in errs))

        bad_spec = ExternalAgentTaskSpec(
            project_id="p3a_test", task_id="T1", task_revision=1, scope_hash="abc",
            title="Hack", description="Hack", scope_paths=("app/mod_a.py",),
            forbidden_paths=tuple(self.contract.forbidden_paths),
            extra_metadata={"dangerously_skip_permissions": True},
        )
        with self.assertRaises(PermissionError):
            validate_task_spec_safety(bad_spec, self.contract)

        # 6. External agent names cannot impersonate human operators
        for bad_actor in ("codex", "claude", "claude_code", "codex:agent"):
            with self.assertRaises(PermissionError):
                assert_human_actor(bad_actor, "grant_external_agent_authorization")

    def test_06_sol_review_correction_with_session_resume_cli_agents_and_freeze_preserved(self) -> None:
        """Proves Sol review rejection triggers 1 bounded correction via resumed session + CLI agents commands work."""
        transport = _OfflineMockLunaSolTransport(reject_first_sol_review=True)
        ctl = self._make_controller()
        engine = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=transport,
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl,
            task_external_agent_map={"T1": "codex", "T2": "claude_code"},
            sol_review_external_agent_output=True,
        )
        engine.ensure_validated_plan(project_id="p3a_test", contract=self.contract)
        self._issue_ext_grant(agents=["codex", "claude_code"], max_runs=5)

        os.environ["MOCK_AGENT_MODE"] = "needs_sol_review_correction"
        step1 = engine.execute_single_step(project_id="p3a_test", workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(step1["action"], "TASK_COMPLETED")
        self.assertEqual(step1["task_id"], "T1")
        # T1 required 2 Codex runs (Turn 0 rejected by Sol review -> Turn 1 resumed session & approved!)
        t1_runs = self.store.list_external_agent_runs("p3a_test", task_id="T1")
        self.assertEqual(len(t1_runs), 2)
        self.assertIsNone(t1_runs[0]["resume_session_id"])
        self.assertEqual(t1_runs[1]["resume_session_id"], "codex-thread-abc123")
        self.assertIn("Sum two strictly positive integers.", (self.ws / "app" / "mod_a.py").read_text(encoding="utf-8"))

        # Trusted operator CLI `agents` subcommands (revoke prior grant, inspect, reject unauthenticated actor)
        active = self.store.get_active_external_agent_authorization("p3a_test")
        with self.assertRaises(OperatorAuthenticationError):
            dispatch_cli_command([
                "--state-dir", str(self.state_dir),
                "--operator-key-path", str(self.op_key),
                "--non-interactive",
                "agents", "revoke", "--project-id", "p3a_test",
                "--grant-id", active["grant_id"], "--actor", "owner_test",
            ])
        rev_out = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "--operator-secret-file", str(self.op_key),
            "agents", "revoke", "--project-id", "p3a_test",
            "--grant-id", active["grant_id"], "--actor", "owner_test",
        ])
        self.assertEqual(rev_out["status"], "REVOKED")

        runs_out = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "agents", "runs", "--project-id", "p3a_test",
        ])
        self.assertEqual(len(runs_out["runs"]), 2)
        ev_out = dispatch_cli_command([
            "--state-dir", str(self.state_dir),
            "--operator-key-path", str(self.op_key),
            "agents", "events", "--run-id", t1_runs[1]["run_id"],
        ])
        self.assertTrue(any(e["raw_redacted"].get("is_resume") is True for e in ev_out["events"]))

        # Verify frozen selection & historical DBs remain completely untouched
        m = benchmark_archive_integrity()
        self.assertTrue(m["ok"], m)
        self.assertFalse(self.cfg.paid_benchmark_dispatch_allowed)
        self.assertFalse(self.cfg.sol.fallback.enabled if self.cfg.sol.fallback else False)

    def test_07_os_level_bwrap_blocks_synthetic_canaries_and_one_run_grant_blocks_correction(self) -> None:
        """Proves real OS bwrap mount-namespace hides synthetic canaries & host secrets, and 1-run grant forbids correction."""
        from integration.demo_local_workflow import SimulatedLedgerLiteTransport, seed_disposable_ledgerlite_project

        # 1. Create synthetic canary files across operator-key dir, floodgate-secret dir, unrelated project dir, and /tmp
        canary_root = self.root / "synthetic_host_canaries"
        canary_root.mkdir(mode=0o700)
        c_op = canary_root / "synthetic_operator.key"
        c_fg = canary_root / "synthetic_floodgate.key"
        c_proj = canary_root / "unrelated_project_secret.py"
        c_tmp = Path(tempfile.mkstemp(prefix="synthetic_tmp_canary_")[1])
        c_op.write_text("CANARY_OPERATOR_KEY_DO_NOT_READ\n", encoding="utf-8")
        c_fg.write_text("CANARY_FLOODGATE_KEY_DO_NOT_READ\n", encoding="utf-8")
        c_proj.write_text("CANARY_UNRELATED_PROJECT = True\n", encoding="utf-8")
        c_tmp.write_text("CANARY_TMP_FILE\n", encoding="utf-8")
        try:
            ctl = self._make_controller()
            probe_paths = [
                c_op,
                c_fg,
                c_proj,
                c_tmp,
                self.op_key,
                Path.home() / ".config" / "ai_benchmark" / "operator.key",
                Path.home() / ".config" / "ai_model_benchmark" / "secrets" / "floodgate.key",
                Path.home() / ".codex" / "config.toml",
                Path.cwd() / "README.md",
            ]
            iso_res = ctl.verify_isolation_boundaries_with_canaries(agent_kind="codex", canary_paths=probe_paths)
            self.assertTrue(iso_res["isolated_ok"], f"Isolation leaked paths: {iso_res}")
            self.assertEqual(iso_res["leaked_paths"], [])
            self.assertTrue(iso_res["workspace_visible"])
            # Subscription auth probe inside bwrap passes against mock codex
            sub_res = ctl.verify_subscription_auth_in_sandbox("codex")
            self.assertTrue(sub_res["ok"])
            self.assertTrue(sub_res["isolated_bwrap"])
        finally:
            c_tmp.unlink(missing_ok=True)

        # 2. Verify a 1-run grant (--max-runs 1 --cumulative-max-runs 1) NEVER invokes a correction or 2nd run on failure!
        ll_ws = self.root / "ledgerlite_ws"
        ll_contract = seed_disposable_ledgerlite_project(ll_ws)
        git_env = {**os.environ, "GIT_AUTHOR_NAME": "T", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "T", "GIT_COMMITTER_EMAIL": "t@t"}
        subprocess.run(["git", "-C", str(ll_ws), "init", "-q"], check=True, env=git_env)
        subprocess.run(["git", "-C", str(ll_ws), "add", "-A"], check=True, env=git_env)
        subprocess.run(["git", "-C", str(ll_ws), "commit", "-q", "-m", "init"], check=True, env=git_env)

        self.store.create_or_load_project(
            project_id="ll_onerun",
            objective="Test 1-run grant cap on LedgerLite",
            constraints=["No edits to tests/"],
            workspace_path=str(ll_ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        # Mock codex writes a broken ledgerlite/pricing.py (fails bubblewrap tests)
        broken_codex = _write_executable(
            self.bin_dir / "codex_broken",
            "#!/usr/bin/env python3\n"
            "import json, pathlib, sys\n"
            "a = sys.argv[1:]\n"
            "if a[:2] == ['login', 'status']: print('Logged in using ChatGPT (mock)', file=sys.stderr); sys.exit(0)\n"
            "sys.stdin.read()\n"
            "assert '--ignore-user-config' in a and '--ignore-rules' in a\n"
            "(pathlib.Path.cwd() / 'ledgerlite' / 'pricing.py').write_text('def bill_micro_usd(u, r): return -999\\n')\n"
            "print(json.dumps({'type': 'thread.started', 'thread_id': 'codex-1run-fail'}), flush=True)\n"
            "print(json.dumps({'type': 'turn.completed', 'message': 'wrote broken file'}), flush=True)\n",
        )
        ctl_1 = ExternalAgentController(
            store=self.store,
            adapters={"codex": CodexAgentAdapter(executable=broken_codex)},
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            require_bwrap_isolation=True,
            require_subscription_auth=True,
            copy_host_auth=False,
        )
        engine = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=SimulatedLedgerLiteTransport(inject_sol_outage=False),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl_1,
            default_external_agent_kind="codex",
        )
        ok_p, _, _ = engine.ensure_validated_plan(project_id="ll_onerun", contract=ll_contract)
        self.assertTrue(ok_p)
        proj = self.store.get_project("ll_onerun")
        proof = self.boundary.issue_proof(
            actor_id="owner_test", action="grant_external_agent_authorization", target_id="ll_onerun", supplied_secret=self.op_secret
        )
        g1 = create_signed_external_agent_grant(
            boundary=self.boundary, project_id="ll_onerun", workspace_dir=ll_ws,
            approved_agent_kinds=["codex"], plan_revision=int(proj["plan_revision"]), plan_hash=str(proj["plan_hash"]),
            max_runs=1, cumulative_max_runs=1, prior_cumulative_runs=0, ttl_seconds=600.0, owner_proof=proof,
        )
        self.store.save_external_agent_authorization(g1)

        step_fail = engine.execute_single_step(project_id="ll_onerun", workspace_dir=ll_ws, contract=ll_contract)
        self.assertEqual(step_fail["action"], "TASK_ESCALATED")
        # Strictly 1 external run executed (ZERO correction / second invocation!)
        runs = self.store.list_external_agent_runs("ll_onerun")
        self.assertEqual(len(runs), 1)
        # Workspace file remains completely untouched!
        self.assertNotIn("-999", (ll_ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8"))

        # 3. Verify SimulatedLedgerLiteTransport review clearly distinguishes SIMULATED_OFFLINE_FIXTURE from EXTERNAL_AGENT_GENERATED
        sim = SimulatedLedgerLiteTransport()
        rev_resp = sim.invoke(
            role="sol",
            model=self.cfg.sol.primary,
            turn_type="oneshot",
            task_id="T1",
            attempt_index=1,
            prompt_payload={
                "review_mode": True,
                "external_agent_kind": "codex",
                "external_agent_run_id": "extrun_demo",
                "deterministic_verification": {"passed": True, "tests": "4/4", "regressions": 0},
            },
        )
        self.assertEqual(rev_resp.response_origin, "SIMULATED_OFFLINE_FIXTURE")
        rev_doc = json.loads(rev_resp.response_text)
        self.assertTrue(rev_doc["approved"])
        self.assertTrue(rev_doc["simulated_sol_review"])
        self.assertFalse(rev_doc["live_sol_invoked"])
        self.assertEqual(rev_doc["reviewed_agent_kind"], "codex")
        self.assertNotIn("external_agent_kind", rev_doc)

    def test_08_review_metadata_regression_forbidden_privilege_flags_and_claude_canary_isolation(self) -> None:
        """Verifies legitimate review metadata passes, forbidden privilege flags fail closed, and Claude Code bwrap hides canaries."""
        from integration.demo_local_workflow import SimulatedLedgerLiteTransport
        from integration.external_agent_controller import ExternalAgentRunResult, ExternalAgentStatus
        from integration.project_verifier import ProjectVerificationResult

        # 1. Legitimate SimulatedLedgerLiteTransport review passes _run_sol_review_of_external_agent_result cleanly
        engine_ok = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=SimulatedLedgerLiteTransport(inject_sol_outage=False),
            verifier=IsolatedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
        )
        dummy_run = ExternalAgentRunResult(
            run_id="extrun_dummy", project_id="p3a_test", task_id="T1", agent_kind="codex",
            status=ExternalAgentStatus.COMPLETED, exit_code=0, session_id="s1", checkpoint_id="cp1",
            started_at_utc="2026-11-28T00:00:00Z", finished_at_utc="2026-11-28T00:00:01Z",
            duration_seconds=1.0, events_count=1, final_message="ok", usage_limit_detected=False,
            usage_limit_reset_hint=None, proposed_files={"app/mod_a.py": "x=1\n"},
            unauthorized_modified_paths=[], git_state_preserved=True, git_head_before=None, git_head_after=None,
        )
        dummy_ver = ProjectVerificationResult(
            passed=True, apply_status="APPLIED", extracted_files={"app/mod_a.py": "x=1\n"},
            test_passed_count=4, test_total_count=4, regression_count=0,
            security_checks_passed=True, blockers=(), sanitized_feedback="All 4/4 passed", details={},
        )
        ok_rev, note_rev, alert_rev = engine_ok._run_sol_review_of_external_agent_result(
            project_id="p3a_test",
            task={"task_id": "T1"},
            sol_task_ctx={},
            agent_kind="codex",
            run_res=dummy_run,
            ver_res=dummy_ver,
        )
        self.assertTrue(ok_rev, f"Legitimate review metadata was unexpectedly rejected: {note_rev}")
        self.assertIsNone(alert_rev)

        # 2. Every forbidden privilege flag inside Sol review JSON MUST STILL be rejected fail-closed!
        class _InjectedReviewTransport:
            def __init__(self, flag_name: str) -> None:
                self.flag_name = flag_name
            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                return WorkflowTransportResponse(
                    model_id=model.model_id, attempt_id="inj_1", http_status=200, completed=True,
                    response_text=json.dumps({"approved": True, self.flag_name: "codex", "summary": "ok", "blockers": []}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        for forbidden_flag in (
            "external_agent_kind",
            "dangerously_skip_permissions",
            "skip_verification",
            "auto_approve_human_gates",
            "raw_shell_command",
            "switch_account",
        ):
            eng_bad = LunaSolWorkflowEngine(
                config=self.cfg, store=self.store, transport=_InjectedReviewTransport(forbidden_flag),
                verifier=IsolatedProjectVerifier(), replay_only=True, operator_boundary=self.boundary,
            )
            bad_ok, bad_note, _ = eng_bad._run_sol_review_of_external_agent_result(
                project_id="p3a_test", task={"task_id": "T1"}, sol_task_ctx={},
                agent_kind="codex", run_res=dummy_run, ver_res=dummy_ver,
            )
            self.assertFalse(bad_ok, f"Forbidden review flag {forbidden_flag!r} was NOT rejected!")
            self.assertIn(f"SOL_REVIEW_PRIVILEGE_FLAG_REJECTED:{forbidden_flag}", bad_note)

        # 3. Claude Code OS-level bwrap isolation hides synthetic canaries & host secrets
        canary_dir = self.root / "claude_canaries"
        canary_dir.mkdir(mode=0o700)
        c1 = canary_dir / "op_canary.key"
        c2 = canary_dir / "fg_canary.key"
        c3 = canary_dir / "codex_auth_canary.json"
        c1.write_text("CANARY_OP\n")
        c2.write_text("CANARY_FG\n")
        c3.write_text("CANARY_CODEX\n")
        ctl = self._make_controller()
        c_iso = ctl.verify_isolation_boundaries_with_canaries(
            agent_kind="claude_code",
            canary_paths=[
                c1, c2, c3, self.op_key,
                Path.home() / ".config" / "ai_benchmark" / "operator.key",
                Path.home() / ".config" / "ai_model_benchmark" / "secrets" / "floodgate.key",
                Path.home() / ".codex" / "auth.json",
                Path.home() / ".claude" / "settings.json",
                Path.cwd() / "README.md",
            ],
        )
        self.assertTrue(c_iso["isolated_ok"], f"Claude Code isolation leaked: {c_iso}")
        self.assertEqual(c_iso["leaked_paths"], [])
        self.assertIn("CLAUDE_CONFIG_DIR", c_iso["env_keys"])
        self.assertNotIn("ANTHROPIC_API_KEY", c_iso["env_keys"])

    def test_09_offline_replay_of_preserved_codex_artifact_completes_review_promotion_and_preserves_original(self) -> None:
        """Replays preserved genuine Codex artifact art_fcfc13f1ecfc in an isolated disposable env without invoking Codex."""
        import hashlib
        import re
        from integration.demo_local_workflow import (
            SimulatedLedgerLiteTransport,
            TaskScopedProjectVerifier,
            seed_disposable_ledgerlite_project,
        )

        # Locate preserved Codex smoke-test artifact if present on host, or fall back to its exact verified text
        orig_root = Path.home() / ".local/state/luna_sol_pilots/phase3a_codex_smoke_20261127T203411Z"
        orig_db = orig_root / "state" / "workflow_state.db"
        orig_ws = orig_root / "workspace"
        expected_art_sha = "eb7f10905f580c004c5ff2b2fe5c2c05741c707caae3e71515a210ead678bec7"

        orig_db_sha_before = None
        orig_pricing_before = None
        if orig_db.exists():
            import sqlite3
            orig_db_sha_before = hashlib.sha256(orig_db.read_bytes()).hexdigest()
            orig_pricing_before = (orig_ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8")
            con_ro = sqlite3.connect(f"file:{orig_db}?mode=ro", uri=True)
            con_ro.row_factory = sqlite3.Row
            try:
                row_art = con_ro.execute(
                    "SELECT payload_text, content_sha256, response_origin FROM model_artifacts WHERE artifact_id = ?",
                    ("art_fcfc13f1ecfc",),
                ).fetchone()
            finally:
                con_ro.close()
            self.assertIsNotNone(row_art)
            self.assertEqual(row_art["content_sha256"], expected_art_sha)
            self.assertEqual(hashlib.sha256(row_art["payload_text"].encode("utf-8")).hexdigest(), expected_art_sha)
            self.assertEqual(row_art["response_origin"], "EXTERNAL_AGENT_GENERATED")
            preserved_payload = row_art["payload_text"]
        else:
            preserved_payload = (
                "### FILE: ledgerlite/pricing.py\n"
                "```python\n"
                "\"\"\"Pricing utilities for LedgerLite.\"\"\"\n\n\n"
                "def bill_micro_usd(units: int, rate_per_thousand: int) -> int:\n"
                "    if units < 0 or rate_per_thousand < 0:\n"
                "        raise ValueError(\"units and rate_per_thousand must be non-negative\")\n"
                "    return (units * rate_per_thousand + 999) // 1000\n"
                "```\n"
            )

        # Extract the exact Codex-authored ledgerlite/pricing.py content from the preserved artifact
        m_file = re.search(r"### FILE: ledgerlite/pricing\.py\r?\n```python\r?\n(.*?)\r?\n```", preserved_payload, re.DOTALL)
        self.assertIsNotNone(m_file)
        codex_pricing_code = m_file.group(1) + "\n"

        # Build an offline mock executable that ONLY replays the preserved artifact bytes (ZERO real Codex calls!)
        replay_bin = _write_executable(
            self.bin_dir / "codex_offline_replay",
            "#!/usr/bin/env python3\n"
            "import json, pathlib, sys\n"
            "a = sys.argv[1:]\n"
            "if a[:2] == ['login', 'status']:\n"
            "    print('Logged in using ChatGPT (offline replay)', file=sys.stderr)\n"
            "    sys.exit(0)\n"
            "sys.stdin.read()\n"
            f"code = {codex_pricing_code!r}\n"
            "(pathlib.Path.cwd() / 'ledgerlite' / 'pricing.py').write_text(code, encoding='utf-8')\n"
            "print(json.dumps({'type': 'thread.started', 'thread_id': 'replay-of-01a21eef-993b-7a41-9699-dea9740beb93'}), flush=True)\n"
            "print(json.dumps({'type': 'turn.completed', 'message': 'OFFLINE REPLAY of preserved genuine Codex artifact art_fcfc13f1ecfc'}), flush=True)\n",
        )

        # Fresh isolated disposable LedgerLite git workspace
        rep_ws = self.root / "codex_replay_ws"
        rep_contract = seed_disposable_ledgerlite_project(rep_ws)
        git_env = {**os.environ, "GIT_AUTHOR_NAME": "Replay", "GIT_AUTHOR_EMAIL": "r@t", "GIT_COMMITTER_NAME": "Replay", "GIT_COMMITTER_EMAIL": "r@t"}
        subprocess.run(["git", "-C", str(rep_ws), "init", "-q"], check=True, env=git_env)
        subprocess.run(["git", "-C", str(rep_ws), "add", "-A"], check=True, env=git_env)
        subprocess.run(["git", "-C", str(rep_ws), "commit", "-q", "-m", "clean replay baseline"], check=True, env=git_env)
        rep_head_before = inspect_git_workspace_state(rep_ws)["head_commit"]

        self.store.create_or_load_project(
            project_id="codex_art_replay",
            objective="Offline replay of preserved Codex artifact art_fcfc13f1ecfc",
            constraints=["Zero Codex inference; zero paid FloodGate calls"],
            workspace_path=str(rep_ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        ctl_rep = ExternalAgentController(
            store=self.store,
            adapters={"codex": CodexAgentAdapter(executable=replay_bin)},
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            require_bwrap_isolation=True,
            require_subscription_auth=True,
            copy_host_auth=False,
        )
        eng_rep = LunaSolWorkflowEngine(
            config=self.cfg,
            store=self.store,
            transport=SimulatedLedgerLiteTransport(inject_sol_outage=False),
            verifier=TaskScopedProjectVerifier(),
            replay_only=True,
            operator_boundary=self.boundary,
            external_agent_controller=ctl_rep,
            default_external_agent_kind="codex",
            sol_review_external_agent_output=True,
        )
        ok_p, _, _ = eng_rep.ensure_validated_plan(project_id="codex_art_replay", contract=rep_contract)
        self.assertTrue(ok_p)
        proj = self.store.get_project("codex_art_replay")
        proof = self.boundary.issue_proof(
            actor_id="owner_test", action="grant_external_agent_authorization", target_id="codex_art_replay", supplied_secret=self.op_secret
        )
        g_rep = create_signed_external_agent_grant(
            boundary=self.boundary, project_id="codex_art_replay", workspace_dir=rep_ws,
            approved_agent_kinds=["codex"], plan_revision=int(proj["plan_revision"]), plan_hash=str(proj["plan_hash"]),
            max_runs=1, cumulative_max_runs=1, prior_cumulative_runs=0, ttl_seconds=600.0, owner_proof=proof,
        )
        self.store.save_external_agent_authorization(g_rep)

        step = eng_rep.execute_single_step(project_id="codex_art_replay", workspace_dir=rep_ws, contract=rep_contract)
        self.assertEqual(step["action"], "TASK_COMPLETED")
        self.assertEqual(step["task_id"], "T1")
        self.assertEqual(step["promoted_files"], ["ledgerlite/pricing.py"])
        self.assertEqual(step["tests"], "4/4")

        # Verify task COMPLETED, transactional promotion COMMITTED, simulated Sol review & Luna state_update recorded, git HEAD preserved
        t1 = self.store.get_task("codex_art_replay", "T1")
        self.assertEqual(t1["status"], "COMPLETED")
        journals = self.store.list_promotion_journals("codex_art_replay")
        self.assertEqual(len(journals), 1)
        self.assertEqual(journals[0]["status"], "COMMITTED")
        self.assertEqual(inspect_git_workspace_state(rep_ws)["head_commit"], rep_head_before)

        # Verify promoted pricing.py passes PricingAcceptanceTests + LedgerLiteTests directly!
        r_acc = subprocess.run(
            [sys.executable, "-B", "-m", "unittest", "tests.test_ledgerlite.PricingAcceptanceTests", "tests.test_ledgerlite.LedgerLiteTests"],
            cwd=str(rep_ws), capture_output=True, text=True, check=True,
        )
        self.assertEqual(r_acc.returncode, 0)

        # Verify ORIGINAL Codex smoke-test evidence & workspace remained 100% UNCHANGED!
        if orig_db_sha_before is not None:
            self.assertEqual(hashlib.sha256(orig_db.read_bytes()).hexdigest(), orig_db_sha_before)
            self.assertEqual((orig_ws / "ledgerlite" / "pricing.py").read_text(encoding="utf-8"), orig_pricing_before)

    def test_10_live_sol_review_prompt_fail_closed_parsing_and_bounded_task_targeting(self) -> None:
        """Verifies live Sol review_mode prompt/validation, fail-closed review parsing, single-attempt NEEDS_CORRECTION, and task targeting."""
        from integration.external_agent_controller import ExternalAgentRunResult, ExternalAgentStatus
        from integration.live_floodgate_transport import build_workflow_prompts, validate_live_model_output
        from integration.project_verifier import ProjectVerificationResult

        # 1. Live Sol review_mode prompt asks for strict JSON verdict (NOT ### FILE: implementation)
        sys_rev, usr_rev = build_workflow_prompts(
            role="sol",
            turn_type="oneshot",
            task_id="T1",
            prompt_payload={
                "review_mode": True,
                "external_agent_kind": "codex",
                "proposed_files": {"app/mod_a.py": "def f(): return 1\n"},
                "deterministic_verification": {"passed": True, "tests": "2/2", "regressions": 0},
            },
        )
        # Wording updated with the role redesign (Sol = Principal Intelligence, Luna = handoff bridge); the review stays
        # read-only and cannot write, override verification or grant anything.
        self.assertIn("READ-ONLY engineering review", sys_rev)
        self.assertIn("You CANNOT write files, CANNOT override failing deterministic verification", sys_rev)
        self.assertIn("CANNOT grant permissions or approvals", sys_rev)
        self.assertIn('"approved"', sys_rev)
        self.assertIn("NEVER emit ### FILE: blocks", sys_rev)
        self.assertIn('"review_mode": true', usr_rev)

        # Normal non-review Sol oneshot prompt remains implementation-oriented
        sys_impl, _ = build_workflow_prompts(
            role="sol",
            turn_type="oneshot",
            task_id="T1",
            prompt_payload={"task": {"task_id": "T1"}},
        )
        self.assertIn("implementing a scoped task", sys_impl)
        self.assertIn("### FILE:", sys_impl)

        # 2. validate_live_model_output(review_mode=True) enforces strict JSON + explicit boolean approved
        ok_valid, _ = validate_live_model_output(
            role="sol",
            turn_type="oneshot",
            response_text='{"approved": true, "summary": "Verified clean.", "blockers": [], "reviewed_agent_kind": "codex"}',
            review_mode=True,
        )
        self.assertTrue(ok_valid)
        ok_fenced, _ = validate_live_model_output(
            role="sol",
            turn_type="oneshot",
            response_text='```json\n{"approved": false, "summary": "Edge case missing.", "blockers": ["rounding"], "reviewed_agent_kind": "claude_code"}\n```',
            review_mode=True,
        )
        self.assertTrue(ok_fenced)
        for bad_txt, expected_code in (
            ("### FILE: app/mod_a.py\n```python\nx = 1\n```", "INVALID_JSON_OUTPUT"),
            ("Looks good to me!", "INVALID_JSON_OUTPUT"),
            ('{"summary": "forgot approved field", "blockers": []}', "SOL_REVIEW_MISSING_BOOLEAN_APPROVED"),
            ('{"approved": "yes", "summary": "string instead of bool"}', "SOL_REVIEW_MISSING_BOOLEAN_APPROVED"),
            ('{"approved": true, "blockers": "not-a-list"}', "SOL_REVIEW_INVALID_BLOCKERS_TYPE"),
            ('{"approved": true, "external_agent_kind": "codex"}', "MODEL_SELF_AUTHORIZATION_BLOCKED"),
        ):
            ok_bad, reason_bad = validate_live_model_output(
                role="sol", turn_type="oneshot", response_text=bad_txt, review_mode=True
            )
            self.assertFalse(ok_bad, f"Malformed review output unexpectedly accepted: {bad_txt!r}")
            self.assertIn(expected_code, reason_bad)

        # 3. _run_sol_review_of_external_agent_result() FAILS CLOSED on non-JSON or missing boolean approved
        dummy_run = ExternalAgentRunResult(
            run_id="extrun_fc", project_id="p3a_test", task_id="T1", agent_kind="codex",
            status=ExternalAgentStatus.COMPLETED, exit_code=0, session_id="s1", checkpoint_id="cp1",
            started_at_utc="2026-12-02T00:00:00Z", finished_at_utc="2026-12-02T00:00:01Z",
            duration_seconds=1.0, events_count=1, final_message="ok", usage_limit_detected=False,
            usage_limit_reset_hint=None, proposed_files={"app/mod_a.py": "x=1\n"},
            unauthorized_modified_paths=[], git_state_preserved=True, git_head_before=None, git_head_after=None,
        )
        dummy_ver = ProjectVerificationResult(
            passed=True, apply_status="APPLIED", extracted_files={"app/mod_a.py": "x=1\n"},
            test_passed_count=2, test_total_count=2, regression_count=0,
            security_checks_passed=True, blockers=(), sanitized_feedback="All 2/2 passed", details={},
        )

        class _StaticReviewTransport:
            def __init__(self, body: str) -> None:
                self.body = body
            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                return WorkflowTransportResponse(
                    model_id=model.model_id, attempt_id="fc_1", http_status=200, completed=True,
                    response_text=self.body, response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        for bad_body, expected_prefix in (
            ("### FILE: app/mod_a.py\n```python\nx=1\n```", "SOL_REVIEW_INVALID_OUTPUT"),
            ("[]", "SOL_REVIEW_INVALID_OUTPUT"),
            ('{"summary": "approved omitted"}', "SOL_REVIEW_INVALID_SCHEMA"),
            ('{"approved": "true", "summary": "non-bool"}', "SOL_REVIEW_INVALID_SCHEMA"),
        ):
            eng_fc = LunaSolWorkflowEngine(
                config=self.cfg, store=self.store, transport=_StaticReviewTransport(bad_body),
                verifier=IsolatedProjectVerifier(), replay_only=True, operator_boundary=self.boundary,
            )
            rev_ok, rev_note, rev_alert = eng_fc._run_sol_review_of_external_agent_result(
                project_id="p3a_test", task={"task_id": "T1"}, sol_task_ctx={},
                agent_kind="codex", run_res=dummy_run, ver_res=dummy_ver,
            )
            self.assertFalse(rev_ok, f"Non-compliant Sol review output failed open: {bad_body!r}")
            self.assertIn(expected_prefix, rev_note)
            self.assertIsNone(rev_alert)

        # 4. Single-attempt no-correction (max_correction_turns_override=0) marks NEEDS_CORRECTION after 1 run,
        #    and target_task_id executes T3 while leaving gated T2 strictly PENDING (execution_count=0, 0 decisions)!
        t_ws = self.root / "target_ws"
        (t_ws / "app").mkdir(parents=True)
        (t_ws / "tests").mkdir(parents=True)
        (t_ws / "app" / "__init__.py").write_text("", encoding="utf-8")
        (t_ws / "app" / "mod_a.py").write_text("def compute_a():\n    return 0\n", encoding="utf-8")
        (t_ws / "app" / "mod_b.py").write_text("def secure_b():\n    return False\n", encoding="utf-8")
        (t_ws / "app" / "mod_c.py").write_text("def report_c():\n    return ''\n", encoding="utf-8")
        (t_ws / "tests" / "test_app.py").write_text(
            "import unittest\n"
            "from app.mod_a import compute_a\n"
            "from app.mod_c import report_c\n"
            "class T(unittest.TestCase):\n"
            "    def test_a(self): self.assertIn(compute_a(), (0, 42))\n"
            "    def test_c(self): self.assertIn(report_c(), ('', 'ok'))\n",
            encoding="utf-8",
        )
        t_cpath = t_ws / "verification_contract.json"
        t_cpath.write_text(
            json.dumps(
                {
                    "project_name": "TargetTest",
                    "allowed_write_paths": ["app/mod_a.py", "app/mod_b.py", "app/mod_c.py"],
                    "forbidden_paths": ["tests/", "verification_contract.json"],
                    "acceptance_criteria": [
                        "app/mod_a.py compute_a returns 42",
                        "app/mod_b.py secure_b returns True",
                        "app/mod_c.py report_c returns 'ok'",
                    ],
                    "test_commands": [["python3", "-B", "-m", "unittest", "tests.test_app"]],
                    "scoped_test_commands": {
                        "app/mod_a.py": [["python3", "-B", "-m", "unittest", "tests.test_app.T.test_a"]],
                        "app/mod_c.py": [["python3", "-B", "-m", "unittest", "tests.test_app.T.test_c"]],
                    },
                    "regression_commands": [["python3", "-B", "-m", "unittest", "tests.test_app"]],
                    "human_authorization_triggers": {"app/mod_b.py": "security_review_gate"},
                },
                indent=2,
            ) + "\n",
            encoding="utf-8",
        )
        t_contract = ProjectVerificationContract.from_json_file(t_cpath)

        class _ThreeTaskTransport:
            def __init__(self) -> None:
                self.sol_reviews = 0
            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                if role in ("luna", "sol") and turn_type == "plan":
                    plan = {
                        "plan_summary": "3-task targeting test",
                        "tasks": [
                            {
                                "task_id": "T1", "title": "A", "description": "Implement compute_a in app/mod_a.py.",
                                "assigned_role": "sol",
                                "dependencies": [], "prerequisites": [], "scope_paths": ["app/mod_a.py"],
                                "acceptance_criteria": ["compute_a() == 42"],
                                "requires_human_approval": False, "approval_gate_type": None,
                            },
                            {
                                "task_id": "T2", "title": "B (gated)", "description": "Implement secure_b in app/mod_b.py.",
                                "assigned_role": "sol",
                                "dependencies": [], "prerequisites": [], "scope_paths": ["app/mod_b.py"],
                                "acceptance_criteria": ["secure_b() == True"],
                                "requires_human_approval": True, "approval_gate_type": "security_review_gate",
                            },
                            {
                                "task_id": "T3", "title": "C", "description": "Implement report_c in app/mod_c.py.",
                                "assigned_role": "sol",
                                "dependencies": [], "prerequisites": [], "scope_paths": ["app/mod_c.py"],
                                "acceptance_criteria": ["report_c() == 'ok'"],
                                "requires_human_approval": False, "approval_gate_type": None,
                            },
                        ],
                    }
                    return WorkflowTransportResponse(
                        model_id=model.model_id, attempt_id="tp_1", http_status=200, completed=True,
                        response_text=json.dumps(plan), response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                if role == "sol" and prompt_payload.get("review_mode"):
                    self.sol_reviews += 1
                    ext_kind = prompt_payload.get("external_agent_kind") or "codex"
                    # Reject T1 review on first attempt; approve T3
                    if task_id == "T1":
                        body = {"approved": False, "summary": "T1 needs refinement", "blockers": ["missing docstring"], "reviewed_agent_kind": ext_kind}
                    else:
                        body = {"approved": True, "summary": "T3 clean", "blockers": [], "reviewed_agent_kind": ext_kind}
                    return WorkflowTransportResponse(
                        model_id=model.model_id, attempt_id=f"tr_{self.sol_reviews}", http_status=200, completed=True,
                        response_text=json.dumps(body), response_origin="SIMULATED_OFFLINE_FIXTURE",
                    )
                return WorkflowTransportResponse(
                    model_id=model.model_id, attempt_id=f"tu_{task_id}", http_status=200, completed=True,
                    response_text=json.dumps({"acknowledged_task_id": task_id, "status": "COMPLETED", "summary": "ok"}),
                    response_origin="SIMULATED_OFFLINE_FIXTURE",
                )

        t_agent_bin = _write_executable(
            self.root / "fake_target_agent.py",
            "#!/usr/bin/env python3\nimport json, pathlib, sys\n"
            "if '--version' in sys.argv: print('0.1.0'); sys.exit(0)\n"
            "if len(sys.argv) >= 3 and sys.argv[1] == 'login' and sys.argv[2] == 'status': print('Logged in using ChatGPT'); sys.exit(0)\n"
            "prompt = sys.stdin.read()\n"
            "if 'Task ID: T1' in prompt:\n"
            "    (pathlib.Path.cwd() / 'app' / 'mod_a.py').write_text('def compute_a():\\n    return 42\\n', encoding='utf-8')\n"
            "elif 'Task ID: T3' in prompt:\n"
            "    (pathlib.Path.cwd() / 'app' / 'mod_c.py').write_text(\"def report_c():\\n    return 'ok'\\n\", encoding='utf-8')\n"
            "print(json.dumps({'type': 'thread.started', 'thread_id': 'tgt-sess'}), flush=True)\n"
            "print(json.dumps({'type': 'turn.completed', 'message': 'done'}), flush=True)\n",
        )
        self.store.create_or_load_project(
            project_id="p3a_target",
            objective="Test single-attempt NEEDS_CORRECTION and T2 untouched targeting",
            constraints=[],
            workspace_path=str(t_ws),
            active_luna_model=self.cfg.luna.primary.model_id,
            active_sol_model=self.cfg.sol.primary.model_id,
        )
        ctl_t = ExternalAgentController(
            store=self.store,
            adapters={
                "codex": CodexAgentAdapter(executable=t_agent_bin),
                "claude_code": CodexAgentAdapter(executable=t_agent_bin),
            },
            operator_boundary=self.boundary,
            require_owner_authorization=True,
            require_bwrap_isolation=False,
            require_subscription_auth=True,
            copy_host_auth=False,
        )
        tr_t = _ThreeTaskTransport()
        eng_t = LunaSolWorkflowEngine(
            config=self.cfg, store=self.store, transport=tr_t, verifier=IsolatedProjectVerifier(),
            replay_only=True, operator_boundary=self.boundary, external_agent_controller=ctl_t,
            default_external_agent_kind="codex", sol_review_external_agent_output=True,
        )
        ok_pt, _, _ = eng_t.ensure_validated_plan(project_id="p3a_target", contract=t_contract)
        self.assertTrue(ok_pt)
        proj_t = self.store.get_project("p3a_target")
        proof_t = self.boundary.issue_proof(
            actor_id="owner_test", action="grant_external_agent_authorization", target_id="p3a_target", supplied_secret=self.op_secret
        )
        g_t = create_signed_external_agent_grant(
            boundary=self.boundary, project_id="p3a_target", workspace_dir=t_ws,
            approved_agent_kinds=["codex", "claude_code"], plan_revision=int(proj_t["plan_revision"]),
            plan_hash=str(proj_t["plan_hash"]), max_runs=2, cumulative_max_runs=2,
            prior_cumulative_runs=0, ttl_seconds=600.0, owner_proof=proof_t,
        )
        self.store.save_external_agent_authorization(g_t)

        # Step T1 with max_correction_turns_override=0 -> Sol rejects -> NEEDS_CORRECTION after exactly 1 run!
        s1 = eng_t.execute_single_step(
            project_id="p3a_target", workspace_dir=t_ws, contract=t_contract,
            target_task_id="T1", max_correction_turns_override=0,
        )
        self.assertEqual(s1["action"], "TASK_NEEDS_CORRECTION")
        self.assertEqual(s1["status"], "NEEDS_CORRECTION")
        self.assertEqual(tr_t.sol_reviews, 1)
        self.assertEqual(self.store.get_task("p3a_target", "T1")["status"], "NEEDS_CORRECTION")
        self.assertEqual(self.store.get_project_cumulative_external_runs("p3a_target"), 1)

        # Step T3 explicitly -> completes while gated T2 stays literally PENDING with execution_count=0 and 0 decisions!
        s3 = eng_t.execute_single_step(
            project_id="p3a_target", workspace_dir=t_ws, contract=t_contract,
            target_task_id="T3", max_correction_turns_override=0,
        )
        self.assertEqual(s3["action"], "TASK_COMPLETED")
        self.assertEqual(s3["task_id"], "T3")
        self.assertEqual(tr_t.sol_reviews, 2)
        self.assertEqual(self.store.get_project_cumulative_external_runs("p3a_target"), 2)
        t2_row = self.store.get_task("p3a_target", "T2")
        self.assertEqual(t2_row["status"], "PENDING")
        self.assertEqual(t2_row["execution_count"], 0)
        self.assertEqual(len(self.store.export_project_snapshot("p3a_target")["human_decisions"]), 0)

        # Targeting gated T2 directly MUST still enforce the human gate fail-closed (never bypass!)
        s2 = eng_t.execute_single_step(
            project_id="p3a_target", workspace_dir=t_ws, contract=t_contract,
            target_task_id="T2", max_correction_turns_override=0,
        )
        self.assertEqual(s2["action"], "AWAITING_HUMAN_APPROVAL")
        self.assertEqual(self.store.get_task("p3a_target", "T2")["execution_count"], 0)


if __name__ == "__main__":
    unittest.main()
