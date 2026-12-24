"""Portability foundation: Deciplain starts and runs safely without the owner's computer, benchmark archive or keys.

Covers integration/runtime_config.py (operational role configuration, migration, signatures, credential binding),
provider binding in grants (integration/live_project_auth.py), backend/doctor.py, the launcher's browser choice and
the folder dialog fallback. Offline: no network, no real keyring, no real AI provider, no paid request.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
from typing import Any, Dict, List, Optional
import unittest
from tests._private_files import assert_private
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.kde_keyring import MemoryKeyringBackend
from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from integration import runtime_config as rc
from integration.freeze_selection import MANIFEST_PATH, REPO_DIR
from integration.frozen_config import load_frozen_system_config
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    canonical_grant_signing_fields,
    create_signed_live_project_grant,
    create_signed_project_execution_policy,
    verify_live_authorization_for_dispatch,
)
from integration.project_store import ProjectStateStore

ARCHIVE = MANIFEST_PATH.is_file() and (REPO_DIR / "RECOMMENDED_SYSTEM_CONFIG.json").is_file()
NO_ARCHIVE = mock.patch.object(rc, "_legacy_frozen_config", return_value=None)  # as in the public source tree


def assert_ready_except_unbuilt_interface(tc: unittest.TestCase, rep: Dict[str, Any]) -> None:
    """Nothing blocks starting except, in a source tree, an interface that has not been built yet; and the report says so."""
    blocking = {c["id"] for c in rep["checks"] if c["status"] in ("missing", "error") and c["area"] == "application"}
    tc.assertLessEqual(blocking, {"frontend"}, rep["checks"])
    tc.assertEqual(rep["ready_to_start"], not blocking)
    tc.assertEqual("frontend" in blocking, not (REPO_DIR / "frontend" / "dist" / "index.html").is_file())


def _profile(pid: str, base_url: str, *, adapter: str = "openai_chat", source: str = "keyring",
             env_var: Optional[str] = None, bound: Optional[str] = "same") -> Dict[str, Any]:
    cred: Dict[str, Any] = {"source": source, "required": source != "none"}
    if env_var:
        cred["env_var"] = env_var
    if bound == "same":
        cred["bound_origin"] = rc.endpoint_origin(base_url)
    elif bound:
        cred["bound_origin"] = bound
    return {"id": pid, "label": pid.title(), "adapter": adapter, "base_url": base_url, "credential": cred}


def _model(mid: str, **kw: Any) -> Dict[str, Any]:
    # No endpoint: each protocol has its own fixed path (the provider address carries any version prefix).
    d = {"model_id": mid, "max_output_tokens_oneshot": 8192,
         "max_output_tokens_correction": 16384, "timeouts_seconds": {"connect": 30}}
    d.update(kw)
    return d


class _Base(unittest.TestCase):
    def setUp(self) -> None:
        self._td = tempfile.TemporaryDirectory(prefix="portability_")
        self.root = Path(self._td.name)
        self.state = self.root / "state"
        self.state.mkdir(mode=0o700)
        self.boundary = TrustedLocalOperatorBoundary(key_path=self.state / "operator.key")
        self.boundary.ensure_key_initialized()

    def tearDown(self) -> None:
        self._td.cleanup()

    def _write(self, doc: Dict[str, Any]) -> Path:
        return rc.write_operational_config(self.state, doc, boundary=self.boundary)


class FreshInstallationTests(_Base):
    def test_a_fresh_installation_starts_with_both_roles_not_configured(self) -> None:
        with NO_ARCHIVE:
            rt = OrchestratorRuntime(state_root=self.state, keyring=MemoryKeyringBackend(), auto_preflight_enabled=False)
        self.assertEqual(rt.operational_config.origin, "not_configured")
        for role in ("luna", "sol"):
            self.assertFalse(rt.operational_config.role_configured(role))
            self.assertEqual(rt.frozen_config.get_role(role).enabled_route_chain(), ())
        codes = [d["code"] for d in rt.operational_config.diagnostics]
        self.assertIn("ROLES_NOT_CONFIGURED", codes)
        # product safety settings are fixed in code, not taken from any file
        cfg = rt.frozen_config
        self.assertFalse(cfg.unsupervised_production_execution_allowed)
        self.assertTrue(cfg.safe_stop_on_no_qualified_fallback)
        self.assertFalse(cfg.manual_patch_repair_allowed)
        self.assertEqual(cfg.max_correction_turns, 1)
        self.assertFalse(cfg.paid_benchmark_dispatch_allowed)

    def test_a_new_installation_writes_nothing_into_its_source_folder(self) -> None:
        from tests.synthetic_fixtures import private_benchmark

        # The archive service is private benchmark tooling: this test skips in the public copy.
        BenchmarkService = private_benchmark("backend.service").BenchmarkService

        src = self.root / "install"
        src.mkdir()
        cwd = os.getcwd()
        env = {k: v for k, v in os.environ.items() if k not in ("BENCHMARK_DB_PATH", "BENCHMARK_ISOLATED_TEST")}
        env.update({"HOME": str(self.root / "home"), "XDG_STATE_HOME": str(self.root / "xdg")})
        try:
            os.chdir(src)
            with mock.patch.dict(os.environ, env, clear=True):
                svc = BenchmarkService()
        finally:
            os.chdir(cwd)
        self.assertEqual(list(src.iterdir()), [])
        self.assertEqual(Path(svc.config.db_path), self.root / "xdg" / "deciplain" / "benchmark" / "benchmark.db")
        # an existing archive in the working folder is still the one used (owner installation)
        (src / "benchmark.db").write_bytes(b"")
        try:
            os.chdir(src)
            with mock.patch.dict(os.environ, env, clear=True), mock.patch("backend.service.BenchmarkDB") as db:
                svc = BenchmarkService()
        finally:
            os.chdir(cwd)
        self.assertEqual(svc.config.db_path, "benchmark.db")
        db.assert_called_once_with("benchmark.db")

    def test_projects_and_their_policies_work_before_any_provider_is_chosen(self) -> None:
        with NO_ARCHIVE:
            op = rc.load_operational_config(self.state)
        ws = self.root / "ws"
        ws.mkdir()
        store = ProjectStateStore(self.state / "projects" / "p1" / "orchestrator.db", enable_orchestrator_v2_schema=True)
        store.create_or_load_project(project_id="p1", objective="", constraints=[], workspace_path=str(ws),
                                     active_luna_model=op.system.luna.primary.model_id, active_sol_model=op.system.sol.primary.model_id)
        proof = self.boundary.issue_proof(actor_id="local_owner", action="create_project_execution_policy", target_id="p1")
        pol = create_signed_project_execution_policy(boundary=self.boundary, frozen_config=op.system, project_id="p1",
                                                     workspace_dir=ws, approved_actions=["conversation", "plan"], owner_proof=proof)
        self.assertEqual(pol["status"], "ACTIVE")
        # ...but nothing that calls a model can be authorized: there is no route to authorize
        proj = store.get_project("p1")
        with self.assertRaises(LiveAuthorizationError):
            create_signed_live_project_grant(
                boundary=self.boundary, frozen_config=op.system, project_id="p1", workspace_dir=ws, approved_actions=["conversation"],
                approved_model_routes=None, plan_revision=proj["plan_revision"], plan_hash=proj["plan_hash"],
                owner_proof=self.boundary.issue_proof(actor_id="local_owner", action="grant_live_project_authorization", target_id="p1"))

    def test_the_api_serves_a_fresh_installation_and_reports_what_is_missing(self) -> None:
        with NO_ARCHIVE:
            rt = OrchestratorRuntime(state_root=self.state, keyring=MemoryKeyringBackend(), auto_preflight_enabled=False,
                                     allow_testclient=True)
        app = FastAPI()
        app.include_router(create_orchestrator_router(lambda: rt))
        client = TestClient(app, base_url="http://127.0.0.1:8788")
        h = {"Origin": "http://127.0.0.1:8788", "Sec-Fetch-Site": "same-origin"}
        tok, _ = rt.session_manager.issue_unlock_token(ttl_seconds=60.0)
        self.assertEqual(client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok}, headers=h).status_code, 200)
        with mock.patch.dict(os.environ, {"FLOODGATE_API_KEY": "sk-never-shown-1234567890abcdef"}):
            r = client.get("/api/orchestrator/system/diagnostics", headers=h)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertNotIn("sk-never-shown", r.text)
        body = r.json()
        assert_ready_except_unbuilt_interface(self, body)
        self.assertFalse(body["intelligence"]["roles"]["sol"]["configured"])
        with mock.patch("integration.freeze_selection.MANIFEST_PATH", self.root / "absent.json"):
            f = client.get("/api/orchestrator/freeze", headers=h)
        self.assertEqual(f.status_code, 200, f.text)
        self.assertEqual(f.json()["archive_present"], False)


class OperationalConfigTests(_Base):
    def _doc(self, **roles: Any) -> Dict[str, Any]:
        return {"schema": rc.SCHEMA, "origin": "user_configuration",
                "providers": [_profile("openrouter", "https://openrouter.ai/api/v1"),
                              _profile("ollama", "http://127.0.0.1:11434/v1", source="none")],
                "roles": roles or {"luna": {"provider": "ollama", "primary": _model("qwen3:8b")},
                                   "sol": {"provider": "openrouter", "primary": _model("z-ai/glm-5.4")}}}

    def test_a_signed_configuration_fills_the_roles_with_the_chosen_providers(self) -> None:
        self._write(self._doc())
        op = rc.load_operational_config(self.state)
        self.assertEqual(op.origin, "user_configuration")
        self.assertEqual(op.system.sol.primary.model_id, "z-ai/glm-5.4")
        self.assertEqual(op.system.sol.primary.provider_binding, "openrouter@https://openrouter.ai")
        self.assertEqual(op.system.luna.primary.provider_binding, "ollama@http://127.0.0.1:11434")
        summary = op.summary()
        self.assertTrue(summary["roles"]["luna"]["experimental"])  # local providers are labelled experimental
        self.assertTrue(summary["roles"]["sol"]["live_transport_available"])  # Phase 2: the provider engine calls it
        self.assertNotIn("ADAPTER_NOT_AVAILABLE_YET", [d["code"] for d in op.diagnostics])
        self.assertEqual(op.system.sol.primary.endpoint, "/chat/completions")
        assert_private(self, rc.config_path(self.state), 0o600)

    def test_an_edited_or_copied_configuration_is_not_trusted(self) -> None:
        path = self._write(self._doc())
        doc = json.loads(path.read_text())
        doc["providers"][0]["base_url"] = "https://attacker.example/v1"
        doc["providers"][0]["credential"]["bound_origin"] = "https://attacker.example"
        path.write_text(json.dumps(doc))
        op = rc.load_operational_config(self.state, legacy_frozen_fallback=False)
        self.assertEqual(op.origin, "not_configured")
        self.assertEqual(op.diagnostics[0]["code"], "CONFIG_SIGNATURE_INVALID")
        # a correctly signed file copied to another installation (other operator key) is not trusted either
        other = self.root / "other"
        other.mkdir()
        TrustedLocalOperatorBoundary(key_path=other / "operator.key").ensure_key_initialized()
        good = self._write(self._doc())
        (other / "config").mkdir()
        shutil.copy(good, rc.config_path(other))
        self.assertEqual(rc.load_operational_config(other, legacy_frozen_fallback=False).origin, "not_configured")

    def test_keys_never_go_into_the_configuration_or_an_export(self) -> None:
        bad = self._doc()
        bad["providers"][0]["credential"]["api_key"] = "abc123secretvalue"
        with self.assertRaises(rc.RuntimeConfigError):
            self._write(bad)
        bad = self._doc()
        bad["providers"][0]["label"] = "sk-proj-abcdefghijklmnop1234"
        with self.assertRaises(rc.RuntimeConfigError):
            self._write(bad)
        self._write(self._doc())
        exported = rc.export_settings(rc.load_operational_config(self.state))
        text = json.dumps(exported)
        self.assertNotIn("signature", text)
        self.assertNotIn("bound_origin", text)

    def test_provider_addresses_are_checked(self) -> None:
        self.assertEqual(rc.endpoint_origin("https://API.example.com:443/v1/"), "https://api.example.com")
        self.assertEqual(rc.endpoint_origin("http://localhost:11434/v1"), "http://localhost:11434")
        for bad in ("http://api.example.com/v1", "https://user:pw@api.example.com", "https://api.example.com/v1?x=1",
                    "ftp://api.example.com", "https://", "https://api.example.com/v1 #"):
            with self.assertRaises(rc.RuntimeConfigError, msg=bad):
                rc.endpoint_origin(bad)

    def test_unknown_adapters_roles_and_missing_key_sources_are_refused(self) -> None:
        for mutate in (lambda d: d["providers"][0].update(adapter="magic"),
                       lambda d: d["roles"].update(boss={"provider": "ollama", "primary": _model("x")}),
                       lambda d: d["providers"][0]["credential"].update(source="none", required=True),
                       lambda d: d["roles"]["sol"].update(provider="nobody")):
            doc = self._doc()
            mutate(doc)
            with self.assertRaises(rc.RuntimeConfigError):
                rc.validate_document(doc)

    def test_live_conversation_routes_each_role_to_its_own_provider(self) -> None:
        # Phase 1 refused these providers ("cannot call yet"); Phase 2 routes each request to the provider its route is
        # bound to (tests/test_provider_engine.py covers the protocols themselves against local mock servers).
        from types import SimpleNamespace

        from backend.orchestrator_server import create_orchestrator_runtime_from_state_root
        from integration.provider_transport import RoleRoutedTransport

        self._write(self._doc())
        rt = create_orchestrator_runtime_from_state_root(self.state, keyring=MemoryKeyringBackend(),
                                                         enable_live_conversation=True)
        self.assertTrue(rt.live_conversation_enabled)
        t = rt.transport_factory(SimpleNamespace(project_id="p", workspace_path=self.root), None)
        self.assertIsInstance(t, RoleRoutedTransport)
        self.assertEqual(t.transport_for(rt.frozen_config.sol.primary).__class__.__name__, "ProviderWorkflowTransport")


@unittest.skipUnless(ARCHIVE, "needs the owner's benchmark archive (not part of the public source tree)")
class OwnerMigrationTests(_Base):
    def setUp(self) -> None:
        super().setUp()
        (self.state / "project_registry.json").write_text("{}")  # an existing installation

    def test_migration_keeps_exactly_the_frozen_routing_and_only_adds_files(self) -> None:
        before = sorted(p.relative_to(self.state).as_posix() for p in self.state.rglob("*"))
        frozen = load_frozen_system_config()
        plan = rc.plan_legacy_migration(self.state)
        self.assertEqual(plan["action"], "write")
        self.assertEqual(sorted(p.relative_to(self.state).as_posix() for p in self.state.rglob("*")), before)  # plan writes nothing
        res = rc.migrate_legacy_installation(self.state, boundary=self.boundary)
        self.assertTrue(res["migrated"])
        after = sorted(p.relative_to(self.state).as_posix() for p in self.state.rglob("*"))
        self.assertEqual(sorted(set(after) - set(before)), ["config", "config/intelligence.json", "config/migrations.jsonl"])
        op = rc.load_operational_config(self.state)
        self.assertEqual(op.origin, "migrated_from_frozen_selection")
        for role in ("luna", "sol"):
            self.assertEqual(op.system.get_role(role).primary, frozen.get_role(role).primary)
            self.assertEqual(op.system.get_role(role).fallback, frozen.get_role(role).fallback)
            self.assertEqual(op.system.get_role(role).conditional_fallback_candidate, frozen.get_role(role).conditional_fallback_candidate)
        self.assertEqual(op.system.g1_actions, frozen.g1_actions)
        self.assertEqual(op.system.max_correction_turns, frozen.max_correction_turns)
        self.assertEqual(op.system.qualification_limitations, frozen.qualification_limitations)
        self.assertEqual(rc.migrate_legacy_installation(self.state, boundary=self.boundary), {"migrated": False, "reason": "ALREADY_CONFIGURED"})
        # undo: delete the one file, and the installation reads the frozen selection again, as before
        rc.config_path(self.state).unlink()
        self.assertEqual(rc.load_operational_config(self.state).origin, "legacy_frozen_selection")

    def test_product_safety_constants_equal_the_frozen_selection(self) -> None:
        frozen = load_frozen_system_config()
        self.assertEqual(rc.SAFETY_G1_ACTIONS, frozen.g1_actions)
        self.assertEqual(rc.SAFETY_MAX_CORRECTION_TURNS, frozen.max_correction_turns)
        self.assertEqual(rc.NO_QUALIFIED_FALLBACK_POLICY, frozen.sol.no_qualified_fallback_policy)

    def test_a_fresh_state_folder_is_never_migrated(self) -> None:
        fresh = self.root / "fresh"
        fresh.mkdir()
        self.assertEqual(rc.plan_legacy_migration(fresh)["reason"], "FRESH_INSTALLATION")


@unittest.skipUnless(ARCHIVE, "needs the owner's benchmark archive (not part of the public source tree)")
class ProviderBindingTests(_Base):
    """A model or provider change never silently extends an existing authorization to another endpoint."""

    def setUp(self) -> None:
        super().setUp()
        (self.state / "project_registry.json").write_text("{}")
        rc.migrate_legacy_installation(self.state, boundary=self.boundary)
        self.ws = self.root / "ws"
        self.ws.mkdir()
        self.store = ProjectStateStore(self.state / "projects" / "p" / "orchestrator.db", enable_orchestrator_v2_schema=True)
        self.store.create_or_load_project(project_id="p", objective="", constraints=[], workspace_path=str(self.ws),
                                          active_luna_model="deepseek-v4.1-flash", active_sol_model="glm-5.4")
        self.proj = self.store.get_project("p")

    def _grant(self, cfg: Any) -> Dict[str, Any]:
        return create_signed_live_project_grant(
            boundary=self.boundary, frozen_config=cfg, project_id="p", workspace_dir=self.ws, approved_actions=["conversation"],
            approved_model_routes=None, plan_revision=self.proj["plan_revision"], plan_hash=self.proj["plan_hash"],
            owner_proof=self.boundary.issue_proof(actor_id="local_owner", action="grant_live_project_authorization", target_id="p"))

    def _dispatch(self, grant: Dict[str, Any], cfg: Any, model_id: str = "glm-5.4") -> Any:
        return verify_live_authorization_for_dispatch(
            grant=grant, boundary=self.boundary, frozen_config=cfg, project_id="p", workspace_dir=self.ws, action="conversation",
            role="sol", model_id=model_id, endpoint="/v1/chat/completions", current_plan_revision=self.proj["plan_revision"],
            current_plan_hash=self.proj["plan_hash"], worst_case_micro_usd=0, current_effective_liability_micro_usd=0)

    def _reconfigure_sol(self, profile: Dict[str, Any]) -> Any:
        doc = json.loads(rc.config_path(self.state).read_text())
        doc.pop("signature")
        doc["origin"] = "user_configuration"
        doc["providers"].append(profile)
        doc["roles"]["sol"]["provider"] = profile["id"]
        self._write(doc)
        return rc.load_operational_config(self.state).system

    def test_grants_signed_before_provider_profiles_keep_working_unchanged(self) -> None:
        legacy_grant = self._grant(load_frozen_system_config())  # as signed by the earlier version
        self.assertNotIn("provider_binding", json.dumps(canonical_grant_signing_fields(legacy_grant)))
        migrated = rc.load_operational_config(self.state).system
        self.assertEqual(self._dispatch(legacy_grant, migrated), (True, "authorized"))

    def test_the_same_model_on_another_provider_needs_a_new_authorization(self) -> None:
        legacy_grant = self._grant(rc.load_operational_config(self.state).system)
        moved = self._reconfigure_sol(_profile("openrouter", "https://openrouter.ai/api/v1", adapter="floodgate"))
        self.assertEqual(moved.sol.primary.model_id, "glm-5.4")  # same model id...
        with self.assertRaises(LiveAuthorizationError) as ctx:
            self._dispatch(legacy_grant, moved)  # ...but a different endpoint: refused
        self.assertIn("PROVIDER_BINDING_MISMATCH", str(ctx.exception))
        new_grant = self._grant(moved)  # the owner authorizes the new provider explicitly
        self.assertIn("openrouter@https://openrouter.ai", json.dumps(canonical_grant_signing_fields(new_grant)))
        self.assertEqual(self._dispatch(new_grant, moved), (True, "authorized"))
        tampered = json.loads(json.dumps(new_grant))
        for r in tampered["approved_model_routes"]["sol"]:
            r["provider_binding"] = "evil@https://evil.example"
        with self.assertRaises(LiveAuthorizationError):
            self._dispatch(tampered, moved)


class CredentialBindingTests(_Base):
    def _prof(self, **kw: Any) -> Dict[str, Any]:
        return rc._validate_profile(_profile("acme", "https://api.acme.example/v1", **kw))

    def test_a_key_is_released_only_for_the_address_it_was_given_for(self) -> None:
        kr = MemoryKeyringBackend()
        prof = self._prof()
        kr.store_provider_credential(state_root=self.state, provider=prof["credential"]["keyring_id"], secret_value="secret-acme-1",
                                     endpoint_origin=prof["origin"])
        self.assertEqual(rc.resolve_profile_credential(prof, state_root=self.state, keyring=kr), ("secret-acme-1", "keyring"))
        moved = rc._validate_profile(_profile("acme", "https://api.elsewhere.example/v1", bound="https://api.acme.example"))
        self.assertEqual(rc.resolve_profile_credential(moved, state_root=self.state, keyring=kr), (None, "endpoint_changed"))
        rebound = rc._validate_profile(_profile("acme", "https://api.elsewhere.example/v1"))  # confirmed for the new address
        self.assertEqual(rc.resolve_profile_credential(rebound, state_root=self.state, keyring=kr), (None, "not_configured"))

    def test_environment_keys_come_only_from_the_variable_the_owner_named(self) -> None:
        prof = self._prof(source="environment", env_var="ACME_API_KEY")
        env = {"ACME_API_KEY": "from-env", "OPENAI_API_KEY": "other"}
        self.assertEqual(rc.resolve_profile_credential(prof, state_root=self.state, environ=env), ("from-env", "environment"))
        self.assertEqual(rc.resolve_profile_credential(prof, state_root=self.state, environ={"OPENAI_API_KEY": "x"}),
                         (None, "not_configured"))

    def test_providers_without_keys_need_none(self) -> None:
        prof = rc._validate_profile(_profile("ollama", "http://localhost:11434/v1", source="none", bound=None))
        self.assertEqual(rc.resolve_profile_credential(prof, state_root=self.state), (None, "not_required"))
        self.assertTrue(prof["local"])

    def test_the_original_floodgate_key_is_found_as_before(self) -> None:
        kr = MemoryKeyringBackend()
        kr.store_provider_credential(state_root=self.state, provider="floodgate", secret_value="fg-legacy")
        prof = rc._legacy_profile()
        self.assertEqual(rc.resolve_profile_credential(prof, state_root=self.state, keyring=kr), ("fg-legacy", "keyring"))


class PortableTreeTests(unittest.TestCase):
    def test_the_verifier_sandbox_is_part_of_the_product_and_equal_to_the_frozen_oracle(self) -> None:
        from integration import candidate_sandbox, project_verifier

        if sys.platform.startswith("linux"):
            self.assertIs(project_verifier._import_sandbox(), candidate_sandbox)
        else:  # Windows and macOS: Deciplain's own native sandbox module, never a stand-in
            from backend.platform_support.sandbox import is_native_sandbox

            self.assertTrue(is_native_sandbox(project_verifier._import_sandbox()))
        frozen = REPO_DIR / "advanced_benchmark" / "harness_v2" / "sandbox.py"
        if frozen.is_file():  # owner installation: the copy must stay byte-identical to the frozen oracle's sandbox
            self.assertEqual(Path(candidate_sandbox.__file__).read_bytes(), frozen.read_bytes())

    def test_product_code_holds_no_personal_paths(self) -> None:
        offenders: List[str] = []
        for top in ("backend", "integration", "client", "runner", "storage", "evaluator"):
            for p in (REPO_DIR / top).rglob("*.py"):
                text = p.read_text(encoding="utf-8", errors="replace")
                for m in re.finditer(r"/home/[A-Za-z0-9_.-]+/", text):
                    offenders.append(f"{p.relative_to(REPO_DIR)}: {m.group(0)}")
        for p in (REPO_DIR / "frontend" / "src").rglob("*.ts*"):
            if "/home/" in p.read_text(encoding="utf-8", errors="replace"):
                offenders.append(str(p.relative_to(REPO_DIR)))
        self.assertEqual(offenders, [])

    @unittest.skipUnless(sys.platform.startswith("linux"), "the Linux (XDG) state folder; Windows and macOS: tests/test_platform_x2.py")
    def test_default_state_folder_keeps_existing_installations_and_uses_xdg_otherwise(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            home = Path(td)
            self.assertEqual(rc.default_state_root({}, home), (home / ".local/state/deciplain").resolve())
            self.assertEqual(rc.default_state_root({"XDG_STATE_HOME": str(home / "x")}, home), (home / "x/deciplain").resolve())
            (home / ".local/state/system_orchestrator").mkdir(parents=True)
            self.assertEqual(rc.default_state_root({"XDG_STATE_HOME": str(home / "x")}, home),
                             (home / ".local/state/system_orchestrator").resolve())


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux desktop behaviour (browsers on PATH, zenity); the Windows and macOS paths are tested in tests/test_platform_x2.py")
class DesktopFallbackTests(unittest.TestCase):
    def test_any_chromium_based_browser_opens_the_app_window(self) -> None:
        from backend import orchestrator_launcher as ol

        with mock.patch.object(ol.shutil, "which", side_effect=lambda n: "/usr/bin/chromium" if n == "chromium" else None):
            self.assertEqual(ol.find_app_window_browser(), "/usr/bin/chromium")
        with mock.patch.object(ol.shutil, "which", return_value=None), tempfile.TemporaryDirectory() as td:
            with self.assertRaises(RuntimeError) as ctx:
                ol.build_chrome_launch_command(state_root=Path(td), url="http://127.0.0.1:8000")
            self.assertIn("CHROME_NOT_FOUND", str(ctx.exception))
            self.assertIn("chromium", str(ctx.exception))

    def test_the_folder_dialog_falls_back_to_zenity_and_never_to_a_typed_path(self) -> None:
        from backend import orchestrator_api as oa

        calls: List[List[str]] = []

        def fake_run(argv: List[str], **kw: Any) -> Any:
            calls.append(argv)
            return mock.Mock(returncode=0, stdout="/home/someone/project\n")

        with mock.patch.object(oa.shutil, "which", side_effect=lambda n: "/usr/bin/zenity" if n == "zenity" else None), \
                mock.patch.object(oa.subprocess, "run", side_effect=fake_run), \
                mock.patch.dict(os.environ, {"DISPLAY": ":0"}):
            self.assertEqual(oa._invoke_kde_kdialog_folder_picker(), "/home/someone/project")
        self.assertEqual(calls[0][:3], ["/usr/bin/zenity", "--file-selection", "--directory"])
        with mock.patch.object(oa.shutil, "which", return_value=None), self.assertRaises(RuntimeError) as ctx:
            oa._invoke_kde_kdialog_folder_picker()
        self.assertIn("zenity", str(ctx.exception))


class DoctorTests(unittest.TestCase):
    def test_the_doctor_reports_a_fresh_computer_without_touching_keys_or_providers(self) -> None:
        from backend.doctor import format_report, run_diagnostics

        with tempfile.TemporaryDirectory() as td, NO_ARCHIVE, \
                mock.patch.dict(os.environ, {"FLOODGATE_API_KEY": "sk-should-not-appear-1234567890", "DBUS_SESSION_BUS_ADDRESS": ""}):
            state = Path(td) / "state"
            rep = run_diagnostics(state_root=state, probe_versions=False)
        from backend.platform_support.local_ipc import socket_path_limit

        # A deep temporary folder (as macOS gives) is too long for a local socket: then the doctor only explains where
        # the socket lives instead, which still starts.
        # (measured on the resolved path, as the doctor does: macOS adds /private in front of /var)
        too_deep = os.name != "nt" and len(str(state.resolve() / "launcher.sock").encode()) > socket_path_limit()
        text = json.dumps(rep) + format_report(rep)
        self.assertNotIn("sk-should-not-appear", text)
        assert_ready_except_unbuilt_interface(self, rep)
        ids = {c["id"]: c for c in rep["checks"]}
        self.assertEqual(ids["role_sol"]["status"], "info")  # not configured is fine for starting
        if sys.platform.startswith("linux"):
            # Without Python's D-Bus module (as on CI's own Python) the keyring is "missing"; with it, no bus is a warning.
            import importlib.util
            self.assertEqual(ids["keyring"]["status"], "warning" if importlib.util.find_spec("dbus") else "missing")
            self.assertIn("environment variables", ids["keyring"]["fix"])
        if too_deep:
            self.assertEqual(ids["state_path_length"]["status"], "info")
        else:
            self.assertNotIn("state_path_length", ids)

    @unittest.skipIf(os.name == "nt", "Windows uses named pipes, which have no path length limit")
    def test_the_doctor_explains_a_state_folder_too_deep_for_the_local_socket(self) -> None:
        from backend.doctor import run_diagnostics

        deep = Path("/tmp") / ("d" * 100) / "state"
        with NO_ARCHIVE, mock.patch.dict(os.environ, {"DBUS_SESSION_BUS_ADDRESS": ""}):
            rep = run_diagnostics(state_root=deep, probe_versions=False)
        ids = {c["id"]: c for c in rep["checks"]}
        # The socket then lives in a private per-user folder, so a deep state folder still starts.
        self.assertEqual(ids["state_path_length"]["status"], "info")
        self.assertIn("deciplain-", ids["state_path_length"]["detail"])
        from backend.platform_support import local_ipc

        with NO_ARCHIVE, mock.patch.dict(os.environ, {"DBUS_SESSION_BUS_ADDRESS": ""}), \
                mock.patch.object(local_ipc, "socket_path_limit", return_value=12):
            rep = run_diagnostics(state_root=deep, probe_versions=False)
        ids = {c["id"]: c for c in rep["checks"]}
        self.assertEqual(ids["state_path_length"]["status"], "missing")
        self.assertFalse(rep["ready_to_start"])


if __name__ == "__main__":
    unittest.main()
