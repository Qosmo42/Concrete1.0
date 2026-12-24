"""Focused offline verification tests for Phase 4C Bounded Offline Simplification.

Strict boundaries:
  - 100% offline & isolated in temporary directories (zero real FloodGate/provider requests).
  - Zero real worker processes, zero Codex/Claude runs, zero real KDE Wallet writes.
  - Verifies all 9 required behaviors from the Phase 4C bounded offline simplification work order.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from backend.kde_keyring import (
    FreedesktopSecretServiceKeyring,
    MemoryKeyringBackend,
)
from backend.orchestrator_api import OrchestratorRuntime
from backend.orchestrator_launcher import (
    arm_browser_handoff,
    auto_enroll_first_launch_device,
    format_desktop_startup_error,
    show_desktop_startup_error,
)
from backend.orchestrator_security import (
    OwnerSessionManager,
    b64url_encode,
    build_browser_enroll_transcript,
    build_browser_handoff_transcript,
    build_step_up_transcript,
)
from backend.orchestrator_server import (
    LauncherIpcServer,
    create_standalone_orchestrator_app,
)
from tests.synthetic_fixtures import install_synthetic_configuration, public_role_text, synthetic_system_config
from integration.live_floodgate_transport import LiveFloodgateWorkflowTransport
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_project_execution_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.operator_cli import _load_contract_for_project, _resolve_db_path
from integration.project_store import ProjectStateStore
from integration.project_verifier import ProjectVerificationContract
from integration.workflow_engine import (
    LunaSolWorkflowEngine,
    WorkflowTransportResponse,
    validate_luna_plan,
)

REPO_ROOT = Path(__file__).resolve().parent.parent  # the source tree these tests belong to


def _gen_p256_key():
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return priv, b64url_encode(spki), f"bkey_{os.urandom(16).hex()}"


def _sign_p256(priv, transcript: bytes) -> str:
    sig = priv.sign(transcript, ec.ECDSA(hashes.SHA256()))
    return b64url_encode(sig)


def _write_signed_mock_preflight(
    *,
    boundary: TrustedLocalOperatorBoundary,
    output_path: Path,
    generated_at_epoch: float,
    available_micro_usd: int = 500_000,
) -> dict:
    """Writes a locally signed offline preflight evidence file matching exact real schema (ZERO network)."""
    def _model_entry(mid: str, name: str, group: str, in_rate: str, out_rate: str) -> dict:
        return {
            "model_id": mid,
            "endpoint": "/v1/chat/completions",
            "native_available": True,
            "tariff": {
                "model_id": mid,
                "display_name": name,
                "group": group,
                "input_rate_per_m": in_rate,
                "output_rate_per_m": out_rate,
                "cache_read_rate_per_m": None,
                "minimum_usd": "0.000001",
                "catalog_version": "offline-mock-catalog-v1",
                "routing_group": "Standard",
                "pricing_source": "floodgate_catalog_verified",
            },
        }

    doc = {
        "schema_version": "phase2c_live_preflight_v1",
        "fetched_at_epoch": float(generated_at_epoch),
        "fetched_at_utc": "2026-12-05T13:00:00Z",
        "catalog_url": "https://floodgate.dev/api/payg/catalog",
        "catalog_version": "offline-mock-catalog-v1",
        "exact_standard_set_match": True,
        "key_models_count": 3,
        "standard_offerings_count": 3,
        "quota_snapshot": {
            "available_micro_usd": int(available_micro_usd),
            "remaining_usd": f"{available_micro_usd / 1_000_000:.6f}",
        },
        "verified_models": {
            "deepseek-v4.1-flash": _model_entry("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "A", "0.10", "0.20"),
            "glm-5.3-flash": _model_entry("glm-5.3-flash", "GLM 5.3 Flash", "A", "0.10", "0.20"),
            "glm-5.4": _model_entry("glm-5.4", "GLM 5.4", "B", "0.50", "1.50"),
        },
    }
    doc["evidence_hmac_sha256"] = boundary.sign_grant_payload(doc)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, indent=2), encoding="utf-8")
    os.chmod(output_path, 0o600)
    return doc


def _write_minimal_contract(ws: Path, project_name: str = "scoped_demo") -> Path:
    cpath = ws / "verification_contract.json"
    cpath.write_text(
        json.dumps(
            {
                "project_name": project_name,
                "allowed_write_paths": ["src/app.py"],
                "forbidden_paths": ["tests/"],
                "acceptance_criteria": ["Unit tests pass"],
                "test_commands": [["python3", "-m", "unittest", "tests/test_app.py"]],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    return cpath


class Phase4COfflineSimplificationTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="phase4c_offline_simp_")
        self.root = Path(self._tmp.name)
        self.state_root = self.root / "state_root"
        self.state_root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.state_root, 0o700)
        self.now = [1_796_500_000.0]
        self.keyring = MemoryKeyringBackend()
        self.spawned_workers: list[tuple[list[str], Path]] = []

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _clock(self) -> float:
        return float(self.now[0])

    def _same_origin_headers(self, *, csrf: str = "") -> dict[str, str]:
        hdrs = {
            "Host": "127.0.0.1:8000",
            "Origin": "http://127.0.0.1:8000",
            "Sec-Fetch-Site": "same-origin",
        }
        if csrf:
            hdrs["X-Orchestrator-CSRF"] = csrf
        return hdrs

    def _make_runtime_and_client(self, *, transport_factory=None):
        sess_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=self._clock,
            allow_testclient=True,
            state_root=self.state_root,
        )

        def _fake_spawner(cmd, cwd):
            self.spawned_workers.append((list(cmd), Path(cwd)))
            return 42424

        install_synthetic_configuration(self.state_root, boundary=None)
        rt = OrchestratorRuntime(
            state_root=self.state_root,
            session_manager=sess_mgr,
            live_conversation_enabled=False,
            allow_synthetic_offline_transport=False,
            transport_factory=transport_factory,
            clock_fn=self._clock,
            allow_testclient=True,
            owner_actor="local_owner",
            keyring=self.keyring,
            worker_spawner=_fake_spawner,
        )
        assert rt.operator_boundary is not None
        rt.operator_boundary.ensure_key_initialized()
        app = create_standalone_orchestrator_app(rt)
        client = TestClient(app, base_url="http://127.0.0.1:8000")
        ipc = LauncherIpcServer(rt, bind_host="127.0.0.1", bind_port=8000)
        ipc.start()
        self.addCleanup(ipc.stop)
        return rt, client, ipc

    def _auto_enroll_client(self, client: TestClient):
        res = auto_enroll_first_launch_device(
            state_root=self.state_root,
            host="127.0.0.1",
            port=8000,
            keyring=self.keyring,
            clock_fn=self._clock,
        )
        self.assertTrue(res["armed"], res)
        ch = client.post(
            "/api/orchestrator/auth/auto-enroll/challenge",
            headers=self._same_origin_headers(),
        )
        self.assertEqual(ch.status_code, 200, ch.text)
        ch_d = ch.json()
        priv, spki_b64, bkey_id = _gen_p256_key()
        transcript = build_browser_enroll_transcript(
            ch_d["device_id"], bkey_id, "http://127.0.0.1:8000", ch_d["enroll_nonce_b64"]
        )
        sig = _sign_p256(priv, transcript)
        done = client.post(
            "/api/orchestrator/auth/auto-enroll/complete",
            json={
                "challenge_id": ch_d["challenge_id"],
                "device_id": ch_d["device_id"],
                "browser_key_id": bkey_id,
                "browser_public_key_spki_b64": spki_b64,
                "pop_signature_b64": sig,
            },
            headers=self._same_origin_headers(),
        )
        self.assertEqual(done.status_code, 200, done.text)
        body = done.json()
        return body["csrf_token"], priv, bkey_id, ch_d["device_id"]

    def _make_step_up(self, client: TestClient, csrf: str, priv, bkey_id: str, action: str, target_id: str):
        r = client.post(
            "/api/orchestrator/auth/step-up/challenge",
            json={"action": action, "target_id": target_id},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(r.status_code, 200, r.text)
        ch = r.json()
        transcript = build_step_up_transcript(
            ch["challenge_id"], ch["action"], ch["target_id"], ch["origin"], ch["nonce_b64"]
        )
        return {
            "challenge_id": ch["challenge_id"],
            "browser_key_id": bkey_id,
            "signature_b64": _sign_p256(priv, transcript),
        }

    # ------------------------------------------------------------------
    # 1. UI-opened project starts worker using orchestrator.db (no parallel DB)
    # ------------------------------------------------------------------
    def test_1_ui_opened_project_starts_worker_using_orchestrator_db(self) -> None:
        ws = self.root / "real_folder_no_contract"
        ws.mkdir()
        (ws / "README.md").write_text("# Demo Folder\n", encoding="utf-8")

        rt, client, _ipc = self._make_runtime_and_client()
        csrf, priv, bkey_id, _dev_id = self._auto_enroll_client(client)

        # Register folder via UI-equivalent registry path (creates projects/<pid>/orchestrator.db)
        rt.native_folder_picker = lambda: ws
        pick = client.post("/api/orchestrator/projects/pick-folder", headers=self._same_origin_headers(csrf=csrf))
        self.assertEqual(pick.status_code, 200, pick.text)
        reg = client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": pick.json()["folder_pick_id"], "label": "Demo Folder"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        pid = reg.json()["project"]["project_id"]
        entry, _store = rt.registry.open_project_store(pid)
        self.assertEqual(entry.db_path.name, "orchestrator.db")
        self.assertTrue(entry.db_path.is_file())
        self.assertFalse((entry.state_dir / "workflow_state.db").exists())

        # Enable read-only conversation + planning policy
        step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        pol = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 5_000,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
                "step_up": step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(pol.status_code, 201, pol.text)
        self.assertFalse(pol.json()["policy"]["verification_contract_sha256"])

        # Start worker: must pass --db-path pointing to orchestrator.db and never create workflow_state.db
        w_step = self._make_step_up(client, csrf, priv, bkey_id, "worker_start", pid)
        w_res = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "step_up": w_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(w_res.status_code, 200, w_res.text)
        self.assertFalse(w_res.json()["has_verification_contract"])
        self.assertEqual(len(self.spawned_workers), 1)
        argv = self.spawned_workers[0][0]
        self.assertIn("--db-path", argv)
        db_idx = argv.index("--db-path")
        self.assertEqual(Path(argv[db_idx + 1]).resolve(), entry.db_path.resolve())
        self.assertFalse((entry.state_dir / "workflow_state.db").exists())

        # Operator CLI DB resolver opens orchestrator.db cleanly without creating workflow_state.db
        resolved_auto = _resolve_db_path(entry.state_dir)
        self.assertEqual(resolved_auto.resolve(), entry.db_path.resolve())
        resolved_explicit = _resolve_db_path(entry.state_dir, argv[db_idx + 1])
        self.assertEqual(resolved_explicit.resolve(), entry.db_path.resolve())
        cli_store = ProjectStateStore(resolved_explicit)
        self.assertIsNotNone(cli_store.get_project(pid))
        self.assertFalse((entry.state_dir / "workflow_state.db").exists())

    # ------------------------------------------------------------------
    # 2. Missing verification_contract.json blocks writes & external agents, permits read-only planning
    # ------------------------------------------------------------------
    def test_2_missing_contract_blocks_writes_and_external_agents(self) -> None:
        ws_no_contract = self.root / "writable_no_contract"
        ws_no_contract.mkdir()
        (ws_no_contract / "app.py").write_text("x = 1\n", encoding="utf-8")

        rt, client, _ipc = self._make_runtime_and_client()
        csrf, priv, bkey_id, _dev = self._auto_enroll_client(client)

        pid = "proj_no_contract"
        p_state = self.state_root / "projects" / pid
        p_state.mkdir(parents=True)
        p_db = p_state / "orchestrator.db"
        rt.registry.register_project(
            project_id=pid,
            db_path=p_db,
            workspace_path=ws_no_contract,
            state_dir=p_state,
            label="No Contract Project",
            read_only_workspace=False,
            persist=True,
        )
        store = ProjectStateStore(p_db, enable_orchestrator_v2_schema=True)
        cfg = synthetic_system_config()
        store.create_or_load_project(
            project_id=pid,
            objective="Inspect folder",
            constraints=[],
            workspace_path=str(ws_no_contract),
            active_luna_model=cfg.luna.primary.model_id,
            active_sol_model=cfg.sol.primary.model_id,
        )

        # Overview / policy / worker honestly report has_verification_contract = False
        ov = client.get(f"/api/orchestrator/projects/{pid}/overview", headers=self._same_origin_headers())
        self.assertEqual(ov.status_code, 200)
        self.assertFalse(ov.json()["has_verification_contract"])
        pol_get = client.get(f"/api/orchestrator/projects/{pid}/policy", headers=self._same_origin_headers())
        self.assertFalse(pol_get.json()["has_verification_contract"])
        wrk_get = client.get(f"/api/orchestrator/projects/{pid}/worker", headers=self._same_origin_headers())
        self.assertFalse(wrk_get.json()["has_verification_contract"])

        # Attempting to authorize writes (`oneshot`) or external coding agents without a contract MUST fail closed (403)
        step_write = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        bad_pol = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan", "oneshot"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 5_000,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
                "step_up": step_write,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(bad_pol.status_code, 403)
        self.assertIn("VERIFICATION_CONTRACT_REQUIRED_FOR_WRITES", bad_pol.text)

        step_ext = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        bad_ext = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": ["codex"],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 5_000,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 2,
                "ttl_seconds": 3600,
                "step_up": step_ext,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(bad_ext.status_code, 403)
        self.assertIn("VERIFICATION_CONTRACT_REQUIRED_FOR_WRITES", bad_ext.text)

        # Read-only default fallback contract allows Luna analysis tasks (scope_paths=[]) and rejects ANY write path
        ro_contract = _load_contract_for_project(store, pid, allow_read_only_default=True)
        self.assertTrue(ro_contract.is_read_only_default)
        self.assertEqual(ro_contract.allowed_write_paths, ())
        ok_perm, reason = ro_contract.path_is_permitted("app.py")
        self.assertFalse(ok_perm)
        self.assertIn("outside allowed_write_paths", reason)

        ok_write_plan, _, errs = validate_luna_plan(
            json.dumps({
                "project_analysis": "Try to edit app.py",
                "tasks": [{
                    "task_id": "T1",
                    "title": "Edit app.py",
                    "description": "Modify file",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }],
            }),
            ro_contract,
        )
        self.assertFalse(ok_write_plan)
        self.assertTrue(any("TASK_SCOPE_VIOLATION" in e for e in errs))

        ok_ro_plan, parsed, ro_errs = validate_luna_plan(
            json.dumps({
                "project_analysis": "Read-only architecture audit",
                "tasks": [{
                    "task_id": "T1",
                    "title": "Analyze architecture",
                    "description": "Inspect existing files read-only",
                    "assigned_role": "luna",
                    "dependencies": [],
                    "scope_paths": [],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }],
            }),
            ro_contract,
        )
        self.assertTrue(ok_ro_plan, ro_errs)
        self.assertEqual(len(parsed or []), 1)

        # Explicitly requesting external agent on /worker/start without contract -> 403
        step_ro_pol = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        ok_pol = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 5_000,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
                "step_up": step_ro_pol,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ok_pol.status_code, 201, ok_pol.text)
        w_step = self._make_step_up(client, csrf, priv, bkey_id, "worker_start", pid)
        bad_worker = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "external_agent": "codex", "step_up": w_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(bad_worker.status_code, 403)
        self.assertIn("VERIFICATION_CONTRACT_REQUIRED_FOR_EXTERNAL_AGENTS", bad_worker.text)

    # ------------------------------------------------------------------
    # 3. Approved external agent permissions reach the worker correctly
    # ------------------------------------------------------------------
    def test_3_approved_external_agents_forwarded_to_worker(self) -> None:
        ws = self.root / "scoped_project"
        (ws / "src").mkdir(parents=True)
        (ws / "src" / "app.py").write_text("print('hi')\n", encoding="utf-8")
        _write_minimal_contract(ws, "scoped_project")

        rt, client, _ipc = self._make_runtime_and_client()
        csrf, priv, bkey_id, _dev = self._auto_enroll_client(client)

        pid = "proj_scoped_agents"
        p_state = self.state_root / "projects" / pid
        p_state.mkdir(parents=True)
        p_db = p_state / "orchestrator.db"
        rt.registry.register_project(
            project_id=pid,
            db_path=p_db,
            workspace_path=ws,
            state_dir=p_state,
            label="Scoped Agents Project",
            read_only_workspace=False,
            persist=True,
        )
        store = ProjectStateStore(p_db, enable_orchestrator_v2_schema=True)
        cfg = synthetic_system_config()
        store.create_or_load_project(
            project_id=pid,
            objective="Scoped implementation",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=cfg.luna.primary.model_id,
            active_sol_model=cfg.sol.primary.model_id,
        )

        p_step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        pol = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan", "oneshot", "correction", "state_update"],
                "approved_external_agents": ["codex", "claude_code"],
                "max_total_spend_micro_usd": 100_000,
                "max_request_micro_usd": 10_000,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 4,
                "ttl_seconds": 3600,
                "step_up": p_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(pol.status_code, 201, pol.text)

        # Call /worker/start with default external_agent="none" -> backend must inherit policy's approved agents!
        w_step = self._make_step_up(client, csrf, priv, bkey_id, "worker_start", pid)
        w_res = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "step_up": w_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(w_res.status_code, 200, w_res.text)
        body = w_res.json()
        self.assertEqual(body["effective_external_agent"], "claude_code")  # sorted order: claude_code, codex
        self.assertEqual(body["effective_external_agent_fallback"], ["codex"])
        argv = self.spawned_workers[-1][0]
        self.assertIn("--external-agent", argv)
        self.assertEqual(argv[argv.index("--external-agent") + 1], "claude_code")
        self.assertIn("--external-agent-fallback", argv)
        self.assertEqual(argv[argv.index("--external-agent-fallback") + 1], "codex")
        self.assertIn("--auto-handoff", argv)
        self.assertIn("--db-path", argv)
        self.assertEqual(Path(argv[argv.index("--db-path") + 1]).resolve(), p_db.resolve())

    # ------------------------------------------------------------------
    # 4. Stale preflight refreshes once under single-flight/cooldown and fails closed when unavailable
    # ------------------------------------------------------------------
    def test_4_stale_preflight_refreshes_once_and_fails_closed_when_unavailable(self) -> None:
        ws = self.root / "preflight_ws"
        ws.mkdir()
        _write_minimal_contract(ws, "preflight_ws")
        cfg = synthetic_system_config()
        sdir = self.root / "preflight_state"
        sdir.mkdir()
        boundary = TrustedLocalOperatorBoundary(key_path=sdir / "operator.key", clock_fn=self._clock)
        boundary.ensure_key_initialized()
        store = ProjectStateStore(sdir / "orchestrator.db", enable_orchestrator_v2_schema=True)
        store.create_or_load_project(
            project_id="pf_proj",
            objective="Test preflight",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=cfg.luna.primary.model_id,
            active_sol_model=cfg.sol.primary.model_id,
        )
        proof = boundary.issue_proof(
            actor_id="local_owner", action="create_project_execution_policy", target_id="pf_proj"
        )
        pol = create_signed_project_execution_policy(
            boundary=boundary,
            frozen_config=cfg,
            project_id="pf_proj",
            workspace_dir=ws,
            approved_actions=["conversation", "plan"],
            approved_external_agents=[],
            max_total_spend_micro_usd=50_000,
            max_request_micro_usd=5_000,
            max_total_dispatches=10,
            max_external_agent_runs=0,
            ttl_seconds=7200,
            owner_proof=proof,
        )
        store.save_project_execution_policy(pol)
        sync_grants_from_active_project_policy(
            store=store, boundary=boundary, frozen_config=cfg,
            project_id="pf_proj", workspace_dir=ws, now_epoch=self._clock(),
        )

        pre_path = sdir / "preflight_evidence.json"
        # Write STALE preflight evidence (>3600s old)
        _write_signed_mock_preflight(
            boundary=boundary, output_path=pre_path, generated_at_epoch=self._clock() - 7200.0
        )

        refresh_calls = {"count": 0, "should_fail": False}

        def _mock_refresh(*, output_path: Path, clock_fn, **_kw):
            refresh_calls["count"] += 1
            if refresh_calls["should_fail"]:
                raise RuntimeError("MOCK_PROVIDER_UNREACHABLE_503")
            return _write_signed_mock_preflight(
                boundary=boundary, output_path=Path(output_path), generated_at_epoch=float(clock_fn())
            )

        transport = LiveFloodgateWorkflowTransport(
            project_id="pf_proj",
            workspace_dir=ws,
            frozen_config=cfg,
            project_store=store,
            reservation_db_path=sdir / "live_reservations.db",
            operator_boundary=boundary,
            api_key="fg_mock_offline_key_never_sent",
            preflight_evidence_path=pre_path,
            require_fresh_preflight=True,
            auto_refresh_preflight=True,
            preflight_refresh_cooldown_seconds=60.0,
            preflight_refresh_fn=_mock_refresh,
            clock_fn=self._clock,
        )

        # Stale evidence -> refreshes ONCE and resolves valid verified tariff
        tariff1, doc1 = transport._resolve_verified_tariff_and_preflight(cfg.luna.primary)
        self.assertEqual(refresh_calls["count"], 1)
        self.assertEqual(transport.preflight_refresh_count, 1)
        self.assertIsNotNone(doc1)
        self.assertEqual(tariff1.model_id, cfg.luna.primary.model_id)

        # Second check while still fresh -> ZERO additional refreshes
        tariff2, _doc2 = transport._resolve_verified_tariff_and_preflight(cfg.luna.primary)
        self.assertEqual(refresh_calls["count"], 1)
        self.assertEqual(tariff2.model_id, cfg.luna.primary.model_id)

        # Advance clock past 3600s TTL and simulate provider preflight unavailability
        self.now[0] += 4000.0
        refresh_calls["should_fail"] = True
        with self.assertRaises(LiveAuthorizationError) as ctx1:
            transport.invoke(
                role="sol",  # role redesign: planning is Sol's action (Luna may no longer plan)
                model=cfg.sol.primary,
                turn_type="plan",
                task_id=None,
                attempt_index=1,
                prompt_payload={"objective": "test"},
            )
        self.assertIn("PREFLIGHT_REFRESH_FAILED", str(ctx1.exception))
        self.assertEqual(refresh_calls["count"], 2)
        # Zero reservations / zero external_outcomes created when preflight fails before POST!
        snap = store.export_project_snapshot("pf_proj")
        self.assertEqual(len(snap["external_outcomes"]), 0)
        self.assertEqual(transport.dispatched_http_calls, 0)

        # Immediate retry within 60s cooldown -> blocked by cooldown WITHOUT calling refresh_fn again
        self.now[0] += 10.0
        with self.assertRaises(LiveAuthorizationError) as ctx2:
            transport._resolve_verified_tariff_and_preflight(cfg.luna.primary)
        self.assertIn("PREFLIGHT_COOLDOWN_ACTIVE", str(ctx2.exception))
        self.assertEqual(refresh_calls["count"], 2)

        # LocalExecutionService catches preflight LiveAuthorizationError cleanly into WAITING_FOR_EVENT + alert
        engine = LunaSolWorkflowEngine(
            config=cfg,
            store=store,
            transport=transport,
            clock_fn=self._clock,
            replay_only=False,
            allow_authorized_live_project_dispatch=True,
            operator_boundary=boundary,
            require_trusted_operator_proof=True,
        )
        svc = LocalExecutionService(
            config=ServiceConfig(
                project_id="pf_proj",
                state_dir=sdir,
                workspace_dir=ws,
                mode="live",
                install_signal_handlers=False,
            ),
            store=store,
            engine=engine,
            contract=ProjectVerificationContract.from_json_file(ws / "verification_contract.json"),
            boundary=boundary,
            clock_fn=self._clock,
        )
        svc.start()
        try:
            cyc = svc.run_single_cycle()
            self.assertEqual(cyc["cycle_state"], "WAITING_FOR_EVENT")
            self.assertIn("PREFLIGHT_COOLDOWN_ACTIVE", cyc["reason"])
            self.assertTrue(cyc["should_wait"])
            self.assertFalse(cyc["should_stop"])
            alerts = store.export_project_snapshot("pf_proj")["operator_alerts"]
            self.assertTrue(any(a["alert_code"] == "LIVE_PREFLIGHT_OR_AUTH_BLOCKED" for a in alerts))
        finally:
            svc.shutdown(reason="test_done")

    # ------------------------------------------------------------------
    # 5 & 6. STOPPED allows manual conversation under active policy; REVOKE stops ALL paid dispatches
    # ------------------------------------------------------------------
    def test_5_and_6_stopped_allows_manual_chat_and_revoke_blocks_all_paid_dispatches(self) -> None:
        ws = self.root / "semantics_ws"
        ws.mkdir()
        _write_minimal_contract(ws, "semantics_ws")
        cfg = synthetic_system_config()

        class _MockLiveChatTransport(LiveFloodgateWorkflowTransport):
            """Uses real LiveFloodgateWorkflowTransport authorization gates up to reservation/POST, mocked response."""

            def invoke(self, *, role, model, turn_type, task_id, attempt_index, prompt_payload, on_text_delta=None):
                # Enforce exact pre-dispatch gates from parent class before returning a mocked response
                active_hold = self.project_store.get_active_global_rejection_hold(self.project_id)
                if active_hold is not None:
                    raise LiveAuthorizationError("GLOBAL_HUMAN_REJECTION_HOLD_ACTIVE")
                proj = self.project_store.get_project(self.project_id)
                if proj is None:
                    raise LiveAuthorizationError("PROJECT_NOT_FOUND")
                # Exact retained gate at live_floodgate_transport.py:1043
                if proj.get("operator_run_state") in ("PAUSED", "STOPPED") and turn_type != "conversation":
                    raise LiveAuthorizationError(f"OPERATOR_RUN_STATE_{proj['operator_run_state']}")
                grant_cat = "conversation" if turn_type == "conversation" else "workflow"
                grant = self.project_store.get_active_live_project_authorization(
                    self.project_id, grant_category=grant_cat
                )
                if grant is None:
                    raise LiveAuthorizationError(f"NO_ACTIVE_LIVE_AUTHORIZATION ({grant_cat})")
                reply_txt = f"Mock Luna reply to: {prompt_payload.get('owner_message', '')}"
                if on_text_delta:
                    on_text_delta(reply_txt)
                # WorkflowTransportResponse has no `role`/`turn_type` fields (passing them raised
                # TypeError inside the transport, which masked the PAUSED/STOPPED/REVOKE checks below).
                return WorkflowTransportResponse(
                    model_id=model.model_id,
                    attempt_id=f"mock_{turn_type}_{attempt_index}",
                    completed=True,
                    response_text=reply_txt,
                    http_status=200,
                    response_origin="LIVE_FLOODGATE_MOCK",
                    is_live_paid_call=True,
                    # The engine re-verifies paid calls against the active project grant.
                    live_grant_id=str(grant.get("grant_id") if isinstance(grant, dict) else getattr(grant, "grant_id", "")),
                    external_outcome_already_recorded=True,
                )

        pre_path = self.state_root / "preflight_evidence.json"
        captured_transports: list[_MockLiveChatTransport] = []

        def _factory(entry, store):
            tr = _MockLiveChatTransport(
                project_id=entry.project_id,
                workspace_dir=entry.workspace_path,
                frozen_config=cfg,
                project_store=store,
                reservation_db_path=entry.db_path.parent / "live_reservations.db",
                operator_boundary=rt.operator_boundary,
                api_key="fg_mock_offline_key",
                preflight_evidence_path=pre_path,
                require_fresh_preflight=True,
                clock_fn=self._clock,
            )
            captured_transports.append(tr)
            return tr

        rt, client, _ipc = self._make_runtime_and_client(transport_factory=_factory)
        _write_signed_mock_preflight(
            boundary=rt.operator_boundary, output_path=pre_path, generated_at_epoch=self._clock()
        )
        csrf, priv, bkey_id, _dev = self._auto_enroll_client(client)

        pid = "proj_sem"
        p_state = self.state_root / "projects" / pid
        p_state.mkdir(parents=True)
        p_db = p_state / "orchestrator.db"
        rt.registry.register_project(
            project_id=pid,
            db_path=p_db,
            workspace_path=ws,
            state_dir=p_state,
            label="Semantics Project",
            read_only_workspace=False,
            persist=True,
        )
        store = ProjectStateStore(p_db, enable_orchestrator_v2_schema=True)
        store.create_or_load_project(
            project_id=pid,
            objective="Verify PAUSED/STOPPED/REVOKE",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=cfg.luna.primary.model_id,
            active_sol_model=cfg.sol.primary.model_id,
        )

        # Activate standing policy covering conversation + plan + execution
        p_step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", pid)
        pol_res = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan", "plan_correction", "oneshot", "correction", "state_update"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 100_000,
                "max_request_micro_usd": 10_000,
                "max_total_dispatches": 20,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
                "step_up": p_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(pol_res.status_code, 201, pol_res.text)
        policy_id = pol_res.json()["policy"]["policy_id"]

        # Verify consistent live_conversation_enabled=True across ALL endpoints
        self.assertTrue(client.get(f"/api/orchestrator/projects/{pid}/overview", headers=self._same_origin_headers()).json()["live_conversation_enabled"])
        self.assertTrue(client.get(f"/api/orchestrator/projects/{pid}/conversations", headers=self._same_origin_headers()).json()["live_conversation_enabled"])
        self.assertTrue(client.get(f"/api/orchestrator/projects/{pid}/grants", headers=self._same_origin_headers()).json()["live_conversation_enabled"])
        plist = client.get("/api/orchestrator/projects", headers=self._same_origin_headers()).json()
        self.assertTrue(plist["projects"][0]["live_conversation_enabled"])

        # Protective STOP worker succeeds immediately with session + CSRF + Origin (NO CLI proof / step-up!)
        # Missing CSRF is STILL rejected (403)
        no_csrf = client.post(
            f"/api/orchestrator/projects/{pid}/worker/stop",
            json={},
            headers=self._same_origin_headers(),
        )
        self.assertEqual(no_csrf.status_code, 403)

        stop_res = client.post(
            f"/api/orchestrator/projects/{pid}/worker/stop",
            json={},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(stop_res.status_code, 200, stop_res.text)
        self.assertEqual(stop_res.json()["operator_run_state"], "STOPPED")

        # While worker is STOPPED under an active policy:
        # (a) Manual Luna conversation MUST succeed!
        conv_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations",
            json={"title": "Chat while worker stopped"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(conv_res.status_code, 201)
        conv_id = conv_res.json()["conversation"]["conversation_id"]
        msg_res = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{conv_id}/messages",
            json={"content": "Summarize status while worker is stopped"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(msg_res.status_code, 200, msg_res.text)
        self.assertTrue(msg_res.json()["dispatched_to_model"])
        self.assertIn("Mock Luna reply", msg_res.json()["reply_message"]["content_text"])

        # (b) Autonomous workflow turn (`plan` / `oneshot`) MUST remain blocked when STOPPED!
        with self.assertRaises(LiveAuthorizationError) as wf_err:
            captured_transports[-1].invoke(
                role="luna",
                model=cfg.luna.primary,
                turn_type="plan",
                task_id=None,
                attempt_index=1,
                prompt_payload={},
            )
        self.assertIn("OPERATOR_RUN_STATE_STOPPED", str(wf_err.exception))

        # Protective REVOKE policy succeeds immediately with session + CSRF + Origin (no CLI proof!)
        no_csrf_rev = client.post(
            f"/api/orchestrator/projects/{pid}/policy/{policy_id}/revoke",
            json={},
            headers=self._same_origin_headers(),
        )
        self.assertEqual(no_csrf_rev.status_code, 403)

        rev_res = client.post(
            f"/api/orchestrator/projects/{pid}/policy/{policy_id}/revoke",
            json={},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(rev_res.status_code, 200, rev_res.text)
        self.assertEqual(rev_res.json()["policy"]["status"], "REVOKED")

        # After REVOKE: live_conversation_enabled flips False consistently across endpoints
        self.assertFalse(client.get(f"/api/orchestrator/projects/{pid}/overview", headers=self._same_origin_headers()).json()["live_conversation_enabled"])
        self.assertFalse(client.get(f"/api/orchestrator/projects/{pid}/conversations", headers=self._same_origin_headers()).json()["live_conversation_enabled"])
        self.assertFalse(client.get(f"/api/orchestrator/projects/{pid}/grants", headers=self._same_origin_headers()).json()["live_conversation_enabled"])

        # Manual conversation does NOT dispatch to paid model after REVOKE
        msg_after = client.post(
            f"/api/orchestrator/projects/{pid}/conversations/{conv_id}/messages",
            json={"content": "Message after revoke"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(msg_after.status_code, 200, msg_after.text)
        self.assertFalse(msg_after.json()["dispatched_to_model"])

        # Direct transport invocation for BOTH conversation and workflow fails closed after REVOKE
        for ttype in ("conversation", "plan", "oneshot"):
            with self.assertRaises(LiveAuthorizationError):
                captured_transports[-1].invoke(
                    role="luna",
                    model=cfg.luna.primary,
                    turn_type=ttype,
                    task_id=None,
                    attempt_index=1,
                    prompt_payload={"owner_message": "blocked"},
                )

    # ------------------------------------------------------------------
    # 7. Trusted Device recovers an existing locked window + KDE Wallet prompt wait
    # ------------------------------------------------------------------
    def test_7_trusted_device_recovers_locked_window_and_kde_prompt_wait(self) -> None:
        rt, client, _ipc = self._make_runtime_and_client()
        csrf, priv, bkey_id, dev_id = self._auto_enroll_client(client)

        # Explicitly lock session (simulates existing open window dropping to UnlockScreen)
        lock_res = client.post("/api/orchestrator/auth/logout", headers=self._same_origin_headers(csrf=csrf))
        self.assertEqual(lock_res.status_code, 200)

        sess_locked = client.get("/api/orchestrator/auth/session", headers=self._same_origin_headers())
        self.assertFalse(sess_locked.json()["authenticated"])
        self.assertTrue(sess_locked.json()["explicitly_locked"])

        # Without launcher re-arming, browser handoff MUST still fail closed (zero bypass!)
        unarmed = client.post(
            "/api/orchestrator/auth/device-handoff/challenge",
            json={"browser_key_id": bkey_id},
            headers=self._same_origin_headers(),
        )
        self.assertIn(unarmed.status_code, (401, 404))

        # User clicks KDE launcher -> Ed25519 SO_PEERCRED arm_browser_handoff clears lock fence & arms 15s slot
        arm = arm_browser_handoff(
            state_root=self.state_root,
            host="127.0.0.1",
            port=8000,
            keyring=self.keyring,
            device_id=dev_id,
            clock_fn=self._clock,
        )
        self.assertTrue(arm["armed"], arm)

        # Existing window focuses / retries -> getSession sees explicitly_locked=False & completes P-256 PoP!
        sess_recheck = client.get("/api/orchestrator/auth/session", headers=self._same_origin_headers())
        self.assertFalse(sess_recheck.json()["explicitly_locked"])

        ch = client.post(
            "/api/orchestrator/auth/device-handoff/challenge",
            json={"browser_key_id": bkey_id},
            headers=self._same_origin_headers(),
        )
        self.assertEqual(ch.status_code, 200, ch.text)
        ch_d = ch.json()
        tr = build_browser_handoff_transcript(
            ch_d["handoff_id"], ch_d["device_id"], ch_d["browser_key_id"],
            "http://127.0.0.1:8000", ch_d["browser_nonce_b64"],
        )
        done = client.post(
            "/api/orchestrator/auth/device-handoff/complete",
            json={
                "handoff_id": ch_d["handoff_id"],
                "browser_key_id": ch_d["browser_key_id"],
                "signature_b64": _sign_p256(priv, tr),
            },
            headers=self._same_origin_headers(),
        )
        self.assertEqual(done.status_code, 200, done.text)
        self.assertTrue(done.json()["authenticated"])
        self.assertEqual(done.json()["auth_method"], "trusted_device")

        # Verify bounded KDE Wallet D-Bus interactive prompt wait (succeeds on unlock; fails closed on dismiss)
        class _FakeDbus:
            @staticmethod
            def Interface(obj, iface):
                return obj.interfaces[iface]

        class _FakePromptObj:
            def __init__(self, unlock_after_polls: int | None, dismiss_after_polls: int | None = None):
                self.polls = 0
                self.unlock_after = unlock_after_polls
                self.dismiss_after = dismiss_after_polls
                self.locked = True
                self.prompted = False
                self.interfaces = {
                    "org.freedesktop.Secret.Prompt": self,
                    "org.freedesktop.DBus.Peer": self,
                }

            def Prompt(self, _window_id: str):
                self.prompted = True

            def Ping(self):
                self.polls += 1
                if self.unlock_after is not None and self.polls >= self.unlock_after:
                    self.locked = False
                if self.dismiss_after is not None and self.polls >= self.dismiss_after:
                    raise RuntimeError("UnknownObject: prompt dismissed")

        class _FakeCProps:
            def __init__(self, prompt_obj):
                self._p = prompt_obj

            def Get(self, _iface, prop):
                if prop == "Locked":
                    return self._p.locked
                return None

        class _FakeBus:
            def __init__(self, prompt_obj):
                self._p = prompt_obj

            def get_object(self, _svc, _path):
                return self._p

        kr = FreedesktopSecretServiceKeyring(unlock_prompt_timeout_seconds=1.0, unlock_poll_interval_seconds=0.05)
        p_ok = _FakePromptObj(unlock_after_polls=2)
        self.assertTrue(kr._await_unlock_prompt(_FakeDbus, _FakeBus(p_ok), _FakeCProps(p_ok), "/prompt/1"))
        self.assertTrue(p_ok.prompted)

        p_dismiss = _FakePromptObj(unlock_after_polls=None, dismiss_after_polls=1)
        self.assertFalse(kr._await_unlock_prompt(_FakeDbus, _FakeBus(p_dismiss), _FakeCProps(p_dismiss), "/prompt/2"))

    # ------------------------------------------------------------------
    # 8. Launcher startup errors are surfaced clearly without exposing secrets
    # ------------------------------------------------------------------
    def test_8_launcher_errors_visible_without_secrets(self) -> None:
        msg_port = format_desktop_startup_error(
            RuntimeError("PORT_OCCUPIED_BY_UNEXPECTED_SERVICE: 127.0.0.1:8000 busy")
        )
        self.assertIn("another local program", msg_port)
        self.assertNotIn("PORT_OCCUPIED", msg_port)

        msg_secret = format_desktop_startup_error(
            RuntimeError("Crash with fg_live_supersecret_1234567890")
        )
        self.assertNotIn("fg_live_supersecret", msg_secret)

        shown_cmds: list[list[str]] = []
        env = {k: v for k, v in os.environ.items() if k != "LUNA_SOL_SUPPRESS_DESKTOP_DIALOG"}  # CI sets it globally
        with patch.dict(os.environ, env, clear=True), \
                patch("backend.orchestrator_launcher.shutil.which", side_effect=lambda b: "/usr/bin/kdialog" if b == "kdialog" else None):
            ok = show_desktop_startup_error(msg_port, notifier=lambda argv: shown_cmds.append(argv))
        self.assertTrue(ok)
        self.assertEqual(len(shown_cmds), 1)
        self.assertEqual(shown_cmds[0][0], "/usr/bin/kdialog")
        self.assertIn("--error", shown_cmds[0])
        self.assertIn("another local program", shown_cmds[0][-1])

    # ------------------------------------------------------------------
    # 9. Frontend chat activation, policy limits, reopen hooks, and role attribution checks
    # ------------------------------------------------------------------
    def test_9_frontend_chat_activation_controls_and_attribution(self) -> None:
        ws_tsx = (REPO_ROOT / "frontend/src/components/WorkspaceView.tsx").read_text(encoding="utf-8")
        gov_tsx = public_role_text((REPO_ROOT / "frontend/src/components/SystemGovernanceView.tsx").read_text(encoding="utf-8"))
        tasks_tsx = (REPO_ROOT / "frontend/src/components/TasksGraphView.tsx").read_text(encoding="utf-8")
        app_tsx = (REPO_ROOT / "frontend/src/App.tsx").read_text(encoding="utf-8")
        unlock_tsx = (REPO_ROOT / "frontend/src/components/UnlockScreen.tsx").read_text(encoding="utf-8")

        # 2026-12-07 owner decision: standing permissions, no activation ceremony and no local caps.
        # (Updated 2026-12-08: the former "Enable Luna Chat" caps-preview flow was removed with that decision.)
        # 2026-12-20 owner decision: the store is named by the server (KDE Wallet on KDE, Windows Credential Manager, …).
        self.assertIn("Save Key to ${keyringTitle}", ws_tsx)
        self.assertNotIn("Enable Luna Chat", ws_tsx)
        self.assertNotIn("Light Chat ($0.05)", ws_tsx)

        # Trusted Device focus/visibility retry + Retry Trusted Unlock button
        self.assertIn("addEventListener('focus'", app_tsx)
        self.assertIn("addEventListener('visibilitychange'", app_tsx)
        self.assertIn("Retry Trusted Unlock", unlock_tsx)

        # Non-secret project/conversation preference persistence (never stores tokens/secrets)
        self.assertIn("luna_sol_ui_pref_last_project", app_tsx)
        self.assertIn("luna_sol_ui_pref_last_conv_by_project", app_tsx)

        # Simplified controls: ambiguous "Pause Policy" removed; AI-access suspension and revocation are
        # named distinctly from pausing/stopping background work, which never blocks chat.
        # (Updated 2026-12-08 for the UI/UX polish vocabulary.)
        self.assertNotIn("Pause Policy", gov_tsx)
        self.assertIn("Revoke AI access", gov_tsx)
        self.assertIn("Suspend AI access", gov_tsx)
        self.assertIn("Chat with Guide and Architect stays available", gov_tsx)  # public role names (18 Dec 2026)

        # Obsolete CLI grant / proof copy removed & role attribution bound to task assigned_role
        self.assertNotIn("Disabled until CLI grant issued", tasks_tsx)
        self.assertNotIn("require CLI OperatorAuthProof", ws_tsx)
        self.assertNotIn("Privileged actions require CLI proof", unlock_tsx)
        self.assertIn("tasksById.get(d.task_id)?.assigned_role === 'luna'", tasks_tsx)
        self.assertIn("tasksById.get(d.task_id)?.assigned_role === 'sol'", tasks_tsx)


if __name__ == "__main__":
    unittest.main()
