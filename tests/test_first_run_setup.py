"""First-run setup: what the guided setup relies on from the provider settings.

A new installation (no saved configuration, no private benchmark archive) reports both roles as not configured, so the
guide opens. The guide's own sequence (add a local provider without a key, check its models, give both roles a model)
leaves exactly one provider, marked free, and moving that provider to a corrected address edits it in place.
Each role can also use its own provider, and a new installation is asked to connect a model, never for a FloodGate key.
"""
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from backend.kde_keyring import MemoryKeyringBackend
from backend.orchestrator_api import OrchestratorRuntime
from integration import runtime_config as rc
from integration.live_floodgate_transport import FloodgateTransportError
from integration.live_project_auth import TrustedLocalOperatorBoundary


class FirstRunSetupTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        base = Path(self._tmp.name)
        self.state = base / "state"
        self.state.mkdir()
        self.no_archive = base / "source_without_archive"
        self.no_archive.mkdir()
        self.boundary = TrustedLocalOperatorBoundary(key_path=self.state / "operator.key")
        self.boundary.ensure_key_initialized()

    def tearDown(self):
        self._tmp.cleanup()

    def _load(self):
        return rc.load_operational_config(self.state, boundary=self.boundary, repo_dir=self.no_archive)

    def test_new_installation_reports_both_roles_not_configured(self):
        cfg = self._load()
        self.assertEqual(cfg.origin, "not_configured")
        view = cfg.summary()
        self.assertEqual(view["providers"], [])
        for role in ("luna", "sol"):
            self.assertFalse(view["roles"][role]["configured"], role)
            self.assertIsNone(view["roles"][role]["model_id"], role)
        self.assertIn("ROLES_NOT_CONFIGURED", [d["code"] for d in view["diagnostics"]])

    def test_guided_local_setup_gives_both_roles_a_free_model_with_one_provider(self):
        cfg = self._load()
        doc = rc.current_document(self.state, cfg, repo_dir=self.no_archive)
        # First attempt at the default address; the user then corrects it. The guide edits the same provider.
        doc, pid = rc.upsert_provider(doc, provider_id=None, label="Ollama (this computer)", adapter="openai_chat",
                                      base_url="http://localhost:11434/v1", credential_source="none", billing="none",
                                      options={"stream_usage": False}, preset="ollama")
        doc, pid2 = rc.upsert_provider(doc, provider_id=pid, label="Ollama (this computer)", adapter="openai_chat",
                                       base_url="http://127.0.0.1:18434/v1", credential_source="none", billing="none",
                                       options={"stream_usage": False}, preset="ollama")
        self.assertEqual(pid2, pid)
        doc = rc.assign_role(doc, "luna", provider_id=pid, model={"model_id": "qwen3:8b"})
        doc = rc.assign_role(doc, "sol", provider_id=pid, model={"model_id": "llama3.3:70b"})
        rc.write_operational_config(self.state, doc, boundary=self.boundary)

        view = self._load().summary()
        self.assertEqual(len(view["providers"]), 1)
        prov = view["providers"][0]
        self.assertEqual(prov["base_url"], "http://127.0.0.1:18434/v1")
        self.assertEqual(prov["credential_source"], "none")
        self.assertTrue(prov["local"])
        for role, model in (("luna", "qwen3:8b"), ("sol", "llama3.3:70b")):
            r = view["roles"][role]
            self.assertTrue(r["configured"], role)
            self.assertEqual(r["model_id"], model)
            self.assertEqual(r["provider"], pid)
            self.assertEqual(r["cost_class"], "free", role)
            self.assertTrue(r["experimental"], "a local provider is labelled experimental")


    def _runtime(self, cfg):
        # Only what the readiness check and the transport choice read; neither touches a project or the network.
        return SimpleNamespace(operational_config=cfg, frozen_config=cfg.system, state_root=self.state,
                               keyring=MemoryKeyringBackend())

    def test_new_installation_is_asked_for_a_model_not_a_floodgate_key(self):
        cfg = self._load()
        self.assertFalse(cfg.any_role_configured())
        self.assertFalse(cfg.uses_floodgate())
        rt = self._runtime(cfg)
        self.assertEqual(OrchestratorRuntime.live_credential_readiness(rt), (False, "NO_MODEL_CONFIGURED"))
        with self.assertRaises(FloodgateTransportError) as ctx:
            OrchestratorRuntime._build_live_transport(rt, None, None, action_label="live conversation")
        self.assertIn("NO_MODEL_CONFIGURED", str(ctx.exception))
        self.assertNotIn("FLOODGATE", str(ctx.exception))
        diag = ctx.exception.transport_diagnostics
        self.assertFalse(diag["http_request_attempted"])
        self.assertEqual(diag["failure_origin"], "no_model_configured")

    def test_first_message_without_a_model_says_so_before_any_permission_is_made(self):
        """A new user who skips setup and sends a message is told to connect a model. Before this check the permission
        step failed first, with an internal message about empty model routes."""
        cfg = self._load()

        class Store:  # any policy lookup or creation would fail the test
            def __getattr__(self, name):
                raise AssertionError(f"store.{name} used before the missing model was reported")

        rt = SimpleNamespace(operational_config=cfg, allow_synthetic_offline_transport=False, transport_factory=None,
                             live_conversation_enabled=True, operator_boundary=self.boundary)
        with self.assertRaises(FloodgateTransportError) as ctx:
            OrchestratorRuntime.build_conversation_engine_for_project(rt, SimpleNamespace(project_id="p"), Store(),
                                                                      owner_actor="owner")
        self.assertIn("NO_MODEL_CONFIGURED", str(ctx.exception))
        self.assertNotIn("approved_model_routes", str(ctx.exception))
        self.assertEqual(ctx.exception.transport_diagnostics["failure_origin"], "no_model_configured")
        self.assertFalse(ctx.exception.transport_diagnostics["http_request_attempted"])

    def test_each_role_can_use_its_own_provider_including_one_without_a_key(self):
        cfg = self._load()
        doc = rc.current_document(self.state, cfg, repo_dir=self.no_archive)
        doc, local = rc.upsert_provider(doc, provider_id=None, label="Ollama (this computer)", adapter="openai_chat",
                                        base_url="http://127.0.0.1:18434/v1", credential_source="none", billing="none",
                                        options={"stream_usage": False}, preset="ollama")
        doc, remote = rc.upsert_provider(doc, provider_id=None, label="Team gateway", adapter="openai_chat",
                                         base_url="https://gateway.example.org/v1", credential_source="none",
                                         billing="provider", options={}, preset="custom_openai")
        self.assertNotEqual(local, remote)
        doc = rc.assign_role(doc, "luna", provider_id=local, model={"model_id": "qwen3:8b"})
        doc = rc.assign_role(doc, "sol", provider_id=remote, model={"model_id": "open-coder-large"})
        rc.write_operational_config(self.state, doc, boundary=self.boundary)

        cfg = self._load()
        view = cfg.summary()
        self.assertEqual(view["roles"]["luna"]["provider"], local)
        self.assertEqual(view["roles"]["sol"]["provider"], remote)
        self.assertEqual(view["roles"]["luna"]["cost_class"], "free")
        self.assertNotEqual(view["roles"]["sol"]["cost_class"], "free", "a remote provider is never presented as free")
        self.assertTrue(cfg.any_role_configured())
        self.assertFalse(cfg.uses_floodgate())
        self.assertEqual(OrchestratorRuntime.live_credential_readiness(self._runtime(cfg)), (True, "ok"))


if __name__ == "__main__":
    unittest.main()
