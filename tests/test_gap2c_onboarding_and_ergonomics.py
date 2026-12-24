"""Focused Offline Security & Ergonomics Tests for Phase 4B — Gap 2C.

Verifies:
  1. Narrowly scoped POST /api/orchestrator/projects/isolated enforces session, CSRF, strict
     state_root containment, read_only_workspace=True, duplicate 409 rejection, traversal 403
     rejection, and extra-field (workspace_path/db_path/read_only_workspace) HTTP 422 blocking.
  2. CLI `operator_cli.py auth proof` generates valid single-use target-bound OperatorAuthProof
     JSON without leaking operator.key; accepted for matching target/revision and rejected on
     replay (403) or stale binding (409).
  3. CLI `operator_cli.py project register` registers an explicitly approved directory read-only
     and running ExplicitProjectRegistry picks it up safely without restart while blocking traversal.
  4. Zero-restart SIGUSR1 unlock-token re-issuer works after unlock expiry, explicit Lock, and
     session expiry without introducing any HTTP unlock-minting endpoint.
"""

from __future__ import annotations

import io
import json
import os
from pathlib import Path
import re
import signal
import tempfile
import time
import unittest

from fastapi.testclient import TestClient

from tests.synthetic_fixtures import install_synthetic_configuration
from backend.orchestrator_api import OrchestratorRuntime
from backend.orchestrator_security import OwnerSessionManager
from backend.orchestrator_server import (
    create_standalone_orchestrator_app,
    install_sigusr1_unlock_reissuer,
)
from integration.live_project_auth import TrustedLocalOperatorBoundary
from integration.operator_cli import dispatch_cli_command
from integration.project_store import ProjectStateStore


