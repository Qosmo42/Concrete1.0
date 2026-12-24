"""Focused offline regression tests for Phase 4F Option A Simplification Pass.

Strictly offline (0 network requests, 0 FloodGate calls, 0 live dispatches,
0 modifications to historical DBs or ~/.local/state/system_orchestrator):
  1. In-app owner-confirmed Scoped-Write & starter verification_contract.json opt-in
     (POST /projects/{pid}/workspace-access) + fail-closed return-to-read-only +
     atomic validation on invalid write paths / commands + non-overwrite of existing contracts.
  2. Permanent read-only enforcement on canonical System repository.
  3. Dynamic discovery of state_root/preflight_evidence.json in inspect_live_availability_honesty()
     + symlink rejection + stale TTL enforcement.
  4. Idle session TTL (1 hour since the owner's 19 Dec 2026 decision; 8-hour absolute cap preserved) & --daemon-mode
     SIGUSR1 safety.
  5. Policy REVOKE cleanly stopping a live resident worker (worker_stopped_on_revoke).
  6. Frontend source & built dist/ bundle verification for defaults, presets, copy,
     workerBusyAction labels, recommended_execution_agent, pre-plan Codex/Claude badges,
     and removal of the kill -USR1 trap.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import signal
import tempfile
import unittest
from typing import Any, Dict, List, Optional, Tuple

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.synthetic_fixtures import ARCHIVE_PRESENT, benchmark_archive_integrity, install_synthetic_configuration, public_role_text
from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from backend.orchestrator_security import (
    DEFAULT_MAX_SESSION_LIFETIME_SECONDS,
    DEFAULT_SESSION_TTL_SECONDS,
    is_canonical_system_repo_path,
)
from integration.freeze_selection import verify_freeze_manifest
from integration.live_project_auth import TrustedLocalOperatorBoundary
from integration.local_execution_service import SingleInstanceServiceLock
from integration.project_store import ProjectStateStore
from integration.project_verifier import ProjectVerificationContract

REPO_DIR = Path(__file__).resolve().parent.parent  # the source tree these tests belong to


def _make_offline_client(
    tmp: Path,
    ws: Path,
    *,
    project_id: str = "proj_4f",
    read_only_workspace: bool = True,
    clock_box: Optional[List[float]] = None,
) -> Tuple[TestClient, OrchestratorRuntime, ProjectStateStore, Path, Dict[str, str]]:
    clock = clock_box if clock_box is not None else [1_800_000_000.0]
    state_root = tmp / "state_root"
    state_root.mkdir(parents=True, exist_ok=True)
    key_path = state_root / "operator.key"
    boundary = TrustedLocalOperatorBoundary(key_path=key_path, clock_fn=lambda: clock[0])
    boundary.ensure_key_initialized()

    install_synthetic_configuration(state_root, boundary=boundary)
    rt = OrchestratorRuntime(
        state_root=state_root,
        operator_boundary=boundary,
        allow_testclient=True,
        live_conversation_enabled=False,
        allow_synthetic_offline_transport=False,
        clock_fn=lambda: clock[0],
        auto_preflight_enabled=False,
    )
    proj_dir = state_root / "projects" / project_id
    proj_dir.mkdir(parents=True, exist_ok=True)
    db_path = proj_dir / "orchestrator.db"
    store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
    store.create_or_load_project(
        project_id=project_id,
        objective="Phase 4F Option A offline test project",
        constraints=["Offline only"],
        workspace_path=str(ws.resolve()),
        active_luna_model=rt.frozen_config.luna.primary.model_id,
        active_sol_model=rt.frozen_config.sol.primary.model_id,
    )
    rt.registry.register_project(
        project_id=project_id,
        db_path=db_path,
        workspace_path=ws,
        state_dir=proj_dir,
        label="Phase 4F Sample",
        read_only_workspace=read_only_workspace,
    )

    app = FastAPI()
    app.include_router(create_orchestrator_router(lambda: rt))
    client = TestClient(app)

    unlock_tok, _exp = rt.session_manager.issue_unlock_token(ttl_seconds=300.0)
    r_unlock = client.post("/api/orchestrator/auth/unlock", json={"unlock_token": unlock_tok})
    assert r_unlock.status_code == 200, r_unlock.text
    csrf = r_unlock.json()["csrf_token"]
    headers = {
        "X-Orchestrator-CSRF": csrf,
        "Origin": "http://testserver",
        "Sec-Fetch-Site": "same-origin",
    }
    return client, rt, store, proj_dir, headers


def _get_step_up(client: TestClient, headers: Dict[str, str], action: str, target_id: str) -> Dict[str, Any]:
    r = client.post(
        "/api/orchestrator/auth/step-up/challenge",
        json={"action": action, "target_id": target_id},
        headers=headers,
    )
    assert r.status_code == 200, r.text
    ch = r.json()
    return {
        "challenge_id": ch["challenge_id"],
        "confirmation_token": ch["confirmation_token"],
    }


class Phase4FOptionASimplificationTests(unittest.TestCase):
    def test_01_workspace_access_enable_scoped_writes_and_starter_contract(self) -> None:
        with tempfile.TemporaryDirectory(prefix="phase4f_ws_access_") as td:
            tmp = Path(td)
            ws = tmp / "sample_app"
            (ws / "src").mkdir(parents=True)
            (ws / "tests").mkdir(parents=True)
            (ws / "src" / "app.py").write_text("def ok(): return True\n", encoding="utf-8")

            client, rt, store, _proj_dir, headers = _make_offline_client(
                tmp, ws, project_id="sample_app", read_only_workspace=True
            )

            # 1. Missing step-up / OperatorAuthProof -> 403 fail closed
            r_no_auth = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={"read_only_workspace": False, "create_default_contract": True},
                headers=headers,
            )
            self.assertEqual(r_no_auth.status_code, 403, r_no_auth.text)
            self.assertTrue(rt.registry.resolve_project("sample_app").read_only_workspace)

            # 2. Invalid traversal write path fails atomically (400) and leaves workspace read-only!
            su_bad_path = _get_step_up(client, headers, "configure_workspace_access", "sample_app")
            r_bad_path = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "allowed_write_paths": ["../escape/"],
                    "step_up": su_bad_path,
                },
                headers=headers,
            )
            self.assertEqual(r_bad_path.status_code, 400, r_bad_path.text)
            self.assertTrue(rt.registry.resolve_project("sample_app").read_only_workspace)
            self.assertFalse((ws / "verification_contract.json").exists())

            # 3. Forbidden tests/ write path fails atomically (400)
            su_forb = _get_step_up(client, headers, "configure_workspace_access", "sample_app")
            r_forb = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "allowed_write_paths": ["tests/"],
                    "step_up": su_forb,
                },
                headers=headers,
            )
            self.assertEqual(r_forb.status_code, 400, r_forb.text)
            self.assertTrue(rt.registry.resolve_project("sample_app").read_only_workspace)

            # 4. Disallowed shell test command fails atomically (400)
            su_cmd = _get_step_up(client, headers, "configure_workspace_access", "sample_app")
            r_bad_cmd = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "allowed_write_paths": ["src/"],
                    "test_command": ["bash", "-c", "echo pwned"],
                    "step_up": su_cmd,
                },
                headers=headers,
            )
            self.assertEqual(r_bad_cmd.status_code, 400, r_bad_cmd.text)
            self.assertTrue(rt.registry.resolve_project("sample_app").read_only_workspace)
            self.assertFalse((ws / "verification_contract.json").exists())

            # 5. Valid owner-confirmed request enables scoped writes & writes valid starter contract
            su_ok = _get_step_up(client, headers, "configure_workspace_access", "sample_app")
            r_ok = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "allowed_write_paths": ["src/"],
                    "test_command": ["python3", "-m", "unittest", "discover", "-s", "tests", "-v"],
                    "step_up": su_ok,
                },
                headers=headers,
            )
            self.assertEqual(r_ok.status_code, 200, r_ok.text)
            body = r_ok.json()
            self.assertFalse(body["read_only_workspace"])
            self.assertFalse(body["is_canonical_system_repo"])
            self.assertTrue(body["contract_created"])
            self.assertFalse(body["contract_already_existed"])
            self.assertTrue(body["has_verification_contract"])

            cpath = ws / "verification_contract.json"
            self.assertTrue(cpath.is_file())
            loaded_contract = ProjectVerificationContract.from_json_file(cpath)
            self.assertEqual(loaded_contract.allowed_write_paths, ("src/",))
            self.assertIn("tests/", loaded_contract.forbidden_paths)
            original_contract_bytes = cpath.read_bytes()

            # 6. Replaying same single-use step-up assertion is rejected (403)
            r_replay = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "step_up": su_ok,
                },
                headers=headers,
            )
            self.assertEqual(r_replay.status_code, 403, r_replay.text)

            # 7. Calling again never overwrites an existing verification_contract.json
            su_again = _get_step_up(client, headers, "configure_workspace_access", "sample_app")
            r_again = client.post(
                "/api/orchestrator/projects/sample_app/workspace-access",
                json={
                    "read_only_workspace": False,
                    "create_default_contract": True,
                    "allowed_write_paths": ["other/"],
                    "step_up": su_again,
                },
                headers=headers,
            )
            self.assertEqual(r_again.status_code, 200, r_again.text)
            self.assertFalse(r_again.json()["contract_created"])
            self.assertTrue(r_again.json()["contract_already_existed"])
            self.assertEqual(cpath.read_bytes(), original_contract_bytes)

            # 8. Overview and policy endpoints reflect the updated scoped state
            r_ov = client.get("/api/orchestrator/projects/sample_app/overview")
            self.assertEqual(r_ov.status_code, 200)
            self.assertFalse(r_ov.json()["registry_entry"]["read_only_workspace"])
            self.assertFalse(r_ov.json()["is_canonical_system_repo"])
            self.assertTrue(r_ov.json()["has_verification_contract"])

            # 9. WORKSPACE_ACCESS_UPDATED event recorded
            events = store.list_orchestrator_events("sample_app", after_event_seq=0, limit=50)
            self.assertTrue(any(e["event_type"] == "WORKSPACE_ACCESS_UPDATED" for e in events))

    def test_02_return_to_read_only_revokes_active_write_policy_fail_closed(self) -> None:
        with tempfile.TemporaryDirectory(prefix="phase4f_ro_revoke_") as td:
            tmp = Path(td)
            ws = tmp / "scoped_app"
            (ws / "src").mkdir(parents=True)
            client, rt, store, _proj_dir, headers = _make_offline_client(
                tmp, ws, project_id="scoped_app", read_only_workspace=True
            )

            # Enable scoped writes + starter contract
            su1 = _get_step_up(client, headers, "configure_workspace_access", "scoped_app")
            r_en = client.post(
                "/api/orchestrator/projects/scoped_app/workspace-access",
                json={"read_only_workspace": False, "create_default_contract": True, "step_up": su1},
                headers=headers,
            )
            self.assertEqual(r_en.status_code, 200, r_en.text)

            # Create a standing policy with scoped writes + Codex + Claude Code
            su_pol = _get_step_up(client, headers, "create_project_execution_policy", "scoped_app")
            r_pol = client.post(
                "/api/orchestrator/projects/scoped_app/policy",
                json={
                    "approved_actions": ["conversation", "plan", "plan_correction", "sol_review", "oneshot", "correction"],
                    "approved_external_agents": ["codex", "claude_code"],
                    "max_total_spend_micro_usd": 200_000,
                    "max_request_micro_usd": 15_000,
                    "max_total_dispatches": 25,
                    "max_external_agent_runs": 4,
                    "ttl_seconds": 7200,
                    "step_up": su_pol,
                },
                headers=headers,
            )
            self.assertEqual(r_pol.status_code, 201, r_pol.text)
            policy_id = r_pol.json()["policy"]["policy_id"]

            # Overview exposes active_policy.approved_external_agents BEFORE plan_revision >= 1
            r_ov = client.get("/api/orchestrator/projects/scoped_app/overview")
            self.assertEqual(r_ov.status_code, 200)
            self.assertEqual(sorted(r_ov.json()["active_policy"]["approved_external_agents"]), ["claude_code", "codex"])

            # Protective return to read-only requires NO step-up and revokes active write/external policy!
            r_ro = client.post(
                "/api/orchestrator/projects/scoped_app/workspace-access",
                json={"read_only_workspace": True, "create_default_contract": False},
                headers=headers,
            )
            self.assertEqual(r_ro.status_code, 200, r_ro.text)
            self.assertTrue(r_ro.json()["read_only_workspace"])
            self.assertEqual(r_ro.json()["revoked_policy_id"], policy_id)
            self.assertIsNone(store.get_active_project_execution_policy("scoped_app"))
            self.assertIsNone(store.get_active_external_agent_authorization("scoped_app"))

    def test_03_canonical_system_repo_permanently_write_blocked(self) -> None:
        self.assertTrue(is_canonical_system_repo_path(REPO_DIR))
        with tempfile.TemporaryDirectory(prefix="phase4f_canonical_ro_") as td:
            tmp = Path(td)
            client, rt, _store, _proj_dir, headers = _make_offline_client(
                tmp, REPO_DIR, project_id="canonical_sys", read_only_workspace=True
            )

            r_pol_get = client.get("/api/orchestrator/projects/canonical_sys/policy")
            self.assertEqual(r_pol_get.status_code, 200)
            self.assertTrue(r_pol_get.json()["is_canonical_system_repo"])
            self.assertTrue(r_pol_get.json()["read_only_workspace"])

            # Even with valid step-up, canonical System repository MUST fail with 403!
            su = _get_step_up(client, headers, "configure_workspace_access", "canonical_sys")
            r_try = client.post(
                "/api/orchestrator/projects/canonical_sys/workspace-access",
                json={"read_only_workspace": False, "create_default_contract": True, "step_up": su},
                headers=headers,
            )
            self.assertEqual(r_try.status_code, 403, r_try.text)
            self.assertIn("CANONICAL_SYSTEM_REPO_READ_ONLY_PERMANENT", r_try.text)
            self.assertTrue(rt.registry.resolve_project("canonical_sys").read_only_workspace)

            # Registry method directly also rejects write enablement
            with self.assertRaises(PermissionError) as ctx:
                rt.registry.set_project_write_mode("canonical_sys", read_only_workspace=False)
            self.assertIn("CANONICAL_SYSTEM_REPO_READ_ONLY_PERMANENT", str(ctx.exception))

    def test_04_dynamic_preflight_evidence_discovery_and_symlink_rejection(self) -> None:
        clock = [1_800_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4f_preflight_") as td:
            tmp = Path(td)
            ws = tmp / "proj_ws"
            ws.mkdir()
            client, rt, _store, _proj_dir, _headers = _make_offline_client(
                tmp, ws, project_id="pf_proj", read_only_workspace=True, clock_box=clock
            )
            self.assertIsNone(rt.preflight_evidence_path)

            # 1. Initially UNKNOWN (no preflight file exists)
            avail0 = rt.inspect_live_availability_honesty()
            self.assertEqual(avail0["live_availability_status"], "UNKNOWN")
            self.assertFalse(avail0["preflight_fresh"])

            # 2. Write a fresh preflight_evidence.json AFTER runtime startup (0 network!)
            signed_doc = {
                "schema_version": 1,
                "fetched_at_epoch": clock[0],
                "fetched_at_utc": "2026-12-06T12:00:00Z",
                "base_url": "https://floodgate.invalid",
                "models_verified": ["glm-5.4", "deepseek-v4.1-flash", "glm-5.3-flash"],
            }
            pf_path = rt.state_root / "preflight_evidence.json"
            pf_path.write_text(json.dumps(signed_doc, indent=2), encoding="utf-8")

            # Runtime dynamically discovers state_root/preflight_evidence.json immediately!
            avail1 = rt.inspect_live_availability_honesty()
            self.assertEqual(avail1["live_availability_status"], "VERIFIED_LOCAL_PREFLIGHT_FRESH")
            self.assertTrue(avail1["preflight_fresh"])

            r_route = client.get("/api/orchestrator/projects/pf_proj/routing")
            self.assertEqual(r_route.status_code, 200)
            self.assertEqual(
                r_route.json()["live_availability"]["live_availability_status"],
                "VERIFIED_LOCAL_PREFLIGHT_FRESH",
            )

            # 3. Advancing clock past preflight_max_age_seconds marks it STALE
            clock[0] += rt.preflight_max_age_seconds + 60.0
            avail2 = rt.inspect_live_availability_honesty()
            self.assertEqual(avail2["live_availability_status"], "STALE")
            self.assertFalse(avail2["preflight_fresh"])

            # 4. Symlink preflight_evidence.json is rejected fail-closed
            pf_path.unlink()
            outside = tmp / "outside_pf.json"
            outside.write_text(json.dumps(signed_doc), encoding="utf-8")
            pf_path.symlink_to(outside)
            clock[0] = 1_800_000_010.0
            avail3 = rt.inspect_live_availability_honesty()
            self.assertEqual(avail3["live_availability_status"], "UNKNOWN")
            self.assertFalse(avail3["preflight_fresh"])

    def test_05_session_ttl_and_daemon_mode_sigusr1_safety(self) -> None:
        # Idle session TTL: Phase 4F raised it to 4 hours; the owner restored the approved 1 hour on 19 Dec 2026.
        # The 8-hour absolute cap is unchanged.
        self.assertEqual(DEFAULT_SESSION_TTL_SECONDS, 3600.0)
        self.assertEqual(DEFAULT_MAX_SESSION_LIFETIME_SECONDS, 28800.0)

        # Verify passive /auth/session does NOT extend the idle timeout, and the 8h absolute cap still holds
        clock = [1_800_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4f_ttl_") as td:
            tmp = Path(td)
            ws = tmp / "ttl_ws"
            ws.mkdir()
            client, _rt, _store, _proj_dir, headers = _make_offline_client(
                tmp, ws, project_id="ttl_proj", read_only_workspace=True, clock_box=clock
            )
            # After 50 min, session is still alive via passive check
            clock[0] += 3_000.0
            self.assertTrue(client.get("/api/orchestrator/auth/session").json()["authenticated"])
            # After another 15 min (65 min total idle, only passive /auth/session called) -> MUST expire!
            clock[0] += 900.0
            self.assertFalse(client.get("/api/orchestrator/auth/session").json()["authenticated"])
            self.assertEqual(client.get("/api/orchestrator/projects").status_code, 401)

        clock2 = [1_800_000_000.0]
        with tempfile.TemporaryDirectory(prefix="phase4f_ttl_abs_") as td:
            tmp = Path(td)
            ws = tmp / "ttl_abs_ws"
            ws.mkdir()
            client2, _rt2, _store2, _proj_dir2, _headers2 = _make_offline_client(
                tmp, ws, project_id="ttl_abs_proj", read_only_workspace=True, clock_box=clock2
            )
            # Interactive requests every 50 min stay alive well past 1h, but HARD CAP at 8h (28800s)!
            for _ in range(9):  # up to 27000s (7.5h)
                clock2[0] += 3_000.0
                self.assertEqual(client2.get("/api/orchestrator/projects").status_code, 200)
            clock2[0] += 3_000.0   # 30000s (> 28800s absolute cap even though < 3600s idle!)
            self.assertEqual(client2.get("/api/orchestrator/projects").status_code, 401)

        # Verify backend/orchestrator_server.py installs SIG_IGN on SIGUSR1 in --daemon-mode
        server_src = (REPO_DIR / "backend" / "orchestrator_server.py").read_text(encoding="utf-8")
        self.assertIn("signal.signal(signal.SIGUSR1, signal.SIG_IGN)", server_src)
        self.assertIn("if not args.daemon_mode:", server_src)

    def test_06_revoke_policy_stops_live_resident_worker(self) -> None:
        with tempfile.TemporaryDirectory(prefix="phase4f_revoke_worker_") as td:
            tmp = Path(td)
            ws = tmp / "worker_app"
            ws.mkdir()
            client, _rt, store, proj_dir, headers = _make_offline_client(
                tmp, ws, project_id="worker_app", read_only_workspace=True
            )

            # Activate read-only policy
            su_pol = _get_step_up(client, headers, "create_project_execution_policy", "worker_app")
            r_pol = client.post(
                "/api/orchestrator/projects/worker_app/policy",
                json={
                    "approved_actions": ["conversation", "plan"],
                    "approved_external_agents": [],
                    "max_total_spend_micro_usd": 50_000,
                    "max_request_micro_usd": 15_000,
                    "max_total_dispatches": 10,
                    "max_external_agent_runs": 0,
                    "ttl_seconds": 3600,
                    "step_up": su_pol,
                },
                headers=headers,
            )
            self.assertEqual(r_pol.status_code, 201, r_pol.text)
            policy_id = r_pol.json()["policy"]["policy_id"]

            # Simulate an active resident worker holding a real kernel flock on service.lock
            store.set_operator_run_state("worker_app", "RUNNING")
            svc_lock = SingleInstanceServiceLock(proj_dir, worker_id="w_test_4f", project_id="worker_app")
            svc_lock.acquire()
            try:
                # Revoking the policy cleanly stops the resident worker too
                r_rev = client.post(
                    f"/api/orchestrator/projects/worker_app/policy/{policy_id}/revoke",
                    json={},
                    headers=headers,
                )
            finally:
                svc_lock.release()
            self.assertEqual(r_rev.status_code, 200, r_rev.text)
            self.assertTrue(r_rev.json()["worker_stopped_on_revoke"])
            proj_after = store.get_project("worker_app")
            self.assertIsNotNone(proj_after)
            self.assertEqual(proj_after["operator_run_state"], "STOPPED")
            self.assertIsNone(store.get_active_live_project_authorization("worker_app", grant_category="conversation"))
            self.assertIsNone(store.get_active_live_project_authorization("worker_app", grant_category="workflow"))

    def test_07_frontend_sources_and_built_bundle_option_a_contracts(self) -> None:
        unlock_src = (REPO_DIR / "frontend" / "src" / "components" / "UnlockScreen.tsx").read_text(encoding="utf-8")
        self.assertNotIn("kill -USR1", unlock_src)
        self.assertIn("python3 -m integration.operator_cli session issue-unlock", unlock_src)
        self.assertIn("without restarting background workers", unlock_src)

        # Role copy uses the approved roles instead of "Sol (via Luna)": the engineering role inspects the folder.
        # Public names Guide (luna) and Architect (sol) and their titles: owner decision of 18 December 2026.
        onboard_src = public_role_text((REPO_DIR / "frontend" / "src" / "components" / "ProjectOnboardingModal.tsx").read_text(encoding="utf-8"))
        self.assertNotIn("so Guide can inspect", onboard_src)
        self.assertNotIn("Architect (via Guide)", onboard_src)
        self.assertIn("so Architect can inspect it safely", onboard_src)

        ws_src = (REPO_DIR / "frontend" / "src" / "components" / "WorkspaceView.tsx").read_text(encoding="utf-8")
        self.assertNotIn("live Luna conversations", ws_src)
        # 2026-12-07 owner decision removed local caps: no budget presets anywhere in chat.
        self.assertNotIn("Light Chat ($0.05)", ws_src)
        self.assertNotIn("Extended Chat ($0.20)", ws_src)
        # Terminal OperatorAuthProof is a fallback that only appears after in-app confirmation fails.
        self.assertIn("Confirm from a terminal instead (fallback)", ws_src)
        self.assertIn("(actionError || proofJsonText.trim()) && (", ws_src)

        app_src = (REPO_DIR / "frontend" / "src" / "App.tsx").read_text(encoding="utf-8")
        self.assertIn("overview?.active_policy?.approved_external_agents", app_src)

        tasks_src = (REPO_DIR / "frontend" / "src" / "components" / "TasksGraphView.tsx").read_text(encoding="utf-8")
        self.assertIn("activePolicyExternalAgents", tasks_src)
        self.assertIn("recommended_execution_agent", tasks_src)
        self.assertIn("humanTaskStatus(selectedTask.status, selectedTask.assigned_role)", tasks_src)

        gov_src = (REPO_DIR / "frontend" / "src" / "components" / "SystemGovernanceView.tsx").read_text(encoding="utf-8")
        # Budget presets removed by the 2026-12-07 owner decision (spend stays visible, never capped).
        self.assertNotIn("useState('0.20')", gov_src)
        self.assertNotIn("Read-Only Chat ($0.05)", gov_src)
        self.assertNotIn("Bounded Task Run ($0.20)", gov_src)
        self.assertIn("SPENDING_POLICY_NOTE", gov_src)
        self.assertIn("Enable Scoped Writes...", gov_src)
        self.assertIn("Return to Read-Only", gov_src)
        self.assertIn("workerBusyAction === 'stop' ? 'Stopping…' : 'Stop'", gov_src)
        self.assertIn("Developer Audit: Derived Internal Grants", gov_src)

        # Verify built frontend/dist/ bundle reflects compiled Option A changes
        dist_assets = sorted((REPO_DIR / "frontend" / "dist" / "assets").glob("index-*.js"))
        self.assertEqual(len(dist_assets), 1, f"Expected single built JS bundle, got {dist_assets}")
        bundle_txt = dist_assets[0].read_text(encoding="utf-8")
        self.assertNotIn("kill -USR1", bundle_txt)
        self.assertIn("Enable Scoped Writes...", bundle_txt)
        self.assertNotIn("Bounded Task Run ($0.20)", bundle_txt)
        self.assertNotIn("Light Chat ($0.05)", bundle_txt)
        self.assertNotIn("Sol (via Luna)", bundle_txt)
        self.assertIn("Conversation & Coordination", bundle_txt)

        # Canonical freeze remains 100% intact (0 diffs)
        freeze = benchmark_archive_integrity()
        self.assertTrue(freeze["ok"], freeze)
        if ARCHIVE_PRESENT:
            self.assertEqual(freeze["repo_artifact_diffs"], [])
            self.assertEqual(freeze["historical_db_diffs"], [])
            self.assertEqual(freeze["challenge_mismatches"], [])


if __name__ == "__main__":
    unittest.main()
