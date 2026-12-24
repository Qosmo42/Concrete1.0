"""Focused offline security & integration tests for Phase 4B Gap 2B Stages B & C:
Loopback binding, Host/Origin anti-DNS-rebinding, terminal single-use unlock,
rate-limiting (429), HttpOnly SameSite=Strict cookies, CSRF, OperatorAuthProof
separation + anti-replay, revision/scope/artifact approval binding (409),
project registry traversal/symlink defenses, SSE Last-Event-ID replay & isolation,
central ANSI/secret redaction, zero live-grant issuance API, and Phase 1 preservation.

STRICTLY OFFLINE: uses FastAPI TestClient & temporary directories only.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import tempfile
import unittest
from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi.testclient import TestClient

from backend.orchestrator_server import select_shared_app

# The web application the server serves: the private benchmark app (a superset) when this tree carries it,
# otherwise the public product app.
shared_app, _BENCHMARK_ARCHIVE_MOUNTED = select_shared_app("auto")
from tests.synthetic_fixtures import private_benchmark  # benchmark tooling: private tree only
from tests.synthetic_fixtures import install_synthetic_configuration
from backend.orchestrator_api import (
    OrchestratorRuntime,
    get_active_orchestrator_runtime,
    set_active_orchestrator_runtime,
)
from backend.orchestrator_security import (
    CSRF_HEADER_NAME,
    ExplicitProjectRegistry,
    OwnerSessionManager,
    StreamingSecretRedactor,
    assert_loopback_bind_host,
)
from backend.orchestrator_server import create_standalone_orchestrator_app
from integration.live_project_auth import TrustedLocalOperatorBoundary
from integration.project_store import ProjectStateStore, compute_task_scope_hash
from integration.project_verifier import ProjectVerificationContract
from integration.workflow_engine import LunaSolWorkflowEngine, WorkflowTransportResponse


def _parse_sse_frames(raw_text: str) -> List[Dict[str, Any]]:
    frames: List[Dict[str, Any]] = []
    cur: Dict[str, Any] = {}
    for line in raw_text.splitlines():
        if not line.strip():
            if cur:
                frames.append(cur)
                cur = {}
            continue
        if line.startswith(":"):
            continue
        if ":" in line:
            k, v = line.split(":", 1)
            k = k.strip()
            v = v.lstrip(" ")
            if k == "data":
                cur["data_raw"] = v
                cur["data"] = json.loads(v)
            else:
                cur[k] = v
    if cur:
        frames.append(cur)
    return frames


class _OfflineChatTransport:
    def __init__(self, chunks: List[str]) -> None:
        self.chunks = list(chunks)
        self.calls = 0

    def invoke(
        self,
        *,
        role: str,
        model: Any,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
    ) -> WorkflowTransportResponse:
        self.calls += 1
        for ch in self.chunks:
            if on_text_delta is not None:
                on_text_delta(ch)
        return WorkflowTransportResponse(
            model_id=model.model_id,
            attempt_id=f"offline_api_{self.calls}",
            http_status=200,
            completed=True,
            response_text="".join(self.chunks),
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            is_live_paid_call=False,
        )


class TestGap2BOrchestratorAPISecurity(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self.state_root = self.tmp_dir / "orchestrator_state"
        self.state_root.mkdir(parents=True, exist_ok=True)
        self.workspace_a = self.tmp_dir / "ws_a"
        self.workspace_a.mkdir(parents=True, exist_ok=True)
        (self.workspace_a / "app.py").write_text("x = 1\n", encoding="utf-8")
        self.workspace_b = self.tmp_dir / "ws_b"
        self.workspace_b.mkdir(parents=True, exist_ok=True)

        self.clock_now = [1700000000.0]
        self.session_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=lambda: self.clock_now[0],
            unlock_ttl_seconds=120.0,
            session_ttl_seconds=1800.0,
            max_unlock_failures=5,
            unlock_failure_window_seconds=60.0,
            allow_testclient=True,
        )
        self.key_path = self.state_root / "operator.key"
        self.boundary = TrustedLocalOperatorBoundary(
            key_path=self.key_path,
            clock_fn=lambda: self.clock_now[0],
        )
        self.boundary.ensure_key_initialized()

        install_synthetic_configuration(self.state_root, boundary=self.boundary)
        self.runtime = OrchestratorRuntime(
            state_root=self.state_root,
            session_manager=self.session_mgr,
            operator_boundary=self.boundary,
            live_conversation_enabled=False,
            allow_synthetic_offline_transport=False,
            clock_fn=lambda: self.clock_now[0],
            allow_testclient=True,
        )

        # Register two isolated projects A and B under state_root
        self.db_a = self.state_root / "proj_a" / "orchestrator.db"
        self.db_b = self.state_root / "proj_b" / "orchestrator.db"
        self.runtime.registry.register_project(
            project_id="proj_a",
            db_path=self.db_a,
            workspace_path=self.workspace_a,
            label="Project A",
            read_only_workspace=True,
        )
        self.runtime.registry.register_project(
            project_id="proj_b",
            db_path=self.db_b,
            workspace_path=self.workspace_b,
            label="Project B",
            read_only_workspace=True,
        )
        self.store_a = ProjectStateStore(self.db_a, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.store_b = ProjectStateStore(self.db_b, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.store_a.create_or_load_project(
            project_id="proj_a",
            objective="Project A objective",
            constraints=["offline"],
            workspace_path=str(self.workspace_a),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        self.store_b.create_or_load_project(
            project_id="proj_b",
            objective="Project B objective",
            constraints=["offline"],
            workspace_path=str(self.workspace_b),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        self.app = create_standalone_orchestrator_app(self.runtime)
        self.client = TestClient(self.app, base_url="http://127.0.0.1:8000")

    def tearDown(self) -> None:
        self.client.close()
        self._tmp.cleanup()

    def _unlock_client(self, client: Optional[TestClient] = None) -> Tuple[str, str]:
        c = client or self.client
        tok, _exp = self.session_mgr.issue_unlock_token(owner_actor="local_owner")
        res = c.post(
            "/api/orchestrator/auth/unlock",
            json={"unlock_token": tok},
            headers={"Origin": "http://127.0.0.1:5173"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertTrue(body["authenticated"])
        self.assertFalse(body["can_auto_sign_operator_proof"])
        return body["csrf_token"], tok

    def test_loopback_bind_host_rejection(self) -> None:
        self.assertEqual(assert_loopback_bind_host("127.0.0.1"), "127.0.0.1")
        self.assertEqual(assert_loopback_bind_host("::1"), "::1")
        self.assertEqual(assert_loopback_bind_host("localhost"), "127.0.0.1")
        for bad in ("0.0.0.0", "::", "192.168.1.50", "10.0.0.5", "example.com", ""):
            with self.assertRaises(ValueError) as ctx:
                assert_loopback_bind_host(bad)
            self.assertIn("LOOPBACK_ONLY_BIND_REQUIRED", str(ctx.exception))

    def test_host_dns_rebinding_origin_and_sec_fetch_site_rejection(self) -> None:
        csrf, _ = self._unlock_client()
        # DNS rebinding Host header -> 403
        r_host = self.client.get("/api/orchestrator/projects", headers={"Host": "evil.attacker.com:8000"})
        self.assertEqual(r_host.status_code, 403)
        self.assertIn("INVALID_HOST_HEADER", r_host.text)

        r_lan_host = self.client.get("/api/orchestrator/projects", headers={"Host": "192.168.1.20:8000"})
        self.assertEqual(r_lan_host.status_code, 403)

        # Cross-origin Origin header -> 403
        r_origin = self.client.get(
            "/api/orchestrator/projects",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(r_origin.status_code, 403)
        self.assertIn("INVALID_ORIGIN_HEADER", r_origin.text)

        # Null origin -> 403
        r_null = self.client.get("/api/orchestrator/projects", headers={"Origin": "null"})
        self.assertEqual(r_null.status_code, 403)

        # Cross-site mutation via Sec-Fetch-Site -> 403
        r_sfs = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Blocked cross-site"},
            headers={CSRF_HEADER_NAME: csrf, "Sec-Fetch-Site": "cross-site"},
        )
        self.assertEqual(r_sfs.status_code, 403)
        self.assertIn("CROSS_SITE_REQUEST_FORBIDDEN", r_sfs.text)

    def test_unlock_single_use_hashed_expiry_rate_limit_cookie_csrf_and_logout(self) -> None:
        # Unauthenticated rejected with 401
        r_unauth = self.client.get("/api/orchestrator/projects")
        self.assertEqual(r_unauth.status_code, 401)

        # Single-use unlock token stored ONLY hashed
        tok, _ = self.session_mgr.issue_unlock_token(owner_actor="local_owner")
        self.assertNotIn(tok, self.session_mgr._unlock_tokens)
        for rec in self.session_mgr._unlock_tokens.values():
            self.assertNotEqual(rec.token_sha256, tok)

        res = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok})
        self.assertEqual(res.status_code, 200)
        set_cookie = res.headers.get("set-cookie", "")
        self.assertIn("HttpOnly", set_cookie)
        self.assertIn("SameSite=strict", set_cookie)
        csrf = res.json()["csrf_token"]

        # Replaying same single-use unlock token fails with 401
        r_reuse = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok})
        self.assertEqual(r_reuse.status_code, 401)
        self.assertIn("UNLOCK_TOKEN_ALREADY_USED", r_reuse.text)

        # Expired unlock token fails with 401
        tok_exp, _ = self.session_mgr.issue_unlock_token(owner_actor="local_owner", ttl_seconds=10.0)
        self.clock_now[0] += 30.0
        r_exp = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok_exp})
        self.assertEqual(r_exp.status_code, 401)
        self.assertIn("UNLOCK_TOKEN_EXPIRED", r_exp.text)

        # Missing/wrong CSRF fails on mutation with 403
        r_no_csrf = self.client.post("/api/orchestrator/projects/proj_a/conversations", json={"title": "No CSRF"})
        self.assertEqual(r_no_csrf.status_code, 403)
        self.assertIn("CSRF_TOKEN_INVALID", r_no_csrf.text)

        r_bad_csrf = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Wrong CSRF"},
            headers={CSRF_HEADER_NAME: "wrong_token"},
        )
        self.assertEqual(r_bad_csrf.status_code, 403)

        # Valid CSRF succeeds
        r_ok = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Authorized"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_ok.status_code, 201)

        # Logout revokes session immediately
        r_logout = self.client.post("/api/orchestrator/auth/logout", headers={CSRF_HEADER_NAME: csrf})
        self.assertEqual(r_logout.status_code, 200)
        r_after_logout = self.client.get("/api/orchestrator/projects")
        self.assertEqual(r_after_logout.status_code, 401)

        # Session expiration test
        csrf2, _ = self._unlock_client()
        self.assertEqual(self.client.get("/api/orchestrator/projects").status_code, 200)
        self.clock_now[0] += 3600.0
        self.assertEqual(self.client.get("/api/orchestrator/projects").status_code, 401)

        # Unlock rate-limiting (5 failed attempts -> 6th returns 429!)
        for _ in range(5):
            rf = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": "bad_token_guess"})
            self.assertEqual(rf.status_code, 401)
        r_429 = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": "bad_token_guess_6"})
        self.assertEqual(r_429.status_code, 429)
        self.assertIn("UNLOCK_RATE_LIMITED", r_429.text)

    def test_operator_proof_required_anti_replay_and_approval_binding_409(self) -> None:
        csrf, _ = self._unlock_client()
        # Seed a task + artifact + pending human decision bound to exact revision, scope_hash, artifact_sha256
        self.store_a.save_planned_tasks(
            "proj_a",
            [
                {
                    "task_id": "T1",
                    "title": "Modify app.py",
                    "description": "Update app.py",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app.py"],
                    "prerequisites": [],
                    "requires_human_approval": True,
                    "approval_gate_type": "sensitive_write",
                }
            ],
        )
        task = self.store_a.get_task("proj_a", "T1")
        assert task is not None
        art_id = self.store_a.record_artifact(
            project_id="proj_a",
            task_id="T1",
            role="sol",
            model_id="glm-5.4",
            turn_type="oneshot",
            response_origin="SIMULATED_OFFLINE_FIXTURE",
            source_reference="offline_test",
            decision_summary="Modify app.py",
            payload_text="### FILE: app.py\n```python\nx = 2\n```\n",
        )
        art = self.store_a.get_artifact_with_hash_check(art_id)
        dec = self.store_a.ensure_human_decision(
            project_id="proj_a",
            task_id="T1",
            gate_type="sensitive_write",
            prompt_summary="Approve app.py update",
            now_epoch=self.clock_now[0],
            bound_task_revision=task["task_revision"],
            bound_scope_hash=task["scope_hash"],
            bound_artifact_sha256=art["content_sha256"],
        )
        dec_id = dec["decision_id"]

        # Read-only artifact diff endpoint verifies SHA-256 and returns unified diff without mutating workspace
        r_diff = self.client.get(f"/api/orchestrator/projects/proj_a/artifacts/{art_id}/diff")
        self.assertEqual(r_diff.status_code, 200)
        diff_body = r_diff.json()
        self.assertTrue(diff_body["sha256_verified"])
        self.assertTrue(diff_body["read_only"])
        self.assertIn("-x = 1", diff_body["file_diffs"][0]["unified_diff"])
        self.assertIn("+x = 2", diff_body["file_diffs"][0]["unified_diff"])
        self.assertEqual((self.workspace_a / "app.py").read_text(encoding="utf-8"), "x = 1\n")

        # 1. Browser session + CSRF alone (no OperatorAuthProof) -> 403 OPERATOR_PROOF_REQUIRED
        r_no_proof = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": art["content_sha256"],
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_no_proof.status_code, 403)
        self.assertIn("OPERATOR_PROOF_REQUIRED", r_no_proof.text)

        # 2. Forged proof from wrong operator key -> 403
        forged_boundary = TrustedLocalOperatorBoundary(
            key_path=self.tmp_dir / "forged.key", clock_fn=lambda: self.clock_now[0]
        )
        forged_boundary.ensure_key_initialized()
        forged_proof = forged_boundary.issue_proof(
            actor_id="local_owner", action="resolve_human_decision", target_id=dec_id
        )
        r_forged = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": art["content_sha256"],
                "operator_proof": forged_proof.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_forged.status_code, 403)

        # 3. Stale expected_task_revision -> HTTP 409 Conflict
        p_stale_rev = self.boundary.issue_proof(
            actor_id="local_owner", action="resolve_human_decision", target_id=dec_id
        )
        r_409_rev = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"] + 1,
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": art["content_sha256"],
                "operator_proof": p_stale_rev.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_409_rev.status_code, 409)

        # 4. Replaying the consumed proof nonce MUST fail with 403 OPERATOR_PROOF_REPLAYED
        r_replay = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": art["content_sha256"],
                "operator_proof": p_stale_rev.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_replay.status_code, 403)
        self.assertIn("OPERATOR_PROOF_REPLAYED", r_replay.text)

        # 5. Stale expected_scope_hash -> HTTP 409 Conflict
        p_stale_scope = self.boundary.issue_proof(
            actor_id="local_owner", action="resolve_human_decision", target_id=dec_id
        )
        r_409_scope = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": "0" * 64,
                "expected_artifact_sha256": art["content_sha256"],
                "operator_proof": p_stale_scope.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_409_scope.status_code, 409)

        # 6. Missing expected_artifact_sha256 when bound -> HTTP 409 Conflict
        p_miss_art = self.boundary.issue_proof(
            actor_id="local_owner", action="resolve_human_decision", target_id=dec_id
        )
        r_409_art = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": None,
                "operator_proof": p_miss_art.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_409_art.status_code, 409)

        # 7. Exact binding + fresh valid OperatorAuthProof -> 200 APPROVED!
        p_good = self.boundary.issue_proof(
            actor_id="local_owner", action="resolve_human_decision", target_id=dec_id
        )
        r_approved = self.client.post(
            f"/api/orchestrator/projects/proj_a/decisions/{dec_id}/approve",
            json={
                "expected_task_revision": task["task_revision"],
                "expected_scope_hash": task["scope_hash"],
                "expected_artifact_sha256": art["content_sha256"],
                "decision_note": "Verified diff and SHA-256.",
                "operator_proof": p_good.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_approved.status_code, 200, r_approved.text)
        self.assertEqual(r_approved.json()["decision"]["status"], "APPROVED")

    def test_project_registry_traversal_symlink_escape_and_unregistered_rejection(self) -> None:
        csrf, _ = self._unlock_client()

        # Unregistered project ID -> 403
        r_unreg = self.client.get("/api/orchestrator/projects/nonexistent_proj/overview")
        self.assertEqual(r_unreg.status_code, 403)
        self.assertIn("PROJECT_NOT_REGISTERED", r_unreg.text)

        # Traversal in project_id -> 403
        r_trav = self.client.get("/api/orchestrator/projects/..%2F..%2Fetc/overview")
        self.assertIn(r_trav.status_code, (403, 404))

        # Registry refuses '..' path traversal, outside-state-root DBs, pilot dirs, and symlinks escaping state_root
        outside_db = self.tmp_dir / "outside.db"
        outside_db.write_text("", encoding="utf-8")
        with self.assertRaises(PermissionError):
            self.runtime.registry.register_project(
                project_id="escape_dotdot",
                db_path=self.state_root / ".." / "outside.db",
                workspace_path=self.workspace_a,
            )
        with self.assertRaises(PermissionError):
            self.runtime.registry.register_project(
                project_id="escape_abs",
                db_path=outside_db,
                workspace_path=self.workspace_a,
            )
        symlink_db = self.state_root / "symlink_escape.db"
        symlink_db.symlink_to(outside_db)
        with self.assertRaises(PermissionError):
            self.runtime.registry.register_project(
                project_id="escape_symlink",
                db_path=symlink_db,
                workspace_path=self.workspace_a,
            )

        # Post-registration symlink swap is also caught at runtime resolution!
        swap_db = self.state_root / "swap_proj" / "orchestrator.db"
        swap_db.parent.mkdir(parents=True, exist_ok=True)
        self.runtime.registry.register_project(
            project_id="swap_proj",
            db_path=swap_db,
            workspace_path=self.workspace_a,
        )
        swap_db.symlink_to(outside_db)
        r_swapped = self.client.get("/api/orchestrator/projects/swap_proj/overview")
        self.assertEqual(r_swapped.status_code, 403)
        self.assertIn("SYMLINK_ESCAPE_FORBIDDEN", r_swapped.text)

    def test_sse_last_event_id_replay_isolation_and_central_redaction(self) -> None:
        # Enable offline synthetic transport strictly for this test (is_live_paid_call=False)
        self.runtime.allow_synthetic_offline_transport = True
        self.runtime.transport_factory = lambda _e, _s: _OfflineChatTransport(
            chunks=["\x1b[31mDelta1\x1b[0m Bearer super_secret_tok_12345 ", "sk-abcdef12345678901234 Delta2"]
        )
        csrf, _ = self._unlock_client()

        # Create 2 conversations in proj_a and 1 in proj_b
        ca1 = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Conv A1"},
            headers={CSRF_HEADER_NAME: csrf},
        ).json()["conversation"]["conversation_id"]
        ca2 = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Conv A2"},
            headers={CSRF_HEADER_NAME: csrf},
        ).json()["conversation"]["conversation_id"]
        cb1 = self.client.post(
            "/api/orchestrator/projects/proj_b/conversations",
            json={"title": "Conv B1"},
            headers={CSRF_HEADER_NAME: csrf},
        ).json()["conversation"]["conversation_id"]

        # Post messages in A1, A2, and B1 (with secret & ANSI escape sequences!)
        r_m1 = self.client.post(
            f"/api/orchestrator/projects/proj_a/conversations/{ca1}/messages",
            json={"content": "Analyze \x1b]0;evil\x07 api_key=my_top_secret_value_999"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_m1.status_code, 200)
        # Verify REST response scrubbed ANSI & secrets!
        self.assertNotIn("\x1b", r_m1.text)
        self.assertNotIn("super_secret_tok_12345", r_m1.text)
        self.assertNotIn("sk-abcdef12345678901234", r_m1.text)
        self.assertNotIn("my_top_secret_value_999", r_m1.text)

        self.client.post(
            f"/api/orchestrator/projects/proj_a/conversations/{ca2}/messages",
            json={"content": "Private to A2 only"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.client.post(
            f"/api/orchestrator/projects/proj_b/conversations/{cb1}/messages",
            json={"content": "Private to Project B only"},
            headers={CSRF_HEADER_NAME: csrf},
        )

        # Fetch SSE for proj_a + ca1
        r_sse1 = self.client.get(
            f"/api/orchestrator/projects/proj_a/events?conversation_id={ca1}&once=true"
        )
        self.assertEqual(r_sse1.status_code, 200)
        self.assertIn("text/event-stream", r_sse1.headers.get("content-type", ""))
        # Verify SSE scrubbed ALL ANSI & secrets!
        self.assertNotIn("\x1b", r_sse1.text)
        self.assertNotIn("super_secret_tok_12345", r_sse1.text)
        self.assertNotIn("sk-abcdef12345678901234", r_sse1.text)
        self.assertNotIn("my_top_secret_value_999", r_sse1.text)

        frames1 = _parse_sse_frames(r_sse1.text)
        event_frames1 = [f for f in frames1 if "id" in f]
        self.assertGreaterEqual(len(event_frames1), 4)
        # Verify strict project & conversation isolation (zero A2 or proj_b leaks!)
        for f in event_frames1:
            self.assertEqual(f["data"]["project_id"], "proj_a")
            self.assertIn(f["data"]["conversation_id"], (ca1, None))
            self.assertNotEqual(f["data"]["conversation_id"], ca2)
        seqs1 = [int(f["id"]) for f in event_frames1]
        self.assertEqual(seqs1, sorted(seqs1))
        self.assertEqual(len(set(seqs1)), len(seqs1))

        # Emit one more turn in A1 and replay strictly after middle cursor via Last-Event-ID!
        cursor_mid = seqs1[1]
        r_sse_replay = self.client.get(
            f"/api/orchestrator/projects/proj_a/events?conversation_id={ca1}&once=true",
            headers={"Last-Event-ID": str(cursor_mid)},
        )
        self.assertEqual(r_sse_replay.status_code, 200)
        replay_frames = [f for f in _parse_sse_frames(r_sse_replay.text) if "id" in f]
        replay_seqs = [int(f["id"]) for f in replay_frames]
        self.assertTrue(all(s > cursor_mid for s in replay_seqs))
        self.assertEqual(replay_seqs, seqs1[2:])

        # Cross-project conversation_id on SSE must fail with 404
        r_cross = self.client.get(
            f"/api/orchestrator/projects/proj_a/events?conversation_id={cb1}&once=true"
        )
        self.assertEqual(r_cross.status_code, 404)

    def test_zero_grant_issuance_api_honest_availability_and_shared_app_route_precedence(self) -> None:
        csrf, _ = self._unlock_client()

        # Grants endpoint is STRICTLY READ-ONLY
        r_grants_get = self.client.get("/api/orchestrator/projects/proj_a/grants")
        self.assertEqual(r_grants_get.status_code, 200)
        gbody = r_grants_get.json()
        self.assertTrue(gbody["read_only"])
        self.assertFalse(gbody["browser_grant_issuance_supported"])

        # POST /grants MUST NOT exist (405 Method Not Allowed)
        r_grants_post = self.client.post(
            "/api/orchestrator/projects/proj_a/grants",
            json={"approved_actions": ["conversation"]},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_grants_post.status_code, 405)

        # Verify OpenAPI schema has ZERO write endpoints containing 'grant'
        schema = self.app.openapi()
        for path, methods in schema.get("paths", {}).items():
            if "grant" in path.lower():
                self.assertEqual(set(methods.keys()), {"get"}, f"Unexpected write method on {path}")

        # Honest live availability: UNKNOWN without preflight, STALE when expired
        r_rt1 = self.client.get("/api/orchestrator/projects/proj_a/routing")
        self.assertEqual(r_rt1.status_code, 200)
        rt1 = r_rt1.json()
        self.assertEqual(rt1["live_availability"]["live_availability_status"], "UNKNOWN")
        self.assertFalse(rt1["live_conversation_enabled"])
        self.assertFalse(rt1["paid_benchmark_dispatch_allowed"])
        self.assertFalse(rt1["frozen_routing"]["sol"]["conditional_fallback"]["enabled"])
        self.assertEqual(rt1["frozen_routing"]["sol"]["conditional_fallback"]["model_id"], "gemini-4-argon")

        stale_ev = self.state_root / "stale_preflight.json"
        stale_ev.write_text(json.dumps({"generated_at_epoch": self.clock_now[0] - 99999.0}), encoding="utf-8")
        self.runtime.preflight_evidence_path = stale_ev
        r_rt2 = self.client.get("/api/orchestrator/projects/proj_a/routing")
        self.assertEqual(r_rt2.json()["live_availability"]["live_availability_status"], "STALE")

        # Shared backend/app.py mounts /api/orchestrator BEFORE StaticFiles AND preserves /api/health & /api/benchmark/*
        prev_rt = get_active_orchestrator_runtime()
        try:
            set_active_orchestrator_runtime(None)
            with TestClient(shared_app, base_url="http://127.0.0.1:8000") as sc:
                self.assertEqual(sc.get("/api/health").status_code, 200)
                self.assertEqual(sc.get("/api/orchestrator/auth/session").status_code, 503)
                set_active_orchestrator_runtime(self.runtime)
                r_sess = sc.get("/api/orchestrator/auth/session")
                self.assertEqual(r_sess.status_code, 200)
                self.assertFalse(r_sess.json()["authenticated"])
        finally:
            set_active_orchestrator_runtime(prev_rt)

    def test_global_hold_endpoints_and_stream_detach_api(self) -> None:
        csrf, _ = self._unlock_client()
        self.store_a.save_planned_tasks(
            "proj_a",
            [
                {
                    "task_id": "T1",
                    "title": "Build feature",
                    "description": "Write app.py",
                    "assigned_role": "sol",
                    "dependencies": [],
                    "scope_paths": ["app.py"],
                    "prerequisites": [],
                    "requires_human_approval": False,
                    "approval_gate_type": None,
                }
            ],
        )

        # 1. Trigger global hold without proof -> 403 OPERATOR_PROOF_REQUIRED
        r_no_p = self.client.post(
            "/api/orchestrator/projects/proj_a/holds/trigger",
            json={"owner_statement": "Stop work"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_no_p.status_code, 403)
        self.assertIn("OPERATOR_PROOF_REQUIRED", r_no_p.text)

        # 2. Trigger global hold with valid OperatorAuthProof -> 201
        trig_p = self.boundary.issue_proof(
            actor_id="local_owner", action="trigger_global_human_rejection", target_id="proj_a"
        )
        r_trig = self.client.post(
            "/api/orchestrator/projects/proj_a/holds/trigger",
            json={"owner_statement": "Stop work — redesign required", "operator_proof": trig_p.to_dict()},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_trig.status_code, 201, r_trig.text)
        hold_id = r_trig.json()["hold"]["hold_id"]

        # 3. Multi-turn clarify via API does NOT release hold
        r_c1 = self.client.post(
            f"/api/orchestrator/projects/proj_a/holds/{hold_id}/clarify",
            json={"text": "Clarification turn 1", "new_constraints": ["keep API stable"]},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_c1.status_code, 200, r_c1.text)
        self.assertTrue(r_c1.json()["hold_remains_active"])
        self.assertEqual(len(r_c1.json()["hold"]["clarification_turns"]), 1)

        # Seed a proposed updated plan on the hold so release binding can be tested
        revised_tasks = [
            {
                "task_id": "T1",
                "title": "Build feature v2",
                "description": "Write app.py keeping API stable",
                "assigned_role": "sol",
                "dependencies": [],
                "scope_paths": ["app.py"],
                "prerequisites": [],
                "requires_human_approval": False,
                "approval_gate_type": None,
            }
        ]
        self.store_a.record_global_rejection_clarification_and_plan(
            hold_id=hold_id,
            owner_clarification="Clarification turn 1",
            changed_requirements=["keep API stable"],
            affected_tasks=["T1"],
            affected_artifacts=[],
            affected_approvals=[],
            affected_dependencies=[],
            updated_understanding={"summary": "Revised understanding"},
            updated_plan=revised_tasks,
        )
        holds_list = self.client.get("/api/orchestrator/projects/proj_a/holds").json()["holds"]
        h_info = next(h for h in holds_list if h["hold_id"] == hold_id)
        base_rev = h_info["base_plan_revision"]
        prop_hash = h_info["proposed_plan_hash"]
        self.assertFalse(h_info["five_minute_timeout_releases_hold"])

        # 4. Release with wrong proposed_plan_hash -> HTTP 409 Conflict
        p_bad_rel = self.boundary.issue_proof(
            actor_id="local_owner", action="authorize_global_rejection_resume", target_id=hold_id
        )
        r_rel_409 = self.client.post(
            f"/api/orchestrator/projects/proj_a/holds/{hold_id}/release",
            json={
                "expected_plan_revision": base_rev,
                "expected_proposed_plan_hash": "f" * 64,
                "operator_proof": p_bad_rel.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_rel_409.status_code, 409)

        # 5. Release with exact binding + fresh proof -> HTTP 200 AUTHORIZED_TO_RESUME
        p_good_rel = self.boundary.issue_proof(
            actor_id="local_owner", action="authorize_global_rejection_resume", target_id=hold_id
        )
        r_rel_ok = self.client.post(
            f"/api/orchestrator/projects/proj_a/holds/{hold_id}/release",
            json={
                "expected_plan_revision": base_rev,
                "expected_proposed_plan_hash": prop_hash,
                "resume_note": "Approved revised plan.",
                "operator_proof": p_good_rel.to_dict(),
            },
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_rel_ok.status_code, 200, r_rel_ok.text)
        self.assertEqual(r_rel_ok.json()["hold"]["status"], "AUTHORIZED_TO_RESUME")

        # 6. Stream UI-detach endpoint reports honest UI-detach without falsely claiming upstream termination
        conv = self.store_a.create_conversation(project_id="proj_a", title="Detach Test")
        msg = self.store_a.append_conversation_message(
            conversation_id=conv["conversation_id"],
            project_id="proj_a",
            sender_role="luna",
            sender_actor="luna:deepseek-v4.1-flash",
            content_text="Partial...",
            status="STREAMING",
        )
        ckpt = self.store_a.create_stream_checkpoint(
            conversation_id=conv["conversation_id"],
            message_id=msg["message_id"],
            project_id="proj_a",
            model_id="deepseek-v4.1-flash",
        )
        r_det = self.client.post(
            f"/api/orchestrator/projects/proj_a/streams/{ckpt['stream_id']}/detach",
            json={"reason": "owner_clicked_stop"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_det.status_code, 200, r_det.text)
        det_body = r_det.json()
        self.assertTrue(det_body["ui_stop_requested"])
        self.assertFalse(det_body["upstream_confirmed_terminated"])
        self.assertEqual(det_body["stream_checkpoint"]["status"], "ABORTED_UI_DETACHED")

        # 7. Read-only inspection endpoints all return 200 cleanly
        for ep in (
            "/api/orchestrator/freeze",
            "/api/orchestrator/projects/proj_a/overview",
            "/api/orchestrator/projects/proj_a/tasks",
            "/api/orchestrator/projects/proj_a/artifacts",
            "/api/orchestrator/projects/proj_a/verifications",
            "/api/orchestrator/projects/proj_a/reviews",
            "/api/orchestrator/projects/proj_a/promotions",
            "/api/orchestrator/projects/proj_a/decisions",
            "/api/orchestrator/projects/proj_a/incidents",
            "/api/orchestrator/projects/proj_a/worker",
            "/api/orchestrator/projects/proj_a/liabilities",
        ):
            r_ep = self.client.get(ep)
            self.assertEqual(r_ep.status_code, 200, f"Endpoint {ep} failed: {r_ep.text}")

    def test_split_delta_secret_redaction_across_sse_chunks_and_reconnect(self) -> None:
        # 1. Direct unit check of StreamingSecretRedactor across arbitrary splits (including 1-char splits)
        raw_secret_text = (
            "Hello! Use sk-1234567890abcdef123456 and Bearer live_tok_supersecret99 "
            "plus api_key=my_hidden_key_777 and \x1b[31mRED\x1b[0m end."
        )
        red = StreamingSecretRedactor()
        emitted_parts = [red.feed(ch) for ch in raw_secret_text]
        emitted_parts.append(red.flush())
        combined = "".join(emitted_parts)
        for leak in ("1234567890abcdef", "live_tok_supersecret99", "my_hidden_key_777", "\x1b"):
            self.assertNotIn(leak, combined)
        self.assertIn("Hello!", combined)
        self.assertIn("RED end.", combined)

        # 2. End-to-end SSE test where secrets are split right across streamed deltas AND across Last-Event-ID reconnect
        self.runtime.allow_synthetic_offline_transport = True
        self.runtime.transport_factory = lambda _e, _s: _OfflineChatTransport(
            chunks=[
                "Prefix sk-SPLIT",
                "1234567890SECRET ",
                "Header Be",
                "arer split_bearer_secret_8888 ",
                "key api_",
                "key=split_apikey_secret_999 done.",
            ]
        )
        csrf, _ = self._unlock_client()
        cid = self.client.post(
            "/api/orchestrator/projects/proj_a/conversations",
            json={"title": "Split Secret Stream"},
            headers={CSRF_HEADER_NAME: csrf},
        ).json()["conversation"]["conversation_id"]
        r_post = self.client.post(
            f"/api/orchestrator/projects/proj_a/conversations/{cid}/messages",
            json={"content": "Stream test"},
            headers={CSRF_HEADER_NAME: csrf},
        )
        self.assertEqual(r_post.status_code, 200, r_post.text)

        # Full SSE drain must NEVER expose ANY split secret fragment
        r_sse = self.client.get(
            f"/api/orchestrator/projects/proj_a/events?conversation_id={cid}&once=true"
        )
        self.assertEqual(r_sse.status_code, 200)
        for leak in (
            "sk-SPLIT",
            "1234567890SECRET",
            "split_bearer_secret_8888",
            "split_apikey_secret_999",
        ):
            self.assertNotIn(leak, r_sse.text)

        frames = _parse_sse_frames(r_sse.text)
        delta_frames = [f for f in frames if f.get("event") == "STREAM_DELTA"]
        self.assertEqual(len(delta_frames), 6)

        # Reconnect right AFTER delta 0 ("Prefix sk-SPLIT") using Last-Event-ID -> delta 1 ("1234567890SECRET ") MUST STILL be redacted!
        first_delta_seq = int(delta_frames[0]["id"])
        r_reconn = self.client.get(
            f"/api/orchestrator/projects/proj_a/events?conversation_id={cid}&once=true",
            headers={"Last-Event-ID": str(first_delta_seq)},
        )
        self.assertEqual(r_reconn.status_code, 200)
        for leak in (
            "sk-SPLIT",
            "1234567890SECRET",
            "split_bearer_secret_8888",
            "split_apikey_secret_999",
        ):
            self.assertNotIn(leak, r_reconn.text)

    def test_orchestrator_mode_blocks_legacy_benchmark_mutation_endpoints(self) -> None:
        bench_app = private_benchmark("backend.app")  # the archive and its guard exist only in the private tree
        shared_app = bench_app.app
        get_bench_service, reset_bench_service, set_bench_service = (
            bench_app.get_service, bench_app.reset_service, bench_app.set_service)
        prev_rt = get_active_orchestrator_runtime()
        prev_svc = get_bench_service()
        prev_iso = os.environ.get("BENCHMARK_ISOLATED_TEST")
        prev_dbp = os.environ.get("BENCHMARK_DB_PATH")
        try:
            iso_db = str(self.tmp_dir / "iso_archive_test.db")
            os.environ["BENCHMARK_ISOLATED_TEST"] = "1"
            os.environ["BENCHMARK_DB_PATH"] = iso_db
            reset_bench_service(db_path=iso_db)
            set_active_orchestrator_runtime(self.runtime)
            with TestClient(shared_app, base_url="http://127.0.0.1:8000") as sc:
                # 1. Unauthenticated access to Benchmark Archive read endpoints -> 401
                self.assertEqual(sc.get("/api/models").status_code, 401)
                self.assertEqual(sc.get("/api/benchmark/status").status_code, 401)

                # 2. Unlock local owner session -> cookie path='/api' covers both /api/orchestrator and read-only /api/benchmark/*
                tok, _ = self.session_mgr.issue_unlock_token(owner_actor="local_owner")
                r_un = sc.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok})
                self.assertEqual(r_un.status_code, 200)
                csrf = r_un.json()["csrf_token"]

                # Read-only Benchmark Archive GET routes succeed
                self.assertEqual(sc.get("/api/models").status_code, 200)
                self.assertEqual(sc.get("/api/scenarios").status_code, 200)
                self.assertEqual(sc.get("/api/benchmark/status").status_code, 200)

                # ALL legacy mutation POST endpoints MUST fail closed with 403 even with valid session + CSRF!
                for path, payload in (
                    ("/api/benchmark/authorize", {"operator_key": "x", "mode": "real", "group": "all", "budget_usd": 1.0}),
                    ("/api/benchmark/start", {"mode": "mock", "group": "A", "budget_usd": 1.0}),
                    ("/api/benchmark/pause", {}),
                    ("/api/benchmark/resume", {}),
                    ("/api/benchmark/stop", {}),
                    ("/api/models/verify", {}),
                ):
                    r_mut = sc.post(path, json=payload, headers={CSRF_HEADER_NAME: csrf})
                    self.assertEqual(r_mut.status_code, 403, f"Expected 403 on {path}, got {r_mut.status_code}: {r_mut.text}")
                    self.assertIn("LEGACY_BENCHMARK_MUTATION_DISABLED_IN_ORCHESTRATOR_MODE", r_mut.text)
        finally:
            set_active_orchestrator_runtime(prev_rt)
            set_bench_service(prev_svc)
            if prev_iso is None:
                os.environ.pop("BENCHMARK_ISOLATED_TEST", None)
            else:
                os.environ["BENCHMARK_ISOLATED_TEST"] = prev_iso
            if prev_dbp is None:
                os.environ.pop("BENCHMARK_DB_PATH", None)
            else:
                os.environ["BENCHMARK_DB_PATH"] = prev_dbp


if __name__ == "__main__":
    unittest.main()
