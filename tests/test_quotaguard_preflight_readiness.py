"""Targeted Offline Preflight Verification Tests for QuotaGuard First Live Pilot.

Verifies all 9 preflight gates strictly offline (0 live external API calls,
0 owner grants generated on the owner's behalf outside temp unit tests,
0 QuotaGuard solutions written):
  1. Luna receives actual PROJECT_BRIEF.md, constraints, full verification_contract,
     and workspace source_inventory.
  2. Sol receives exact current scoped_source_files, dependency_source_files,
     read_only_test_files, acceptance_criteria, approved human_decision, and
     correction feedback + previous_submission.
  3. Reservations are computed from ACTUAL serialized JSON HTTP request payload bytes,
     growing accurately when correction context expands the serialized request.
  4. Live adapter consumes fresh authenticated read-only GET /v1/models,
     GET /api/payg/catalog (with Standard set equality and live tariffs), and
     GET /api/usage/token/ evidence (failing closed on missing, stale, tampered,
     or routing-drifted preflight evidence — never relying solely on frozen reference tariffs).
  5. Planning and execution grants CANNOT reset cumulative spending or cumulative
     dispatch limits; overlapping active grants are blocked until explicitly revoked
     via `auth revoke`.
  6. `recovery_probe` and `replan_after_global_rejection` MUST be separately authorized
     (never bundled with planning or execution grants).
  7. Fresh private disposable workspace and state directories enforce POSIX 0700.
  8. Historical 14 DBs, 17 locked artifacts, 175 frozen benchmark files, and
     `paid_benchmark_dispatch_allowed=false` remain completely preserved.
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import stat
import tempfile
import threading
import unittest
from tests._private_files import assert_private
from typing import Any, Dict, List

from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import ARCHIVE_PRESENT, benchmark_archive_integrity, install_synthetic_configuration, synthetic_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    build_exact_chat_request_body,
    compute_conservative_worst_case_micro_usd,
    fetch_and_verify_live_floodgate_preflight,
    load_and_verify_preflight_evidence,
    parse_verified_tariffs_from_preflight,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_live_project_grant,
    default_frozen_live_routes,
    validate_grant_action_separation,
    verify_live_authorization_for_dispatch,
)
from integration.operator_cli import dispatch_cli_command
from integration.pilot_project import (
    PILOT_CONSTRAINTS,
    PILOT_OBJECTIVE,
    seed_quotaguard_pilot_project,
)
from integration.project_store import ProjectStateStore
from integration.project_verifier import IsolatedProjectVerifier
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse
from tests.test_phase2c_live_local_readiness import MOCK_API_KEY, _make_chat_sse_chunks


class _PreflightMockFloodgateServer:
    """Local HTTP/SSE server implementing GET /v1/models, GET /api/payg/catalog, GET /api/usage/token/, and POST /v1/chat/completions."""

    def __init__(
        self,
        *,
        catalog_rates: Dict[str, str],
        extra_nonstandard_model: str = "",
        available_units: int = 854_268,
        post_handler=None,
    ) -> None:
        self.catalog_rates = dict(catalog_rates)
        self.extra_nonstandard_model = extra_nonstandard_model
        self.available_units = int(available_units)
        self.post_handler = post_handler
        self.get_paths: List[str] = []
        self.post_requests: List[Dict[str, Any]] = []
        srv_ref = self

        class _Handler(BaseHTTPRequestHandler):
            def log_message(self, fmt: str, *args: Any) -> None:
                return

            def do_GET(self) -> None:
                srv_ref.get_paths.append(self.path)
                if self.path == "/v1/models":
                    if self.headers.get("Authorization") != f"Bearer {MOCK_API_KEY}":
                        self.send_response(401)
                        self.end_headers()
                        return
                    ids = sorted(srv_ref.catalog_rates.keys())
                    if srv_ref.extra_nonstandard_model:
                        ids.append(srv_ref.extra_nonstandard_model)
                    payload = {"data": [{"id": mid, "supported_endpoint_types": ["openai"]} for mid in ids]}
                    self._send_json(200, payload)
                    return
                if self.path == "/api/payg/catalog":
                    offerings = []
                    availability = {}
                    for mid, rate in sorted(srv_ref.catalog_rates.items()):
                        offerings.append({
                            "model": mid,
                            "group": "Standard",
                            "pricing": {
                                "input_per_million": rate,
                                "output_per_million": rate,
                                "minimum_usd": "0.000271",
                            },
                        })
                        availability[f"std:{mid}"] = {
                            "model": mid,
                            "group": "Standard",
                            "verified": True,
                            "operations": [{
                                "path": "/v1/chat/completions",
                                "available": True,
                                "reference": {
                                    "details": {
                                        "protocol_conversion": False,
                                        "streaming": {"supported": True},
                                        "token_limit": {"maximum": 1_073_741_823},
                                    }
                                },
                            }],
                        }
                    payload = {
                        "data": {
                            "catalog": {"version": "live-fresh-catalog-test-v9", "offerings": offerings},
                            "availability": availability,
                        }
                    }
                    self._send_json(200, payload)
                    return
                if self.path == "/api/usage/token/":
                    if self.headers.get("Authorization") != f"Bearer {MOCK_API_KEY}":
                        self.send_response(401)
                        self.end_headers()
                        return
                    total_granted = 1_000_000
                    total_used = total_granted - srv_ref.available_units
                    self._send_json(200, {
                        "data": {
                            "total_granted": total_granted,
                            "total_used": total_used,
                            "total_available": srv_ref.available_units,
                        }
                    })
                    return
                self.send_response(404)
                self.end_headers()

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0") or "0")
                raw = self.rfile.read(length)
                body = json.loads(raw.decode("utf-8"))
                req = {"path": self.path, "raw_bytes_len": len(raw), "body": body}
                srv_ref.post_requests.append(req)
                content = srv_ref.post_handler(len(srv_ref.post_requests), req)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("x-floodgate-request-id", f"fg_pre_req_{len(srv_ref.post_requests)}")
                self.end_headers()
                for chunk in _make_chat_sse_chunks(body["model"], content, prompt_tokens=1500, completion_tokens=600):
                    self.wfile.write(chunk.encode("utf-8"))
                    self.wfile.flush()

            def _send_json(self, code: int, obj: Dict[str, Any]) -> None:
                raw = json.dumps(obj).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        self._httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        self.port = self._httpd.server_address[1]
        self.origin = f"http://127.0.0.1:{self.port}"
        self.base_url = f"{self.origin}/v1"
        self.catalog_url = f"{self.origin}/api/payg/catalog"
        self.usage_url = f"{self.origin}/api/usage/token/"
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)

    def __enter__(self) -> "_PreflightMockFloodgateServer":
        self._thread.start()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self._httpd.shutdown()
        self._httpd.server_close()
        self._thread.join(timeout=5.0)


class QuotaGuardPreflightReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    def test_01_luna_receives_brief_constraints_contract_and_source_inventory(self) -> None:
        """Verifies Luna receives full PROJECT_BRIEF.md, constraints, verification_contract, and source_inventory."""
        with tempfile.TemporaryDirectory(prefix="qg_luna_ctx_") as tmp:
            root = Path(tmp)
            ws = root / "quotaguard_ws"
            contract = seed_quotaguard_pilot_project(ws, overwrite=True)
            store = ProjectStateStore(root / "state.db")
            captured: List[Dict[str, Any]] = []

            valid_qg_plan = json.dumps({
                "project_analysis": "Decomposed QuotaGuard pilot into 4 scoped tasks.",
                "tasks": [
                    {
                        "task_id": "Q1", "title": "Fix window limiter", "description": "Fix quotaguard/window.py.",
                        "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/window.py"],
                        "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
                    },
                    {
                        "task_id": "Q2", "title": "Retention & PII policy", "description": "Fix quotaguard/retention.py.",
                        "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/retention.py"],
                        "prerequisites": ["Owner policy approval"], "requires_human_approval": True,
                        "approval_gate_type": "data_retention_and_pii_redaction_policy",
                    },
                    {
                        "task_id": "Q3", "title": "Metrics exporter", "description": "Implement quotaguard/metrics.py.",
                        "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/metrics.py"],
                        "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
                    },
                    {
                        "task_id": "Q4", "title": "Gateway integration", "description": "Wire quotaguard/gateway.py.",
                        "assigned_role": "sol", "dependencies": ["Q1", "Q2"], "scope_paths": ["quotaguard/gateway.py"],
                        "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
                    },
                ],
            })

            class _CaptureLunaTransport:
                def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                    captured.append({"role": role, "turn_type": turn_type, "payload": prompt_payload})
                    return WorkflowTransportResponse(
                        model_id=model.model_id, attempt_id="cap_luna_1", http_status=200,
                        completed=True, response_text=valid_qg_plan,
                    )

            eng = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=_CaptureLunaTransport(),
                verifier=IsolatedProjectVerifier(), replay_only=True,
            )
            pid = "qg_luna_ctx_check"
            eng.initialize_or_resume_project(
                project_id=pid, objective=PILOT_OBJECTIVE, constraints=PILOT_CONSTRAINTS,
                workspace_dir=ws, contract=contract,
            )
            ok, tasks, _ = eng.ensure_validated_plan(project_id=pid, contract=contract)
            self.assertTrue(ok)
            self.assertEqual(len(tasks), 4)
            self.assertEqual(len(captured), 1)

            pl = captured[0]["payload"]
            # 1. Actual PROJECT_BRIEF.md
            self.assertIn("QuotaGuard", pl["project_brief"])
            self.assertIn("quotaguard/retention.py", pl["project_brief"])
            self.assertIn("30", pl["project_brief"])
            # 2. Constraints
            self.assertEqual(pl["constraints"], list(PILOT_CONSTRAINTS))
            # 3. Full verification_contract
            vc = pl["verification_contract"]
            self.assertEqual(vc["allowed_write_paths"], ["quotaguard/"])
            self.assertIn("tests/", vc["forbidden_paths"])
            self.assertEqual(vc["human_authorization_triggers"]["quotaguard/retention.py"], "data_retention_and_pii_redaction_policy")
            self.assertIn("quotaguard/window.py", vc["scoped_test_commands"])
            self.assertGreaterEqual(len(vc["acceptance_criteria"]), 4)
            # 4. Scoped workspace source_inventory (Gap 1A context isolation: allowed_write_paths only by default)
            inv_by_path = {item["path"]: item for item in pl["source_inventory"]}
            for expected_rel in (
                "quotaguard/__init__.py",
                "quotaguard/window.py",
                "quotaguard/retention.py",
                "quotaguard/metrics.py",
                "quotaguard/gateway.py",
            ):
                self.assertIn(expected_rel, inv_by_path)
                self.assertGreater(len(inv_by_path[expected_rel]["content"]), 20)
                self.assertEqual(inv_by_path[expected_rel]["context_role"], "allowed_write")
                self.assertTrue(inv_by_path[expected_rel]["writable_by_contract"])
            # Forbidden tests/ path MUST NOT leak into Luna context without explicit read_only_context_paths allowlisting
            self.assertNotIn("tests/test_quotaguard.py", inv_by_path)

            # 5. Explicit read-only context allowlisting exposes only the explicitly listed read-only path as non-writable
            from dataclasses import replace as _dc_replace
            contract_with_ro = _dc_replace(contract, read_only_context_paths=("tests/test_quotaguard.py",))
            ctx_with_ro = eng._collect_luna_planning_context(ws, contract_with_ro)
            ro_by_path = {item["path"]: item for item in ctx_with_ro["source_inventory"]}
            self.assertIn("tests/test_quotaguard.py", ro_by_path)
            self.assertGreater(len(ro_by_path["tests/test_quotaguard.py"]["content"]), 20)
            self.assertEqual(ro_by_path["tests/test_quotaguard.py"]["context_role"], "read_only_context")
            self.assertFalse(ro_by_path["tests/test_quotaguard.py"]["writable_by_contract"])
            self.assertTrue(ro_by_path["quotaguard/window.py"]["writable_by_contract"])

    def test_02_sol_receives_scoped_files_dependencies_tests_criteria_decisions_and_growing_correction_reservation(self) -> None:
        """Verifies Sol context richness AND serialized-payload reservation growth on correction turns."""
        with tempfile.TemporaryDirectory(prefix="qg_sol_ctx_") as tmp:
            root = Path(tmp)
            ws = root / "quotaguard_ws"
            contract = seed_quotaguard_pilot_project(ws, overwrite=True)
            store = ProjectStateStore(root / "state.db")
            pid = "qg_sol_ctx_check"
            store.create_or_load_project(
                project_id=pid, objective=PILOT_OBJECTIVE, constraints=PILOT_CONSTRAINTS,
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            store.save_planned_tasks(pid, [
                {
                    "task_id": "Q1", "title": "Window", "description": "Window module", "assigned_role": "sol",
                    "dependencies": [], "scope_paths": ["quotaguard/window.py"], "prerequisites": [],
                    "requires_human_approval": False, "approval_gate_type": None,
                },
                {
                    "task_id": "Q2", "title": "Retention", "description": "Retention module", "assigned_role": "sol",
                    "dependencies": [], "scope_paths": ["quotaguard/retention.py"], "prerequisites": [],
                    "requires_human_approval": True, "approval_gate_type": "data_retention_and_pii_redaction_policy",
                },
                {
                    "task_id": "Q4", "title": "Gateway", "description": "Integrate window and retention", "assigned_role": "sol",
                    "dependencies": ["Q1", "Q2"], "scope_paths": ["quotaguard/gateway.py"], "prerequisites": [],
                    "requires_human_approval": True, "approval_gate_type": "gateway_review",
                },
            ])
            # Mark Q1 and Q2 completed + approve Q4 decision so Q4 runs and captures dependency + approval context
            store.update_task_state(pid, "Q1", "COMPLETED", verified_pass=True, human_gate_satisfied=True)
            store.update_task_state(pid, "Q2", "COMPLETED", verified_pass=True, human_gate_satisfied=True)
            dec_q4 = store.ensure_human_decision(
                project_id=pid, task_id="Q4", gate_type="gateway_review",
                prompt_summary="Approve Q4?", now_epoch=1000.0,
            )
            store.resolve_human_decision(
                decision_id=dec_q4["decision_id"], decision="APPROVED",
                resolved_by="owner_alice", decision_note="Use 30-day max redacted audit record.",
            )

            captured_sol: List[Dict[str, Any]] = []

            class _CaptureSolTransport:
                def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload):
                    captured_sol.append({"role": role, "turn_type": turn_type, "payload": prompt_payload})
                    # Return deliberately failing stub (does NOT solve QuotaGuard!) to trigger bounded correction!
                    stub = (
                        "### FILE: quotaguard/gateway.py\n```python\n"
                        + ("# deliberate stub line\n" * 60)
                        + "def process_webhook_event(*args, **kwargs):\n    return {}\n```\n"
                    )
                    return WorkflowTransportResponse(
                        model_id=model.model_id, attempt_id=f"sol_{turn_type}",
                        http_status=200, completed=True, response_text=stub,
                    )

            eng = LunaSolWorkflowEngine(
                config=self.cfg, store=store, transport=_CaptureSolTransport(),
                verifier=IsolatedProjectVerifier(), replay_only=True,
            )
            res = eng.execute_single_step(project_id=pid, workspace_dir=ws, contract=contract)
            self.assertEqual(res["action"], "TASK_ESCALATED")
            self.assertEqual([c["turn_type"] for c in captured_sol], ["oneshot", "correction"])

            os_pl = captured_sol[0]["payload"]
            corr_pl = captured_sol[1]["payload"]
            # Exact scoped source file
            self.assertIn("quotaguard/gateway.py", os_pl["scoped_source_files"])
            self.assertIn("def process_webhook_event", os_pl["scoped_source_files"]["quotaguard/gateway.py"])
            # Exact dependency source files (Q1 window.py & Q2 retention.py + __init__.py)
            self.assertIn("quotaguard/window.py", os_pl["dependency_source_files"])
            self.assertIn("quotaguard/retention.py", os_pl["dependency_source_files"])
            # Read-only tests + acceptance criteria + approved human decision
            self.assertIn("tests/test_quotaguard.py", os_pl["read_only_test_files"])
            self.assertGreaterEqual(len(os_pl["acceptance_criteria"]), 4)
            self.assertEqual(os_pl["human_decision"]["decision_note"], "Use 30-day max redacted audit record.")
            # Correction turn preserves all context AND adds previous_submission + sanitized_feedback
            self.assertIn("previous_submission", corr_pl)
            self.assertIn("sanitized_feedback", corr_pl)
            self.assertIn("quotaguard/gateway.py", corr_pl["scoped_source_files"])

            # Verify reservation computed from ACTUAL serialized JSON request body grows strictly on correction!
            sol_cand = parse_verified_tariffs_from_preflight({
                "verified_models": {
                    "glm-5.4": {
                        "tariff": {
                            "model_id": "glm-5.4", "display_name": "GLM-5.4", "group": "B",
                            "input_rate_per_m": "0.10858", "output_rate_per_m": "0.10858",
                            "minimum_usd": "0.000271", "catalog_version": "test",
                        }
                    }
                }
            })["glm-5.4"].to_model_candidate()
            from integration.live_floodgate_transport import build_workflow_prompts
            s_os, u_os = build_workflow_prompts(role="sol", turn_type="oneshot", task_id="Q4", prompt_payload=os_pl)
            s_co, u_co = build_workflow_prompts(role="sol", turn_type="correction", task_id="Q4", prompt_payload=corr_pl)
            b_os = len(json.dumps(build_exact_chat_request_body(model_id="glm-5.4", system_prompt=s_os, user_prompt=u_os, max_output_tokens=65536), separators=(",", ":")).encode("utf-8"))
            b_co = len(json.dumps(build_exact_chat_request_body(model_id="glm-5.4", system_prompt=s_co, user_prompt=u_co, max_output_tokens=65536), separators=(",", ":")).encode("utf-8"))
            self.assertGreater(b_co, b_os)
            wc_os = compute_conservative_worst_case_micro_usd(
                candidate=sol_cand, system_prompt=s_os, user_prompt=u_os, max_output_tokens=65536, serialized_request_body_bytes=b_os
            )
            wc_co = compute_conservative_worst_case_micro_usd(
                candidate=sol_cand, system_prompt=s_co, user_prompt=u_co, max_output_tokens=65536, serialized_request_body_bytes=b_co
            )
            self.assertGreater(wc_co, wc_os)

    def test_03_live_adapter_consumes_fresh_authenticated_catalog_routing_and_quota_evidence(self) -> None:
        """Proves live adapter consumes fresh /v1/models, /api/payg/catalog, and /api/usage/token/ evidence (fail-closed)."""
        fresh_rates = {
            "deepseek-v4.1-flash": "0.02500",  # Intentionally distinct from frozen reference 0.01084!
            "glm-5.3-flash": "0.03000",
            "glm-5.4": "0.12000",
        }
        plan_json = json.dumps({
            "project_analysis": "Fresh preflight test plan",
            "tasks": [{
                "task_id": "Q1", "title": "Fix window", "description": "Fix window.py",
                "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/window.py"],
                "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None,
            }],
        })

        with _PreflightMockFloodgateServer(
            catalog_rates=fresh_rates, post_handler=lambda idx, req: plan_json
        ) as srv, tempfile.TemporaryDirectory(prefix="qg_preflight_live_") as tmp:
            root = Path(tmp)
            state_dir = root / "state"
            ws = root / "ws"
            key_path = root / "operator.key"
            seed_quotaguard_pilot_project(ws, overwrite=True)

            old_api = os.environ.get("FLOODGATE_API_KEY")
            os.environ["FLOODGATE_API_KEY"] = MOCK_API_KEY
            try:
                install_synthetic_configuration(state_dir)  # the role configuration the CLI reads from its state folder
                dispatch_cli_command(["--state-dir", str(state_dir), "--operator-key-path", str(key_path), "init-operator-key"])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "project", "create", "--project-id", "qg_pre", "--workspace", str(ws), "--seed-quotaguard-pilot",
                ])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "qg_pre", "--actor", "owner_alice",
                    "--actions", "plan,plan_correction",
                    "--max-spend-micro-usd", "5000", "--max-request-micro-usd", "2000",
                    "--max-dispatches", "6", "--ttl-seconds", "1800",
                ])

                # 1. Attempting live plan generate BEFORE `preflight run` MUST FAIL CLOSED!
                with self.assertRaises(LiveAuthorizationError) as ctx_miss:
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                        "--base-url", srv.base_url,
                        "plan", "generate", "--project-id", "qg_pre", "--mode", "live",
                    ])
                # Fails closed before anything is sent. The transport refreshes stale preflight on its own; with a
                # custom --base-url that refresh now refuses to send this provider's key to floodgate.dev's default
                # usage address (Phase 2 fix), so neither server sees a request.
                self.assertIn("PREFLIGHT_DESTINATION_MISMATCH", str(ctx_miss.exception))
                self.assertEqual(len(srv.post_requests), 0)
                self.assertEqual(srv.get_paths, [])

                # 2. Run read-only `preflight run` -> 0 billable POSTs, 0600 HMAC-sealed evidence!
                pre_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--base-url", srv.base_url,
                    "preflight", "run", "--catalog-url", srv.catalog_url, "--usage-url", srv.usage_url,
                ])
                self.assertEqual(pre_out["status"], "VERIFIED_READ_ONLY_PREFLIGHT")
                self.assertTrue(pre_out["exact_standard_set_match"])
                self.assertEqual(pre_out["catalog_version"], "live-fresh-catalog-test-v9")
                self.assertEqual(len(srv.post_requests), 0)
                pre_file = Path(pre_out["preflight_evidence_path"])
                assert_private(self, pre_file, 0o600)

                # 3. Now live `plan generate` succeeds AND consumes the FRESH 0.02500/1M catalog version!
                gen_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--base-url", srv.base_url,
                    "plan", "generate", "--project-id", "qg_pre", "--mode", "live",
                ])
                self.assertTrue(gen_out["ok"])
                self.assertEqual(len(srv.post_requests), 1)
                sp = dispatch_cli_command(["--state-dir", str(state_dir), "spending", "inspect", "--project-id", "qg_pre"])
                tel = sp["dispatch_telemetry"][0]
                self.assertEqual(tel["redacted_diagnostics"]["catalog_version"], "live-fresh-catalog-test-v9")
                self.assertEqual(tel["redacted_diagnostics"]["serialized_request_body_bytes"], srv.post_requests[0]["raw_bytes_len"])
                # Fresh rate 0.02500 > frozen ref 0.01084 -> reserved_micro_usd reflects live rate!
                self.assertGreater(tel["reserved_micro_usd"], 500)
            finally:
                if old_api is None:
                    os.environ.pop("FLOODGATE_API_KEY", None)
                else:
                    os.environ["FLOODGATE_API_KEY"] = old_api

        # 4. Also verify routing drift (/v1/models != Standard) FAILS CLOSED!
        with _PreflightMockFloodgateServer(
            catalog_rates=fresh_rates, extra_nonstandard_model="non-standard-premium-model"
        ) as srv_drift, tempfile.TemporaryDirectory(prefix="qg_drift_") as tmp2:
            b = TrustedLocalOperatorBoundary(Path(tmp2) / "operator.key")
            b.ensure_key_initialized()
            with self.assertRaises(LiveAuthorizationError) as ctx_drift:
                fetch_and_verify_live_floodgate_preflight(
                    api_key=MOCK_API_KEY, frozen_config=self.cfg, operator_boundary=b,
                    base_url=srv_drift.base_url, catalog_url=srv_drift.catalog_url, usage_url=srv_drift.usage_url,
                )
            self.assertIn("ROUTING_SCOPE_DRIFT", str(ctx_drift.exception))

    def test_04_cumulative_spend_and_dispatch_limits_cannot_reset_across_grants_and_revocation_enforced(self) -> None:
        """Proves planning -> execution grants carry forward cumulative spend & dispatch counts and enforce `auth revoke`."""
        rates = {"deepseek-v4.1-flash": "0.01084", "glm-5.3-flash": "0.01896", "glm-5.4": "0.10858"}
        plan_json = json.dumps({
            "project_analysis": "Cumulative cap test",
            "tasks": [
                {"task_id": "Q1", "title": "W", "description": "W", "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/window.py"], "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None},
                {"task_id": "Q3", "title": "M", "description": "M", "assigned_role": "sol", "dependencies": [], "scope_paths": ["quotaguard/metrics.py"], "prerequisites": [], "requires_human_approval": False, "approval_gate_type": None},
            ],
        })
        def _post_handler(idx, req):
            if idx == 1:
                return plan_json
            return "### FILE: quotaguard/window.py\n```python\nclass SlidingWindowLimiter: pass\n```\n"

        with _PreflightMockFloodgateServer(catalog_rates=rates, post_handler=_post_handler) as srv, tempfile.TemporaryDirectory(prefix="qg_cum_") as tmp:
            root = Path(tmp)
            state_dir = root / "state"
            ws = root / "ws"
            key_path = root / "operator.key"
            old_api = os.environ.get("FLOODGATE_API_KEY")
            os.environ["FLOODGATE_API_KEY"] = MOCK_API_KEY
            try:
                install_synthetic_configuration(state_dir)  # the role configuration the CLI reads from its state folder
                dispatch_cli_command(["--state-dir", str(state_dir), "--operator-key-path", str(key_path), "init-operator-key"])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "project", "create", "--project-id", "qg_cum", "--workspace", str(ws), "--seed-quotaguard-pilot",
                ])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                    "preflight", "run", "--catalog-url", srv.catalog_url, "--usage-url", srv.usage_url,
                ])
                g1 = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "qg_cum", "--actor", "owner_alice",
                    "--actions", "plan,plan_correction",
                    "--max-spend-micro-usd", "5000", "--max-request-micro-usd", "2000",
                    "--max-dispatches", "6", "--ttl-seconds", "1800",
                ])
                g1_id = g1["grant"]["grant_id"]
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                    "plan", "generate", "--project-id", "qg_cum", "--mode", "live",
                ])

                # 1. Issuing Stage 2 grant BEFORE explicitly revoking Stage 1 MUST FAIL!
                with self.assertRaises(PermissionError) as ctx_overlap:
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                        "--operator-secret-file", str(key_path),
                        "auth", "grant", "--project-id", "qg_cum", "--actor", "owner_alice",
                        "--actions", "oneshot,correction,state_update",
                        "--max-spend-micro-usd", "50000", "--max-request-micro-usd", "15000",
                        "--max-dispatches", "4", "--cumulative-max-dispatches", "5",
                    ])
                self.assertIn("PRIOR_ACTIVE_GRANT_MUST_BE_REVOKED_FIRST", str(ctx_overlap.exception))

                # 2. Explicitly revoke Stage 1 via `auth revoke`!
                rev = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "revoke", "--project-id", "qg_cum", "--grant-id", g1_id, "--actor", "owner_alice",
                ])
                self.assertEqual(rev["status"], "REVOKED")

                # 3.-4. (updated) Dispatch ceilings were removed by the owner on 7 Dec 2026 (confirmed by D10): a Stage 2
                #    grant whose dispatch figures are at or below the prior count is issued, and the figures do not stop
                #    work. What must hold: the project's dispatch accounting carries forward across grants and never
                #    resets, and revoking the grant stops every further dispatch.
                g2 = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "qg_cum", "--actor", "owner_alice",
                    "--actions", "oneshot,correction,state_update",
                    "--max-spend-micro-usd", "50000", "--max-request-micro-usd", "15000",
                    "--max-dispatches", "1", "--cumulative-max-dispatches", "1",
                ])
                g2_id = g2["grant"]["grant_id"]
                sp_before = dispatch_cli_command(["--state-dir", str(state_dir), "spending", "inspect", "--project-id", "qg_cum"])
                self.assertEqual(sp_before["project_cumulative_dispatches"], 1)  # the plan dispatch, carried forward
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                    "run", "step", "--project-id", "qg_cum", "--mode", "live",
                ])
                posts_after_step = len(srv.post_requests)
                self.assertGreaterEqual(posts_after_step, 2)  # beyond the old ceiling: plan + Sol execution
                sp = dispatch_cli_command(["--state-dir", str(state_dir), "spending", "inspect", "--project-id", "qg_cum"])
                self.assertEqual(sp["project_cumulative_dispatches"], posts_after_step)  # every dispatch counted, no reset

                # 5. Revocation still stops all dispatch: no request reaches the server afterwards.
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "revoke", "--project-id", "qg_cum", "--grant-id", g2_id, "--actor", "owner_alice",
                ])
                with self.assertRaises((LiveAuthorizationError, PermissionError)) as ctx_rev:
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                        "run", "step", "--project-id", "qg_cum", "--mode", "live",
                    ])
                self.assertRegex(str(ctx_rev.exception), "AUTHORIZATION|GRANT")
                self.assertEqual(len(srv.post_requests), posts_after_step)
            finally:
                if old_api is None:
                    os.environ.pop("FLOODGATE_API_KEY", None)
                else:
                    os.environ["FLOODGATE_API_KEY"] = old_api

    def test_05_recovery_probe_and_global_replan_separate_auth_private_0700_dirs_and_preservation(self) -> None:
        """Proves recovery_probe & replan_after_global_rejection cannot be bundled, dirs are 0700, and freeze manifest stays intact."""
        for bad_combo in (
            ["oneshot", "correction", "state_update", "recovery_probe"],
            ["oneshot", "correction", "state_update", "replan_after_global_rejection"],
            ["plan", "recovery_probe"],
            ["recovery_probe", "replan_after_global_rejection"],
            ["plan", "oneshot"],
        ):
            with self.assertRaises(LiveAuthorizationError):
                validate_grant_action_separation(bad_combo)

        # Valid separated action sets pass cleanly
        self.assertEqual(validate_grant_action_separation(["plan", "plan_correction"]), ["plan", "plan_correction"])
        self.assertEqual(validate_grant_action_separation(["oneshot", "correction", "state_update"]), ["correction", "oneshot", "state_update"])
        self.assertEqual(validate_grant_action_separation(["recovery_probe"]), ["recovery_probe"])
        self.assertEqual(validate_grant_action_separation(["replan_after_global_rejection"]), ["replan_after_global_rejection"])

        # Private 0700 directory enforcement on CLI project create --seed-quotaguard-pilot
        with tempfile.TemporaryDirectory(prefix="qg_priv_") as tmp:
            root = Path(tmp)
            state_dir = root / "private_state"
            ws_dir = root / "private_ws"
            key_path = root / "operator.key"
            install_synthetic_configuration(state_dir)  # the role configuration the CLI reads from its state folder
            dispatch_cli_command(["--state-dir", str(state_dir), "--operator-key-path", str(key_path), "init-operator-key"])
            dispatch_cli_command([
                "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                "project", "create", "--project-id", "qg_priv", "--workspace", str(ws_dir), "--seed-quotaguard-pilot",
            ])
            assert_private(self, state_dir, 0o700)
            assert_private(self, ws_dir, 0o700)

        # Preservation invariant untouched
        self.assertFalse(self.cfg.paid_benchmark_dispatch_allowed)
        self.assertFalse(self.cfg.sol.conditional_fallback_candidate.enabled)
        ver = benchmark_archive_integrity()
        self.assertTrue(ver["ok"], ver)
        if ARCHIVE_PRESENT:
            self.assertEqual(ver["repo_artifacts_checked"], 17)
            self.assertEqual(ver["historical_dbs_checked"], 14)
            self.assertEqual(ver["challenge_files_checked"], 175)

    def test_06_plan_correction_after_plan_commit_requires_rebound_grant_and_preserves_cumulative_caps(self) -> None:
        """Offline regression: committed plan (rev 0 -> rev 1) invalidates rev-0 planning grant for plan_correction;
        revoking & re-issuing a rev-1 planning-only grant succeeds and cumulative accounting is never reset.
        (Updated: the cumulative caps were removed by the owner on 7 Dec 2026 / D10; plan correction is Sol's action.)
        """
        rates = {"deepseek-v4.1-flash": "0.01084", "glm-5.3-flash": "0.01896", "glm-5.4": "0.10858"}
        plan_json = json.dumps({
            "project_analysis": "Revision-0 initial committed plan",
            "tasks": [
                {
                    "task_id": "Q1",
                    "title": "Fix window limiter",
                    "description": "Fix sliding window limiter in quotaguard/window.py.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["quotaguard/window.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
                {
                    "task_id": "Q3",
                    "title": "Implement metrics exporter",
                    "description": "Implement metrics in quotaguard/metrics.py.",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["quotaguard/metrics.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                },
            ],
        })
        corrected_plan_json = json.dumps({
            "project_analysis": "Post-commit plan_correction response",
            "tasks": json.loads(plan_json)["tasks"],
        })

        def _post_handler(idx: int, _req: Dict[str, Any]) -> str:
            return plan_json if idx == 1 else corrected_plan_json

        with _PreflightMockFloodgateServer(catalog_rates=rates, post_handler=_post_handler) as srv, tempfile.TemporaryDirectory(
            prefix="qg_plan_rebind_"
        ) as tmp:
            root = Path(tmp)
            state_dir = root / "state"
            ws = root / "ws"
            key_path = root / "operator.key"
            old_api = os.environ.get("FLOODGATE_API_KEY")
            os.environ["FLOODGATE_API_KEY"] = MOCK_API_KEY
            try:
                install_synthetic_configuration(state_dir)  # the role configuration the CLI reads from its state folder
                dispatch_cli_command(["--state-dir", str(state_dir), "--operator-key-path", str(key_path), "init-operator-key"])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "project", "create", "--project-id", "qg_rebind", "--workspace", str(ws), "--seed-quotaguard-pilot",
                ])
                dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                    "preflight", "run", "--catalog-url", srv.catalog_url, "--usage-url", srv.usage_url,
                ])

                # 1. Create a planning-only grant bound to plan_revision=0 (plan_hash="")
                g1_res = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "qg_rebind", "--actor", "owner_alice",
                    "--actions", "plan,plan_correction",
                    "--max-spend-micro-usd", "50000", "--max-request-micro-usd", "50000",
                    "--max-dispatches", "2", "--cumulative-max-dispatches", "2", "--ttl-seconds", "1800",
                ])
                g1 = g1_res["grant"]
                self.assertEqual(g1["plan_revision"], 0)
                self.assertEqual(g1["plan_hash"], "")

                # 2 & 3. Generate and commit plan -> confirm plan_revision advances 0 -> 1 with non-empty plan_hash
                gen_out = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path), "--base-url", srv.base_url,
                    "plan", "generate", "--project-id", "qg_rebind", "--mode", "live",
                ])
                self.assertTrue(gen_out["ok"])
                self.assertEqual(gen_out["plan_revision"], 1)
                plan_hash_rev1 = str(gen_out["plan_hash"])
                self.assertEqual(len(plan_hash_rev1), 64)
                self.assertEqual(len(srv.post_requests), 1)

                sp_after_g1 = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "spending", "inspect", "--project-id", "qg_rebind",
                ])
                spend_after_g1 = int(sp_after_g1["effective_liability_micro_usd"])
                self.assertEqual(sp_after_g1["project_cumulative_dispatches"], 1)
                self.assertGreater(spend_after_g1, 0)

                # 4 & 5. Attempt `plan_correction` using the SAME rev-0 grant through LiveFloodgateWorkflowTransport -> MUST FAIL CLOSED!
                store = ProjectStateStore(state_dir / "workflow_state.db")
                boundary = TrustedLocalOperatorBoundary(key_path)
                transport = LiveFloodgateWorkflowTransport(
                    project_id="qg_rebind",
                    workspace_dir=ws,
                    frozen_config=self.cfg,
                    project_store=store,
                    reservation_db_path=state_dir / "live_reservations.db",
                    operator_boundary=boundary,
                    api_key=MOCK_API_KEY,
                    base_url=srv.base_url,
                    preflight_evidence_path=state_dir / "preflight_evidence.json",
                    require_fresh_preflight=True,
                )
                with self.assertRaises(LiveAuthorizationError) as ctx_stale:
                    transport.invoke(
                        role="sol",  # role redesign: planning and plan correction are Sol's actions
                        model=self.cfg.sol.primary,
                        turn_type="plan_correction",
                        task_id=None,
                        attempt_index=1,
                        prompt_payload={
                            "objective": PILOT_OBJECTIVE,
                            "constraints": list(PILOT_CONSTRAINTS),
                            "sanitized_feedback": "Tighten task descriptions.",
                        },
                    )
                self.assertIn("STALE_AUTHORIZATION_PLAN_REVISION", str(ctx_stale.exception))
                # Zero extra HTTP POSTs and zero counter mutation on failed authorization!
                self.assertEqual(len(srv.post_requests), 1)
                self.assertEqual(store.get_project_cumulative_dispatches("qg_rebind"), 1)
                self.assertEqual(store.get_effective_liability_micro_usd("qg_rebind"), spend_after_g1)

                # Overlapping grant before revoking old rev-0 grant MUST be rejected
                with self.assertRaises(PermissionError) as ctx_overlap:
                    dispatch_cli_command([
                        "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                        "--operator-secret-file", str(key_path),
                        "auth", "grant", "--project-id", "qg_rebind", "--actor", "owner_alice",
                        "--actions", "plan,plan_correction",
                        "--max-spend-micro-usd", "100000", "--max-request-micro-usd", "50000",
                        "--max-dispatches", "9", "--cumulative-max-dispatches", "10", "--ttl-seconds", "1800",
                    ])
                self.assertIn("PRIOR_ACTIVE_GRANT_MUST_BE_REVOKED_FIRST", str(ctx_overlap.exception))

                # Revoke the stale rev-0 planning grant
                rev = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "revoke", "--project-id", "qg_rebind", "--grant-id", g1["grant_id"], "--actor", "owner_alice",
                ])
                self.assertEqual(rev["status"], "REVOKED")

                # Issue a new planning-only grant bound to current plan_revision=1 & plan_hash,
                # preserving the exact cumulative $0.10 (100,000 u$) budget and 10-dispatch ceiling!
                g2_res = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "--operator-secret-file", str(key_path),
                    "auth", "grant", "--project-id", "qg_rebind", "--actor", "owner_alice",
                    "--actions", "plan,plan_correction",
                    "--max-spend-micro-usd", "100000", "--max-request-micro-usd", "50000",
                    "--max-dispatches", "9", "--cumulative-max-dispatches", "10", "--ttl-seconds", "1800",
                ])
                g2 = g2_res["grant"]
                self.assertEqual(g2["plan_revision"], 1)
                self.assertEqual(g2["plan_hash"], plan_hash_rev1)
                self.assertEqual(g2["max_spend_micro_usd"], 100000)
                self.assertEqual(g2["cumulative_max_dispatches"], 10)
                self.assertEqual(g2["dispatches_used"], 0)

                # Retry `plan_correction` under the rev-1-bound planning grant -> SUCCEEDS!
                resp_corr = transport.invoke(
                    role="sol",  # role redesign: planning and plan correction are Sol's actions
                    model=self.cfg.sol.primary,
                    turn_type="plan_correction",
                    task_id=None,
                    attempt_index=1,
                    prompt_payload={
                        "objective": PILOT_OBJECTIVE,
                        "constraints": list(PILOT_CONSTRAINTS),
                        "sanitized_feedback": "Tighten task descriptions.",
                    },
                )
                self.assertTrue(resp_corr.completed)
                self.assertEqual(resp_corr.http_status, 200)
                self.assertEqual(len(srv.post_requests), 2)

                # Verify NO cumulative counters reset across Grant 1 -> Grant 2!
                sp_after_g2 = dispatch_cli_command([
                    "--state-dir", str(state_dir), "--operator-key-path", str(key_path),
                    "spending", "inspect", "--project-id", "qg_rebind",
                ])
                spend_after_g2 = int(sp_after_g2["effective_liability_micro_usd"])
                self.assertEqual(sp_after_g2["project_cumulative_dispatches"], 2)  # Carried forward 1 -> 2 (never reset!)
                self.assertGreater(spend_after_g2, spend_after_g1)  # Cumulative liability strictly increased!
                active_g2 = store.get_active_live_project_authorization("qg_rebind")
                assert active_g2 is not None
                self.assertEqual(active_g2["dispatches_used"], 1)  # Per-grant counter is 1 while project cumulative is 2!

                # No dispatch or spend ceiling applies (owner decision 7 Dec 2026, D10): far beyond the figures recorded
                # on the grant, the dispatch is still authorized. The plan binding still holds: a grant bound to plan
                # revision 1 never authorizes work on a later revision.
                def _verify(**over):
                    args = dict(
                        grant=active_g2, boundary=boundary, frozen_config=self.cfg, project_id="qg_rebind",
                        workspace_dir=ws, action="plan_correction", role="sol",
                        model_id=self.cfg.sol.primary.model_id, endpoint=self.cfg.sol.primary.endpoint,
                        current_plan_revision=1, current_plan_hash=plan_hash_rev1, worst_case_micro_usd=1000,
                        current_effective_liability_micro_usd=spend_after_g2, project_cumulative_dispatches=2,
                    )
                    args.update(over)
                    return verify_live_authorization_for_dispatch(**args)

                self.assertTrue(_verify(project_cumulative_dispatches=10)[0])
                self.assertTrue(_verify(worst_case_micro_usd=60_000, current_effective_liability_micro_usd=150_000)[0])
                with self.assertRaises(LiveAuthorizationError) as ctx_rev2:
                    _verify(current_plan_revision=2)
                self.assertIn("STALE_AUTHORIZATION_PLAN_REVISION", str(ctx_rev2.exception))
                with self.assertRaises(LiveAuthorizationError):  # Luna may not plan, whatever the grant
                    _verify(role="luna", model_id=self.cfg.luna.primary.model_id, endpoint=self.cfg.luna.primary.endpoint)
            finally:
                if old_api is None:
                    os.environ.pop("FLOODGATE_API_KEY", None)
                else:
                    os.environ["FLOODGATE_API_KEY"] = old_api


if __name__ == "__main__":
    unittest.main()

