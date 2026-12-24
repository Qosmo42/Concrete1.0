"""Readable conversation titles (display-only) and owner rename (8 Dec 2026 UI redesign).

* Titles are derived deterministically from stored messages: no model call,
  no provider/network access, stored titles never rewritten automatically.
* Rename requires an unlocked session AND the CSRF header, is scoped to the
  project, and is recorded as an orchestrator event.
* The frontend twin (conversationTitles.ts) stays wired in and in step.
"""

from __future__ import annotations

import os
import tempfile
import time
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from backend.orchestrator_server import select_shared_app

# The web application the server serves: the private benchmark app (a superset) when this tree carries it,
# otherwise the public product app.
shared_app, _BENCHMARK_ARCHIVE_MOUNTED = select_shared_app("auto")
from tests.synthetic_fixtures import install_synthetic_configuration
from backend.orchestrator_api import (
    OrchestratorRuntime,
    get_active_orchestrator_runtime,
    set_active_orchestrator_runtime,
)
from backend.orchestrator_security import CSRF_HEADER_NAME, OwnerSessionManager
from integration.conversation_titles import (
    derive_display_title,
    is_placeholder_title,
    strip_code,
    title_from_assistant_text,
    title_from_owner_text,
)
from integration.live_project_auth import TrustedLocalOperatorBoundary
from integration.project_store import ProjectStateStore

REPO = Path(__file__).resolve().parents[1]

SCRIPT = """python3 - <<'PY'
import json, shutil
from pathlib import Path
print("done")
PY
rm -f /tmp/x.txt
"""


def _msg(seq: int, role: str, text: str, status: str = "COMPLETED") -> dict:
    return {"seq": seq, "sender_role": role, "content_text": text, "status": status}


class TestTitleDerivation(unittest.TestCase):
    def test_owner_text_cleanup(self) -> None:
        self.assertEqual(title_from_owner_text("hi"), "")
        self.assertEqual(title_from_owner_text("thanks!"), "")
        self.assertEqual(title_from_owner_text(SCRIPT), "")
        self.assertEqual(
            title_from_owner_text("Sol, can you review the auth flow and tell me what's risky?"),
            "Review the auth flow and tell me what's risky",
        )
        self.assertEqual(title_from_owner_text("Hey Luna! Please design the cache layer."), "Design the cache layer")
        self.assertEqual(title_from_owner_text("```py\nprint(1)\n```\nWhy does this crash?"), "Why does this crash")
        long = title_from_owner_text("please " + "explain the scheduler retry policy and its interaction with " * 3)
        self.assertLessEqual(len(long), 57)
        self.assertTrue(long.endswith("…"))

    def test_strip_code_removes_heredoc_and_shell(self) -> None:
        self.assertEqual(strip_code(SCRIPT).strip(), "")

    def test_assistant_heading_skips_generic(self) -> None:
        text = "## Summary\nok\n## Harborline — what it is\nA tool."
        self.assertEqual(title_from_assistant_text(text), "Harborline — what it is")
        self.assertEqual(title_from_assistant_text("```md\n## Not a heading\n```\nplain"), "")

    def test_placeholder_detection(self) -> None:
        self.assertTrue(is_placeholder_title("New conversation", None))
        self.assertTrue(is_placeholder_title("hi", "hi"))
        legacy = " ".join(SCRIPT.split())[:48] + "…"
        self.assertTrue(is_placeholder_title(legacy, SCRIPT))
        # A deliberately chosen title is respected even if it echoes the message.
        self.assertFalse(is_placeholder_title("Fix login bug", "Fix login bug"))
        self.assertFalse(is_placeholder_title("Exporter walkthrough", "hi"))

    def test_real_world_shapes(self) -> None:
        conv = {"title": " ".join(SCRIPT.split())[:48] + "…", "created_at_utc": "2026-12-07T16:09:00Z"}
        msgs = [
            _msg(1, "owner", SCRIPT),
            _msg(2, "sol", "I can't run this from a chat turn."),
            _msg(3, "owner", "hi"),
            _msg(5, "owner", "can you look at my project what you see can you explain my project?"),
            _msg(6, "sol", "Intro.\n\n## Harborline — what it is\n\nA local tool."),
        ]
        self.assertEqual(derive_display_title(conv, msgs), ("Harborline — what it is", "assistant"))

        greet = {"title": "hi", "created_at_utc": "2026-12-06T23:12:00Z"}
        self.assertEqual(
            derive_display_title(greet, [_msg(1, "owner", "hi"), _msg(2, "sol", "boom", status="FAILED")]),
            ("Check-in · 6 Dec", "fallback"),
        )
        concise = {"title": "New conversation", "created_at_utc": "2026-12-08T10:00:00Z"}
        self.assertEqual(
            derive_display_title(concise, [_msg(1, "owner", "Please refactor the collector")]),
            ("Refactor the collector", "owner"),
        )
        explicit = {"title": "My chosen name", "created_at_utc": "2026-12-08T10:00:00Z"}
        self.assertEqual(derive_display_title(explicit, [_msg(1, "owner", "hi")]), ("My chosen name", "explicit"))

    def test_module_is_offline_and_read_only(self) -> None:
        src = (REPO / "integration" / "conversation_titles.py").read_text(encoding="utf-8")
        for forbidden in ("requests", "urllib", "http.client", "socket", "floodgate", "update_conversation", "INSERT", "UPDATE "):
            self.assertNotIn(forbidden, src, forbidden)


