"""Focused offline tests for Targeted Product Correction:
First-Use Experience, Conversation/Worker Separation & Autonomous Execution Wake-Up.

Zero live FloodGate calls, zero paid inference, zero mutations to live owner state.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from typing import Any, Dict, List, Optional, Tuple

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.kde_keyring import KeyringUnavailableError, MemoryKeyringBackend
from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from backend.orchestrator_launcher import auto_enroll_first_launch_device
from backend.orchestrator_server import LauncherIpcServer
from backend.orchestrator_security import (
    b64url_encode,
    build_browser_enroll_transcript,
    build_step_up_transcript,
)
from integration.conversation_context import (
    classify_conversation_intent,
    is_ordinary_greeting_or_smalltalk,
    is_project_objective_message,
)
from integration.freeze_selection import verify_freeze_manifest
from tests.synthetic_fixtures import benchmark_archive_integrity, install_synthetic_configuration, synthetic_system_config
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    create_signed_project_execution_policy,
    sync_grants_from_active_project_policy,
)
from integration.local_execution_service import LocalExecutionService, ServiceConfig
from integration.project_store import ProjectStateStore
from integration.project_verifier import (
    IsolatedProjectVerifier,
    ProjectVerificationContract,
    ProjectVerificationResult,
)
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse


class _OfflineScriptedSolTransport:
    """Offline Sol transport supporting conversation, planning, clarification, correction, and error simulation."""

    def __init__(self, *, fail_unavailable: bool = False) -> None:
        self.fail_unavailable = fail_unavailable
        self.calls: List[Dict[str, Any]] = []
        self._exec_attempts: Dict[str, int] = {}

    def invoke(
        self,
        *,
        role: str,
        model: Any,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Any = None,
    ) -> WorkflowTransportResponse:
        self.calls.append({"role": role, "model_id": model.model_id, "turn_type": turn_type, "task_id": task_id})
        if self.fail_unavailable:
            raise RuntimeError(
                "PREFLIGHT_MODEL_UNAVAILABLE: 'glm-5.4' is not natively available on '/v1/chat/completions' "
                "in fresh preflight evidence ({'endpoint': '/v1/chat/completions', 'native_available': False, "
                "'unavailable_reason': 'This offering is currently unavailable.'})."
            )
        if turn_type == "conversation":
            msg = str(prompt_payload.get("owner_message") or "").strip()
            text = f"Sol (via Luna) received: {msg}"
            if on_text_delta:
                on_text_delta(text)
            return WorkflowTransportResponse(
                model_id=model.model_id,
                http_status=200,
                attempt_id=f"conv_{len(self.calls)}",
                response_text=text,
                completed=True,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="offline_test_transport",
                is_live_paid_call=False,
            )
        if turn_type == "plan":
            plan_json = json.dumps(
                {
                    "tasks": [
                        {
                            "task_id": "T1",
                            "title": "Configure export format option",
                            "description": "Ask the owner which export format should be default before writing formatter.",
                            "assigned_role": "sol",
                            "dependencies": [],
                            "scope_paths": ["src/exporter.py"],
                            "prerequisites": [],
                            "requires_human_approval": False,
                            "acceptance_criteria": ["Export format configured per owner preference"],
                        },
                        {
                            "task_id": "T2",
                            "title": "Implement core ledger validator",
                            "description": "Implement independent double-entry validator and pass unit tests.",
                            "assigned_role": "sol",
                            "dependencies": [],
                            "scope_paths": ["src/validator.py"],
                            "prerequisites": [],
                            "requires_human_approval": False,
                            "acceptance_criteria": ["Validator passes unit checks"],
                        },
                    ]
                }
            )
            return WorkflowTransportResponse(
                model_id=model.model_id,
                http_status=200,
                attempt_id=f"plan_{len(self.calls)}",
                response_text=plan_json,
                completed=True,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="offline_test_transport",
                is_live_paid_call=False,
            )
        if task_id == "T1":
            text = json.dumps(
                {
                    "summary": "Implemented CSV exporter per owner answer.",
                    "file_updates": {
                        "src/exporter.py": "DEFAULT_FORMAT = 'csv'\n"
                    },
                }
            )
            return WorkflowTransportResponse(
                model_id=model.model_id,
                http_status=200,
                attempt_id=f"t1_{len(self.calls)}",
                response_text=text,
                completed=True,
                response_origin="SIMULATED_OFFLINE_FIXTURE",
                source_reference="offline_test_transport",
                is_live_paid_call=False,
            )
        # Task T2: fail verification once, then succeed on correction turn!
        cnt = self._exec_attempts.get("T2", 0) + 1
        self._exec_attempts["T2"] = cnt
        code = "def valid_balance(v):\n    return v == 0\n" if cnt >= 2 else "def valid_balance(v):\n    return False\n"
        text = json.dumps({"summary": f"Validator attempt {cnt}", "file_updates": {"src/validator.py": code}})
        return WorkflowTransportResponse(
            model_id=model.model_id,
            http_status=200,
            attempt_id=f"t2_{len(self.calls)}",
            response_text=text,
            completed=True,
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            source_reference="offline_test_transport",
            is_live_paid_call=False,
        )


class _LockedKeyringBackend(MemoryKeyringBackend):
    def load_provider_credential(self, *, state_root: Path, provider: str) -> Optional[str]:
        raise KeyringUnavailableError("KDE Wallet collection is locked.")


class _TwoStepVerifier(IsolatedProjectVerifier):
    """Fails T2 on first attempt (`return False`), passes once corrected (`return v == 0`)."""

    def verify_proposal(
        self,
        *,
        workspace_dir: Path,
        contract: ProjectVerificationContract,
        task_scope_paths: Any,
        model_output: str,
        allowed_extra_paths: Any = (),
        **kwargs: Any,
    ) -> ProjectVerificationResult:
        try:
            parsed = json.loads(model_output)
        except Exception:
            parsed = {}
        updates = parsed.get("file_updates") if isinstance(parsed, dict) else {}
        extracted: Dict[str, str] = {}
        if isinstance(updates, dict):
            for k, v in updates.items():
                extracted[str(k)] = str(v)
        if "src/validator.py" in (task_scope_paths or ()) and "return v == 0" not in extracted.get("src/validator.py", ""):
            return ProjectVerificationResult(
                passed=False,
                apply_status="APPLIED",
                extracted_files=extracted,
                test_passed_count=0,
                test_total_count=1,
                regression_count=1,
                security_checks_passed=True,
                blockers=("Unit test failed: valid_balance(0) must return True",),
                sanitized_feedback="Unit test failed: valid_balance(0) must return True",
                details={},
            )
        return ProjectVerificationResult(
            passed=True,
            apply_status="APPLIED",
            extracted_files=extracted,
            test_passed_count=1,
            test_total_count=1,
            regression_count=0,
            security_checks_passed=True,
            blockers=(),
            sanitized_feedback="All checks passed.",
            details={},
        )


class TargetedFirstUseAndAutonomyTests(unittest.TestCase):
    def setUp(self) -> None:
        os.environ["LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS"] = "1"
        self._old_fg = os.environ.pop("FLOODGATE_API_KEY", None)
        self._td = tempfile.TemporaryDirectory(prefix="targeted_first_use_")
        self.root = Path(self._td.name)
        self.state_root = self.root / "state_root"
        self.state_root.mkdir(parents=True, exist_ok=True)
        self.now = 1_796_600_000.0
        self.keyring = MemoryKeyringBackend()
        self.spawned_workers: List[Tuple[List[str], Path]] = []
        self.frozen = synthetic_system_config()

    def tearDown(self) -> None:
        if self._old_fg is not None:
            os.environ["FLOODGATE_API_KEY"] = self._old_fg
        self._td.cleanup()

    def _clock(self) -> float:
        return self.now

    def _make_runtime(
        self,
        *,
        keyring: Any = None,
        transport: Optional[_OfflineScriptedSolTransport] = None,
        use_mock_spawner: bool = True,
    ) -> Tuple[OrchestratorRuntime, TestClient, LauncherIpcServer]:
        kr = keyring if keyring is not None else self.keyring

        def _spawner(cmd: Any, cwd: Path) -> int:
            self.spawned_workers.append((list(cmd), cwd))
            return 810000 + len(self.spawned_workers)

        install_synthetic_configuration(self.state_root, boundary=None)
        rt = OrchestratorRuntime(
            state_root=self.state_root,
            clock_fn=self._clock,
            allow_testclient=True,
            keyring=kr,
            worker_spawner=_spawner if use_mock_spawner else None,
            transport_factory=(lambda _e, _s: transport) if transport is not None else None,
            auto_preflight_enabled=False,
        )
        assert rt.operator_boundary is not None
        rt.operator_boundary.ensure_key_initialized()
        app = FastAPI()
        app.include_router(create_orchestrator_router(lambda: rt))
        client = TestClient(app, base_url="http://127.0.0.1:8788")
        earlier = getattr(self, "_ipc", None)
        if earlier is not None:  # one launcher channel per state folder: Windows refuses a second pipe server
            earlier.stop()
        ipc = self._ipc = LauncherIpcServer(runtime=rt, bind_host="127.0.0.1", bind_port=8788)
        ipc.start()
        self.addCleanup(ipc.stop)
        return rt, client, ipc

    def _headers(self, csrf: Optional[str] = None) -> Dict[str, str]:
        h = {"Origin": "http://127.0.0.1:8788", "Sec-Fetch-Site": "same-origin"}
        if csrf:
            h["X-Orchestrator-CSRF"] = csrf
        return h

    def _enroll_session(self, client: TestClient, *, keyring: Any = None, state_root: Optional[Path] = None) -> Tuple[str, ec.EllipticCurvePrivateKey, str]:
        kr = keyring if keyring is not None else self.keyring
        sr = state_root if state_root is not None else self.state_root
        res = auto_enroll_first_launch_device(
            state_root=sr,
            host="127.0.0.1",
            port=8788,
            keyring=kr,
            clock_fn=self._clock,
        )
        self.assertTrue(res["armed"], res)
        ch_resp = client.post("/api/orchestrator/auth/auto-enroll/challenge", headers=self._headers())
        self.assertEqual(ch_resp.status_code, 200, ch_resp.text)
        ch = ch_resp.json()
        priv = ec.generate_private_key(ec.SECP256R1())
        spki_der = priv.public_key().public_bytes(
            encoding=serialization.Encoding.DER,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        pub_spki_b64 = b64url_encode(spki_der)
        bkey_id = f"bkey_{os.urandom(16).hex()}"
        transcript = build_browser_enroll_transcript(
            ch["device_id"], bkey_id, "http://127.0.0.1:8788", ch["enroll_nonce_b64"]
        )
        sig_b64 = b64url_encode(priv.sign(transcript, ec.ECDSA(hashes.SHA256())))
        done = client.post(
            "/api/orchestrator/auth/auto-enroll/complete",
            json={
                "challenge_id": ch["challenge_id"],
                "device_id": ch["device_id"],
                "browser_key_id": bkey_id,
                "browser_public_key_spki_b64": pub_spki_b64,
                "pop_signature_b64": sig_b64,
            },
            headers=self._headers(),
        )
        self.assertEqual(done.status_code, 200, done.text)
        body = done.json()
        return body["csrf_token"], priv, bkey_id

    def _step_up(self, client: TestClient, csrf: str, priv: ec.EllipticCurvePrivateKey, bkey_id: str, action: str, target_id: str) -> Dict[str, str]:
        ch_resp = client.post(
            "/api/orchestrator/auth/step-up/challenge",
            json={"action": action, "target_id": target_id},
            headers=self._headers(csrf),
        )
        self.assertEqual(ch_resp.status_code, 200, ch_resp.text)
        ch = ch_resp.json()
        transcript = build_step_up_transcript(
            ch["challenge_id"], ch["action"], ch["target_id"], ch["origin"], ch["nonce_b64"]
        )
        sig_b64 = b64url_encode(priv.sign(transcript, ec.ECDSA(hashes.SHA256())))
        return {
            "challenge_id": ch["challenge_id"],
            "browser_key_id": bkey_id,
            "signature_b64": sig_b64,
        }

    def _register_project(self, rt: OrchestratorRuntime, pid: str = "demo_proj", *, read_only: bool = True) -> Tuple[Path, ProjectStateStore]:
        ws = self.root / f"ws_{pid}"
        ws.mkdir(parents=True, exist_ok=True)
        (ws / "README.md").write_text("# Demo\n", encoding="utf-8")
        p_dir = self.state_root / "projects" / pid
        p_dir.mkdir(parents=True, exist_ok=True)
        p_db = p_dir / "orchestrator.db"
        store = ProjectStateStore(p_db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(
            project_id=pid,
            objective="",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=self.frozen.luna.primary.model_id,
            active_sol_model=self.frozen.sol.primary.model_id,
        )
        rt.registry.register_project(
            project_id=pid,
            label="Demo Project",
            workspace_path=ws,
            db_path=p_db,
            state_dir=p_dir,
            read_only_workspace=read_only,
        )
        return ws, store

    # 1. Intent classifier separates greetings from genuine objectives cleanly
    def test_01_greeting_vs_project_objective_classification(self) -> None:
        for greet in ("hi", "Hi!", "Hello", "hey", "thanks", "ok"):
            self.assertTrue(is_ordinary_greeting_or_smalltalk(greet), greet)
            self.assertFalse(is_project_objective_message(greet), greet)
            ci = classify_conversation_intent(greet)
            self.assertTrue(ci["is_greeting"])
            self.assertFalse(ci["is_project_objective"])

        for obj in (
            "Build a local CSV balance exporter module with unit tests",
            "Plan a migration from SQLite to structured WAL checkpoints",
            "Fix the bug in src/exporter.py and add regression tests",
        ):
            self.assertFalse(is_ordinary_greeting_or_smalltalk(obj), obj)
            self.assertTrue(is_project_objective_message(obj), obj)
            ci = classify_conversation_intent(obj)
            self.assertFalse(ci["is_greeting"])
            self.assertTrue(ci["is_project_objective"])

    # 2. Missing key vs locked KDE Wallet vs saved key reused + missing policy cleanly separated
    def test_02_missing_key_locked_wallet_saved_key_and_missing_policy(self) -> None:
        # Case A: Missing key (not_configured)
        rt, client, _ = self._make_runtime(use_mock_spawner=False)
        csrf, priv, bkey_id = self._enroll_session(client)
        self._register_project(rt, "p_cred")

        st0 = client.get("/api/orchestrator/credentials/status", headers=self._headers()).json()
        self.assertFalse(st0["floodgate_configured"])
        self.assertEqual(st0["source"], "not_configured")
        self.assertTrue(st0["keyring_available"])
        self.assertIsInstance(st0.get("keyring_name"), str)  # names the store in use; never a secret
        self.assertTrue(st0["keyring_name"])

        # Saving key once into KDE Wallet persists across requests without re-prompting
        su = self._step_up(client, csrf, priv, bkey_id, "configure_provider_credential", "floodgate")
        r_save = client.post(
            "/api/orchestrator/credentials/floodgate",
            json={"api_key": "fgk_test_dummy_key_00001", "step_up": su},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_save.status_code, 200, r_save.text)
        st1 = client.get("/api/orchestrator/credentials/status", headers=self._headers()).json()
        self.assertTrue(st1["floodgate_configured"])
        self.assertEqual(st1["source"], "kde_wallet")

        # Key is configured, policy is STILL missing -> overview clearly reports no active policy
        ov = client.get("/api/orchestrator/projects/p_cred/overview", headers=self._headers()).json()
        self.assertFalse(ov["live_conversation_enabled"])
        self.assertIsNone(ov["active_policy"])
        self.assertIsNone(ov["latest_policy_status"])
        self.assertFalse(ov["policy_allows_background_execution"])

        # Case B: Locked KDE Wallet reports keyring_unavailable (distinct from missing key!)
        locked_kr = _LockedKeyringBackend()
        rt_locked, client_locked, _ = self._make_runtime(keyring=locked_kr, use_mock_spawner=False)
        # Enroll using normal keyring's device via unlock token to inspect locked wallet cleanly
        tok, _ = rt_locked.session_manager.issue_unlock_token(ttl_seconds=120.0)
        un = client_locked.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok}, headers=self._headers())
        self.assertEqual(un.status_code, 200)
        st_locked = client_locked.get("/api/orchestrator/credentials/status", headers=self._headers()).json()
        self.assertFalse(st_locked["floodgate_configured"])
        self.assertEqual(st_locked["source"], "keyring_unavailable")
        self.assertFalse(st_locked["keyring_available"])

    # 3. Ordinary conversation ("Hi") works independently of worker startup; conversation-only policy rejects doomed worker start
    def test_03_conversation_independent_of_worker_and_conversation_only_rejects_worker_start(self) -> None:
        transport = _OfflineScriptedSolTransport()
        self.keyring.store_provider_credential(state_root=self.state_root, provider="floodgate", secret_value="fgk_dummy_0002")
        rt, client, _ = self._make_runtime(transport=transport, use_mock_spawner=True)
        csrf, priv, bkey_id = self._enroll_session(client)
        self._register_project(rt, "p_chat")

        # Activate a read-only conversation-only policy ($0.05)
        su_pol = self._step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "p_chat")
        r_pol = client.post(
            "/api/orchestrator/projects/p_chat/policy",
            json={
                "approved_actions": ["conversation"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 15_000,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 0,
                "ttl_seconds": 7200,
                "step_up": su_pol,
            },
            headers=self._headers(csrf),
        )
        self.assertEqual(r_pol.status_code, 201, r_pol.text)

        ov = client.get("/api/orchestrator/projects/p_chat/overview", headers=self._headers()).json()
        self.assertTrue(ov["live_conversation_enabled"])
        self.assertFalse(ov["policy_allows_background_execution"])

        # Send "Hi" -> answered in conversation with ZERO worker spawned (role routing: a greeting goes to Luna directly)
        cid = client.post(
            "/api/orchestrator/projects/p_chat/conversations",
            json={"title": "hi"},
            headers=self._headers(csrf),
        ).json()["conversation"]["conversation_id"]
        r_hi = client.post(
            f"/api/orchestrator/projects/p_chat/conversations/{cid}/messages",
            json={"content": "Hi"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_hi.status_code, 200, r_hi.text)
        body = r_hi.json()
        self.assertTrue(body["dispatched_to_model"])
        self.assertEqual(body["reasoning_role"], "luna")
        self.assertEqual(body["routing_path"], "direct_luna")
        self.assertEqual(body["luna_bridge_paid_calls"], 0)
        self.assertFalse(body["objective_recorded"])
        self.assertIsNone(body["worker_wakeup"])
        self.assertEqual(len(self.spawned_workers), 0)

        # Explicitly calling /worker/start under conversation-only policy -> clean 403 CONVERSATION_ONLY_POLICY!
        su_w = self._step_up(client, csrf, priv, bkey_id, "worker_start", "p_chat")
        r_ws = client.post(
            "/api/orchestrator/projects/p_chat/worker/start",
            json={"mode": "live", "step_up": su_w},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_ws.status_code, 403, r_ws.text)
        self.assertIn("CONVERSATION_ONLY_POLICY", r_ws.text)
        self.assertEqual(len(self.spawned_workers), 0)

    # 4. Objective submission auto-captures objective & wakes worker; PAUSE / STOP / REVOKE boundaries enforced
    def test_04_objective_auto_wakes_worker_and_preserves_pause_stop_revoke(self) -> None:
        transport = _OfflineScriptedSolTransport()
        self.keyring.store_provider_credential(state_root=self.state_root, provider="floodgate", secret_value="fgk_dummy_0003")
        rt, client, _ = self._make_runtime(transport=transport, use_mock_spawner=True)
        csrf, priv, bkey_id = self._enroll_session(client)
        _ws, store = self._register_project(rt, "p_auto")

        # One-time policy covering conversation + plan + review
        su_pol = self._step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "p_auto")
        r_pol = client.post(
            "/api/orchestrator/projects/p_auto/policy",
            json={
                "approved_actions": ["conversation", "plan", "plan_correction", "sol_review", "post_execution_eval"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 200_000,
                "max_request_micro_usd": 15_000,
                "max_total_dispatches": 25,
                "max_external_agent_runs": 0,
                "ttl_seconds": 7200,
                "step_up": su_pol,
            },
            headers=self._headers(csrf),
        )
        self.assertEqual(r_pol.status_code, 201, r_pol.text)
        policy_id = r_pol.json()["policy"]["policy_id"]

        cid = client.post(
            "/api/orchestrator/projects/p_auto/conversations",
            json={"title": "Start"},
            headers=self._headers(csrf),
        ).json()["conversation"]["conversation_id"]

        # Greeting "Hi" MUST NOT capture objective or wake worker even under execution policy
        r_hi = client.post(
            f"/api/orchestrator/projects/p_auto/conversations/{cid}/messages",
            json={"content": "Hi"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_hi.status_code, 200)
        self.assertFalse(r_hi.json()["objective_recorded"])
        self.assertEqual(len(self.spawned_workers), 0)

        # Genuine project objective captures objective AND automatically wakes/starts the worker!
        r_obj = client.post(
            f"/api/orchestrator/projects/p_auto/conversations/{cid}/messages",
            json={"content": "Build a local double-entry balance validator and CSV exporter with unit tests"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_obj.status_code, 200, r_obj.text)
        obj_body = r_obj.json()
        self.assertTrue(obj_body["objective_recorded"])
        self.assertIsNotNone(obj_body["worker_wakeup"])
        self.assertTrue(obj_body["worker_wakeup"]["woken"])
        self.assertTrue(obj_body["worker_wakeup"]["started"])
        self.assertEqual(len(self.spawned_workers), 1)
        self.assertIn("double-entry balance validator", store.get_project("p_auto")["objective"])

        # PAUSE: worker paused; conversation remains available, objective NEVER overrides PAUSED
        self.assertEqual(
            client.post("/api/orchestrator/projects/p_auto/worker/pause", json={}, headers=self._headers(csrf)).status_code,
            200,
        )
        r_paused_msg = client.post(
            f"/api/orchestrator/projects/p_auto/conversations/{cid}/messages",
            json={"content": "Implement an extra summary report too"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_paused_msg.status_code, 200)
        self.assertTrue(r_paused_msg.json()["dispatched_to_model"])
        self.assertFalse(r_paused_msg.json()["worker_wakeup"]["woken"])
        self.assertEqual(r_paused_msg.json()["worker_wakeup"]["reason"], "OPERATOR_PAUSED")
        self.assertEqual(len(self.spawned_workers), 1)

        # STOP: worker stopped; manual conversation STILL works, objective NEVER overrides STOPPED
        self.assertEqual(
            client.post("/api/orchestrator/projects/p_auto/worker/stop", json={}, headers=self._headers(csrf)).status_code,
            200,
        )
        r_stop_msg = client.post(
            f"/api/orchestrator/projects/p_auto/conversations/{cid}/messages",
            json={"content": "Add markdown output formatting"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_stop_msg.status_code, 200)
        self.assertTrue(r_stop_msg.json()["dispatched_to_model"])
        self.assertEqual(r_stop_msg.json()["worker_wakeup"]["reason"], "OPERATOR_STOPPED")
        self.assertEqual(len(self.spawned_workers), 1)

        # REVOKE: ALL paid dispatches (conversation AND background execution) blocked immediately!
        r_rev = client.post(
            f"/api/orchestrator/projects/p_auto/policy/{policy_id}/revoke",
            json={},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_rev.status_code, 200)
        r_after_rev = client.post(
            f"/api/orchestrator/projects/p_auto/conversations/{cid}/messages",
            json={"content": "Build another module"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_after_rev.status_code, 200)
        self.assertFalse(r_after_rev.json()["dispatched_to_model"])
        self.assertEqual(r_after_rev.json()["reason"], "LIVE_CONVERSATION_DISABLED")
        self.assertEqual(len(self.spawned_workers), 1)

    # 5. End-to-end Sol planning -> independent task execution & correction while sibling awaits clarification -> completion
    def test_05_sol_plans_executes_independent_task_and_completes_after_clarification(self) -> None:
        ws = self.root / "ws_e2e"
        (ws / "src").mkdir(parents=True, exist_ok=True)
        (ws / "src/exporter.py").write_text("", encoding="utf-8")
        (ws / "src/validator.py").write_text("", encoding="utf-8")
        contract = ProjectVerificationContract(
            project_name="e2e_autonomy",
            allowed_write_paths=("src/",),
            read_only_context_paths=(),
            forbidden_paths=(),
            exclude_paths=(),
            test_commands=(),
            acceptance_criteria=("Exporter and validator pass checks",),
            human_authorization_triggers={},
        )
        (ws / "verification_contract.json").write_text(
            json.dumps(
                {
                    "project_name": "e2e_autonomy",
                    "allowed_write_paths": ["src/"],
                    "read_only_context_paths": [],
                    "forbidden_paths": [],
                    "exclude_paths": [],
                    "test_commands": [["python3", "-c", "print('ok')"]],
                    "acceptance_criteria": ["Exporter and validator pass checks"],
                    "human_authorization_triggers": {},
                }
            ),
            encoding="utf-8",
        )
        sdir = self.root / "sdir_e2e"
        sdir.mkdir(parents=True, exist_ok=True)
        store = ProjectStateStore(sdir / "orchestrator.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        boundary = TrustedLocalOperatorBoundary(key_path=self.state_root / "operator.key")
        boundary.ensure_key_initialized()
        store.create_or_load_project(
            project_id="e2e_autonomy",
            objective="Build a local CSV exporter and double-entry validator with tests",
            constraints=[],
            workspace_path=str(ws),
            active_luna_model=self.frozen.luna.primary.model_id,
            active_sol_model=self.frozen.sol.primary.model_id,
        )
        proof = boundary.issue_proof(actor_id="local_owner", action="create_project_execution_policy", target_id="e2e_autonomy")
        pol = create_signed_project_execution_policy(
            boundary=boundary,
            frozen_config=self.frozen,
            project_id="e2e_autonomy",
            workspace_dir=ws,
            approved_actions=["conversation", "plan", "plan_correction", "oneshot", "correction", "sol_review", "post_execution_eval"],
            approved_external_agents=[],
            max_total_spend_micro_usd=200_000,
            max_request_micro_usd=20_000,
            max_total_dispatches=25,
            max_external_agent_runs=0,
            ttl_seconds=7200.0,
            owner_proof=proof,
            read_only_workspace=False,
        )
        store.save_project_execution_policy(pol)
        sync_grants_from_active_project_policy(
            store=store, boundary=boundary, frozen_config=self.frozen, project_id="e2e_autonomy", workspace_dir=ws
        )

        transport = _OfflineScriptedSolTransport()
        engine = LunaSolWorkflowEngine(
            config=self.frozen,
            store=store,
            transport=transport,
            verifier=_TwoStepVerifier(),
            replay_only=False,
            allow_authorized_live_project_dispatch=True,
            operator_boundary=boundary,
        )
        svc = LocalExecutionService(
            config=ServiceConfig(
                project_id="e2e_autonomy",
                state_dir=sdir,
                workspace_dir=ws,
                mode="live",
                require_valid_authorization=True,
                install_signal_handlers=False,
            ),
            store=store,
            engine=engine,
            contract=contract,
            boundary=boundary,
        )
        svc.start()
        try:
            # Step 1: Sol creates the validated DAG (T1 + T2)
            ok_plan, planned_tasks, _ = engine.ensure_validated_plan(project_id="e2e_autonomy", contract=contract)
            self.assertTrue(ok_plan)
            self.assertEqual({t["task_id"] for t in planned_tasks}, {"T1", "T2"})

            # Step 2: T1 requests an ordinary owner clarification (parks ONLY T1 in WAITING_FOR_HUMAN)
            clar = engine.request_task_clarification(
                project_id="e2e_autonomy",
                task_id="T1",
                question_text="Should monthly exports default to CSV or Markdown?",
                options=("CSV", "Markdown"),
            )
            self.assertEqual(store.get_task("e2e_autonomy", "T1")["status"], "WAITING_FOR_HUMAN")

            # Step 3: Background worker runs independent T2 while T1 awaits owner answer
            # (T2 fails verification on attempt 1, then iterates through Sol correction & passes!)
            svc.run_single_cycle()
            tasks_by_id = {t["task_id"]: t for t in store.list_tasks("e2e_autonomy")}
            self.assertEqual(tasks_by_id["T1"]["status"], "WAITING_FOR_HUMAN")
            self.assertEqual(tasks_by_id["T2"]["status"], "COMPLETED")
            self.assertIn("return v == 0", (ws / "src/validator.py").read_text(encoding="utf-8"))

            # Step 4: Owner answers T1's ordinary clarification (zero operator proof!) -> T1 completes -> COMPLETED_VERIFIED!
            dec = clar["decision"]
            engine.answer_task_clarification(
                project_id="e2e_autonomy",
                decision_id=dec["decision_id"],
                answer_text="Use CSV as default",
                actor_id="local_owner",
                expected_task_revision=dec["bound_task_revision"],
                expected_scope_hash=dec["bound_scope_hash"],
                contract=contract,
            )
            svc.run_single_cycle()
            svc.run_single_cycle()
            self.assertEqual(store.get_project("e2e_autonomy")["status"], "COMPLETED_VERIFIED")
            self.assertEqual({t["task_id"]: t["status"] for t in store.list_tasks("e2e_autonomy")}, {"T1": "COMPLETED", "T2": "COMPLETED"})
        finally:
            svc.shutdown(reason="test_done")

    # 6. Honest real error handling (no false success on upstream unavailability or missing key)
    def test_06_honest_error_handling_and_freeze_integrity(self) -> None:
        transport = _OfflineScriptedSolTransport(fail_unavailable=True)
        self.keyring.store_provider_credential(state_root=self.state_root, provider="floodgate", secret_value="fgk_dummy_0006")
        rt, client, _ = self._make_runtime(transport=transport, use_mock_spawner=True)
        csrf, priv, bkey_id = self._enroll_session(client)
        self._register_project(rt, "p_err")

        su_pol = self._step_up(client, csrf, priv, bkey_id, "create_project_execution_policy", "p_err")
        client.post(
            "/api/orchestrator/projects/p_err/policy",
            json={
                "approved_actions": ["conversation"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 15_000,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 0,
                "ttl_seconds": 7200,
                "step_up": su_pol,
            },
            headers=self._headers(csrf),
        )
        cid = client.post(
            "/api/orchestrator/projects/p_err/conversations",
            json={"title": "hi"},
            headers=self._headers(csrf),
        ).json()["conversation"]["conversation_id"]
        r_fail = client.post(
            f"/api/orchestrator/projects/p_err/conversations/{cid}/messages",
            json={"content": "Hi"},
            headers=self._headers(csrf),
        )
        self.assertEqual(r_fail.status_code, 200)
        body = r_fail.json()
        # The reply reports the failure's diagnostic category (a plain exception raised inside the transport is a
        # local application failure) instead of the former generic STREAM_EXCEPTION; the provider's reason is kept.
        self.assertEqual(body["reason"], "LOCAL_APPLICATION_FAILURE")
        self.assertIn("PREFLIGHT_MODEL_UNAVAILABLE", body["error"])
        self.assertEqual(body["reply_message"]["status"], "FAILED")
        self.assertFalse(body["luna_substituted"])

        # Missing key on real /worker/start (non-mock spawner) fails cleanly with 403 FLOODGATE_KEY_NOT_CONFIGURED
        empty_kr = MemoryKeyringBackend()
        rt_nokey, client_nokey, _ = self._make_runtime(keyring=empty_kr, use_mock_spawner=False)
        csrf2, priv2, bkey2 = self._enroll_session(client_nokey, keyring=empty_kr)
        self._register_project(rt_nokey, "p_nokey")
        su_p2 = self._step_up(client_nokey, csrf2, priv2, bkey2, "create_project_execution_policy", "p_nokey")
        client_nokey.post(
            "/api/orchestrator/projects/p_nokey/policy",
            json={
                "approved_actions": ["conversation", "plan"],
                "approved_external_agents": [],
                "max_total_spend_micro_usd": 50_000,
                "max_request_micro_usd": 15_000,
                "max_total_dispatches": 15,
                "max_external_agent_runs": 0,
                "ttl_seconds": 7200,
                "step_up": su_p2,
            },
            headers=self._headers(csrf2),
        )
        su_w2 = self._step_up(client_nokey, csrf2, priv2, bkey2, "worker_start", "p_nokey")
        r_w_nokey = client_nokey.post(
            "/api/orchestrator/projects/p_nokey/worker/start",
            json={"mode": "live", "step_up": su_w2},
            headers=self._headers(csrf2),
        )
        self.assertEqual(r_w_nokey.status_code, 403, r_w_nokey.text)
        self.assertIn("FLOODGATE_KEY_NOT_CONFIGURED", r_w_nokey.text)

        # Frozen routing & canonical freeze manifest untouched
        self.assertEqual(self.frozen.sol.primary.model_id, "glm-5.4")
        self.assertIsNone(self.frozen.sol.fallback)
        self.assertEqual(self.frozen.luna.primary.model_id, "deepseek-v4.1-flash")
        self.assertEqual(self.frozen.luna.fallback.model_id, "glm-5.3-flash")
        freeze = benchmark_archive_integrity()
        self.assertTrue(freeze["ok"], freeze)


if __name__ == "__main__":
    unittest.main()