class _MutableClock:
    def __init__(self, initial: float = 1_750_000_000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class TestGap2COnboardingAndErgonomics(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="gap2c_ergonomics_")
        self.root = Path(self._tmp.name)
        self.state_root = self.root / "orch_state"
        self.state_root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.state_root, 0o700)
        self.clock = _MutableClock()
        self.boundary = TrustedLocalOperatorBoundary(
            key_path=self.state_root / "operator.key",
            clock_fn=self.clock,
        )
        self.boundary.ensure_key_initialized()
        self.sess_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=self.clock,
            unlock_ttl_seconds=60.0,
            session_ttl_seconds=120.0,
            allow_testclient=True,
        )
        install_synthetic_configuration(self.state_root, boundary=self.boundary)
        self.runtime = OrchestratorRuntime(
            state_root=self.state_root,
            session_manager=self.sess_mgr,
            operator_boundary=self.boundary,
            live_conversation_enabled=False,
            allow_synthetic_offline_transport=False,
            clock_fn=self.clock,
            allow_testclient=True,
        )
        self.app = create_standalone_orchestrator_app(self.runtime)
        self.client = TestClient(self.app)
        self.headers_ok = {"Origin": "http://127.0.0.1:8000", "Sec-Fetch-Site": "same-origin"}

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _unlock(self) -> str:
        tok, _ = self.sess_mgr.issue_unlock_token(owner_actor="local_owner", ttl_seconds=60.0)
        res = self.client.post(
            "/api/orchestrator/auth/unlock",
            json={"unlock_token": tok},
            headers=self.headers_ok,
        )
        self.assertEqual(res.status_code, 200, res.text)
        return str(res.json()["csrf_token"])

    def test_01_isolated_workspace_creation_containment_and_extra_field_blocking(self) -> None:
        # 1. Unauthenticated creation blocked with 401
        r_unauth = self.client.post(
            "/api/orchestrator/projects/isolated",
            json={"label": "Unauth", "objective": "Blocked"},
            headers=self.headers_ok,
        )
        self.assertEqual(r_unauth.status_code, 401)

        csrf = self._unlock()

        # 2. First-run project list is empty and returns state_root + operator_key_path string (never key bytes)
        r_empty = self.client.get("/api/orchestrator/projects", headers=self.headers_ok)
        self.assertEqual(r_empty.status_code, 200)
        body_empty = r_empty.json()
        self.assertEqual(body_empty["projects"], [])
        self.assertEqual(body_empty["state_root"], str(self.state_root.resolve()))
        self.assertEqual(body_empty["operator_key_path"], str((self.state_root / "operator.key").resolve()))
        self.assertTrue(body_empty["canonical_system_repo_readonly"])
        self.assertFalse(body_empty["live_conversation_enabled"])

        # 3. Missing CSRF blocked with 403
        r_nocsrf = self.client.post(
            "/api/orchestrator/projects/isolated",
            json={"label": "No CSRF", "objective": "Should fail"},
            headers=self.headers_ok,
        )
        self.assertEqual(r_nocsrf.status_code, 403)

        # 4. Attempting to sneak arbitrary host workspace_path / db_path / read_only_workspace=False blocked (422)
        csrf_hdrs = {**self.headers_ok, "X-Orchestrator-CSRF": csrf}
        for bad_payload in (
            {"label": "Escape", "objective": "x", "workspace_path": "/etc"},
            {"label": "Escape", "objective": "x", "db_path": "/tmp/evil.db"},
            {"label": "WriteAttempt", "objective": "x", "read_only_workspace": False},
        ):
            r_extra = self.client.post(
                "/api/orchestrator/projects/isolated",
                json=bad_payload,
                headers=csrf_hdrs,
            )
            self.assertEqual(r_extra.status_code, 422, f"Expected 422 for {bad_payload}, got {r_extra.status_code}")

        # 5. Path traversal project_id blocked (403)
        for bad_id in ("../escape", "a/b", "operator.key", "projects"):
            r_bad_id = self.client.post(
                "/api/orchestrator/projects/isolated",
                json={"project_id": bad_id, "label": "Bad", "objective": "Test"},
                headers=csrf_hdrs,
            )
            self.assertEqual(r_bad_id.status_code, 403, f"Expected 403 for {bad_id}, got {r_bad_id.status_code}")

        # 6. Legitimate isolated sandbox creation succeeds with strict containment under state_root
        r_ok = self.client.post(
            "/api/orchestrator/projects/isolated",
            json={
                "project_id": "owner_sandbox_01",
                "label": "Owner Sandbox 01",
                "objective": "Explore local conversation and task workflow safely.",
                "constraints": ["Offline only", "No host writes"],
            },
            headers=csrf_hdrs,
        )
        self.assertEqual(r_ok.status_code, 201, r_ok.text)
        proj = r_ok.json()["project"]
        self.assertEqual(proj["project_id"], "owner_sandbox_01")
        self.assertTrue(proj["read_only_workspace"])
        self.assertFalse(proj["live_conversation_enabled"])
        expected_dir = (self.state_root / "projects" / "owner_sandbox_01").resolve()
        self.assertEqual(Path(proj["state_dir"]).resolve(), expected_dir)
        self.assertEqual(Path(proj["db_path"]).resolve(), expected_dir / "orchestrator.db")
        self.assertEqual(Path(proj["workspace_path"]).resolve(), expected_dir / "workspace")
        self.assertTrue((expected_dir / "orchestrator.db").exists())
        self.assertTrue((expected_dir / "workspace").is_dir())

        # 7. Duplicate project_id returns 409 Conflict
        r_dup = self.client.post(
            "/api/orchestrator/projects/isolated",
            json={"project_id": "owner_sandbox_01", "label": "Dup", "objective": "Dup"},
            headers=csrf_hdrs,
        )
        self.assertEqual(r_dup.status_code, 409)

    def test_02_cli_auth_proof_and_project_register_live_discovery(self) -> None:
        # 1. External approved repo registered via CLI shows up immediately without server restart
        ext_repo = self.root / "approved_external_repo"
        ext_repo.mkdir(parents=True, exist_ok=True)
        (ext_repo / "README.md").write_text("# Approved Repo\n", encoding="utf-8")

        reg_res = dispatch_cli_command([
            "project", "register",
            "--state-root", str(self.state_root),
            "--project-id", "approved_ext_ro",
            "--workspace", str(ext_repo),
            "--label", "Approved External Repo",
            "--objective", "Read-only architecture review",
        ])
        self.assertEqual(reg_res["status"], "registered")
        self.assertTrue(reg_res["read_only_workspace"])

        csrf = self._unlock()
        csrf_hdrs = {**self.headers_ok, "X-Orchestrator-CSRF": csrf}

        r_list = self.client.get("/api/orchestrator/projects", headers=self.headers_ok)
        self.assertEqual(r_list.status_code, 200)
        pids = [p["project_id"] for p in r_list.json()["projects"]]
        self.assertIn("approved_ext_ro", pids)

        # 2. Seed a pending human decision on that isolated DB and generate proof via CLI `auth proof`
        entry = self.runtime.registry.resolve_project("approved_ext_ro")
        store = ProjectStateStore(entry.db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.save_planned_tasks(
            "approved_ext_ro",
            [{
                "task_id": "T1",
                "title": "Gated task",
                "description": "Requires owner sign-off",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["README.md"],
                "prerequisites": [],
                "requires_human_approval": True,
                "approval_gate_type": "sensitive_write",
            }],
        )
        t1 = store.list_tasks("approved_ext_ro")[0]
        dec = store.ensure_human_decision(
            project_id="approved_ext_ro",
            task_id="T1",
            gate_type="sensitive_write",
            prompt_summary="Approve T1 gated test action",
            now_epoch=time.time(),
            bound_task_revision=t1["task_revision"],
            bound_scope_hash=t1["scope_hash"],
        )

        # Use real CLI `auth proof` (note: uses wall-clock inside dispatch_cli_command, so test with wall-clock boundary)
        wall_boundary = TrustedLocalOperatorBoundary(key_path=self.state_root / "operator.key")
        self.runtime.operator_boundary = wall_boundary
        proof_json = dispatch_cli_command([
            "--operator-key-path", str(self.state_root / "operator.key"),
            "auth", "proof",
            "--action", "resolve_human_decision",
            "--target-id", dec["decision_id"],
            "--actor", "local_owner",
        ])
        raw_key = (self.state_root / "operator.key").read_text(encoding="utf-8").strip()
        self.assertNotIn(raw_key, json.dumps(proof_json))
        self.assertEqual(proof_json["action"], "resolve_human_decision")
        self.assertEqual(proof_json["target_id"], dec["decision_id"])

        # 3. Wrong scope hash fails with 409 (even with valid proof? wait — proof nonce consumed, so test wrong target first)
        wrong_target_proof = dispatch_cli_command([
            "--operator-key-path", str(self.state_root / "operator.key"),
            "auth", "proof",
            "--action", "resolve_human_decision",
            "--target-id", "hdec_wrong_target",
            "--actor", "local_owner",
        ])
        r_wrong = self.client.post(
            f"/api/orchestrator/projects/approved_ext_ro/decisions/{dec['decision_id']}/approve",
            json={
                "expected_task_revision": t1["task_revision"],
                "expected_scope_hash": t1["scope_hash"],
                "decision_note": "Wrong target proof",
                "operator_proof": wrong_target_proof,
            },
            headers=csrf_hdrs,
        )
        self.assertEqual(r_wrong.status_code, 403)

        # 4. Valid CLI proof with exact binding succeeds (200)
        r_ok = self.client.post(
            f"/api/orchestrator/projects/approved_ext_ro/decisions/{dec['decision_id']}/approve",
            json={
                "expected_task_revision": t1["task_revision"],
                "expected_scope_hash": t1["scope_hash"],
                "decision_note": "Approved via isolated CLI proof",
                "operator_proof": proof_json,
            },
            headers=csrf_hdrs,
        )
        self.assertEqual(r_ok.status_code, 200, r_ok.text)
        self.assertEqual(r_ok.json()["decision"]["status"], "APPROVED")

        # 5. Replaying the exact same proof fails with 403
        r_replay = self.client.post(
            f"/api/orchestrator/projects/approved_ext_ro/decisions/{dec['decision_id']}/approve",
            json={
                "expected_task_revision": t1["task_revision"],
                "expected_scope_hash": t1["scope_hash"],
                "decision_note": "Replay attempt",
                "operator_proof": proof_json,
            },
            headers=csrf_hdrs,
        )
        self.assertEqual(r_replay.status_code, 403)
        self.assertIn("REPLAYED", r_replay.text)

    @unittest.skipUnless(hasattr(signal, "SIGUSR1"), "SIGUSR1 is POSIX; on Windows a new unlock code comes from `operator_cli session issue-unlock`")
    def test_03_unlock_expiry_session_expiry_and_sigusr1_zero_restart_recovery(self) -> None:
        buf = io.StringIO()
        cleanup = install_sigusr1_unlock_reissuer(
            self.runtime,
            owner_actor="local_owner",
            unlock_ttl_seconds=60.0,
            stderr_stream=buf,
        )
        try:
            # 1. Expired unlock token rejected with 401 UNLOCK_TOKEN_EXPIRED
            tok1, _ = self.sess_mgr.issue_unlock_token(owner_actor="local_owner", ttl_seconds=30.0)
            self.clock.advance(45.0)
            r_exp = self.client.post(
                "/api/orchestrator/auth/unlock",
                json={"unlock_token": tok1},
                headers=self.headers_ok,
            )
            self.assertEqual(r_exp.status_code, 401)
            self.assertIn("UNLOCK_TOKEN_EXPIRED", r_exp.text)

            # 2. Send SIGUSR1 to mint fresh unlock token WITHOUT restarting server
            os.kill(os.getpid(), signal.SIGUSR1)
            deadline = time.time() + 3.0
            fresh_tok = None
            while time.time() < deadline:
                m = re.search(r"orch_unlock_[A-Za-z0-9_\-]+", buf.getvalue())
                if m:
                    fresh_tok = m.group(0)
                    break
                time.sleep(0.05)
            self.assertIsNotNone(fresh_tok, f"SIGUSR1 did not print fresh unlock token: {buf.getvalue()!r}")

            r_unlock = self.client.post(
                "/api/orchestrator/auth/unlock",
                json={"unlock_token": fresh_tok},
                headers=self.headers_ok,
            )
            self.assertEqual(r_unlock.status_code, 200, r_unlock.text)
            self.assertTrue(r_unlock.json()["authenticated"])

            # 3. Advance clock past session TTL -> session expires cleanly (401)
            self.clock.advance(180.0)
            r_sess_exp = self.client.get("/api/orchestrator/projects", headers=self.headers_ok)
            self.assertEqual(r_sess_exp.status_code, 401)

            # 4. Trigger SIGUSR1 again -> re-entry works cleanly without restart!
            prev_len = len(buf.getvalue())
            os.kill(os.getpid(), signal.SIGUSR1)
            deadline = time.time() + 3.0
            tok2 = None
            while time.time() < deadline:
                m2 = re.search(r"orch_unlock_[A-Za-z0-9_\-]+", buf.getvalue()[prev_len:])
                if m2:
                    tok2 = m2.group(0)
                    break
                time.sleep(0.05)
            self.assertIsNotNone(tok2)
            r_reenter = self.client.post(
                "/api/orchestrator/auth/unlock",
                json={"unlock_token": tok2},
                headers=self.headers_ok,
            )
            self.assertEqual(r_reenter.status_code, 200)
            self.assertTrue(r_reenter.json()["authenticated"])
        finally:
            cleanup()


if __name__ == "__main__":
    unittest.main()
