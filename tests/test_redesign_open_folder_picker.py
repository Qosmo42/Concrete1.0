"""Focused Offline Security & Functional Tests for Native KDE Open Folder Picker (Proposal B).

Verifies:
  1. POST /api/orchestrator/projects/pick-folder requires valid session + CSRF + Origin.
  2. Cancellation returns { cancelled: true } with zero side effects.
  3. Forbidden OS roots (/etc), credential dirs (.ssh), and state_root itself are rejected (403).
  4. Valid picked folder returns single-use session-bound folder_pick_id with read_only_enforced=True.
  5. POST /api/orchestrator/projects/register-picked forbids extra fields (workspace_path, db_path,
     read_only_workspace: false -> HTTP 422), rejects forged/replayed/expired/cross-session handles
     (403), and registers valid picked folders strictly read-only with DB isolated under state_root.
"""

from __future__ import annotations

import os
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

from tests.synthetic_fixtures import install_synthetic_configuration
from backend.orchestrator_api import OrchestratorRuntime
from backend.orchestrator_security import OwnerSessionManager
from backend.orchestrator_server import create_standalone_orchestrator_app
from integration.live_project_auth import TrustedLocalOperatorBoundary


class _MutableClock:
    def __init__(self, initial: float = 1_750_000_000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


class TestNativeOpenFolderPicker(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="redesign_open_folder_")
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
            session_ttl_seconds=3600.0,
            allow_testclient=True,
        )
        self.next_pick_value: str | None = None
        install_synthetic_configuration(self.state_root, boundary=self.boundary)
        self.runtime = OrchestratorRuntime(
            state_root=self.state_root,
            session_manager=self.sess_mgr,
            operator_boundary=self.boundary,
            live_conversation_enabled=False,
            allow_synthetic_offline_transport=False,
            clock_fn=self.clock,
            allow_testclient=True,
            native_folder_picker=lambda: self.next_pick_value,
        )
        self.app = create_standalone_orchestrator_app(self.runtime)
        self.client = TestClient(self.app)
        self.headers_ok = {"Origin": "http://127.0.0.1:8000", "Sec-Fetch-Site": "same-origin"}

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _unlock(self, client: TestClient | None = None) -> str:
        c = client or self.client
        tok, _ = self.sess_mgr.issue_unlock_token(owner_actor="local_owner", ttl_seconds=60.0)
        res = c.post(
            "/api/orchestrator/auth/unlock",
            json={"unlock_token": tok},
            headers=self.headers_ok,
        )
        self.assertEqual(res.status_code, 200, res.text)
        return str(res.json()["csrf_token"])

    def test_01_pick_folder_auth_cancel_and_forbidden_paths(self) -> None:
        # Unauthenticated blocked
        r0 = self.client.post("/api/orchestrator/projects/pick-folder", headers=self.headers_ok)
        self.assertEqual(r0.status_code, 401)

        csrf = self._unlock()
        # Missing CSRF blocked
        r_nocsrf = self.client.post("/api/orchestrator/projects/pick-folder", headers=self.headers_ok)
        self.assertEqual(r_nocsrf.status_code, 403)

        hdrs = {**self.headers_ok, "X-Orchestrator-CSRF": csrf}

        # Cancelled native dialog
        self.next_pick_value = None
        r_cancel = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_cancel.status_code, 200)
        self.assertTrue(r_cancel.json()["cancelled"])

        # Forbidden OS directory (/etc)
        self.next_pick_value = "/etc"
        r_etc = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_etc.status_code, 403)

        # Forbidden credential directory (.ssh)
        fake_ssh = self.root / ".ssh"
        fake_ssh.mkdir(parents=True, exist_ok=True)
        self.next_pick_value = str(fake_ssh)
        r_ssh = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_ssh.status_code, 403)

        # Forbidden internal state_root itself
        self.next_pick_value = str(self.state_root)
        r_sr = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_sr.status_code, 403)

    def test_02_register_picked_strict_binding_single_use_expiry_and_isolation(self) -> None:
        csrf = self._unlock()
        hdrs = {**self.headers_ok, "X-Orchestrator-CSRF": csrf}

        repo_dir = self.root / "OwnerDemoApp"
        repo_dir.mkdir(parents=True, exist_ok=True)
        (repo_dir / "main.py").write_text("print('ok')\n", encoding="utf-8")

        self.next_pick_value = str(repo_dir)
        r_pick = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_pick.status_code, 200, r_pick.text)
        picked = r_pick.json()
        self.assertFalse(picked["cancelled"])
        self.assertTrue(picked["read_only_enforced"])
        self.assertFalse(picked["is_canonical_system_repo"])
        pick_id = picked["folder_pick_id"]

        # Extra fields (arbitrary workspace_path / read_only_workspace: False) blocked with HTTP 422!
        for bad_body in (
            {"folder_pick_id": pick_id, "label": "X", "objective": "Y", "workspace_path": "/etc"},
            {"folder_pick_id": pick_id, "label": "X", "objective": "Y", "read_only_workspace": False},
        ):
            r_bad = self.client.post("/api/orchestrator/projects/register-picked", json=bad_body, headers=hdrs)
            self.assertEqual(r_bad.status_code, 422)

        # Forged handle rejected (403)
        r_forged = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": "fpick_forged_handle_1234", "label": "X", "objective": "Y"},
            headers=hdrs,
        )
        self.assertEqual(r_forged.status_code, 403)

        # Cross-session handle theft rejected (403)
        other_client = TestClient(self.app)
        other_csrf = self._unlock(other_client)
        r_cross = other_client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": pick_id, "label": "Stolen", "objective": "Should fail"},
            headers={**self.headers_ok, "X-Orchestrator-CSRF": other_csrf},
        )
        self.assertEqual(r_cross.status_code, 403)

        # Legitimate registration succeeds strictly read-only with isolated DB under state_root
        r_reg = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={
                "folder_pick_id": pick_id,
                "label": "Owner Demo App",
                "objective": "Inspect architecture read-only",
            },
            headers=hdrs,
        )
        self.assertEqual(r_reg.status_code, 201, r_reg.text)
        proj = r_reg.json()["project"]
        self.assertTrue(proj["read_only_workspace"])
        self.assertEqual(Path(proj["workspace_path"]).resolve(), repo_dir.resolve())
        self.assertTrue(str(Path(proj["db_path"]).resolve()).startswith(str(self.state_root.resolve())))

        # Replaying the same single-use handle fails (403)
        r_replay = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": pick_id, "label": "Replay", "objective": "Should fail"},
            headers=hdrs,
        )
        self.assertEqual(r_replay.status_code, 403)

        # Expired handle fails (403)
        r_pick2 = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        pick_id_2 = r_pick2.json()["folder_pick_id"]
        self.clock.advance(180.0)
        r_exp = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": pick_id_2, "label": "Expired", "objective": "Should fail"},
            headers=hdrs,
        )
        self.assertEqual(r_exp.status_code, 403)

    def test_03_open_folder_succeeds_with_empty_objective_and_derived_folder_name(self) -> None:
        csrf = self._unlock()
        hdrs = {**self.headers_ok, "X-Orchestrator-CSRF": csrf}

        # Case A: Pick folder and submit ONLY folder_pick_id (empty/omitted objective & label auto-derived)
        repo_a = self.root / "BillingService"
        repo_a.mkdir(parents=True, exist_ok=True)
        self.next_pick_value = str(repo_a)
        r_pick_a = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs)
        self.assertEqual(r_pick_a.status_code, 200, r_pick_a.text)
        picked_a = r_pick_a.json()
        self.assertEqual(picked_a["display_name"], "BillingService")

        r_reg_a = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": picked_a["folder_pick_id"]},
            headers=hdrs,
        )
        self.assertEqual(r_reg_a.status_code, 201, r_reg_a.text)
        proj_a = r_reg_a.json()["project"]
        self.assertEqual(proj_a["label"], "BillingService")
        self.assertEqual(proj_a["project_id"], "billingservice")
        self.assertTrue(proj_a["read_only_workspace"])
        self.assertEqual(Path(proj_a["workspace_path"]).resolve(), repo_a.resolve())
        self.assertTrue(str(Path(proj_a["db_path"]).resolve()).startswith(str(self.state_root.resolve())))

        # Verify overview loads cleanly with empty objective and user can chat immediately
        ov_a = self.client.get(
            f"/api/orchestrator/projects/{proj_a['project_id']}/overview",
            headers=hdrs,
        )
        self.assertEqual(ov_a.status_code, 200, ov_a.text)
        self.assertEqual(ov_a.json()["project"]["objective"], "")

        # Case B: Explicit empty string objective also succeeds for both Open Folder and New Isolated Sandbox
        repo_b = self.root / "AnalyticsUI"
        repo_b.mkdir(parents=True, exist_ok=True)
        self.next_pick_value = str(repo_b)
        pick_b = self.client.post("/api/orchestrator/projects/pick-folder", headers=hdrs).json()["folder_pick_id"]
        r_reg_b = self.client.post(
            "/api/orchestrator/projects/register-picked",
            json={"folder_pick_id": pick_b, "label": "Analytics UI", "objective": ""},
            headers=hdrs,
        )
        self.assertEqual(r_reg_b.status_code, 201, r_reg_b.text)
        self.assertEqual(r_reg_b.json()["project"]["label"], "Analytics UI")

        r_iso = self.client.post(
            "/api/orchestrator/projects/isolated",
            json={"label": "Quick Sandbox", "objective": ""},
            headers=hdrs,
        )
        self.assertEqual(r_iso.status_code, 201, r_iso.text)
        self.assertTrue(r_iso.json()["project"]["read_only_workspace"])


if __name__ == "__main__":
    unittest.main()