class TestRenameEndpoint(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self._prev_isolated = os.environ.get("BENCHMARK_ISOLATED_TEST")
        self._prev_runtime = get_active_orchestrator_runtime()
        os.environ["BENCHMARK_ISOLATED_TEST"] = "1"

        state_root = self.tmp_dir / "orchestrator_state"
        state_root.mkdir(parents=True)
        ws_dir = self.tmp_dir / "ws"
        ws_dir.mkdir()
        (ws_dir / "README.md").write_text("# Demo\n", encoding="utf-8")
        now = [time.time()]
        self.session_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=lambda: now[0],
            unlock_ttl_seconds=120.0,
            session_ttl_seconds=1800.0,
            allow_testclient=True,
        )
        boundary = TrustedLocalOperatorBoundary(key_path=state_root / "operator.key", clock_fn=lambda: now[0])
        boundary.ensure_key_initialized()
        install_synthetic_configuration(state_root, boundary=boundary)
        runtime = OrchestratorRuntime(
            state_root=state_root,
            session_manager=self.session_mgr,
            operator_boundary=boundary,
            live_conversation_enabled=False,
            allow_synthetic_offline_transport=False,
            clock_fn=lambda: now[0],
            allow_testclient=True,
        )
        db_path = state_root / "proj_t" / "orchestrator.db"
        runtime.registry.register_project(
            project_id="proj_t", db_path=db_path, workspace_path=ws_dir, label="Titles", read_only_workspace=True
        )
        self.store = ProjectStateStore(db_path, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        self.store.create_or_load_project(
            project_id="proj_t",
            objective="Titles",
            constraints=[],
            workspace_path=str(ws_dir),
            active_luna_model="deepseek-v4.1-flash",
            active_sol_model="glm-5.4",
        )
        set_active_orchestrator_runtime(runtime)
        self.client = TestClient(shared_app, base_url="http://127.0.0.1:8000")
        tok, _ = self.session_mgr.issue_unlock_token()
        res = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok})
        self.assertEqual(res.status_code, 200, res.text)
        self.headers = {CSRF_HEADER_NAME: res.json()["csrf_token"]}

    def tearDown(self) -> None:
        set_active_orchestrator_runtime(self._prev_runtime)
        if self._prev_isolated is None:
            os.environ.pop("BENCHMARK_ISOLATED_TEST", None)
        else:
            os.environ["BENCHMARK_ISOLATED_TEST"] = self._prev_isolated
        self._tmp.cleanup()

    def test_list_adds_display_title_without_mutating_storage(self) -> None:
        conv = self.store.create_conversation(project_id="proj_t", title=" ".join(SCRIPT.split())[:48] + "…")
        cid = conv["conversation_id"]
        self.store.append_conversation_message(
            conversation_id=cid, project_id="proj_t", sender_role="owner", sender_actor="local_owner", content_text=SCRIPT
        )
        self.store.append_conversation_message(
            conversation_id=cid, project_id="proj_t", sender_role="owner", sender_actor="local_owner",
            content_text="Please summarize the release checklist",
        )
        res = self.client.get("/api/orchestrator/projects/proj_t/conversations")
        self.assertEqual(res.status_code, 200, res.text)
        row = next(c for c in res.json()["conversations"] if c["conversation_id"] == cid)
        self.assertEqual(row["display_title"], "Summarize the release checklist")
        self.assertEqual(row["display_title_source"], "owner")
        self.assertEqual(self.store.get_conversation(cid)["title"], conv["title"])  # storage untouched

    def test_rename_requires_csrf_and_is_project_scoped(self) -> None:
        cid = self.store.create_conversation(project_id="proj_t", title="hi")["conversation_id"]
        url = f"/api/orchestrator/projects/proj_t/conversations/{cid}/rename"

        no_csrf = self.client.post(url, json={"title": "Release planning"})
        self.assertIn(no_csrf.status_code, (401, 403), no_csrf.text)
        self.assertEqual(self.store.get_conversation(cid)["title"], "hi")

        bad = self.client.post(url, json={"title": "   "}, headers=self.headers)
        self.assertEqual(bad.status_code, 422, bad.text)

        missing = self.client.post(
            "/api/orchestrator/projects/proj_t/conversations/conv_doesnotexist/rename",
            json={"title": "x"}, headers=self.headers,
        )
        self.assertEqual(missing.status_code, 404, missing.text)

        ok = self.client.post(url, json={"title": "  Release   planning "}, headers=self.headers)
        self.assertEqual(ok.status_code, 200, ok.text)
        body = ok.json()
        self.assertEqual(body["conversation"]["title"], "Release planning")
        self.assertEqual(body["conversation"]["display_title"], "Release planning")
        self.assertEqual(body["event"]["event_type"], "CONVERSATION_RENAMED")
        self.assertEqual(self.store.get_conversation(cid)["title"], "Release planning")

        listed = self.client.get("/api/orchestrator/projects/proj_t/conversations").json()["conversations"]
        self.assertEqual(next(c for c in listed if c["conversation_id"] == cid)["display_title"], "Release planning")

    def test_rename_requires_session(self) -> None:
        cid = self.store.create_conversation(project_id="proj_t", title="hi")["conversation_id"]
        anon = TestClient(shared_app, base_url="http://127.0.0.1:8000")
        res = anon.post(
            f"/api/orchestrator/projects/proj_t/conversations/{cid}/rename", json={"title": "x"}, headers=self.headers
        )
        self.assertIn(res.status_code, (401, 403), res.text)
        self.assertEqual(self.store.get_conversation(cid)["title"], "hi")


class TestFrontendWiring(unittest.TestCase):
    def test_frontend_uses_shared_titles(self) -> None:
        fe = REPO / "frontend" / "src"
        titles = (fe / "conversationTitles.ts").read_text(encoding="utf-8")
        ws = (fe / "components" / "WorkspaceView.tsx").read_text(encoding="utf-8")
        app = (fe / "App.tsx").read_text(encoding="utf-8")
        api = (fe / "orchestratorApi.ts").read_text(encoding="utf-8")
        self.assertIn("export function deriveTitleFromPrompt", titles)
        self.assertIn("import { deriveTitleFromPrompt, prepareOwnerMarkdown } from '../conversationTitles'", ws)
        self.assertNotIn("function deriveTitleFromPrompt", ws)
        self.assertIn("conversationLabel(activeConversation)", app)
        self.assertIn("renameConversation", app)
        self.assertIn("/rename`", api)
        self.assertIn("requireCsrf: true, body: { title }", api)


if __name__ == "__main__":
    unittest.main()
