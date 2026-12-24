"""Connected Accounts: per-owner executor account profiles, owner-only switching, active-work protection, and routing
refresh. Offline: the CLIs are the deterministic doubles in tests/executor_doubles.py (MOCK_ACCOUNTS=1)."""

from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
import tempfile
import types
import unittest
from tests._private_files import assert_private
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.account_service import SIGN_IN_WATCHERS
from backend.kde_keyring import MemoryKeyringBackend
from backend.orchestrator_api import OrchestratorRuntime, create_orchestrator_router
from integration.executor_accounts import (
    API_KEY_ENV_VARS,
    AccountChangeRefused,
    AccountStore,
    actor_dir_name,
    display_command,
    mask_email,
    official_sign_in_argv,
    official_sign_out_argv,
)
from tests.synthetic_fixtures import install_synthetic_configuration, synthetic_system_config
from integration.project_store import ProjectStateStore
from integration.workflow_engine import LunaSolWorkflowEngine
from tests.executor_doubles import install_executor_doubles

def _bwrap_usable() -> bool:
    """bwrap is installed and can create its namespaces here (CI runners and containers may forbid that)."""
    if shutil.which("bwrap") is None:
        return False
    try:
        return subprocess.run(["bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--unshare-all", "true"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False



HAVE_BWRAP = _bwrap_usable()

_REAL_TERMINAL_ARGV = None


def setUpModule() -> None:
    """The window is a stand-in here (it runs what follows `-e`), so the machine needs no terminal app of its own: on a
    computer without Konsole or x-terminal-emulator (clean installs, CI runners) the same command shape is used."""
    global _REAL_TERMINAL_ARGV
    from backend import account_service
    _REAL_TERMINAL_ARGV = account_service.terminal_argv
    account_service.terminal_argv = lambda inner, title: (_REAL_TERMINAL_ARGV(inner, title)
                                                          or ["x-terminal-emulator", "-e", *inner])


def tearDownModule() -> None:
    from backend import account_service
    if _REAL_TERMINAL_ARGV is not None:
        account_service.terminal_argv = _REAL_TERMINAL_ARGV



def _ok() -> None:
    return None


class AccountStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self._td = tempfile.TemporaryDirectory(prefix="accounts_")
        self.root = Path(self._td.name) / "profiles"
        self.legacy = self.root / "antigravity"

    def tearDown(self) -> None:
        self._td.cleanup()

    def _store(self, actor: str = "local_owner") -> AccountStore:
        return AccountStore(actor=actor, root=self.root, legacy_antigravity_home=self.legacy)

    def test_defaults_keep_earlier_behaviour_and_reading_writes_nothing(self) -> None:
        st = self._store()
        codex = st.resolve_active("codex")
        self.assertEqual(codex.profile_id, "codex:computer")
        self.assertTrue(codex.use_host_copy)
        self.assertIsNone(codex.home)
        self.assertEqual(st.resolve_active("claude_code").profile_id, "claude_code:computer")
        agy = st.resolve_active("antigravity")
        self.assertEqual(agy.profile_id, "antigravity:deciplain")
        self.assertEqual(agy.home, self.legacy)
        self.assertFalse(agy.use_host_copy)
        st.list_profiles()
        self.assertFalse(st.user_dir.exists(), "reads must not create files")

    def test_connect_creates_private_signed_out_profile_not_used_until_switched(self) -> None:
        st = self._store()
        rec = st.create_profile("codex", "Work")
        home = Path(rec["home"])
        self.assertTrue(home.is_dir())
        assert_private(self, home, 0o700)
        assert_private(self, Path(rec["profile_dir"]), 0o700)
        assert_private(self, st.state_path, 0o600)
        self.assertTrue(str(home).startswith(str(st.user_dir)))
        self.assertEqual(st.resolve_active("codex").profile_id, "codex:computer")
        doc = json.loads(st.state_path.read_text())
        self.assertNotIn("token", json.dumps(doc).lower())

    def test_switch_is_refused_during_active_work_and_bumps_generation_otherwise(self) -> None:
        st = self._store()
        rec = st.create_profile("antigravity", "Second")
        before = st.generation_token("antigravity")

        def busy() -> None:
            raise AccountChangeRefused("work in progress")

        with self.assertRaises(AccountChangeRefused):
            st.activate(rec["profile_id"], ensure_no_active_execution=busy)
        self.assertEqual(st.generation_token("antigravity"), before)
        acc = st.activate(rec["profile_id"], ensure_no_active_execution=_ok)
        self.assertEqual(acc.profile_id, rec["profile_id"])
        self.assertEqual(acc.generation, 1)
        self.assertNotEqual(st.generation_token("antigravity"), before)
        self.assertIsNotNone(acc.activated_at)
        with self.assertRaises(AccountChangeRefused):
            st.activate(rec["profile_id"], ensure_no_active_execution=_ok)  # already in use
        self.assertEqual(st.recent_events(5)[0]["action"], "switch")

    def test_each_actor_sees_only_its_own_profiles(self) -> None:
        a, b = self._store("local_owner"), self._store("second_user")
        rec = a.create_profile("claude_code", "Mine")
        a.activate(rec["profile_id"], ensure_no_active_execution=_ok)
        self.assertNotIn(rec["profile_id"], [r["profile_id"] for r in b.list_profiles()])
        self.assertEqual(b.resolve_active("claude_code").profile_id, "claude_code:computer")
        self.assertIsNone(b.get_profile(rec["profile_id"]))
        evil = self._store("../../etc")
        self.assertTrue(evil.user_dir.resolve().is_relative_to((self.root / "users").resolve()))
        self.assertNotIn("/", actor_dir_name("a/b"))

    def test_status_keeps_only_masked_identity(self) -> None:
        st = self._store()
        rec = st.create_profile("antigravity", "")
        saved = st.record_status(rec["profile_id"], status={"sign_in": "NOT_SIGNED_IN", "identity_masked": mask_email("someone.x@example.com"),
                                                            "detail": "token for someone.x@example.com expired", "secret": "nope"})
        self.assertEqual(saved["status"]["identity_masked"], "s•••@example.com")
        self.assertNotIn("someone.x", json.dumps(saved))
        self.assertNotIn("secret", saved["status"])
        self.assertNotIn("someone.x", st.state_path.read_text())
        self.assertEqual(saved["label"], "Antigravity account")

    def test_disconnect_removes_deciplain_folder_but_never_this_computers_sign_in(self) -> None:
        st = self._store()
        with self.assertRaises(AccountChangeRefused):
            st.remove("codex:computer", ensure_no_active_execution=_ok)
        rec = st.create_profile("codex", "Old")
        pdir = Path(rec["profile_dir"])
        (Path(rec["home"]) / "auth.json").write_text("{}")
        st.activate(rec["profile_id"], ensure_no_active_execution=_ok)
        calls: List[str] = []

        def busy() -> None:
            calls.append("x")
            raise AccountChangeRefused("busy")

        with self.assertRaises(AccountChangeRefused):
            st.remove(rec["profile_id"], ensure_no_active_execution=busy)
        self.assertTrue(pdir.exists())
        out = st.remove(rec["profile_id"], ensure_no_active_execution=_ok)
        self.assertTrue(out["was_active"])
        self.assertFalse(pdir.exists())
        self.assertEqual(st.resolve_active("codex").profile_id, "codex:computer")
        self.assertEqual(st.resolve_active("codex").generation, 2)

    def test_disconnecting_the_earlier_antigravity_profile(self) -> None:
        self.legacy.mkdir(parents=True)
        st = self._store()
        st.remove("antigravity:deciplain", ensure_no_active_execution=_ok)
        self.assertFalse(self.legacy.exists())
        self.assertIsNone(st.resolve_active("antigravity"))
        self.assertNotIn("antigravity:deciplain", [r["profile_id"] for r in st.list_profiles()])

    def test_a_damaged_accounts_file_never_falls_back_to_other_accounts(self) -> None:
        from integration.executor_accounts import AccountStateUnreadable

        st = self._store()
        rec = st.create_profile("codex", "Work")
        st.activate(rec["profile_id"], ensure_no_active_execution=_ok)
        st.state_path.write_text("{not json")
        with self.assertRaises(AccountStateUnreadable):
            st.resolve_active("codex")
        with self.assertRaises(AccountStateUnreadable):
            st.activate("codex:computer", ensure_no_active_execution=_ok)
        doc = {"actor": "someone_else", "profiles": {}, "active": {}}
        st.state_path.write_text(json.dumps(doc))
        with self.assertRaises(AccountStateUnreadable):
            st.resolve_active("codex")

    def test_official_commands_use_subscription_sign_in_only_and_hide_no_secrets(self) -> None:
        home = Path("/x/profile")
        agy = official_sign_in_argv("antigravity", home, "agy")
        self.assertEqual(agy[-3:], ["agy", "login", "--no-browser"])
        browser = official_sign_in_argv("antigravity", home, "agy", method="browser")
        self.assertEqual((browser[-2:], browser[:-2]), (["agy", "login"], agy[:-3]))  # same private profile, same unreachable bus
        codex_browser = official_sign_in_argv("codex", home, "codex", method="browser")
        self.assertEqual(codex_browser[-4:], ["codex", "login", "-c", 'cli_auth_credentials_store="file"'])  # no device code
        self.assertEqual(official_sign_in_argv("claude_code", home, "claude", method="browser")[-4:], ["claude", "auth", "login", "--claudeai"])
        with self.assertRaises(ValueError):
            official_sign_in_argv("codex", home, "codex", method="pigeon")
        self.assertIn(f"HOME={Path('/x/profile')}", agy)
        self.assertIn("DBUS_SESSION_BUS_ADDRESS=unix:path=/nonexistent", agy)
        codex = official_sign_in_argv("codex", home, "codex")
        self.assertIn(f"CODEX_HOME={Path('/x/profile')}", codex)
        self.assertIn("--device-auth", codex)
        claude = official_sign_in_argv("claude_code", home, "claude")
        self.assertIn(f"CLAUDE_CONFIG_DIR={Path('/x/profile')}", claude)
        self.assertIn("--claudeai", claude)
        for argv in (agy, codex, claude):
            self.assertFalse({"--with-api-key", "--with-access-token", "--console"} & set(argv))
            for v in API_KEY_ENV_VARS:
                self.assertIn(v, argv)  # each is unset ("-u VAR") in the sign-in window
        self.assertNotIn("OPENAI_API_KEY", display_command(codex))
        self.assertIn("codex login --device-auth", display_command(codex))
        self.assertEqual(official_sign_out_argv("claude_code", home, "claude")[-3:], ["claude", "auth", "logout"])
        self.assertIsNone(mask_email("no email here"))


class ControllerAccountTests(unittest.TestCase):
    def setUp(self) -> None:
        self._td = tempfile.TemporaryDirectory(prefix="accounts_ctl_")
        self.base = Path(self._td.name)
        self.fake_home = self.base / "home"
        (self.fake_home / ".codex").mkdir(parents=True)
        (self.fake_home / ".codex" / "auth.json").write_text('{"host": true}')
        self.store = AccountStore(actor="local_owner", root=self.base / "profiles", legacy_antigravity_home=self.base / "profiles" / "antigravity")
        self.db = self.base / "proj" / "orchestrator.db"
        self.db.parent.mkdir()

    def tearDown(self) -> None:
        self._td.cleanup()

    def _ctl(self, with_store: bool = True) -> Any:
        from integration.external_agent_controller import ExternalAgentController

        return ExternalAgentController(store=types.SimpleNamespace(db_path=self.db), adapters={},
                                       account_store=self.store if with_store else None,
                                       antigravity_profile_home=self.base / "profiles" / "antigravity")

    def test_run_home_follows_the_active_profile_and_never_copies_host_sign_in_into_it(self) -> None:
        with mock.patch.object(Path, "home", return_value=self.fake_home):
            ctl = self._ctl()
            host_home = ctl._prepare_isolated_agent_home("codex")
            self.assertEqual(host_home, self.base / "proj" / "isolated_agent_homes" / "codex")
            self.assertTrue((host_home / "auth.json").exists())  # built-in: this computer's sign-in, copied (as before)
            rec = self.store.create_profile("codex", "Work")
            (Path(rec["home"]) / "config.toml").write_text("model='x'")
            self.store.activate(rec["profile_id"], ensure_no_active_execution=_ok)
            prof_home = ctl._prepare_isolated_agent_home("codex")
            self.assertEqual(prof_home, Path(rec["home"]))
            self.assertFalse((prof_home / "auth.json").exists())
            self.assertFalse((prof_home / "config.toml").exists())
            self.assertTrue(ctl.account_generation_token("codex").startswith(rec["profile_id"]))

    def test_antigravity_uses_the_active_profile_home(self) -> None:
        ctl = self._ctl()
        self.assertEqual(ctl._prepare_isolated_agent_home("antigravity"), self.base / "profiles" / "antigravity")
        rec = self.store.create_profile("antigravity", "Second")
        self.store.activate(rec["profile_id"], ensure_no_active_execution=_ok)
        h = ctl._prepare_isolated_agent_home("antigravity")
        self.assertEqual(h, Path(rec["home"]))
        self.assertTrue((h / ".gemini" / "antigravity-cli" / "settings.json").exists())

    def test_without_an_account_store_nothing_changes(self) -> None:
        with mock.patch.object(Path, "home", return_value=self.fake_home):
            ctl = self._ctl(with_store=False)
            self.assertEqual(ctl.account_generation_token("codex"), "")
            self.assertIsNone(ctl.account_activated_at("codex"))
            self.assertTrue((ctl._prepare_isolated_agent_home("codex") / "auth.json").exists())


class RoutingRefreshTests(unittest.TestCase):
    def _fake_engine(self, token: List[str], calls: List[str], activated_at: Optional[str] = None) -> Any:
        ctl = types.SimpleNamespace(
            require_subscription_auth=True,
            account_generation_token=lambda kind: token[0],
            account_activated_at=lambda kind: activated_at,
            probe_agent_operational_health=lambda kind: (calls.append(kind) or {"available": True}),
            list_models_for_routing=lambda kind: {"ok": True, "models": [{"model_id": f"m-{token[0]}"}], "quota": None},
        )
        return types.SimpleNamespace(clock_fn=lambda: 1000.0, external_agent_controller=ctl, _executor_probe_cache={})

    def test_account_change_refreshes_cached_models_at_once(self) -> None:
        token, calls = ["a:0"], []
        eng = self._fake_engine(token, calls)
        probe = LunaSolWorkflowEngine._probe_executor_for_routing
        self.assertEqual(probe(eng, "antigravity")["models"], ["m-a:0"])
        probe(eng, "antigravity")
        self.assertEqual(len(calls), 1)  # cached
        token[0] = "b:1"
        self.assertEqual(probe(eng, "antigravity")["models"], ["m-b:1"])
        self.assertEqual(len(calls), 2)
        self.assertEqual(list(eng._executor_probe_cache), ["antigravity|b:1"])

    def test_only_a_usage_limit_recorded_before_the_owners_switch_is_set_aside(self) -> None:
        check = LunaSolWorkflowEngine._usage_limit_is_from_earlier_account
        ctl = types.SimpleNamespace(account_activated_at=lambda k: "2026-12-17T10:00:00.000000Z")
        self.assertTrue(check(ctl, "codex", {"updated_at_utc": "2026-12-17T09:59:59.000000Z"}))
        self.assertFalse(check(ctl, "codex", {"updated_at_utc": "2026-12-17T10:00:01.000000Z"}))
        self.assertFalse(check(types.SimpleNamespace(account_activated_at=lambda k: None), "codex", {"updated_at_utc": "2026-12-17T09:00:00Z"}))
        self.assertFalse(check(types.SimpleNamespace(), "codex", {"updated_at_utc": "2026-12-17T09:00:00Z"}))


@unittest.skipUnless(HAVE_BWRAP, "bwrap is required for the sandboxed status checks")
class ConnectedAccountsApiTests(unittest.TestCase):
    def setUp(self) -> None:
        os.environ["LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS"] = "1"
        self._td = tempfile.TemporaryDirectory(prefix="accounts_api_")
        self.root = Path(self._td.name)
        self.state_root = self.root / "state_root"
        self.state_root.mkdir()
        self.bins = install_executor_doubles(self.root / "bin")
        self.profiles = self.root / "profiles"
        self.launched: List[List[str]] = []
        env = {"MOCK_ACCOUNTS": "1", "MOCK_LOGIN_EMAIL": "owner.person@example.com",
               "DECIPLAIN_ANTIGRAVITY_HOME": str(self.profiles / "antigravity"),
               "PATH": f"{self.root / 'bin'}:{os.environ.get('PATH', '')}"}
        self._env = mock.patch.dict(os.environ, env)
        self._env.start()
        install_synthetic_configuration(self.state_root, boundary=None)
        self.rt = OrchestratorRuntime(state_root=self.state_root, allow_testclient=True, keyring=MemoryKeyringBackend(),
                                      auto_preflight_enabled=False, executor_profiles_root=self.profiles,
                                      account_terminal_launcher=self._launcher, account_controller_factory=self._ctl,
                                      account_browser_opener=str(self.bins["browser"]))  # never the real browser
        self.rt.operator_boundary.ensure_key_initialized()
        app = FastAPI()
        app.include_router(create_orchestrator_router(lambda: self.rt))
        self.client = TestClient(app, base_url="http://127.0.0.1:8788")
        tok, _ = self.rt.session_manager.issue_unlock_token(ttl_seconds=120.0)
        r = self.client.post("/api/orchestrator/auth/unlock", json={"unlock_token": tok}, headers=self._h())
        self.assertEqual(r.status_code, 200, r.text)
        self.csrf = r.json()["csrf_token"]

    def tearDown(self) -> None:
        SIGN_IN_WATCHERS.wait()
        self._env.stop()
        self._td.cleanup()

    def _ctl(self, store: AccountStore) -> Any:
        from integration.operator_cli import _build_external_agent_controller

        ctl = _build_external_agent_controller(store=types.SimpleNamespace(db_path=self.state_root / "account_checks" / "none.db"),  # type: ignore[arg-type]
                                               boundary=self.rt.operator_boundary, codex_bin=str(self.bins["codex"]),
                                               claude_bin=str(self.bins["claude_code"]), agy_bin=str(self.bins["antigravity"]))
        ctl.account_store = store
        ctl.copy_host_auth = False
        return ctl

    def _launcher(self, argv: List[str]) -> int:
        """Stands in for the owner completing the official sign-in in the terminal window."""
        self.launched.append(list(argv))
        inner = argv[argv.index("-e") + 1:]
        subprocess.run(inner, check=True, capture_output=True, text=True)
        return 4242

    def _h(self, csrf: Optional[str] = None) -> Dict[str, str]:
        h = {"Origin": "http://127.0.0.1:8788", "Sec-Fetch-Site": "same-origin"}
        if csrf:
            h["X-Orchestrator-CSRF"] = csrf
        return h

    def _step_up(self, action: str, target: str) -> Dict[str, str]:
        r = self.client.post("/api/orchestrator/auth/step-up/challenge", json={"action": action, "target_id": target}, headers=self._h(self.csrf))
        self.assertEqual(r.status_code, 200, r.text)
        ch = r.json()
        return {"challenge_id": ch["challenge_id"], "confirmation_token": ch["confirmation_token"]}

    def _post(self, path: str, body: Optional[Dict[str, Any]] = None) -> Any:
        return self.client.post(f"/api/orchestrator{path}", json=body or {}, headers=self._h(self.csrf))

    def _overview(self) -> Dict[str, Any]:
        r = self.client.get("/api/orchestrator/accounts", headers=self._h())
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def _kind(self, ov: Dict[str, Any], kind: str) -> Dict[str, Any]:
        return next(k for k in ov["kinds"] if k["kind"] == kind)

    def test_full_owner_flow_connect_sign_in_check_switch_disconnect(self) -> None:
        ov = self._overview()
        self.assertEqual([k["kind"] for k in ov["kinds"]], ["codex", "claude_code", "antigravity"])
        self.assertTrue(ov["changes_allowed"])
        self.assertEqual(self._kind(ov, "codex")["active_profile_id"], "codex:computer")

        # Connect needs the owner's step-up confirmation.
        self.assertEqual(self._post("/accounts/antigravity/connect", {"label": "Second"}).status_code, 403)
        r = self._post("/accounts/antigravity/connect", {"label": "Second", "step_up": self._step_up("account_connect", "antigravity")})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        pid = body["profile"]["profile_id"]
        self.assertTrue(body["sign_in"]["launched"])
        self.assertEqual(body["profile"]["sign_in_attempt"]["phase"], "SIGNING_IN")
        SIGN_IN_WATCHERS.wait()  # no "check" call: Deciplain notices and checks by itself
        prof = next(p for p in self._kind(self._overview(), "antigravity")["profiles"] if p["profile_id"] == pid)
        self.assertEqual((prof["sign_in_attempt"]["outcome"], prof["status"]["sign_in"]), ("SIGNED_IN", "SIGNED_IN"))
        self.assertEqual(self._post(f"/accounts/profiles/{pid}/sign-in/cancel").status_code, 409)  # nothing open to cancel
        self.assertIn("agy login --no-browser", body["sign_in"]["command"])  # shown only as the fallback to run by hand
        self.assertEqual((body["sign_in"]["method"], self.launched), ("browser", []))  # Antigravity: browser, no window
        self.assertEqual(body["profile"]["sign_in_methods"], ["browser", "code"])
        self.assertEqual(self._post(f"/accounts/profiles/{pid}/sign-in/reopen").status_code, 409)  # no page open
        self.assertFalse(body["profile"]["active"])

        # The link-and-code sign-in stays available, in a terminal window, and also needs the step-up.
        r = self._post(f"/accounts/profiles/{pid}/sign-in", {"method": "code", "step_up": self._step_up("account_sign_in", pid)})
        self.assertEqual((r.status_code, r.json()["sign_in"]["method"]), (200, "code"), r.text)
        self.assertEqual(self.launched[0][0], "konsole") if shutil.which("konsole") else None
        self.assertEqual(self._post(f"/accounts/profiles/{pid}/sign-in", {"method": "nonsense",
                                    "step_up": self._step_up("account_sign_in", pid)}).status_code, 422)
        SIGN_IN_WATCHERS.wait()

        # Zero-inference check inside the sandbox: signed in, identity masked, models and quota read.
        r = self._post(f"/accounts/profiles/{pid}/check")
        self.assertEqual(r.status_code, 200, r.text)
        prof = r.json()
        self.assertEqual(prof["status"]["sign_in"], "SIGNED_IN", prof)
        self.assertEqual(prof["status"]["identity_masked"], "o•••@example.com")
        self.assertIn("gemini-4-carbon-high", prof["models"])
        self.assertTrue(prof["quota_groups"])
        whole = json.dumps(self._overview())
        self.assertNotIn("owner.person", whole)
        self.assertNotIn("owner.person", (self.profiles / "users" / "local_owner" / "accounts.json").read_text())

        # Switch: step-up bound to this profile; generation bumps.
        wrong = self._step_up("account_switch", "antigravity:deciplain")
        self.assertEqual(self._post(f"/accounts/profiles/{pid}/activate", {"step_up": wrong}).status_code, 403)
        r = self._post(f"/accounts/profiles/{pid}/activate", {"step_up": self._step_up("account_switch", pid)})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["active"]["generation"], 1)
        self.assertEqual(self._kind(self._overview(), "antigravity")["active_profile_id"], pid)

        # Disconnect: official sign-out ran, folder gone, Antigravity falls back to the earlier profile.
        r = self._post(f"/accounts/profiles/{pid}/disconnect", {"step_up": self._step_up("account_disconnect", pid)})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["sign_out"]["ok"])
        self.assertFalse(Path(r.json()["removed"]["deleted_dir"]).exists())
        self.assertEqual(self._kind(self._overview(), "antigravity")["active_profile_id"], "antigravity:deciplain")

    def test_switch_refused_to_a_signed_out_account(self) -> None:
        store = AccountStore(actor="local_owner", root=self.profiles, legacy_antigravity_home=self.profiles / "antigravity")
        rec = store.create_profile("claude_code", "Unsigned")
        r = self._post(f"/accounts/profiles/{rec['profile_id']}/activate", {"step_up": self._step_up("account_switch", rec["profile_id"])})
        self.assertEqual(r.status_code, 409, r.text)
        self.assertIn("not signed in", r.json()["detail"])
        self.assertEqual(store.resolve_active("claude_code").profile_id, "claude_code:computer")

    def test_codex_and_claude_profiles_sign_in_and_check(self) -> None:
        for kind, expect_identity in (("codex", None), ("claude_code", "o•••@example.com")):
            r = self._post(f"/accounts/{kind}/connect", {"label": "Mine", "step_up": self._step_up("account_connect", kind)})
            self.assertEqual(r.status_code, 200, r.text)
            pid = r.json()["profile"]["profile_id"]
            SIGN_IN_WATCHERS.wait()
            prof = self._post(f"/accounts/profiles/{pid}/check").json()
            self.assertEqual(prof["status"]["sign_in"], "SIGNED_IN", prof)
            self.assertEqual(prof["status"].get("identity_masked"), expect_identity)
            self.assertIsNone(prof["models"])  # these CLIs do not report models; nothing is invented
            r = self._post(f"/accounts/profiles/{pid}/activate", {"step_up": self._step_up("account_switch", pid)})
            self.assertEqual(r.status_code, 200, r.text)

    def test_changes_refused_while_work_is_in_progress(self) -> None:
        frozen = synthetic_system_config()
        ws = self.root / "ws"
        ws.mkdir()
        pdir = self.state_root / "projects" / "busy_proj"
        pdir.mkdir(parents=True)
        db = pdir / "orchestrator.db"
        store = ProjectStateStore(db, enable_orchestrator_v2_schema=True, enforce_private_mode=True)
        store.create_or_load_project(project_id="busy_proj", objective="", constraints=[], workspace_path=str(ws),
                                     active_luna_model=frozen.luna.primary.model_id, active_sol_model=frozen.sol.primary.model_id)
        self.rt.registry.register_project(project_id="busy_proj", label="Busy Project", workspace_path=ws, db_path=db,
                                          state_dir=pdir, read_only_workspace=True)
        store.create_external_agent_run(run_id="run_1", project_id="busy_proj", task_id="T1", task_revision=1, agent_kind="codex",
                                        grant_id=None, status="RUNNING", resume_session_id=None, git_head_before=None, command_argv=[])
        ov = self._overview()
        self.assertFalse(ov["changes_allowed"])
        self.assertEqual(ov["active_execution"][0]["label"], "Busy Project")
        r = self._post("/accounts/codex/connect", {"label": "Work", "method": "code", "step_up": self._step_up("account_connect", "codex")})
        pid = r.json()["profile"]["profile_id"]  # connecting a new, unused account is allowed
        SIGN_IN_WATCHERS.wait()
        r = self._post(f"/accounts/profiles/{pid}/activate", {"step_up": self._step_up("account_switch", pid)})
        self.assertEqual(r.status_code, 409, r.text)
        self.assertIn("Busy Project", r.json()["detail"])
        self.assertEqual(self._kind(self._overview(), "codex")["active_profile_id"], "codex:computer")
        store.update_external_agent_run("run_1", status="COMPLETED") if hasattr(store, "update_external_agent_run") else None
        r = self._post(f"/accounts/profiles/{pid}/activate", {"step_up": self._step_up("account_switch", pid)})
        self.assertEqual(r.status_code, 200, r.text)

    def test_this_computers_sign_in_cannot_be_disconnected_or_signed_in_here(self) -> None:
        r = self._post("/accounts/profiles/codex:computer/disconnect", {"step_up": self._step_up("account_disconnect", "codex:computer")})
        self.assertEqual(r.status_code, 409)
        r = self._post("/accounts/profiles/codex:computer/sign-in", {"step_up": self._step_up("account_sign_in", "codex:computer")})
        self.assertEqual(r.status_code, 409)
        r = self._post("/accounts/profiles/codex:../../x/check")
        self.assertIn(r.status_code, (404, 405))


if __name__ == "__main__":
    unittest.main()
