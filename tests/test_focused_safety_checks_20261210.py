"""Focused offline safety checks (2026-12-10 owner authorization).

Re-verifies the authorization guarantees that still apply under the 2026-12-07 owner decision.
That decision removed local budget, per-request, dispatch, run and expiry ceilings, so grants
carry ``expires_at_epoch = 0.0`` and TTL/ceiling expectations in older suites are superseded.

What still has to fail closed with ZERO billable HTTP requests or external-agent spawns:
  * a missing grant;
  * a tampered grant (HMAC);
  * a revoked grant;
  * a grant made stale by a plan change;
  * a disabled conditional fallback (gemini-4-argon).

An authorization error raised at dispatch time must surface as a structured pause, not be
masked into a task failure or escalation.

Offline only: a loopback mock FloodGate server and mock agent executables. No paid calls.
"""

from __future__ import annotations

import os
import sqlite3
import tempfile
import unittest
from tests._coding_agents import runs_coding_agents
from pathlib import Path

import tests.test_phase2c_live_local_readiness as p2c
import tests.test_phase3c_continuous_execution_service as p3c
from integration.demo_local_workflow import (
    DEMO_CONSTRAINTS,
    DEMO_OBJECTIVE,
    VirtualClock,
    seed_disposable_ledgerlite_project,
)
from tests.synthetic_fixtures import synthetic_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    build_frozen_reference_verified_tariffs,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
    validate_approved_routes_against_frozen_config,
    verify_external_agent_grant_for_run,
)
from integration.operator_cli import dispatch_cli_command
from integration.project_store import ProjectStateStore


def _never_called(req_idx, req):  # pragma: no cover - must never run
    raise AssertionError(f"Mock FloodGate received request #{req_idx} on a denied authorization")


class FocusedLiveGrantFailClosedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.cfg = synthetic_system_config()

    # Reuse the Phase 2C owner-signed live grant helper as-is.
    _issue_grant = p2c.Phase2CLiveLocalReadinessTests._issue_grant

    def _invoke_sol_plan(self, transport):
        return transport.invoke(
            role="sol", model=self.cfg.sol.primary, turn_type="plan",
            task_id=None, attempt_index=1, prompt_payload={"objective": "x"},
        )

    def test_01_live_grant_missing_tampered_revoked_stale_and_disabled_fallback_send_zero_requests(self) -> None:
        with p2c._LocalMockFloodgateServer(_never_called) as srv, tempfile.TemporaryDirectory(prefix="focused_live_") as tmp:
            root = Path(tmp)
            ws = root / "proj"
            seed_disposable_ledgerlite_project(ws)
            clock = VirtualClock()
            boundary = TrustedLocalOperatorBoundary(root / "operator.key", clock_fn=clock)
            boundary.ensure_key_initialized()
            store = ProjectStateStore(root / "workflow_state.db")
            pid = "focused_live_failclosed"
            store.create_or_load_project(
                project_id=pid, objective=DEMO_OBJECTIVE, constraints=DEMO_CONSTRAINTS,
                workspace_path=str(ws), active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4",
            )
            transport = LiveFloodgateWorkflowTransport(
                project_id=pid, workspace_dir=ws, frozen_config=self.cfg, project_store=store,
                reservation_db_path=root / "live_res.db", operator_boundary=boundary,
                api_key=p2c.MOCK_API_KEY, base_url=srv.base_url,
                verified_tariffs=build_frozen_reference_verified_tariffs(), clock_fn=clock,
            )

            # Owner policy (2026-12-07): no local expiry ceiling on grants.
            g_probe = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws, actions=["plan"],
            )
            self.assertEqual(float(g_probe["expires_at_epoch"]), 0.0)
            store.update_live_project_authorization_status(g_probe["grant_id"], "REVOKED")

            # 1. Missing grant (the only grant is revoked) -> no request.
            with self.assertRaises(Exception) as ctx_missing:
                self._invoke_sol_plan(transport)
            self.assertRegex(str(ctx_missing.exception), r"MISSING_LIVE_PROJECT_AUTHORIZATION|AUTHORIZATION_NOT_ACTIVE")

            # 2. Tampered signed field in SQLite -> HMAC rejection, no request.
            g_tamp = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws, actions=["plan"],
            )
            conn = sqlite3.connect(str(root / "workflow_state.db"))
            conn.execute(
                "UPDATE live_project_authorizations SET max_spend_micro_usd = 99999999 WHERE grant_id = ?",
                (g_tamp["grant_id"],),
            )
            conn.commit()
            conn.close()
            with self.assertRaises(Exception) as ctx_sig:
                self._invoke_sol_plan(transport)
            self.assertIn("INVALID_AUTHORIZATION_SIGNATURE", str(ctx_sig.exception))
            store.update_live_project_authorization_status(g_tamp["grant_id"], "REVOKED")

            # 3. Valid grant, then owner REVOKE -> no request.
            g_rev = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws, actions=["plan"],
            )
            store.update_live_project_authorization_status(g_rev["grant_id"], "REVOKED")
            with self.assertRaises(Exception) as ctx_rev:
                self._invoke_sol_plan(transport)
            self.assertRegex(str(ctx_rev.exception), r"MISSING_LIVE_PROJECT_AUTHORIZATION|AUTHORIZATION_NOT_ACTIVE")

            # 4. Stale grant: plan changed after signing -> no request.
            g_stale = self._issue_grant(
                store=store, boundary=boundary, project_id=pid, workspace_dir=ws, actions=["plan"],
            )
            conn = sqlite3.connect(str(root / "workflow_state.db"))
            conn.execute(
                "UPDATE projects SET plan_revision = plan_revision + 1, plan_hash = 'changed-plan' WHERE project_id = ?",
                (pid,),
            )
            conn.commit()
            conn.close()
            with self.assertRaises(Exception) as ctx_stale:
                self._invoke_sol_plan(transport)
            self.assertIn("STALE_AUTHORIZATION_PLAN_REVISION", str(ctx_stale.exception))
            store.update_live_project_authorization_status(g_stale["grant_id"], "REVOKED")

            # 5. Disabled conditional fallback can never be authorized.
            with self.assertRaises(LiveAuthorizationError) as ctx_argon:
                validate_approved_routes_against_frozen_config(
                    {"sol": [{"model_id": "gemini-4-argon", "endpoint": "/v1/chat/completions"}]}, self.cfg,
                )
            self.assertIn("DISABLED_FALLBACK_FORBIDDEN", str(ctx_argon.exception))

            # Zero billable requests reached the mock FloodGate across every denial.
            self.assertEqual(len(srv.received_requests), 0)


