"""Focused offline verification tests for the Luna/Sol Desktop Simplification pass.

Strictly offline:
  - Uses `MemoryKeyringBackend` and isolated temp directories (NEVER touches real KDE Wallet or real projects).
  - ZERO FloodGate network requests, ZERO paid spend, ZERO external coding agent subprocesses.
  - Verifies first-launch auto-enrollment, unified ProjectExecutionPolicy + auto grant sync,
    interactive ECDSA P-256 & confirmation-token step-up auth, KDE Wallet provider vault,
    detached background worker supervisor, and KDE desktop entry generation.
"""

from __future__ import annotations

import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.kde_keyring import (
    KeyringUnavailableError,
    MemoryKeyringBackend,
    resolve_floodgate_api_key,
)
from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from backend.orchestrator_launcher import (
    arm_browser_handoff,
    auto_enroll_first_launch_device,
    install_kde_desktop_entry,
    remove_kde_desktop_entry,
)
from backend.orchestrator_security import (
    CANONICAL_SYSTEM_REPO_DIR,
    OwnerSessionManager,
    build_browser_enroll_transcript,
    build_step_up_transcript,
)
from backend.orchestrator_server import LauncherIpcServer
from backend.worker_supervisor import set_project_worker_run_state, start_project_worker
from integration.live_project_auth import (
    LiveAuthorizationError,
    compute_workspace_contract_sha256,
    create_signed_project_execution_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import (
    LocalExecutionService,
    ProjectVerificationContract,
    ServiceConfig,
)
from integration.frozen_config import PaidDispatchBlockedError
from tests.synthetic_fixtures import install_synthetic_configuration, synthetic_system_config
from integration.project_store import ProjectStateStore


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _gen_p256_pair() -> Tuple[ec.EllipticCurvePrivateKey, str, str]:
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    bkey_id = f"bkey_{os.urandom(16).hex()}"
    return priv, _b64url(spki), bkey_id


def _sign_p256(priv: ec.EllipticCurvePrivateKey, transcript: bytes) -> str:
    sig = priv.sign(transcript, ec.ECDSA(hashes.SHA256()))
    return _b64url(sig)


class _FailingKeyring(MemoryKeyringBackend):
    def store_device_private_key(self, *args, **kwargs):
        raise KeyringUnavailableError("Simulated locked KDE Wallet")

    def load_device_private_key(self, *args, **kwargs):
        raise KeyringUnavailableError("Simulated locked KDE Wallet")

    def load_provider_credential(self, *args, **kwargs):
        raise KeyringUnavailableError("Simulated locked KDE Wallet")


class DesktopSimplificationOfflineTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="luna_sol_desktop_simp_")
        self.root = Path(self._tmp.name)
        self.state_root = self.root / "state"
        self.state_root.mkdir(parents=True, exist_ok=True)
        self.now = 1_800_000_000.0
        self.keyring = MemoryKeyringBackend()
        self.spawned_workers: List[Tuple[List[str], Path]] = []

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _clock(self) -> float:
        return self.now

    def _mock_spawner(self, cmd: List[str], cwd: Path) -> int:
        self.spawned_workers.append((list(cmd), cwd))
        return 424242

    def _make_runtime_and_client(
        self,
        *,
        host: str = "127.0.0.1",
        port: int = 8787,
        keyring: Optional[Any] = None,
    ) -> Tuple[OrchestratorRuntime, TestClient, LauncherIpcServer]:
        kr = keyring if keyring is not None else self.keyring
        install_synthetic_configuration(self.state_root, boundary=None)
        rt = OrchestratorRuntime(
            state_root=self.state_root,
            clock_fn=self._clock,
            allow_testclient=True,
            keyring=kr,
            worker_spawner=self._mock_spawner,
            auto_preflight_enabled=False,
        )
        assert rt.operator_boundary is not None
        rt.operator_boundary.ensure_key_initialized()
        app = FastAPI()
        app.include_router(create_orchestrator_router(lambda: rt))
        client = TestClient(app, base_url=f"http://{host}:{port}")
        ipc = LauncherIpcServer(runtime=rt, bind_host=host, bind_port=port)
        ipc.start()
        self.addCleanup(ipc.stop)
        return rt, client, ipc

    def _same_origin_headers(self, origin: str = "http://127.0.0.1:8787", csrf: Optional[str] = None) -> Dict[str, str]:
        hdrs = {
            "Origin": origin,
            "Sec-Fetch-Site": "same-origin",
        }
        if csrf:
            hdrs["X-Orchestrator-CSRF"] = csrf
        return hdrs

    def _enroll_trusted_session(
        self,
        client: TestClient,
        *,
        host: str = "127.0.0.1",
        port: int = 8787,
    ) -> Tuple[Dict[str, Any], ec.EllipticCurvePrivateKey, str]:
        origin = f"http://{host}:{port}"
        res = auto_enroll_first_launch_device(
            state_root=self.state_root,
            host=host,
            port=port,
            keyring=self.keyring,
            clock_fn=self._clock,
        )
        self.assertTrue(res["armed"], res)
        self.assertTrue(res["auto_enroll"])

        ch_resp = client.post(
            "/api/orchestrator/auth/auto-enroll/challenge",
            headers=self._same_origin_headers(origin),
        )
        self.assertEqual(ch_resp.status_code, 200, ch_resp.text)
        ch = ch_resp.json()

        priv, spki_b64, bkey_id = _gen_p256_pair()
        transcript = build_browser_enroll_transcript(
            ch["device_id"], bkey_id, origin, ch["enroll_nonce_b64"]
        )
        pop_sig = _sign_p256(priv, transcript)

        done_resp = client.post(
            "/api/orchestrator/auth/auto-enroll/complete",
            json={
                "challenge_id": ch["challenge_id"],
                "device_id": ch["device_id"],
                "browser_key_id": bkey_id,
                "browser_public_key_spki_b64": spki_b64,
                "pop_signature_b64": pop_sig,
            },
            headers=self._same_origin_headers(origin),
        )
        self.assertEqual(done_resp.status_code, 200, done_resp.text)
        sess = done_resp.json()
        self.assertTrue(sess["authenticated"])
        self.assertEqual(sess["auth_method"], "trusted_device")
        return sess, priv, bkey_id

    def _make_step_up(
        self,
        client: TestClient,
        csrf: str,
        priv: Optional[ec.EllipticCurvePrivateKey],
        bkey_id: Optional[str],
        action: str,
        target_id: str,
        origin: str = "http://127.0.0.1:8787",
    ) -> Dict[str, Any]:
        resp = client.post(
            "/api/orchestrator/auth/step-up/challenge",
            json={"action": action, "target_id": target_id},
            headers=self._same_origin_headers(origin, csrf),
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        ch = resp.json()
        if ch["requires_webcrypto_signature"]:
            assert priv is not None and bkey_id is not None
            tr = build_step_up_transcript(
                ch["challenge_id"], ch["action"], ch["target_id"], origin, ch["nonce_b64"]
            )
            return {
                "challenge_id": ch["challenge_id"],
                "browser_key_id": bkey_id,
                "signature_b64": _sign_p256(priv, tr),
            }
        return {
            "challenge_id": ch["challenge_id"],
            "confirmation_token": ch["confirmation_token"],
        }

    # 1. KDE Wallet provider credential vault + env fallback
    def test_kde_keyring_provider_credential_vault_and_resolution(self) -> None:
        kr = MemoryKeyringBackend()
        old_env = os.environ.pop("FLOODGATE_API_KEY", None)
        try:
            val, src = resolve_floodgate_api_key(state_root=self.state_root, keyring=kr)
            self.assertIsNone(val)
            self.assertEqual(src, "not_configured")

            os.environ["FLOODGATE_API_KEY"] = "fg_env_fallback_test_123456"
            val, src = resolve_floodgate_api_key(state_root=self.state_root, keyring=kr)
            self.assertEqual(val, "fg_env_fallback_test_123456")
            self.assertEqual(src, "environment")

            # KDE Wallet takes precedence over environment variable
            kr.store_provider_credential(
                state_root=self.state_root,
                provider="floodgate",
                secret_value="fg_wallet_primary_secret_987654",
            )
            val, src = resolve_floodgate_api_key(state_root=self.state_root, keyring=kr)
            self.assertEqual(val, "fg_wallet_primary_secret_987654")
            self.assertEqual(src, "kde_wallet")

            # Deleting removes from wallet and falls back cleanly
            self.assertTrue(kr.delete_provider_credential(state_root=self.state_root, provider="floodgate"))
            val, src = resolve_floodgate_api_key(state_root=self.state_root, keyring=kr, allow_env_fallback=False)
            self.assertIsNone(val)
            self.assertEqual(src, "not_configured")

            # Locked/unavailable keyring reports cleanly without plaintext fallback
            val, src = resolve_floodgate_api_key(
                state_root=self.state_root,
                keyring=_FailingKeyring(),
                allow_env_fallback=False,
            )
            self.assertIsNone(val)
            self.assertEqual(src, "keyring_unavailable")
        finally:
            if old_env is not None:
                os.environ["FLOODGATE_API_KEY"] = old_env
            else:
                os.environ.pop("FLOODGATE_API_KEY", None)

    # 2. First-launch one-click auto-enrollment + second-launch handoff + explicit lock + degraded keyring
    def test_first_launch_auto_enroll_and_second_launch_handoff(self) -> None:
        rt, client, _ipc = self._make_runtime_and_client()
        sess, _priv, bkey_id = self._enroll_trusted_session(client)
        csrf = sess["csrf_token"]

        # Public-key-only storage in SQLite
        devices = rt.device_store.list_devices(include_inactive=True)
        self.assertEqual(len(devices), 1)
        self.assertEqual(devices[0].status, "ACTIVE")
        self.assertEqual(devices[0].browser_key_id, bkey_id)

        # Replay of auto-enroll challenge must fail (slot consumed)
        replay = client.post(
            "/api/orchestrator/auth/auto-enroll/challenge",
            headers=self._same_origin_headers(),
        )
        self.assertEqual(replay.status_code, 404)

        # Second launch uses normal dual-bound Ed25519 -> P-256 handoff (no re-enrollment needed!)
        handoff_arm = arm_browser_handoff(
            state_root=self.state_root,
            host="127.0.0.1",
            port=8787,
            keyring=self.keyring,
            clock_fn=self._clock,
        )
        self.assertTrue(handoff_arm["armed"], handoff_arm)
        self.assertFalse(handoff_arm["fallback_manual_unlock"])

        # Explicit Lock blocks auto-enroll and revokes session
        lock_resp = client.post(
            "/api/orchestrator/auth/lock",
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(lock_resp.status_code, 200)
        sess_after = client.get("/api/orchestrator/auth/session").json()
        self.assertFalse(sess_after["authenticated"])
        self.assertTrue(sess_after["explicitly_locked"])

        # Unavailable KDE Wallet degrades cleanly to manual unlock
        fail_res = auto_enroll_first_launch_device(
            state_root=self.state_root,
            host="127.0.0.1",
            port=8787,
            keyring=_FailingKeyring(),
            clock_fn=self._clock,
        )
        self.assertFalse(fail_res["armed"])
        self.assertTrue(fail_res["fallback_manual_unlock"])
        self.assertIn("KEYRING_UNAVAILABLE", fail_res["reason"])

    # 3. Unified ProjectExecutionPolicy lifecycle, auto sub-grant sync, contract drift, non-resetting caps, expiry
    def test_unified_project_execution_policy_lifecycle_and_hard_caps(self) -> None:
        rt, client, _ipc = self._make_runtime_and_client()
        sess, priv, bkey_id = self._enroll_trusted_session(client)
        csrf = sess["csrf_token"]

        # Register a writable isolated project + a read-only workspace
        ws_rw = self.root / "proj_rw_ws"
        ws_rw.mkdir(parents=True)
        (ws_rw / "verification_contract.json").write_text(
            json.dumps({"allowed_write_paths": ["src/"], "verification_commands": ["pytest"]}),
            encoding="utf-8",
        )
        rw_state = self.state_root / "projects" / "proj_rw"
        rw_state.mkdir(parents=True)
        rw_db = rw_state / "orchestrator.db"
        rw_store = ProjectStateStore(rw_db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        rw_store.create_or_load_project(
            project_id="proj_rw",
            objective="Scoped writable project",
            constraints=["offline_test"],
            workspace_path=str(ws_rw),
            active_luna_model=rt.frozen_config.luna.primary.model_id,
            active_sol_model=rt.frozen_config.sol.primary.model_id,
        )
        rt.registry.register_project(
            project_id="proj_rw",
            db_path=rw_db,
            workspace_path=ws_rw,
            state_dir=rw_state,
            label="Writable Scoped Project",
            read_only_workspace=False,
        )

        ws_ro = self.root / "proj_ro_ws"
        ws_ro.mkdir(parents=True)
        ro_state = self.state_root / "projects" / "proj_ro"
        ro_state.mkdir(parents=True)
        ro_db = ro_state / "orchestrator.db"
        ro_store = ProjectStateStore(ro_db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        ro_store.create_or_load_project(
            project_id="proj_ro",
            objective="Read-only project",
            constraints=[],
            workspace_path=str(ws_ro),
            active_luna_model=rt.frozen_config.luna.primary.model_id,
            active_sol_model=rt.frozen_config.sol.primary.model_id,
        )
        rt.registry.register_project(
            project_id="proj_ro",
            db_path=ro_db,
            workspace_path=ws_ro,
            state_dir=ro_state,
            label="Read-Only Project",
            read_only_workspace=True,
        )

        # A. Passive session WITHOUT step-up or operator_proof MUST fail closed (403)
        unauth_pol = client.post(
            "/api/orchestrator/projects/proj_rw/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 44509,
                "max_request_micro_usd": 1820,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(unauth_pol.status_code, 403)
        self.assertIn("OPERATOR_PROOF_REQUIRED", unauth_pol.text)

        # B. Forged P-256 signature & wrong target_id MUST fail closed (403)
        other_priv, _other_spki, _other_bkey = _gen_p256_pair()
        bad_step_up = self._make_step_up(
            client, csrf, other_priv, bkey_id, "create_project_execution_policy", "proj_rw"
        )
        forged_resp = client.post(
            "/api/orchestrator/projects/proj_rw/policy",
            json={
                "approved_actions": ["conversation"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 10000,
                "max_request_micro_usd": 1000,
                "max_total_dispatches": 5,
                "max_external_agent_runs": 0,
                "ttl_seconds": 600,
                "step_up": bad_step_up,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(forged_resp.status_code, 403)
        self.assertIn("STEP_UP_SIGNATURE_INVALID", forged_resp.text)

        # C. Read-only workspace MUST reject write/exec actions & external agents
        ro_step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "proj_ro")
        ro_reject = client.post(
            "/api/orchestrator/projects/proj_ro/policy",
            json={
                "approved_actions": ["conversation", "oneshot"],
                "approved_external_agents": ["codex"],
                "max_total_spend_micro_usd": 20000,
                "max_request_micro_usd": 1820,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 2,
                "ttl_seconds": 1800,
                "step_up": ro_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ro_reject.status_code, 403)
        self.assertIn("READ_ONLY", ro_reject.text)

        # D. Canonical System repository ALWAYS blocks write/exec policies even if read_only_workspace=False
        assert rt.operator_boundary is not None
        sys_proof = rt.operator_boundary.issue_proof(
            actor_id="local_owner", action="create_project_execution_policy", target_id="sys_canon"
        )
        with self.assertRaises(LiveAuthorizationError):
            create_signed_project_execution_policy(
                boundary=rt.operator_boundary,
                frozen_config=rt.frozen_config,
                project_id="sys_canon",
                workspace_dir=CANONICAL_SYSTEM_REPO_DIR,
                approved_actions=["oneshot"],
                approved_external_agents=[],
                max_total_spend_micro_usd=10000,
                max_request_micro_usd=1000,
                max_total_dispatches=5,
                max_external_agent_runs=0,
                ttl_seconds=600,
                owner_proof=sys_proof,
                read_only_workspace=False,
            )

        # E. Valid standing policy creation on writable scoped workspace -> auto-derives sub-grants
        good_step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "proj_rw")
        create_resp = client.post(
            "/api/orchestrator/projects/proj_rw/policy",
            json={
                "approved_actions": ["conversation", "plan", "plan_correction", "oneshot", "correction", "state_update"],
                "approved_external_agents": ["codex"],
                "max_total_spend_micro_usd": 44509,
                "max_request_micro_usd": 1820,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 4,
                "ttl_seconds": 3600,
                "step_up": good_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(create_resp.status_code, 201, create_resp.text)
        pol = create_resp.json()["policy"]
        pol_id = pol["policy_id"]
        self.assertEqual(pol["status"], "ACTIVE")

        # Replaying the exact same step-up challenge MUST fail (single-use anti-replay)
        replay_pol = client.post(
            "/api/orchestrator/projects/proj_rw/policy",
            json={
                "approved_actions": ["conversation"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50000,
                "max_request_micro_usd": 1000,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 0,
                "ttl_seconds": 3600,
                "step_up": good_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(replay_pol.status_code, 403)
        self.assertIn("STEP_UP_CHALLENGE_INVALID", replay_pol.text)

        # Overview reflects active policy and live_conversation_enabled=True
        ov = client.get("/api/orchestrator/projects/proj_rw/overview").json()
        self.assertTrue(ov["live_conversation_enabled"])
        self.assertEqual(ov["active_policy"]["policy_id"], pol_id)

        # Verify derived revision-0 grants exist (conversation + workflow for planning; external agent waits for plan_rev >= 1)
        conv_g0 = rw_store.get_active_live_project_authorization("proj_rw", grant_category="conversation")
        wf_g0 = rw_store.get_active_live_project_authorization("proj_rw", grant_category="workflow")
        self.assertIsNotNone(conv_g0)
        self.assertIsNotNone(wf_g0)
        assert wf_g0 is not None
        self.assertEqual(wf_g0["plan_revision"], 0)
        # No local monetary ceiling on standing grants (owner decision 7 Dec 2026, confirmed by D10 on 18 Dec 2026):
        # the requested spend figure is not turned into a cap; 0 means "no ceiling", accounting stays informational.
        self.assertEqual(wf_g0["max_spend_micro_usd"], 0)
        self.assertAlmostEqual(float(wf_g0["expires_at_epoch"]), float(pol["expires_at_epoch"]), places=3)

        # F. Advance plan_revision 0 -> 1 and verify LocalExecutionService auto-syncs revision-1 grants
        rw_store.save_planned_tasks(
            "proj_rw",
            [
                {
                    "task_id": "T1",
                    "title": "Implement helper",
                    "description": "Add helper function",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["src/helper.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                }
            ],
        )
        proj_after_plan = rw_store.get_project("proj_rw")
        assert proj_after_plan is not None
        self.assertEqual(proj_after_plan["plan_revision"], 1)
        rw_entry, _ = rt.registry.open_project_store("proj_rw")
        svc = LocalExecutionService(
            config=ServiceConfig(
                project_id="proj_rw",
                state_dir=rw_state,
                workspace_dir=ws_rw,
                mode="live",
                external_agent="codex",
                install_signal_handlers=False,
            ),
            store=rw_store,
            engine=rt.build_engine(rw_entry, rw_store),
            contract=ProjectVerificationContract(
                project_name="proj_rw",
                allowed_write_paths=("src/",),
                forbidden_paths=(),
                acceptance_criteria=(),
                test_commands=(),
                scoped_test_commands={},
                human_authorization_triggers=(),
            ),
            boundary=rt.operator_boundary,
            clock_fn=self._clock,
        )
        auth_ok, auth_reason, _auth_det = svc.check_execution_authorization()
        self.assertTrue(auth_ok, auth_reason)
        wf_g1 = rw_store.get_active_live_project_authorization("proj_rw", grant_category="workflow")
        ext_g1 = rw_store.get_active_external_agent_authorization("proj_rw")
        self.assertIsNotNone(wf_g1)
        self.assertIsNotNone(ext_g1)
        assert wf_g1 is not None and ext_g1 is not None
        self.assertEqual(wf_g1["plan_revision"], 1)
        self.assertEqual(wf_g1["plan_hash"], proj_after_plan["plan_hash"])
        self.assertEqual(wf_g1["max_spend_micro_usd"], 0)  # no local monetary ceiling (see revision 0 above)
        self.assertEqual(ext_g1["plan_revision"], 1)
        self.assertEqual(ext_g1["approved_agent_kinds"], ["codex"])
        # Expiry MUST remain pinned to the original policy expiry (never extended)
        self.assertAlmostEqual(float(wf_g1["expires_at_epoch"]), float(pol["expires_at_epoch"]), places=3)

        # G. Contract SHA-256 drift MUST fail closed
        (ws_rw / "verification_contract.json").write_text(
            json.dumps({"allowed_write_paths": ["src/", "evil/"], "verification_commands": ["pytest"]}),
            encoding="utf-8",
        )
        pol_view = client.get("/api/orchestrator/projects/proj_rw/policy").json()
        self.assertTrue(pol_view["contract_drifted"])
        drift_sync = sync_grants_from_active_project_policy(
            store=rw_store,
            boundary=rt.operator_boundary,
            frozen_config=rt.frozen_config,
            project_id="proj_rw",
            workspace_dir=ws_rw,
            now_epoch=self.now,
        )
        self.assertFalse(drift_sync["synced"])
        self.assertIn("POLICY_VERIFICATION_CONTRACT_DRIFT", drift_sync["reason"])

        # Restore original contract for pause/resume/revoke tests
        (ws_rw / "verification_contract.json").write_text(
            json.dumps({"allowed_write_paths": ["src/"], "verification_commands": ["pytest"]}),
            encoding="utf-8",
        )

        # H. One-click Pause immediately revokes derived sub-grants; Resume restores while unexpired
        pause_step = self._make_step_up(client, csrf, priv, bkey_id, "project_policy_pause", pol_id)
        p_resp = client.post(
            f"/api/orchestrator/projects/proj_rw/policy/{pol_id}/pause",
            json={"step_up": pause_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(p_resp.status_code, 200, p_resp.text)
        self.assertEqual(p_resp.json()["policy"]["status"], "PAUSED")
        self.assertIsNone(rw_store.get_active_live_project_authorization("proj_rw", grant_category="workflow"))
        self.assertIsNone(rw_store.get_active_live_project_authorization("proj_rw", grant_category="conversation"))

        resume_step = self._make_step_up(client, csrf, priv, bkey_id, "project_policy_resume", pol_id)
        r_resp = client.post(
            f"/api/orchestrator/projects/proj_rw/policy/{pol_id}/resume",
            json={"step_up": resume_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(r_resp.status_code, 200, r_resp.text)
        self.assertEqual(r_resp.json()["policy"]["status"], "ACTIVE")
        self.assertIsNotNone(rw_store.get_active_live_project_authorization("proj_rw", grant_category="workflow"))

        # I. Revoke is terminal — cannot be reactivated
        revoke_step = self._make_step_up(client, csrf, priv, bkey_id, "project_policy_revoke", pol_id)
        rev_resp = client.post(
            f"/api/orchestrator/projects/proj_rw/policy/{pol_id}/revoke",
            json={"step_up": revoke_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(rev_resp.status_code, 200, rev_resp.text)
        self.assertEqual(rev_resp.json()["policy"]["status"], "REVOKED")
        self.assertIsNone(rw_store.get_active_live_project_authorization("proj_rw", grant_category="workflow"))

        bad_resume = self._make_step_up(client, csrf, priv, bkey_id, "project_policy_resume", pol_id)
        react_resp = client.post(
            f"/api/orchestrator/projects/proj_rw/policy/{pol_id}/resume",
            json={"step_up": bad_resume},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(react_resp.status_code, 403)

        # J. Standing policy: no budget expiry and no ceilings (owner decision 7 Dec 2026: cumulative budget, per-request
        #    caps, dispatch ceilings and budget expiry removed; D10, 18 Dec 2026). Revocation (section I) still stops it.
        exp_step = self._make_step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "proj_rw")
        c2 = client.post(
            "/api/orchestrator/projects/proj_rw/policy",
            json={
                "approved_actions": ["conversation"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 10000,
                "max_request_micro_usd": 1000,
                "max_total_dispatches": 5,
                "max_external_agent_runs": 0,
                "ttl_seconds": 120,
                "step_up": exp_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(c2.status_code, 201)
        self.now += 300.0
        pol_after_exp = client.get("/api/orchestrator/projects/proj_rw/policy").json()
        active = pol_after_exp["active_policy"]
        self.assertIsNotNone(active)
        self.assertEqual(active["status"], "ACTIVE")
        self.assertEqual(active["expires_at_epoch"], 0.0)
        self.assertEqual(
            (active["max_total_spend_micro_usd"], active["max_request_micro_usd"], active["max_total_dispatches"]), (0, 0, 0)
        )
        # its scope is still exactly what was approved: nothing beyond conversation, no external agent
        self.assertEqual(active["approved_actions"], ["conversation"])
        self.assertEqual(active["approved_external_agents"], [])

    # 4. Step-up for privileged decision, Global Hold trigger/release, and KDE Wallet credentials API
    def test_step_up_privileged_decision_global_hold_and_credentials_api(self) -> None:
        rt, client, _ipc = self._make_runtime_and_client()
        sess, priv, bkey_id = self._enroll_trusted_session(client)
        csrf = sess["csrf_token"]

        # Create isolated sandbox project via API
        c_proj = client.post(
            "/api/orchestrator/projects/isolated",
            json={"label": "StepUp Demo", "objective": "Verify in-app confirmation"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(c_proj.status_code, 201, c_proj.text)
        pid = c_proj.json()["project"]["project_id"]

        entry, store = rt.registry.open_project_store(pid)
        store.save_planned_tasks(
            pid,
            [
                {
                    "task_id": "T4",
                    "title": "Sensitive schema update",
                    "description": "Requires owner approval",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["schema.sql"],
                    "prerequisites": [],
                    "requires_human_approval": True,
                    "approval_gate_type": "SECURITY_SENSITIVE_CHANGE",
                }
            ],
        )
        task = store.get_task(pid, "T4")
        assert task is not None
        dec = store.ensure_human_decision(
            project_id=pid,
            task_id="T4",
            gate_type="SECURITY_SENSITIVE_CHANGE",
            prompt_summary="Approve sensitive schema migration?",
            now_epoch=self.now,
            bound_task_revision=task["task_revision"],
            bound_scope_hash=task["scope_hash"],
            bound_artifact_sha256="",
        )

        # Without step-up or operator_proof -> 403
        no_auth = client.post(
            f"/api/orchestrator/projects/{pid}/decisions/{dec['decision_id']}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "decision_note": "should fail",
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(no_auth.status_code, 403)

        # With in-app ECDSA P-256 step-up -> 200 APPROVED (ZERO CLI JSON!)
        dec_step = self._make_step_up(
            client, csrf, priv, bkey_id, "resolve_human_decision", dec["decision_id"]
        )
        ok_dec = client.post(
            f"/api/orchestrator/projects/{pid}/decisions/{dec['decision_id']}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "decision_note": "Approved in desktop UI",
                "step_up": dec_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ok_dec.status_code, 200, ok_dec.text)
        self.assertEqual(ok_dec.json()["decision"]["status"], "APPROVED")

        # Trigger Global Hold with step-up -> 201
        hold_step = self._make_step_up(
            client, csrf, priv, bkey_id, "trigger_global_human_rejection", pid
        )
        trig = client.post(
            f"/api/orchestrator/projects/{pid}/holds/trigger",
            json={"owner_statement": "Stop and change direction", "step_up": hold_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(trig.status_code, 201, trig.text)
        hold_id = trig.json()["hold"]["hold_id"]

        # Record revised plan on hold, inspect enriched hold via API, then release with step-up
        store.record_global_rejection_clarification_and_plan(
            hold_id=hold_id,
            owner_clarification="Use new direction",
            changed_requirements=["revised_goal"],
            affected_tasks=["T4"],
            affected_artifacts=[],
            affected_approvals=[],
            affected_dependencies=[],
            updated_understanding={"summary": "Revised direction"},
            updated_plan=[{
                "task_id": "T5",
                "title": "Revised task",
                "description": "Updated task after owner hold clarification",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["src/new.py"],
                "prerequisites": [],
                "requires_human_approval": False,
            }],
        )
        holds_api = client.get(f"/api/orchestrator/projects/{pid}/holds").json()["holds"]
        enriched_hold = next(h for h in holds_api if h["hold_id"] == hold_id)
        rel_step = self._make_step_up(
            client, csrf, priv, bkey_id, "authorize_global_rejection_resume", hold_id
        )
        rel = client.post(
            f"/api/orchestrator/projects/{pid}/holds/{hold_id}/release",
            json={
                "expected_plan_revision": enriched_hold["base_plan_revision"],
                "expected_proposed_plan_hash": enriched_hold["proposed_plan_hash"],
                "resume_note": "Looks great",
                "step_up": rel_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(rel.status_code, 200, rel.text)

        # Credentials vault API: save -> status (zero secret leakage!) -> delete
        secret_sample = "fg_secret_must_never_leak_99887766"
        cred_step = self._make_step_up(
            client, csrf, priv, bkey_id, "configure_provider_credential", "floodgate"
        )
        save_c = client.post(
            "/api/orchestrator/credentials/floodgate",
            json={"api_key": secret_sample, "step_up": cred_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(save_c.status_code, 200, save_c.text)
        self.assertNotIn(secret_sample, save_c.text)

        stat_c = client.get("/api/orchestrator/credentials/status")
        self.assertEqual(stat_c.status_code, 200)
        self.assertTrue(stat_c.json()["floodgate_configured"])
        self.assertEqual(stat_c.json()["source"], "kde_wallet")
        self.assertNotIn(secret_sample, stat_c.text)

        del_c = client.delete(
            "/api/orchestrator/credentials/floodgate",
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(del_c.status_code, 200)
        self.assertTrue(del_c.json()["deleted"])

    # 5. Detached background worker supervisor + KDE .desktop entry (zero secrets)
    def test_detached_background_worker_supervisor_and_desktop_entry(self) -> None:
        rt, client, _ipc = self._make_runtime_and_client()
        # Test manual-unlock confirmation-token step-up path too!
        raw_tok, _exp = rt.session_manager.issue_unlock_token()
        u_resp = client.post(
            "/api/orchestrator/auth/unlock",
            json={"unlock_token": raw_tok},
            headers=self._same_origin_headers(),
        )
        self.assertEqual(u_resp.status_code, 200)
        csrf = u_resp.json()["csrf_token"]

        c_proj = client.post(
            "/api/orchestrator/projects/isolated",
            json={"label": "Worker Demo"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        pid = c_proj.json()["project"]["project_id"]

        _entry, w_store = rt.registry.open_project_store(pid)
        read_only_actions = sorted([
            "conversation", "plan", "plan_correction", "replan_after_global_rejection", "sol_review", "post_execution_eval",
        ])
        write_actions = {"oneshot", "correction"}

        # Without the owner's confirmation (step-up) a start fails closed and authorizes nothing.
        unconfirmed = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live"},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(unconfirmed.status_code, 403)
        self.assertIsNone(w_store.get_latest_project_execution_policy(pid))
        self.assertEqual(self.spawned_workers, [])

        # Asking for an external coding agent at start cannot authorize one: refused, nothing created.
        ext_step = self._make_step_up(client, csrf, None, None, "worker_start", pid)
        ext_start = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "external_agent": "codex", "step_up": ext_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ext_start.status_code, 403)
        self.assertIn("VERIFICATION_CONTRACT_REQUIRED_FOR_EXTERNAL_AGENTS", ext_start.text)
        self.assertIsNone(w_store.get_active_external_agent_authorization(pid))
        self.assertEqual(self.spawned_workers, [])

        # A confirmed start with no policy yet creates the standing owner policy (owner decision 7 Dec 2026: no budget
        # ceremony). It is NARROW: read-only conversation, planning and review only. It never grants file writes
        # (oneshot / correction) or an external coding agent; those need the owner's explicit policy approval.
        w_step1 = self._make_step_up(client, csrf, None, None, "worker_start", pid)
        first_start = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "step_up": w_step1},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(first_start.status_code, 200, first_start.text)
        self.assertEqual(first_start.json()["effective_external_agent"], "none")
        self.assertEqual(first_start.json()["effective_external_agent_fallback"], [])
        standing = w_store.get_active_project_execution_policy(pid)
        self.assertIsNotNone(standing)
        assert standing is not None
        self.assertEqual(sorted(standing["approved_actions"]), read_only_actions)
        self.assertEqual(standing["approved_external_agents"], [])
        self.assertIsNone(w_store.get_active_external_agent_authorization(pid))
        derived = w_store.list_live_project_authorizations(pid)
        self.assertTrue(derived)
        for grant in derived:
            self.assertFalse(set(grant["approved_actions"]) & write_actions, grant["approved_actions"])
            self.assertTrue(set(grant["approved_actions"]) <= set(read_only_actions), grant["approved_actions"])
        self.assertEqual(len(self.spawned_workers), 1)

        # Activate a standing project policy, then start detached background worker
        p_step = self._make_step_up(client, csrf, None, None, "create_project_execution_policy", pid)
        p_resp = client.post(
            f"/api/orchestrator/projects/{pid}/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 20000,
                "max_request_micro_usd": 1820,
                "max_total_dispatches": 10,
                "max_external_agent_runs": 0,
                "ttl_seconds": 1800,
                "step_up": p_step,
            },
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(p_resp.status_code, 201, p_resp.text)

        w_step2 = self._make_step_up(client, csrf, None, None, "worker_start", pid)
        ok_start = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "step_up": w_step2},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ok_start.status_code, 200, ok_start.text)
        self.assertTrue(ok_start.json()["started"])
        self.assertEqual(ok_start.json()["pid"], 424242)
        self.assertEqual(len(self.spawned_workers), 2)
        spawned_argv = self.spawned_workers[-1][0]
        self.assertIn("--credential-state-root", spawned_argv)
        joined = " ".join(spawned_argv)
        self.assertNotIn("FLOODGATE_API_KEY", joined)
        self.assertNotIn("fg_", joined)

        # Pause, resume, and step-up stop
        p_w = client.post(
            f"/api/orchestrator/projects/{pid}/worker/pause",
            json={},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(p_w.status_code, 200)
        self.assertEqual(p_w.json()["operator_run_state"], "PAUSED")

        r_w = client.post(
            f"/api/orchestrator/projects/{pid}/worker/resume",
            json={},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(r_w.status_code, 200)
        self.assertEqual(r_w.json()["operator_run_state"], "RUNNING")

        # Stop is protective, not privileged: one click with the local session (owner decision 4 Dec 2026, section 3:
        # confirmation only for privileged, irreversible, destructive or owner-reserved actions). The session and CSRF
        # checks still apply: without the CSRF token the request is refused and the worker keeps its state.
        no_csrf_stop = client.post(
            f"/api/orchestrator/projects/{pid}/worker/stop",
            json={},
            headers=self._same_origin_headers(),
        )
        self.assertEqual(no_csrf_stop.status_code, 403)
        ok_stop = client.post(
            f"/api/orchestrator/projects/{pid}/worker/stop",
            json={},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(ok_stop.status_code, 200)
        self.assertEqual(ok_stop.json()["operator_run_state"], "STOPPED")

        # After the owner revokes the policy, a confirmed start never recreates one silently.
        active_now = w_store.get_active_project_execution_policy(pid)
        assert active_now is not None
        rev_step = self._make_step_up(client, csrf, None, None, "project_policy_revoke", active_now["policy_id"])
        rev = client.post(
            f"/api/orchestrator/projects/{pid}/policy/{active_now['policy_id']}/revoke",
            json={"step_up": rev_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertEqual(rev.status_code, 200, rev.text)
        spawned_before = len(self.spawned_workers)
        after_rev_step = self._make_step_up(client, csrf, None, None, "worker_start", pid)
        after_rev = client.post(
            f"/api/orchestrator/projects/{pid}/worker/start",
            json={"mode": "live", "step_up": after_rev_step},
            headers=self._same_origin_headers(csrf=csrf),
        )
        self.assertIsNone(w_store.get_active_project_execution_policy(pid))
        self.assertEqual(w_store.get_latest_project_execution_policy(pid)["status"], "REVOKED")
        self.assertEqual(after_rev.status_code, 403, after_rev.text)
        self.assertEqual(len(self.spawned_workers), spawned_before)

        # KDE desktop entry installer (into isolated temp dir, zero secrets)
        desk_dir = self.root / "applications"
        desk_res = install_kde_desktop_entry(
            state_root=self.state_root,
            applications_dir=desk_dir,
        )
        self.assertTrue(desk_res["installed"])
        desk_path = Path(desk_res["desktop_entry_path"])
        self.assertTrue(desk_path.is_file())
        content = desk_path.read_text(encoding="utf-8")
        self.assertIn("backend.orchestrator_launcher", content)
        self.assertNotIn("FLOODGATE", content)
        self.assertNotIn("unlock_token", content)
        rem_res = remove_kde_desktop_entry(applications_dir=desk_dir)
        self.assertTrue(rem_res["removed"])
        self.assertFalse(desk_path.exists())

    # 6. Auto-preflight fails closed when disabled or within 60s cooldown (zero network!)
    def test_auto_preflight_fails_closed_without_network(self) -> None:
        rt, _client, _ipc = self._make_runtime_and_client()
        target = self.state_root / "preflight_evidence.json"
        with self.assertRaises(PaidDispatchBlockedError) as ctx:
            rt._ensure_fresh_preflight_once(api_key="fg_dummy_offline_test", target_path=target)
        self.assertIn("PREFLIGHT_STALE_OR_MISSING", str(ctx.exception))

        rt.auto_preflight_enabled = True
        rt._last_auto_preflight_attempt_epoch = self.now - 10.0
        with self.assertRaises(PaidDispatchBlockedError) as ctx2:
            rt._ensure_fresh_preflight_once(api_key="fg_dummy_offline_test", target_path=target)
        self.assertIn("PREFLIGHT_COOLDOWN_ACTIVE", str(ctx2.exception))


if __name__ == "__main__":
    unittest.main()
