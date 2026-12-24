"""Antigravity executor, task-specific executor/model routing and per-run provenance (offline only).

Every outside executor here is a deterministic test double (tests/executor_doubles.py) run through the real
controller inside the real bubblewrap sandbox. No network, no model, no paid request.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
import tempfile
import unittest
from tests._coding_agents import runs_coding_agents

from integration.role_names import ARCHITECT
from typing import Any, Dict, List, Optional

from integration.antigravity_adapter import (
    RESTRICTIVE_ANTIGRAVITY_SETTINGS,
    AntigravityAgentAdapter,
    parse_agy_models_output,
)
from integration.claude_code_adapter import ClaudeCodeAgentAdapter
from integration.codex_adapter import CodexAgentAdapter
from integration.executor_routing import (
    MIN_EVIDENCE,
    EvidenceRecord,
    ExecutorFacts,
    classify_task,
    route_task,
    wilson_lower_bound,
)
from integration.external_agent_controller import (
    ExternalAgentController,
    ExternalAgentStatus,
    ExternalAgentTaskSpec,
    external_agent_execution_origin,
)
from tests.synthetic_fixtures import ARCHIVE_ABSENT_REASON, ARCHIVE_PRESENT, synthetic_system_config
from integration.live_project_auth import LiveAuthorizationError, TrustedLocalOperatorBoundary, create_signed_external_agent_grant
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier, ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse
from tests.executor_doubles import install_executor_doubles
from tests.test_phase3b_automatic_handoff import _seed_three_module_git_project

# `agy models` output captured on the owner's machine on 2026-12-16 (agy 1.4.8, signed out; zero inference).
REAL_AGY_MODELS_OUTPUT = (
    "gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-xhigh\tGemini 4 Neon (XHigh)\n"
    "gemini-4-neon-medium\tGemini 4 Neon (Medium)\ngemini-4-neon-low\tGemini 4 Neon (Low)\n"
    "gemini-4-carbon-medium\tGemini 4 Carbon (Medium)\ngemini-4-carbon-high\tGemini 4 Carbon (High)\n"
    "gemini-4-carbon-low\tGemini 4 Carbon (Low)\ngemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\n"
    "gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)\ngemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)\n"
    "gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)\nclaude-opus-5-5-low\tClaude Opus 5.5 (Low)\n"
    "claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n"
    "claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)\nclaude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)\n"
    "claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)\n"
)

GOOD = {
    "a": "def add_positive(a: int, b: int) -> int:\n    if a <= 0 or b <= 0:\n        raise ValueError('positive only')\n    return a + b\n",
    "b": "def greet(name: str) -> str:\n    return f'Hello, {name}!'\n",
    "c": "def format_summary(name: str, total: int) -> str:\n    return f'Hello, {name}! Total={total}'\n",
    "a_bad": "def add_positive(a: int, b: int) -> int:\n    return a + b\n",
}
A, B, C = "app/mod_a.py", "app/mod_b.py", "app/mod_c.py"


def _facts(kind: str, **kw: Any) -> ExecutorFacts:
    base = dict(agent_kind=kind, authorized=True, registered=True, binary_present=True, sign_in="VERIFIED")
    base.update(kw)
    return ExecutorFacts(**base)


class AntigravityAdapterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.ad = AntigravityAgentAdapter(executable="/nonexistent/agy")

    def _spec(self, **kw: Any) -> ExternalAgentTaskSpec:
        base = dict(project_id="p", task_id="T1", task_revision=1, scope_hash="h", title="t", description="d",
                    scope_paths=("app/mod_a.py",), forbidden_paths=("tests/",))
        base.update(kw)
        return ExternalAgentTaskSpec(**base)

    def test_documented_headless_flags_only_and_prompt_on_stdin(self) -> None:
        argv, stdin = self.ad.build_command(spec=self._spec(model_override="gemini-4-carbon-high", resume_session_id="agy-conv-1"),
                                            staging_dir=Path("/workspace"), last_message_file=Path("/agent_out/x"))
        self.assertEqual(argv[1:5], ["--input-format", "stream-json", "--output-format", "stream-json"])
        for flag in ("--mode", "accept-edits", "--sandbox", "--disable-slash-commands", "--model", "gemini-4-carbon-high", "--conversation", "agy-conv-1"):
            self.assertIn(flag, argv)
        for forbidden in ("--dangerously-skip-permissions", "-p", "--print"):
            self.assertNotIn(forbidden, argv)
        # Session-only settings: never saved, no paid AI-credit overage, no shell, no web, no MCP.
        st = json.loads(argv[argv.index("--settings") + 1])
        self.assertIs(st["useG1Credits"], False)
        self.assertEqual(st["permissions"]["deny"][:2], ["command(*)", "read_url(*)"])
        msg = json.loads(stdin)
        self.assertEqual(msg["event"], "user")
        self.assertIn("Allowed writable paths ONLY", msg["message"]["content"])
        self.assertTrue(stdin.endswith("\n") and stdin.count("\n") == 1)

    def test_unsafe_mode_and_model_slug_rejected(self) -> None:
        with self.assertRaises(ValueError):
            AntigravityAgentAdapter(mode="auto")
        with self.assertRaises(ValueError):
            self.ad.build_command(spec=self._spec(model_override="x; rm -rf /"), staging_dir=Path("/w"), last_message_file=Path("/o"))

    def test_events_session_final_message_and_provenance_are_only_what_the_cli_reported(self) -> None:
        lines = [
            {"event": "init", "init": {"cwd": "/workspace", "tools": ["write_to_file"], "permission_mode": "request-review", "model": "gemini-4-carbon-high"}},
            {"event": "step_update", "step_update": {"conversation_id": "c-1", "step_index": 0, "state": "DONE", "step_type": "tool", "tool_info": {"name": "write_to_file"}}},
            {"event": "result", "result": {"conversation_id": "c-1", "status": "SUCCESS", "response": "Done (api_key=sk-should-redact-123456)", "num_turns": 1,
                                           "usage": {"input_tokens": 10, "output_tokens": 5, "thinking_tokens": 1, "cache_read_tokens": 0, "total_tokens": 16}}},
        ]
        evs = [self.ad.parse_event_line(json.dumps(x), i + 1) for i, x in enumerate(lines)]
        self.assertEqual(self.ad.extract_session_id(evs), "c-1")
        self.assertNotIn("sk-should-redact-123456", self.ad.extract_final_message(evs, Path("/x")))
        prov = self.ad.extract_run_provenance(evs)
        self.assertEqual(prov["reported_model_id"], "gemini-4-carbon-high")
        self.assertEqual(prov["provider_status"], "SUCCESS")
        self.assertEqual(prov["usage"]["total_tokens"], 16)
        self.assertIsNone(self.ad.result_failure_reason(evs))
        # Without --model, the CLI does not name its model: provenance says so instead of guessing.
        no_model = [self.ad.parse_event_line(json.dumps({"event": "init", "init": {"cwd": "/w"}}), 1)]
        self.assertIsNone(self.ad.extract_run_provenance(no_model)["reported_model_id"])
        self.assertIsNone(self.ad.extract_run_provenance(no_model)["usage"])

    def test_exit_zero_without_success_is_not_success(self) -> None:
        canceled = [self.ad.parse_event_line(json.dumps({"event": "result", "result": {"conversation_id": "c", "status": "CANCELED"}}), 1)]
        self.assertIn("CANCELED", self.ad.result_failure_reason(canceled))
        self.assertIn("no result", self.ad.result_failure_reason([]))

    def test_quota_and_sign_in_failures_are_classified(self) -> None:
        q = [self.ad.parse_event_line(json.dumps({"event": "result", "result": {"status": "ERROR", "error": "RESOURCE_EXHAUSTED: weekly limit reached"}}), 1)]
        self.assertTrue(self.ad.detect_usage_limit(q, "", 1)[0])
        out = [self.ad.parse_event_line(json.dumps({"event": "result", "result": {"status": "ERROR", "error": "authentication required"}}), 1)]
        un, why = self.ad.detect_operational_unavailability(out, "", 1)
        self.assertTrue(un)
        self.assertIn("not signed in", why)
        self.assertFalse(self.ad.detect_usage_limit(out, "", 1)[0])

    def test_real_agy_models_output_parses_exactly(self) -> None:
        models = parse_agy_models_output(REAL_AGY_MODELS_OUTPUT)
        self.assertEqual(len(models), 17)
        self.assertEqual(models[0], {"model_id": "gemini-4-neon-high", "display_name": "Gemini 4 Neon (High)"})
        self.assertIn("claude-sonnet-5-5-high", [m["model_id"] for m in models])
        self.assertEqual(parse_agy_models_output("Fetching available models...\n\n"), [])

    def test_sandbox_settings_deny_every_tool_outside_the_workspace(self) -> None:
        deny = RESTRICTIVE_ANTIGRAVITY_SETTINGS["permissions"]["deny"]
        for rule in ("command(*)", "read_url(*)", "execute_url(*)", "mcp(*)"):
            self.assertIn(rule, deny)
        self.assertFalse(RESTRICTIVE_ANTIGRAVITY_SETTINGS["allowNonWorkspaceAccess"])
        self.assertEqual(RESTRICTIVE_ANTIGRAVITY_SETTINGS["permissions"]["allow"], [])


class RouterTests(unittest.TestCase):
    TASK = {"task_id": "T1", "task_revision": 2, "title": "x", "description": "d", "scope_paths": ["app/mod_a.py"], "dependencies": []}

    def test_classification_is_from_scope_only(self) -> None:
        self.assertEqual(classify_task(self.TASK)["category"], "python_code")
        self.assertEqual(classify_task({**self.TASK, "scope_paths": ["web/App.tsx", "web/a.css"]})["category"], "frontend_code")
        self.assertEqual(classify_task({**self.TASK, "scope_paths": ["a.py", "README.md"]})["category"], "mixed")
        self.assertEqual(classify_task({**self.TASK, "scope_paths": ["a.py", "b.py", "c.py", "d.py"]})["complexity"], "high")

    def test_without_evidence_the_choice_is_provisional_and_follows_sol_then_default_order(self) -> None:
        ex = [_facts("codex"), _facts("claude_code"), _facts("antigravity")]
        d = route_task(task={**self.TASK, "recommended_execution_agent": "claude_code"}, executors=ex)
        self.assertEqual((d["chosen_agent_kind"], d["basis"], d["provisional"]), ("claude_code", "SOL_RECOMMENDATION_PROVISIONAL", True))
        d2 = route_task(task=self.TASK, executors=ex)
        self.assertEqual((d2["chosen_agent_kind"], d2["basis"]), ("codex", "DEFAULT_ORDER_PROVISIONAL"))
        d3 = route_task(task=self.TASK, executors=ex, preference_order=["antigravity"])
        self.assertEqual((d3["chosen_agent_kind"], d3["basis"]), ("antigravity", "OWNER_ORDER_PROVISIONAL"))
        self.assertIsNone(d["chosen_model_id"])  # no model invented
        self.assertIn("not yet enough genuine verified evidence", d["explanation"])

    def test_unauthorized_recommendation_is_never_chosen(self) -> None:
        ex = [_facts("codex"), _facts("claude_code"), _facts("antigravity", authorized=False)]
        d = route_task(task={**self.TASK, "recommended_execution_agent": "antigravity"}, executors=ex)
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertIn("NOT_AUTHORIZED_BY_OWNER_POLICY", d["explanation"])
        self.assertIn(f"{ARCHITECT}'s recommendation (Antigravity) is not eligible", d["explanation"])

    def test_evidence_ranks_only_with_enough_verified_outcomes(self) -> None:
        ex = [_facts("codex"), _facts("claude_code")]
        few = [EvidenceRecord("claude_code", None, "python_code", True, "r")] * (MIN_EVIDENCE - 1)
        self.assertTrue(route_task(task=self.TASK, executors=ex, evidence=few)["provisional"])
        ev = [EvidenceRecord("claude_code", None, "python_code", True, f"r{i}") for i in range(4)]
        ev += [EvidenceRecord("codex", None, "python_code", i == 0, f"c{i}") for i in range(4)]
        ev += [EvidenceRecord("codex", None, "frontend_code", True, f"f{i}") for i in range(9)]  # other category ignored
        d = route_task(task=self.TASK, executors=ex, evidence=ev)
        self.assertEqual((d["chosen_agent_kind"], d["basis"], d["provisional"]), ("claude_code", "VERIFIED_EXECUTOR_EVIDENCE", False))
        self.assertIn("4 of 4 passed", d["explanation"])
        self.assertGreater(wilson_lower_bound(4, 4), wilson_lower_bound(1, 4))
        # Evidence never overrides a hard limit.
        d2 = route_task(task=self.TASK, executors=[_facts("codex"), _facts("claude_code", availability_status="USAGE_LIMITED")], evidence=ev)
        self.assertEqual(d2["chosen_agent_kind"], "codex")

    def test_models_only_when_listed_for_a_signed_in_account(self) -> None:
        listed = ("gemini-4-carbon-high", "gemini-4-hydrogen-medium")
        ok = route_task(task=self.TASK, executors=[_facts("antigravity", models=listed, models_verified_for_account=True)],
                        pinned_models={"antigravity": "gemini-4-carbon-high"})
        self.assertEqual((ok["chosen_model_id"], ok["model_basis"]), ("gemini-4-carbon-high", "OWNER_PINNED"))
        missing = route_task(task=self.TASK, executors=[_facts("antigravity", models=listed, models_verified_for_account=True), _facts("codex")],
                             pinned_models={"antigravity": "gemini-9-ultra"})
        self.assertEqual(missing["chosen_agent_kind"], "codex")
        self.assertIn("PINNED_MODEL_UNAVAILABLE:gemini-9-ultra", missing["explanation"])
        unverified = route_task(task=self.TASK, executors=[_facts("antigravity", models=listed, models_verified_for_account=False)],
                                pinned_models={"antigravity": "gemini-4-carbon-high"})
        self.assertIsNone(unverified["chosen_agent_kind"])
        self.assertIn("PINNED_MODEL_NOT_VERIFIED_FOR_ACCOUNT", unverified["explanation"])

    def test_hard_limits_privacy_sign_in_and_quota(self) -> None:
        ex = [_facts("codex"), _facts("claude_code", sign_in="NOT_SIGNED_IN"), _facts("antigravity", sign_in="UNVERIFIABLE")]
        d = route_task(task=self.TASK, executors=ex)
        self.assertEqual(d["chosen_agent_kind"], "codex")
        reasons = {c["agent_kind"]: c["exclusion_reasons"] for c in d["candidates"]}
        self.assertEqual(reasons["claude_code"], ["SIGN_IN_NOT_SIGNED_IN"])
        self.assertEqual(reasons["antigravity"], ["SIGN_IN_UNVERIFIABLE"])
        p = route_task(task=self.TASK, executors=[_facts("codex")], executor_privacy="no_external_executors")
        self.assertIsNone(p["chosen_agent_kind"])
        self.assertEqual(p["basis"], "NO_ELIGIBLE_EXECUTOR")
        self.assertIn("PRIVACY_NO_EXTERNAL_EXECUTORS", p["explanation"])

    def test_same_inputs_same_decision(self) -> None:
        ex = [_facts("codex"), _facts("antigravity")]
        a = route_task(task=self.TASK, executors=ex)
        b = route_task(task=dict(self.TASK), executors=list(ex))
        self.assertEqual(a, b)
        self.assertNotEqual(a["inputs_sha256"], route_task(task={**self.TASK, "task_revision": 3}, executors=ex)["inputs_sha256"])


class _ScriptedSol:
    """Offline Sol: plans three tasks with optional executor recommendations, approves reviews, evaluates."""

    def __init__(self, rec: Dict[str, Optional[str]]) -> None:
        self.rec = rec
        self.calls: List[str] = []

    def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload, on_text_delta=None):
        self.calls.append(f"{role}:{turn_type}")
        if turn_type in ("plan", "plan_correction"):
            tasks = []
            for tid, path, deps in (("T1", A, []), ("T2", B, []), ("T3", C, ["T1"])):
                t = {"task_id": tid, "title": f"Implement {path}", "description": f"Implement {path}.", "assigned_role": "sol",
                     "dependencies": deps, "scope_paths": [path], "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None}
                if self.rec.get(tid):
                    t["recommended_execution_agent"] = self.rec[tid]
                tasks.append(t)
            text = json.dumps({"tasks": tasks})
        elif prompt_payload.get("review_mode"):
            text = json.dumps({"approved": True, "summary": "ok", "blockers": [], "next_action": "promote", "owner_question": None,
                               "reviewed_agent_kind": prompt_payload.get("external_agent_kind")})
        elif turn_type == "post_execution_eval":
            text = json.dumps({"evaluated_task_id": task_id, "outcome_assessment": "passed", "next_step_decision": "continue_next_task",
                               "recommended_next_task_id": None, "summary": "ok", "owner_message": "ok", "proposed_follow_up_tasks": []})
        else:
            text = json.dumps({"status": "acknowledged"})
        return WorkflowTransportResponse(model_id=model.model_id, attempt_id=f"sim_{len(self.calls)}", http_status=200, completed=True,
                                         response_text=text, response_origin="SIMULATED_OFFLINE_FIXTURE")


@runs_coding_agents
class RoutedExecutionTests(unittest.TestCase):
    """Real engine + controller + bubblewrap + verifier; executors are the offline doubles."""

    PID = "routing_test"

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        (self.root / "state").mkdir(mode=0o700)
        self.ws = self.root / "workspace"
        self.contract = _seed_three_module_git_project(self.ws)
        self.now = [1795900000.0]
        self.boundary = TrustedLocalOperatorBoundary(self.root / "operator.key", clock_fn=lambda: self.now[0])
        self.boundary.ensure_key_initialized()
        self.secret = (self.root / "operator.key").read_text(encoding="utf-8").strip()
        self.bins = install_executor_doubles(self.root / "bin")
        self.cfg = synthetic_system_config()
        self.store = ProjectStateStore(self.root / "state" / "wf.db")
        self.store.create_or_load_project(project_id=self.PID, objective="routing", constraints=[], workspace_path=str(self.ws),
                                          active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id)
        self._env_keys: List[str] = []
        self.set_env(MOCK_EXEC_FILES=json.dumps(GOOD))

    def tearDown(self) -> None:
        for k in self._env_keys:
            os.environ.pop(k, None)
        self._tmp.cleanup()

    def set_env(self, **kw: str) -> None:
        for k, v in kw.items():
            os.environ[k] = v
            self._env_keys.append(k)

    def plan(self, **per_kind: Dict[str, List[str]]) -> None:
        self.set_env(MOCK_EXEC_PLAN=json.dumps(per_kind))

    def controller(self) -> ExternalAgentController:
        return ExternalAgentController(
            store=self.store,
            adapters={"codex": CodexAgentAdapter(executable=self.bins["codex"]),
                      "claude_code": ClaudeCodeAgentAdapter(executable=self.bins["claude_code"]),
                      "antigravity": AntigravityAgentAdapter(executable=self.bins["antigravity"])},
            operator_boundary=self.boundary, require_owner_authorization=True, require_bwrap_isolation=True,
            require_subscription_auth=True, copy_host_auth=False, clock_fn=lambda: self.now[0],
        )

    def engine(self, rec: Dict[str, Optional[str]], *, pins: Optional[Dict[str, str]] = None, order=()) -> LunaSolWorkflowEngine:
        self.sol = _ScriptedSol(rec)
        self.ctl = self.controller()
        eng = LunaSolWorkflowEngine(
            config=self.cfg, store=self.store, transport=self.sol, verifier=IsolatedProjectVerifier(), clock_fn=lambda: self.now[0],
            replay_only=True, operator_boundary=self.boundary, require_trusted_operator_proof=True, external_agent_controller=self.ctl,
            default_external_agent_kind="antigravity", external_agent_fallback_order=("claude_code", "codex"),
            enable_automatic_agent_handoff=True, enable_executor_routing=True, executor_model_pins=pins, executor_preference_order=order,
        )
        ok, _, _ = eng.ensure_validated_plan(project_id=self.PID, contract=self.contract)
        self.assertTrue(ok)
        return eng

    def grant(self, agents: List[str]) -> None:
        proj = self.store.get_project(self.PID)
        proof = self.boundary.issue_proof(actor_id="owner_test", action="grant_external_agent_authorization", target_id=self.PID, supplied_secret=self.secret)
        g = create_signed_external_agent_grant(
            boundary=self.boundary, project_id=self.PID, workspace_dir=self.ws, approved_agent_kinds=agents,
            plan_revision=int(proj["plan_revision"]), plan_hash=str(proj["plan_hash"]), max_runs=0, cumulative_max_runs=None,
            prior_cumulative_runs=0, allow_dirty_git=False, ttl_seconds=0.0, owner_proof=proof, approval_note="offline routing test")
        self.store.save_external_agent_authorization(g)

    def step(self, eng: LunaSolWorkflowEngine) -> Dict[str, Any]:
        return eng.execute_single_step(project_id=self.PID, workspace_dir=self.ws, contract=self.contract)

    def decisions(self, task_id: str) -> List[Dict[str, Any]]:
        return self.store.list_executor_routing_decisions(self.PID, task_id=task_id)

    def runs(self, task_id: str) -> List[Dict[str, Any]]:
        return self.store.list_external_agent_runs(self.PID, task_id=task_id)

    # ---------------------------------------------------------------------------------------------------
    def test_01_three_executors_route_per_task_and_record_true_provenance(self) -> None:
        self.plan(codex={B: ["write:b"]}, claude_code={C: ["write:c"]}, antigravity={A: ["write:a"]})
        eng = self.engine({"T1": "antigravity", "T2": "codex", "T3": "claude_code"})
        self.grant(["antigravity", "claude_code", "codex"])
        results = [self.step(eng) for _ in range(3)]
        self.assertEqual([r["action"] for r in results], ["TASK_COMPLETED"] * 3, results)
        used = {}
        for tid, kind in (("T1", "antigravity"), ("T2", "codex"), ("T3", "claude_code")):
            d = self.decisions(tid)[-1]
            r = self.runs(tid)[-1]
            used[tid] = r["agent_kind"]
            self.assertEqual((d["chosen_agent_kind"], d["basis"], d["provisional"]), (kind, "SOL_RECOMMENDATION_PROVISIONAL", True))
            self.assertEqual(d["outcome"], "VERIFIED_PASSED")
            self.assertEqual(d["run_id"], r["run_id"])
            self.assertEqual(r["routing_decision_id"], d["decision_id"])
            self.assertEqual(r["execution_origin"], "SUBSTITUTE_EXECUTABLE")  # never presented as the real CLI
            if kind == "antigravity":  # listed models + quota: a specific model is chosen by the provisional rule and sent
                self.assertEqual((d["chosen_model_id"], d["model_basis"]), ("claude-sonnet-5-5-medium", "PROVISIONAL_RULE"))
                self.assertEqual(r["requested_model_id"], "claude-sonnet-5-5-medium")
                cand = next(c for c in d["decision"]["candidates"] if c["agent_kind"] == "antigravity")
                self.assertEqual(cand["model_quota"]["group"], "Claude and GPT models")
            else:  # these CLIs list no models: their own default is used and nothing is claimed
                self.assertIsNone(r["requested_model_id"])
        self.assertEqual(used, {"T1": "antigravity", "T2": "codex", "T3": "claude_code"})
        agy_run, codex_run, claude_run = self.runs("T1")[-1], self.runs("T2")[-1], self.runs("T3")[-1]
        self.assertEqual(agy_run["provider_status"], "SUCCESS")
        self.assertEqual(agy_run["usage"]["total_tokens"], 1550)
        self.assertEqual(agy_run["reported_model_id"], "claude-sonnet-5-5-medium")  # what the CLI itself reported using
        self.assertTrue(agy_run["session_id"].startswith("agy-conv-"))
        self.assertEqual(codex_run["usage"]["output_tokens"], 250)
        self.assertIn("notional cost 0.0123", claude_run["billing_note"])
        self.assertEqual(eng.live_api_dispatches, 0)
        for path, key in ((A, "a"), (B, "b"), (C, "c")):
            self.assertEqual((self.ws / path).read_text(encoding="utf-8"), GOOD[key])

    def test_02_antigravity_runs_sandboxed_without_owner_credentials_or_api_keys(self) -> None:
        self.plan(antigravity={A: ["write:a"]})
        self.set_env(GEMINI_API_KEY="AIza-should-never-reach-the-agent")
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        events = self.store.list_external_agent_events(self.runs("T1")[-1]["run_id"]) if hasattr(self.store, "list_external_agent_events") else None
        seen = None
        for ev in events or []:
            raw = ev.get("raw_redacted") or {}
            if raw.get("event") == "init":
                seen = raw["init"]["mock_seen"]
        self.assertIsNotNone(seen, "init event with what the double saw was not stored")
        self.assertEqual(seen, {"home": "/agent_home", "settings": True, "gemini_key_visible": False, "host_oauth_visible": False})
        iso = self.ctl.antigravity_profile_home
        cfg = json.loads((iso / ".gemini" / "antigravity-cli" / "settings.json").read_text())
        self.assertEqual((cfg["permissions"]["deny"][0], cfg["useG1Credits"]), ("command(*)", False))
        self.assertFalse((iso / ".gemini" / "oauth_creds.json").exists())

    def test_03_unauthorized_recommendation_is_replaced_and_explained(self) -> None:
        self.plan(codex={A: ["write:a"]}, antigravity={A: ["write:a"]})
        eng = self.engine({"T1": "antigravity"})
        self.grant(["claude_code", "codex"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        d = self.decisions("T1")[-1]
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertEqual(self.runs("T1")[-1]["agent_kind"], "codex")
        excl = {c["agent_kind"]: c["exclusion_reasons"] for c in d["decision"]["candidates"]}
        self.assertEqual(excl["antigravity"], ["NOT_AUTHORIZED_BY_OWNER_POLICY"])
        self.assertTrue(all(r["agent_kind"] != "antigravity" for r in self.store.list_external_agent_runs(self.PID)))

    def test_04_pinned_model_is_sent_and_reported_or_the_executor_is_skipped(self) -> None:
        self.plan(antigravity={A: ["write:a"], B: ["write:b"]}, codex={B: ["write:b"]})
        eng = self.engine({"T1": "antigravity", "T2": "antigravity"}, pins={"antigravity": "gemini-4-carbon-high"})
        self.grant(["antigravity", "codex"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        r = self.runs("T1")[-1]
        self.assertEqual((r["requested_model_id"], r["reported_model_id"]), ("gemini-4-carbon-high", "gemini-4-carbon-high"))
        self.assertIn("--model", r["command_argv"])
        eng.executor_model_pins = {"antigravity": "gemini-9-ultra"}  # not in the CLI's list
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        d = self.decisions("T2")[-1]
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertIn("PINNED_MODEL_UNAVAILABLE:gemini-9-ultra", d["explanation"])

    def test_05_quota_failure_hands_off_with_a_new_recorded_decision(self) -> None:
        self.plan(antigravity={A: ["quota"]}, claude_code={A: ["write:a"]})
        eng = self.engine({"T1": "antigravity"}, order=("antigravity", "claude_code"))
        self.grant(["antigravity", "claude_code", "codex"])
        res = self.step(eng)
        self.assertEqual(res["action"], "TASK_COMPLETED", res)
        ds = self.decisions("T1")
        self.assertEqual([(d["chosen_agent_kind"], d["trigger"], d["outcome"]) for d in ds],
                         [("antigravity", "TASK_START", "RUN_USAGE_LIMITED"), ("claude_code", "HANDOFF_AFTER_USAGE_LIMITED", "VERIFIED_PASSED")])
        excl = {c["agent_kind"]: c["exclusion_reasons"] for c in ds[1]["decision"]["candidates"]}
        self.assertIn("EXCLUDED_AFTER_PRIOR_ATTEMPT", excl["antigravity"])
        self.assertEqual(self.store.get_external_agent_availability(self.PID, "antigravity")["status"], "USAGE_LIMITED")
        self.assertEqual([r["status"] for r in self.runs("T1")], ["USAGE_LIMITED", "COMPLETED"])

    def test_06_out_of_scope_edit_is_rejected_and_nothing_is_promoted(self) -> None:
        self.plan(antigravity={A: ["out_of_scope:a"]})
        init_before = (self.ws / "app" / "__init__.py").read_text()
        a_before = (self.ws / A).read_text()
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity"])
        res = self.step(eng)
        self.assertNotEqual(res["action"], "TASK_COMPLETED")
        self.assertEqual(self.runs("T1")[0]["status"], "REJECTED_SCOPE_VIOLATION")
        self.assertEqual(((self.ws / "app" / "__init__.py").read_text(), (self.ws / A).read_text()), (init_before, a_before))
        self.assertEqual(self.decisions("T1")[0]["outcome"], "RUN_REJECTED_SCOPE_VIOLATION")

    def test_07_false_completion_claims_never_complete_a_task(self) -> None:
        self.plan(antigravity={A: ["no_change"], B: ["result_error"]})
        eng = self.engine({"T1": "antigravity", "T2": "antigravity"})
        self.grant(["antigravity"])
        r1 = self.step(eng)
        self.assertNotEqual(r1["action"], "TASK_COMPLETED")
        self.assertNotIn(self.store.get_task(self.PID, "T1")["status"], ("COMPLETED", "COMPLETED_VERIFIED"))
        self.assertTrue(all(d["outcome"] != "VERIFIED_PASSED" for d in self.decisions("T1")))
        # Exit code 0 with a CANCELED result: FAILED, never COMPLETED.
        ad = AntigravityAgentAdapter(executable=self.bins["antigravity"])
        spec = ExternalAgentTaskSpec(project_id=self.PID, task_id="T2", task_revision=int(self.store.get_task(self.PID, "T2")["task_revision"]),
                                     scope_hash=str(self.store.get_task(self.PID, "T2")["scope_hash"]), title="t", description="d",
                                     scope_paths=(B,), forbidden_paths=("tests/",))
        res = self.ctl.run_task(agent_kind="antigravity", spec=spec, workspace_dir=self.ws, contract=self.contract)
        self.assertEqual(res.status, ExternalAgentStatus.FAILED)
        self.assertIn("CANCELED", res.error_message)
        self.assertEqual(res.proposed_files, {})
        del ad

    def test_08_unverifiable_sign_in_blocks_antigravity_before_any_run(self) -> None:
        self.set_env(MOCK_AGY_NO_LOGIN_STATUS="1")
        self.plan(antigravity={A: ["write:a"]}, codex={A: ["write:a"]})
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity", "codex"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        d = self.decisions("T1")[0]
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertIn("SIGN_IN_UNVERIFIABLE", d["explanation"])
        with self.assertRaises(LiveAuthorizationError) as cm:
            self.ctl.verify_subscription_auth_in_sandbox("antigravity")
        self.assertIn("ANTIGRAVITY_SIGN_IN_UNVERIFIABLE", str(cm.exception))
        self.assertTrue(all(r["agent_kind"] != "antigravity" for r in self.store.list_external_agent_runs(self.PID)))

    def test_09_privacy_limit_pauses_the_task_with_the_reason(self) -> None:
        doc = json.loads((self.ws / "verification_contract.json").read_text())
        doc["executor_privacy"] = "no_external_executors"
        (self.ws / "verification_contract.json").write_text(json.dumps(doc))
        self.contract = ProjectVerificationContract.from_json_file(self.ws / "verification_contract.json")
        self.plan(antigravity={A: ["write:a"]})
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity"])
        res = self.step(eng)
        self.assertEqual(res["status"], "EXTERNAL_AGENT_UNAVAILABLE_PAUSED")
        d = self.decisions("T1")[0]
        self.assertEqual((d["chosen_agent_kind"], d["outcome"]), (None, "NO_ELIGIBLE_EXECUTOR"))
        self.assertIn("PRIVACY_NO_EXTERNAL_EXECUTORS", d["explanation"])
        self.assertEqual(self.store.list_external_agent_runs(self.PID), [])

    def _seed_outcomes(self, origin: str) -> None:
        """Earlier verified outcomes: Claude Code passed python tasks 3 times, Codex failed 3 times, each with a run of `origin`."""
        import sqlite3
        for kind, outcome in (("claude_code", "VERIFIED_PASSED"), ("codex", "VERIFIED_FAILED")):
            for i in range(MIN_EVIDENCE):
                row = self.store.record_executor_routing_decision(project_id=self.PID, trigger="TASK_START", decision={
                    "task_id": f"OLD{i}", "task_revision": 1, "chosen_agent_kind": kind, "chosen_model_id": None, "model_basis": "EXECUTOR_DEFAULT",
                    "basis": "DEFAULT_ORDER_PROVISIONAL", "provisional": True, "category": "python_code", "complexity": "low",
                    "explanation": "seed", "inputs_sha256": f"{kind}{i}{origin}"})
                run_id = f"seed_{kind}_{i}"
                c = sqlite3.connect(self.store.db_path)
                c.execute("INSERT INTO external_agent_runs (run_id, project_id, task_id, task_revision, agent_kind, status, started_at_utc, "
                          "finished_at_utc, updated_at_utc, execution_origin) VALUES (?,?,?,?,?,?,?,?,?,?)",
                          (run_id, self.PID, f"OLD{i}", 1, kind, "COMPLETED", "2026-12-16T10:00:00Z", "2026-12-16T10:01:00Z", "2026-12-16T10:01:00Z", origin))
                c.commit(); c.close()
                self.store.update_executor_routing_outcome(row["decision_id"], outcome=outcome, run_id=run_id)

    def test_10_verified_outcomes_become_evidence_for_later_tasks(self) -> None:
        self._seed_outcomes("INSTALLED_CLI")
        self.plan(claude_code={A: ["write:a"]}, codex={A: ["write:a"]})
        eng = self.engine({"T1": "codex"})
        self.grant(["claude_code", "codex"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        d = self.decisions("T1")[0]
        self.assertEqual((d["chosen_agent_kind"], d["basis"], d["provisional"]), ("claude_code", "VERIFIED_EXECUTOR_EVIDENCE", False))

    def test_10b_simulated_outcomes_are_never_evidence(self) -> None:
        """The same record from test doubles counts for nothing: Sol's recommendation (Codex) stays, and it is provisional."""
        self._seed_outcomes("SUBSTITUTE_EXECUTABLE")
        self.plan(claude_code={A: ["write:a"]}, codex={A: ["write:a"]})
        eng = self.engine({"T1": "codex"})
        self.grant(["claude_code", "codex"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        d = self.decisions("T1")[0]
        self.assertEqual((d["chosen_agent_kind"], d["basis"], d["provisional"]), ("codex", "SOL_RECOMMENDATION_PROVISIONAL", 1))

    def test_11_correction_stays_with_the_executor_and_is_bounded(self) -> None:
        self.plan(antigravity={A: ["write:a_bad", "write:a"]})
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity"])
        self.assertEqual(self.step(eng)["action"], "TASK_COMPLETED")
        runs = self.runs("T1")
        self.assertEqual([r["agent_kind"] for r in runs], ["antigravity", "antigravity"])
        self.assertEqual(self.decisions("T1")[-1]["outcome"], "VERIFIED_PASSED")
        self.assertEqual(len(self.decisions("T1")), 1)
        self.assertGreaterEqual(int(self.store.get_task(self.PID, "T1")["correction_count"]), 1)

    def test_13_handoff_target_that_changes_nothing_never_completes_and_never_crashes(self) -> None:
        self.plan(antigravity={A: ["quota"]}, codex={A: ["no_change"]})
        eng = self.engine({"T1": "antigravity"})
        self.grant(["antigravity", "codex"])
        res = self.step(eng)
        self.assertEqual(res["action"], "TASK_ESCALATED", res)
        self.assertEqual(self.store.get_task(self.PID, "T1")["status"], "FAILED_ESCALATED")
        hoffs = self.store.list_external_agent_handoffs(self.PID, task_id="T1")
        self.assertEqual([h["status"] for h in hoffs], ["PENDING"])  # preserved for the owner, not marked consumed
        self.assertTrue(all(d["outcome"] != "VERIFIED_PASSED" for d in self.decisions("T1")))
        self.assertEqual((self.ws / A).read_text(), "def add_positive(a: int, b: int) -> int:\n    return 0  # BUG\n")

    def test_12_execution_origin_is_installed_cli_only_for_the_real_path(self) -> None:
        self.assertEqual(external_agent_execution_origin("antigravity", str(self.bins["antigravity"])), "SUBSTITUTE_EXECUTABLE")
        import shutil as _sh
        real = _sh.which("agy")
        if real:
            self.assertEqual(external_agent_execution_origin("antigravity", real), "INSTALLED_CLI")


FIX = Path(__file__).resolve().parent / "fixtures"


class ModelRoutingTests(unittest.TestCase):
    """Model-level choice from the account's real model list and quota (captured from agy 1.5.32 with zero-inference commands)."""

    def setUp(self) -> None:
        from integration.antigravity_adapter import map_models_to_quota, parse_agy_models_output, parse_agy_usage_json
        self.models = parse_agy_models_output((FIX / "agy_models_1_5_32.txt").read_text())
        self.usage = parse_agy_usage_json((FIX / "agy_usage_1_5_32.json").read_text())
        self.quota = map_models_to_quota(self.models, self.usage)

    def agy(self, quota=None, **kw: Any) -> ExecutorFacts:
        return _facts("antigravity", models=tuple(m["model_id"] for m in self.models), models_verified_for_account=True,
                      model_quota=self.quota if quota is None else quota, **kw)

    def task(self, complexity: str) -> Dict[str, Any]:
        desc = {"low": "x", "medium": "y" * 900, "high": "z" * 2500}[complexity]
        return {"task_id": "T", "scope_paths": ["pkg/a.py"], "description": desc, "recommended_execution_agent": "antigravity"}

    def test_real_usage_output_maps_every_listed_model_to_its_quota_group(self) -> None:
        self.assertEqual(len(self.models), 20)
        self.assertEqual({g["name"] for g in self.usage["groups"]}, {"Gemini Models", "Claude and GPT models"})
        self.assertEqual(len(self.quota), 20)
        self.assertEqual(self.quota["claude-opus-5-5-high"]["group"], "Claude and GPT models")
        self.assertEqual(self.quota["gemini-pro-orchestrator-neon"]["group"], "Gemini Models")
        g = next(g for g in self.usage["groups"] if g["name"] == "Gemini Models")
        self.assertEqual(g["limiting_window"], "weekly")  # the smaller of the 5-hour and weekly windows counts

    def test_provisional_model_follows_quota_published_positioning_and_complexity(self) -> None:
        got = {c: route_task(task=self.task(c), executors=[self.agy()]) for c in ("low", "medium", "high")}
        self.assertEqual({c: d["chosen_model_id"] for c, d in got.items()},
                         {"low": "claude-sonnet-5-5-medium", "medium": "claude-sonnet-5-5-high", "high": "claude-opus-5-5-high"})
        for d in got.values():
            self.assertEqual((d["model_basis"], d["provisional"]), ("PROVISIONAL_RULE", True))
            self.assertIn("quota group has the most left", d["explanation"])
        # With the Claude group used up, the Gemini group wins and its documented default family is used.
        tight = {k: dict(v, remaining_fraction=0.0) if v["group"] == "Claude and GPT models" else dict(v, remaining_fraction=0.6)
                 for k, v in self.quota.items()}
        d = route_task(task=self.task("high"), executors=[self.agy(quota=tight)])
        self.assertEqual(d["chosen_model_id"], "gemini-4-neon-xhigh")
        self.assertIn("documented default family", d["explanation"])
        self.assertIn("claude-opus-5-5-high", d["candidates"][0]["models_excluded_for_quota"])

    def test_no_reserve_by_default_used_up_quota_and_an_owner_reserve_exclude(self) -> None:
        low = {k: dict(v, remaining_fraction=0.02) for k, v in self.quota.items()}
        d = route_task(task=self.task("low"), executors=[self.agy(quota=low), _facts("codex")])
        self.assertEqual(d["chosen_agent_kind"], "antigravity")  # 2% left is still usable: no reserve unless the owner sets one
        self.assertEqual(d["quota_reserve"], 0.0)
        empty = {k: dict(v, remaining_fraction=0.0) for k, v in self.quota.items()}
        d = route_task(task=self.task("low"), executors=[self.agy(quota=empty), _facts("codex")])
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertIn("QUOTA_EXHAUSTED", d["explanation"])
        d = route_task(task=self.task("low"), executors=[self.agy(quota=empty), _facts("codex")], pinned_models={"antigravity": "gemini-4-neon-high"})
        self.assertIn("PINNED_MODEL_QUOTA_EXHAUSTED:gemini-4-neon-high", d["explanation"])
        d = route_task(task=self.task("low"), executors=[self.agy(quota=low), _facts("codex")], quota_reserve=0.05)  # the owner's own reserve
        self.assertEqual(d["chosen_agent_kind"], "codex")
        self.assertIn("QUOTA_BELOW_OWNER_RESERVE", d["explanation"])

    def test_orchestrator_models_are_never_a_provisional_choice(self) -> None:
        only = {"gemini-pro-orchestrator-neon": self.quota["gemini-pro-orchestrator-neon"], "gemini-4-hydrogen-high": self.quota["gemini-4-hydrogen-high"]}
        fx = _facts("antigravity", models=tuple(only), models_verified_for_account=True, model_quota=only)
        self.assertEqual(route_task(task=self.task("high"), executors=[fx])["chosen_model_id"], "gemini-4-hydrogen-high")

    def test_benchmark_ranks_only_with_enough_runs_and_failures_demote(self) -> None:
        from integration.executor_routing import BenchmarkRecord
        few = [BenchmarkRecord("claude-sonnet-5-5", 2, 2, "h", "s")]
        d = route_task(task=self.task("high"), executors=[self.agy()], benchmark=few)
        self.assertEqual(d["chosen_model_id"], "claude-opus-5-5-high")  # 2 runs rank nothing
        good = [BenchmarkRecord("claude-sonnet-5-5", 4, 4, "h", "s")]
        d = route_task(task=self.task("high"), executors=[self.agy()], benchmark=good)
        self.assertEqual((d["chosen_model_id"], d["model_basis"]), ("claude-sonnet-5-5-high", "BENCHMARK_PROVISIONAL"))
        bad = [BenchmarkRecord("claude-opus-5-5", 3, 0, "h", "s")]
        d = route_task(task=self.task("high"), executors=[self.agy()], benchmark=bad)
        self.assertEqual(d["chosen_model_id"], "claude-sonnet-5-5-high")  # a family that failed every run is avoided

    @unittest.skipUnless(ARCHIVE_PRESENT, ARCHIVE_ABSENT_REASON)
    def test_frozen_benchmark_is_read_and_labelled_with_its_harness(self) -> None:
        from integration.executor_routing import load_benchmark_evidence
        recs = {b.model_family: b for b in load_benchmark_evidence(Path(__file__).resolve().parent.parent)}
        self.assertEqual((recs["gemini-4-carbon"].evaluable_runs, recs["gemini-4-carbon"].passed_runs), (1, 0))
        self.assertIn("FloodGate one-shot", recs["gemini-4-carbon"].harness)
        fx = self.agy(quota={k: dict(v, remaining_fraction=1.0) for k, v in self.quota.items()}, )
        d = route_task(task=self.task("medium"), executors=[_facts("antigravity", models=("gemini-4-carbon-high",), models_verified_for_account=True)],
                       benchmark=list(recs.values()))
        self.assertIn("too few to rank", d["explanation"])
        del fx

    def test_only_installed_cli_runs_are_evidence(self) -> None:
        from integration.executor_routing import evidence_from_store_rows
        decs = [{"decision_id": f"d{i}", "chosen_agent_kind": "codex", "chosen_model_id": None, "category": "python_code",
                 "outcome": "VERIFIED_PASSED", "run_id": f"r{i}"} for i in range(4)]
        decs.append({"decision_id": "d9", "chosen_agent_kind": "codex", "category": "python_code", "outcome": "RUN_CRASHED", "run_id": "r9"})
        runs = [{"run_id": "r0", "execution_origin": "INSTALLED_CLI", "started_at_utc": "2026-12-16T10:00:00Z", "finished_at_utc": "2026-12-16T10:02:00Z"},
                {"run_id": "r1", "execution_origin": "SUBSTITUTE_EXECUTABLE"}, {"run_id": "r2", "execution_origin": None},
                {"run_id": "r9", "execution_origin": "INSTALLED_CLI"}]
        ev = evidence_from_store_rows(decs, runs)
        self.assertEqual([(e.source, e.passed, e.run_completed) for e in ev], [("routing_decision:d0", True, True), ("routing_decision:d9", False, False)])
        self.assertEqual(ev[0].duration_s, 120.0)


@runs_coding_agents
class AntigravitySandboxKeyringTests(unittest.TestCase):
    def test_sandbox_names_a_missing_bus_and_mounts_no_bus_or_runtime_dir(self) -> None:
        from integration.external_agent_controller import build_bwrap_isolated_argv
        with tempfile.TemporaryDirectory() as td:
            t = Path(td)
            for d in ("ws", "out", "home"):
                (t / d).mkdir()
            argv = build_bwrap_isolated_argv(inner_argv=["agy", "login", "--status"], agent_kind="antigravity", staging_dir=t / "ws",
                                             output_dir=t / "out", isolated_agent_home=t / "home", binary_path=Path(sys.executable))
        i = argv.index("DBUS_SESSION_BUS_ADDRESS")
        self.assertEqual((argv[i - 1], argv[i + 1]), ("--setenv", "unix:path=/nonexistent"))
        self.assertIn("--clearenv", argv)
        mounted = [argv[k + 1] for k, a in enumerate(argv) if a in ("--bind", "--ro-bind", "--dev-bind")]
        self.assertFalse([m for m in mounted if m.startswith(("/run", "/var/run", "/nonexistent")) or m.endswith("bus")], mounted)
        self.assertNotIn("XDG_RUNTIME_DIR", argv)
        for kind in ("codex", "claude_code"):   # unchanged for the other executors
            with tempfile.TemporaryDirectory() as td:
                t = Path(td)
                for d in ("ws", "out", "home"):
                    (t / d).mkdir()
                other = build_bwrap_isolated_argv(inner_argv=["x"], agent_kind=kind, staging_dir=t / "ws", output_dir=t / "out",
                                                  isolated_agent_home=t / "home", binary_path=Path(sys.executable))
            self.assertNotIn("DBUS_SESSION_BUS_ADDRESS", other)


@unittest.skipUnless(os.path.exists(os.path.expanduser("~/.local/bin/agy")) or os.environ.get("DECIPLAIN_REAL_AGY"), "real agy not installed")
class RealAgySandboxPlumbingTests(unittest.TestCase):
    """The REAL installed agy inside the REAL sandbox with an empty Deciplain profile: zero-inference status commands only.
    Proves the sandbox hides the desktop keyring (the owner's own sign-in is not visible) and that the check fails closed."""

    def test_unsigned_profile_is_reported_not_signed_in_inside_the_sandbox(self) -> None:
        real = os.environ.get("DECIPLAIN_REAL_AGY") or os.path.realpath(os.path.expanduser("~/.local/bin/agy"))
        with tempfile.TemporaryDirectory() as td:
            store = ProjectStateStore(Path(td) / "wf.db")
            ctl = ExternalAgentController(store=store, adapters={"antigravity": AntigravityAgentAdapter(executable=real)},
                                          antigravity_profile_home=Path(td) / "profile")
            with self.assertRaises(LiveAuthorizationError) as cm:
                ctl.verify_subscription_auth_in_sandbox("antigravity")
            self.assertIn("not signed in", str(cm.exception))
            r = ctl.run_zero_inference_probe("antigravity", ["login", "--status"])
            self.assertEqual(r.returncode, 1)
            self.assertTrue((Path(td) / "profile" / ".gemini" / "antigravity-cli" / "settings.json").exists())
            self.assertFalse(ctl.list_models_for_routing("antigravity").get("quota"))


if __name__ == "__main__":
    unittest.main()