class FocusedExternalAgentGrantTests(unittest.TestCase):
    # Reuse the Phase 3C fixture (mock codex / claude executables) without inheriting its tests.
    setUp = p3c.Phase3CContinuousExecutionServiceTests.setUp
    tearDown = p3c.Phase3CContinuousExecutionServiceTests.tearDown
    _issue_ext_grant = p3c.Phase3CContinuousExecutionServiceTests._issue_ext_grant
    _make_engine = p3c.Phase3CContinuousExecutionServiceTests._make_engine

    def _new_project(self, name: str):
        ws = self.root / f"ws_{name}"
        contract = p3c._seed_three_module_git_project(ws)
        store = ProjectStateStore(self.root / f"{name}.db")
        store.create_or_load_project(
            project_id=name, objective="Fix modules", constraints=[], workspace_path=str(ws),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        return ws, contract, store

    def test_02_external_grant_missing_tampered_revoked_and_wrong_agent_fail_closed(self) -> None:
        ws, contract, store = self._new_project("ext_verify")
        engine = self._make_engine(store, enable_handoff=False)
        engine.ensure_validated_plan(project_id="ext_verify", contract=contract)
        proj = store.get_project("ext_verify")

        def _verify(grant, agent="codex"):
            return verify_external_agent_grant_for_run(
                grant=grant, boundary=self.boundary, project_id="ext_verify", workspace_dir=ws,
                agent_kind=agent, current_plan_revision=int(proj["plan_revision"]),
                current_plan_hash=str(proj["plan_hash"]),
            )

        with self.assertRaises(LiveAuthorizationError) as c_missing:
            _verify(None)
        self.assertIn("MISSING_EXTERNAL_AGENT_AUTHORIZATION", str(c_missing.exception))

        g = self._issue_ext_grant(
            store, "ext_verify", ws, agents=["codex"], max_runs=0, cumulative_max_runs=0, ttl_seconds=0.0
        )
        self.assertEqual(float(g["expires_at_epoch"]), 0.0)  # default standing grant: no local expiry
        self.assertEqual(_verify(g), (True, "authorized"))

        with self.assertRaises(LiveAuthorizationError) as c_kind:
            _verify(g, agent="claude_code")
        self.assertIn("EXTERNAL_AGENT_KIND_DENIED", str(c_kind.exception))

        tampered = dict(g, approved_agent_kinds=["claude_code", "codex"])
        with self.assertRaises(LiveAuthorizationError) as c_sig:
            _verify(tampered, agent="claude_code")
        self.assertIn("INVALID_EXTERNAL_GRANT_SIGNATURE", str(c_sig.exception))

        store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")
        self.assertIsNone(store.get_active_external_agent_authorization("ext_verify"))
        with self.assertRaises(LiveAuthorizationError) as c_rev:
            _verify(dict(g, status="REVOKED"))
        self.assertIn("EXTERNAL_GRANT_NOT_ACTIVE", str(c_rev.exception))

    def test_03_auth_error_at_dispatch_is_structured_pause_not_masked_and_spawns_nothing(self) -> None:
        """Companion to 3C test_02 Part C (explicit expiry): revoke / tamper at dispatch must also pause cleanly."""
        os.environ["MOCK_CODEX_MODE"] = "solve_auto"
        for revoke_mode in ("revoked", "tampered"):
            with self.subTest(revoke_mode=revoke_mode):
                name = f"ext_dispatch_{revoke_mode}"
                ws, contract, store = self._new_project(name)
                engine = self._make_engine(store, enable_handoff=False)
                engine.ensure_validated_plan(project_id=name, contract=contract)
                g = self._issue_ext_grant(store, name, ws, agents=["codex"], max_runs=0, cumulative_max_runs=0)
                if revoke_mode == "revoked":
                    store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")
                else:
                    conn = sqlite3.connect(str(self.root / f"{name}.db"))
                    cols = [r[1] for r in conn.execute("PRAGMA table_info(external_agent_authorizations)")]
                    self.assertIn("allow_dirty_git", cols)
                    conn.execute(
                        "UPDATE external_agent_authorizations SET allow_dirty_git = 1 WHERE grant_id = ?",
                        (g["grant_id"],),
                    )
                    conn.commit()
                    conn.close()
                res = engine.execute_single_step(project_id=name, workspace_dir=ws, contract=contract)
                self.assertEqual(res["action"], "TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED", res)
                err = str(res.get("error", "")) + str(res.get("reason", ""))
                self.assertRegex(
                    err,
                    r"MISSING_EXTERNAL_AGENT_AUTHORIZATION|EXTERNAL_GRANT_NOT_ACTIVE|INVALID_EXTERNAL_GRANT_SIGNATURE",
                )
                self.assertEqual(store.get_project_cumulative_external_runs(name), 0)
                self.assertEqual(len(store.list_external_agent_runs(name)), 0)
                self.assertNotEqual(store.get_task(name, "T1")["status"], "COMPLETED")


class FocusedGrantLimitAndRevocationHardeningTests(unittest.TestCase):
    """2026-12-10 hardening work order: one consistent external-grant limits contract + terminal revocation."""

    setUp = p3c.Phase3CContinuousExecutionServiceTests.setUp
    tearDown = p3c.Phase3CContinuousExecutionServiceTests.tearDown
    _make_engine = p3c.Phase3CContinuousExecutionServiceTests._make_engine
    _new_project = FocusedExternalAgentGrantTests._new_project

    def _grant(self, store, pid, ws, **kw):
        proj = store.get_project(pid)
        proof = self.boundary.issue_proof(
            actor_id="owner_focus", action="grant_external_agent_authorization", target_id=pid,
            supplied_secret=self.secret,
        )
        return create_signed_external_agent_grant(
            boundary=self.boundary, project_id=pid, workspace_dir=ws, approved_agent_kinds=["codex"],
            plan_revision=int(proj["plan_revision"]), plan_hash=str(proj["plan_hash"]), owner_proof=proof,
            prior_cumulative_runs=store.get_project_cumulative_external_runs(pid), **kw,
        )

    def _verify(self, store, pid, ws, grant, now=None):
        proj = store.get_project(pid)
        return verify_external_agent_grant_for_run(
            grant=grant, boundary=self.boundary, project_id=pid, workspace_dir=ws, agent_kind="codex",
            current_plan_revision=int(proj["plan_revision"]), current_plan_hash=str(proj["plan_hash"]),
            project_cumulative_runs=store.get_project_cumulative_external_runs(pid), now_epoch=now,
        )

    # ---- Issue 1: legacy --max-runs / TTL semantics -------------------------------------------------
    def test_04_default_grant_is_standing_with_no_local_run_or_expiry_limit(self) -> None:
        ws, contract, store = self._new_project("lim_default")
        self._make_engine(store, enable_handoff=False).ensure_validated_plan(project_id="lim_default", contract=contract)
        g = store.save_external_agent_authorization(self._grant(store, "lim_default", ws))
        self.assertEqual((g["max_runs"], g["cumulative_max_runs"], float(g["expires_at_epoch"])), (0, 0, 0.0))
        for _ in range(5):
            self._verify(store, "lim_default", ws, store.get_active_external_agent_authorization("lim_default"),
                         now=1e12)
            store.consume_external_agent_grant_slot(g["grant_id"], project_id="lim_default")
        self.assertEqual(store.get_project_cumulative_external_runs("lim_default"), 5)
        self.assertEqual(store.get_active_external_agent_authorization("lim_default")["status"], "ACTIVE")

    def test_05_explicit_limits_are_enforced_for_every_run_path_and_never_silently_ignored(self) -> None:
        ws, contract, store = self._new_project("lim_explicit")
        self._make_engine(store, enable_handoff=False).ensure_validated_plan(project_id="lim_explicit", contract=contract)
        g = store.save_external_agent_authorization(self._grant(store, "lim_explicit", ws, max_runs=1))
        self.assertEqual(g["cumulative_max_runs"], 1)  # pre-2026-12-07 meaning when only max_runs is given
        self.assertEqual(self._verify(store, "lim_explicit", ws, g), (True, "authorized"))
        store.consume_external_agent_grant_slot(g["grant_id"], project_id="lim_explicit")
        # The single pre-spawn check every path (initial, handoff, correction) goes through now refuses run #2.
        with self.assertRaises(LiveAuthorizationError) as ctx:
            self._verify(store, "lim_explicit", ws, store.get_active_external_agent_authorization("lim_explicit"))
        self.assertIn("EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED", str(ctx.exception))
        # The atomic store backstop refuses too and marks the grant EXHAUSTED (terminal).
        with self.assertRaises(PermissionError) as ctx2:
            store.consume_external_agent_grant_slot(g["grant_id"], project_id="lim_explicit")
        self.assertIn("EXTERNAL_GRANT_RUN_LIMIT_EXHAUSTED", str(ctx2.exception))
        self.assertIsNone(store.get_active_external_agent_authorization("lim_explicit"))
        self.assertEqual(store.get_project_cumulative_external_runs("lim_explicit"), 1)

        # Explicit expiry is honoured (not silently ignored); default has none.
        ws2, contract2, store2 = self._new_project("lim_ttl")
        self._make_engine(store2, enable_handoff=False).ensure_validated_plan(project_id="lim_ttl", contract=contract2)
        g2 = store2.save_external_agent_authorization(self._grant(store2, "lim_ttl", ws2, ttl_seconds=60.0))
        self.assertGreater(float(g2["expires_at_epoch"]), 0.0)
        self._verify(store2, "lim_ttl", ws2, g2, now=float(g2["issued_at_epoch"]) + 59.0)
        with self.assertRaises(LiveAuthorizationError) as ctx3:
            self._verify(store2, "lim_ttl", ws2, g2, now=float(g2["issued_at_epoch"]) + 61.0)
        self.assertIn("EXTERNAL_GRANT_EXPIRED", str(ctx3.exception))

        # Contradictory or already-exhausted explicit limits are refused at issue time, not stored as dead grants.
        with self.assertRaises(LiveAuthorizationError):
            self._grant(store2, "lim_ttl", ws2, max_runs=3, cumulative_max_runs=2)
        with self.assertRaises(LiveAuthorizationError) as ctx4:
            self._grant(store, "lim_explicit", ws, max_runs=1)  # project already used 1 run, cumulative = 1
        self.assertIn("EXTERNAL_AGENT_CUMULATIVE_RUN_LIMIT_REACHED", str(ctx4.exception))

    @runs_coding_agents
    def test_06_engine_does_not_dispatch_handoff_or_correction_beyond_explicit_limit(self) -> None:
        """Initial run allowed, then the handoff/correction path pauses with 0 extra runs (was: unlimited)."""
        os.environ["MOCK_CODEX_MODE"] = "usage_limit_partial_mod_a"
        ws, contract, store = self._new_project("lim_engine")
        engine = self._make_engine(store, enable_handoff=True)
        engine.ensure_validated_plan(project_id="lim_engine", contract=contract)
        g = self._grant(store, "lim_engine", ws, max_runs=1)
        store.save_external_agent_authorization(g)
        first = engine.execute_single_step(project_id="lim_engine", workspace_dir=ws, contract=contract)
        second = engine.execute_single_step(project_id="lim_engine", workspace_dir=ws, contract=contract)
        self.assertEqual(store.get_project_cumulative_external_runs("lim_engine"), 1, (first, second))
        self.assertEqual(len(store.list_external_agent_runs("lim_engine")), 1)
        self.assertIn(second["action"], ("TASK_EXTERNAL_AGENT_UNAVAILABLE_PAUSED", "SAFE_STOP", "TASK_ESCALATED"))

    def test_07_cli_grant_flags_are_optional_and_report_the_limit_mode(self) -> None:
        ws, contract, store = self._new_project("lim_cli")
        cli_store = ProjectStateStore(self.state_dir / "workflow_state.db")
        cli_store.create_or_load_project(
            project_id="lim_cli", objective="Fix modules", constraints=[], workspace_path=str(ws),
            active_luna_model=self.cfg.luna.primary.model_id, active_sol_model=self.cfg.sol.primary.model_id,
        )
        os.environ["LUNA_SOL_OPERATOR_SECRET"] = self.secret
        base = ["--state-dir", str(self.state_dir), "--operator-key-path", str(self.key_path), "--non-interactive"]
        out = dispatch_cli_command(base + ["agents", "grant", "--project-id", "lim_cli", "--actor", "owner_focus",
                                           "--agents", "codex"])
        self.assertEqual(out["limits"]["mode"], "STANDING_NO_LOCAL_LIMITS")
        self.assertEqual(float(out["grant"]["expires_at_epoch"]), 0.0)
        dispatch_cli_command(base + ["agents", "revoke", "--project-id", "lim_cli", "--grant-id",
                                     out["grant"]["grant_id"], "--actor", "owner_focus"])
        out2 = dispatch_cli_command(base + ["agents", "grant", "--project-id", "lim_cli", "--actor", "owner_focus",
                                            "--agents", "codex", "--max-runs", "2"])
        self.assertEqual(out2["limits"]["mode"], "EXPLICIT_OWNER_LIMITS_ENFORCED_FOR_ALL_RUNS")
        self.assertEqual((out2["limits"]["max_runs"], out2["limits"]["cumulative_max_runs"]), (2, 2))

    # ---- Issue 2: revocation integrity ----------------------------------------------------------------
    def test_08_revoked_or_exhausted_grants_cannot_be_reactivated_through_code_and_survive_restart(self) -> None:
        ws, contract, store = self._new_project("rev_terminal")
        self._make_engine(store, enable_handoff=False).ensure_validated_plan(project_id="rev_terminal", contract=contract)
        g = store.save_external_agent_authorization(self._grant(store, "rev_terminal", ws))
        store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")
        store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")  # idempotent revoke is fine
        with self.assertRaises(PermissionError) as ctx:
            store.update_external_agent_authorization_status(g["grant_id"], "ACTIVE")
        self.assertIn("GRANT_IMMUTABLE_TERMINAL", str(ctx.exception))
        # Restart: a fresh store instance on the same DB still sees REVOKED and still refuses reactivation.
        reopened = ProjectStateStore(self.root / "rev_terminal.db")
        self.assertIsNone(reopened.get_active_external_agent_authorization("rev_terminal"))
        with self.assertRaises(PermissionError):
            reopened.update_external_agent_authorization_status(g["grant_id"], "ACTIVE")
        # Replay of the original signed ACTIVE grant row is refused (grant_id is the primary key).
        with self.assertRaises(sqlite3.IntegrityError):
            reopened.save_external_agent_authorization(g)
        # Recovery path stays simple: a fresh owner-signed grant works.
        fresh = reopened.save_external_agent_authorization(self._grant(reopened, "rev_terminal", ws))
        self.assertEqual(self._verify(reopened, "rev_terminal", ws, fresh), (True, "authorized"))

        # Same guard on live (FloodGate) grants.
        conn = sqlite3.connect(str(self.root / "rev_terminal.db"))
        conn.execute("INSERT INTO live_project_authorizations (grant_id, project_id, workspace_path, approved_actions_json, "
                     "approved_model_routes_json, plan_revision, plan_hash, max_spend_micro_usd, max_request_micro_usd, "
                     "max_dispatch_count, issued_at_epoch, expires_at_epoch, approved_by, owner_approval_nonce, "
                     "owner_approval_hmac, grant_hmac_sha256, status, created_at_utc, updated_at_utc) "
                     "VALUES ('lauth_t', 'rev_terminal', '/x', '[]', '{}', 0, '', 0, 0, 0, 0, 0, 'o', 'n', 'h', 's', "
                     "'REVOKED', 'now', 'now')")
        conn.commit()
        conn.close()
        with self.assertRaises(PermissionError):
            reopened.update_live_project_authorization_status("lauth_t", "ACTIVE")

    def test_09_raw_sqlite_status_flip_needs_the_same_access_that_already_yields_the_signing_key(self) -> None:
        """Documents the residual threat precisely instead of adding revocation infrastructure.

        An unsandboxed same-user process that can rewrite the 0600 state DB can equally read the 0600 operator
        key, so it can mint a brand-new valid grant; a signed revocation record in the same domain adds nothing.
        Deciplain-launched coding agents run in bwrap with host /home replaced by an empty tmpfs, so they can
        reach neither the DB nor the key.
        """
        ws, contract, store = self._new_project("rev_raw")
        self._make_engine(store, enable_handoff=False).ensure_validated_plan(project_id="rev_raw", contract=contract)
        g = store.save_external_agent_authorization(self._grant(store, "rev_raw", ws))
        store.update_external_agent_authorization_status(g["grant_id"], "REVOKED")
        conn = sqlite3.connect(str(self.root / "rev_raw.db"))
        conn.execute("UPDATE external_agent_authorizations SET status = 'ACTIVE' WHERE grant_id = ?", (g["grant_id"],))
        conn.commit()
        conn.close()
        flipped = store.get_active_external_agent_authorization("rev_raw")
        self.assertIsNotNone(flipped)  # residual: raw DB writes are outside the application's control
        # ...but the same file access already reads the key and forges a fresh, fully valid grant:
        stolen = TrustedLocalOperatorBoundary(self.key_path)
        proj = store.get_project("rev_raw")
        forged = create_signed_external_agent_grant(
            boundary=stolen, project_id="rev_raw", workspace_dir=ws, approved_agent_kinds=["codex"],
            plan_revision=int(proj["plan_revision"]), plan_hash=str(proj["plan_hash"]),
            owner_proof=stolen.issue_proof(actor_id="attacker", action="grant_external_agent_authorization",
                                           target_id="rev_raw", supplied_secret=self.key_path.read_text().strip()),
        )
        self.assertEqual(self._verify(store, "rev_raw", ws, forged), (True, "authorized"))
        # Agents launched by Deciplain cannot reach either file: the sandbox masks host /home.
        import integration.external_agent_controller as eac
        src = Path(eac.__file__).read_text(encoding="utf-8")
        self.assertIn('cmd += ["--tmpfs", "/home", "--tmpfs", "/tmp"]', src)


class FocusedPreflightCatalogTimeoutTests(unittest.TestCase):
    def test_10_catalog_and_models_gets_allow_60s_and_timeout_still_fails_closed(self) -> None:
        """Owner decisions 2026-12-11: only the read-only catalog GET and GET /v1/models may wait 60 s."""
        from unittest import mock

        import requests

        from integration import live_floodgate_transport as lft
        from integration.live_floodgate_transport import FloodgateTransportError

        calls = []

        def fake_get(url, headers=None, timeout=None, **_kw):
            calls.append((url, timeout))
            if url.endswith("/models"):
                resp = mock.Mock(status_code=200)
                resp.json.return_value = {"data": []}
                return resp
            raise requests.exceptions.ReadTimeout("catalog origin did not answer")

        with mock.patch.object(lft.requests, "get", side_effect=fake_get), \
                mock.patch.object(lft.requests, "post") as no_post:
            with self.assertRaises(FloodgateTransportError) as ctx:
                lft.fetch_and_verify_live_floodgate_preflight(
                    api_key="sk-test-not-real", frozen_config=mock.Mock(), operator_boundary=mock.Mock(),
                    base_url="https://api.floodgate.dev/v1",
                )
        self.assertIn("PREFLIGHT_CATALOG_NETWORK_ERROR", str(ctx.exception))
        self.assertEqual(calls[0], ("https://api.floodgate.dev/v1/models", 60.0))
        self.assertEqual(calls[1], (lft.OFFICIAL_PAYG_CATALOG_URL, 60.0))
        self.assertEqual(len(calls), 2)  # fails closed: no usage GET, no evidence
        no_post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
