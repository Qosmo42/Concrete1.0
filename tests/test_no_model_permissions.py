"""Permissions and background work on an installation where no model is chosen yet (or only for one role).

Before the fix, granting project permissions (Policy screen) answered "approved_model_routes for role 'luna' cannot be
empty", and starting background work, even the offline demonstration, failed with an internal server error: the
permission sync tried to sign a model grant with no models in it. A permission grants actions, not models, so it is
now kept, and a model grant is issued only for the roles that have a model, as soon as they have one.
"""
import re
import tempfile
import unittest
from pathlib import Path

from integration import runtime_config as rc
from integration.live_project_auth import (
    TrustedLocalOperatorBoundary,
    ensure_owner_standing_project_policy,
    sync_grants_from_active_project_policy,
)
from integration.project_store import ProjectStateStore
from tests.synthetic_fixtures import synthetic_system_config


class NoModelPermissionTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        base = Path(self._tmp.name)
        self.state = base / "state"
        self.state.mkdir()
        self.no_archive = base / "source_without_archive"
        self.no_archive.mkdir()
        self.ws = base / "ws"
        self.ws.mkdir()
        self.boundary = TrustedLocalOperatorBoundary(key_path=self.state / "operator.key")
        self.boundary.ensure_key_initialized()
        self.store = ProjectStateStore(base / "p.db", enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.store.create_or_load_project(project_id="p1", objective="Keep a.py", constraints=[],
                                          workspace_path=str(self.ws), active_luna_model="", active_sol_model="")

    def tearDown(self):
        self._tmp.cleanup()

    def _config(self):
        return rc.load_operational_config(self.state, boundary=self.boundary, repo_dir=self.no_archive)

    def _sync(self, frozen):
        pol, _ = ensure_owner_standing_project_policy(store=self.store, boundary=self.boundary, frozen_config=frozen,
                                                      project_id="p1", workspace_dir=self.ws,
                                                      owner_actor="local_owner", read_only_workspace=True)
        self.assertIsNotNone(pol)
        return sync_grants_from_active_project_policy(store=self.store, boundary=self.boundary, frozen_config=frozen,
                                                      project_id="p1", workspace_dir=self.ws)

    def _active(self, category):
        return self.store.get_active_live_project_authorization("p1", grant_category=category)

    def test_permissions_are_kept_without_any_model_and_no_model_grant_is_made(self):
        cfg = self._config()
        self.assertFalse(cfg.any_role_configured())
        res = self._sync(cfg.system)
        self.assertTrue(res["synced"])
        self.assertEqual(res["derived_grants"], [])
        self.assertIn("conversation", res["skipped_no_model_configured"])
        self.assertIsNotNone(self.store.get_active_project_execution_policy("p1"))
        self.assertIsNone(self._active("conversation"))
        self.assertIsNone(self._active("workflow"))

    def test_a_role_with_a_model_is_granted_alone(self):
        cfg = self._config()
        doc = rc.current_document(self.state, cfg, repo_dir=self.no_archive)
        doc, pid = rc.upsert_provider(doc, provider_id=None, label="Ollama (this computer)", adapter="openai_chat",
                                      base_url="http://127.0.0.1:18434/v1", credential_source="none", billing="none",
                                      options={"stream_usage": False}, preset="ollama")
        doc = rc.assign_role(doc, "luna", provider_id=pid, model={"model_id": "qwen3:8b"})
        rc.write_operational_config(self.state, doc, boundary=self.boundary)
        cfg = self._config()
        res = self._sync(cfg.system)
        self.assertTrue(res["synced"])
        grant = self._active("conversation")
        self.assertIsNotNone(grant)
        self.assertEqual(set(grant["approved_model_routes"]), {"luna"})
        self.assertEqual(grant["approved_model_routes"]["luna"][0]["model_id"], "qwen3:8b")

    def test_a_model_grant_is_withdrawn_when_its_models_are_removed(self):
        res = self._sync(synthetic_system_config())
        self.assertTrue(res["derived_grants"])
        self.assertIsNotNone(self._active("conversation"))
        res = self._sync(self._config().system)
        self.assertIsNone(self._active("conversation"), "a grant for models that are no longer chosen stays active")
        self.assertIsNotNone(self.store.get_active_project_execution_policy("p1"))

    def test_live_worker_start_says_no_model_before_the_owner_confirmation_is_checked(self):
        src = (Path(__file__).resolve().parents[1] / "backend" / "orchestrator_api.py").read_text(encoding="utf-8")
        body = src[src.index("def start_project_worker_route("):]
        body = body[: body.index("\n    @")] if "\n    @" in body else body
        no_model = body.index("NO_MODEL_CONFIGURED: connect a model")
        confirmation = body.index("verify_step_up_or_operator_proof(")
        self.assertLess(no_model, confirmation)
        self.assertTrue(re.search(r'req\.mode == "live" and op_cfg is not None and not op_cfg\.any_role_configured\(\)',
                                  body))


if __name__ == "__main__":
    unittest.main()
