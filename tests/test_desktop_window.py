"""Deciplain's own window (X7), the parts that do not need Windows: which addresses may load, the saved position, the
pairing of the window's profile, the fallback to a browser window, and the WebView2 tables. The window itself is
tested on Windows by tools/window_test/window_test.py."""
from __future__ import annotations

import ast
import json
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from backend import desktop_window as dw
from backend import orchestrator_launcher as launcher
from backend.platform_support import PlatformFeatureUnavailable, window_windows as ww

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = "http://127.0.0.1:8000"
DEVICE, OTHER = "dev_" + "a" * 24, "dev_" + "b" * 24


class AddressPolicyTests(unittest.TestCase):
    def test_only_a_plain_loopback_address_can_be_opened(self):
        self.assertEqual(dw.app_origin("http://127.0.0.1:8000"), ORIGIN)
        self.assertEqual(dw.app_origin("http://[::1]:8000/"), "http://[::1]:8000")
        for bad in ("https://127.0.0.1:8000", "http://localhost:8000", "http://example.com:8000", "http://127.0.0.1",
                    "http://127.0.0.1:8000/x", "http://127.0.0.1:8000/?t=1", "http://127.0.0.1:8000/#t",
                    "http://u:p@127.0.0.1:8000", "http://127.0.0.1.example.com:8000", "file:///C:/x", "", "javascript:1"):
            with self.assertRaises(ValueError, msg=bad):
                dw.app_origin(bad)

    def test_page_stays_on_deciplains_origin(self):
        go = lambda uri, user=True, new=False: dw.navigation_decision(uri, ORIGIN, user_initiated=user, new_window=new)
        for uri in (ORIGIN, ORIGIN + "/", ORIGIN + "/assets/a.js?x=1#y"):
            self.assertEqual(go(uri, user=False), dw.ALLOW, uri)
            self.assertEqual(go(uri, new=True), dw.BLOCK, uri)
        # look-alikes and other ports are other sites: a click opens the default browser, a script gets nothing
        for uri in ("http://127.0.0.1:8001/", "http://localhost:8000/", "https://127.0.0.1:8000/", "https://example.com/a",
                    "http://127.0.0.1:8000.example.com/"):
            self.assertIn(go(uri), (dw.EXTERNAL, dw.BLOCK), uri)
            self.assertNotEqual(go(uri), dw.ALLOW, uri)
            self.assertEqual(go(uri, user=False), dw.BLOCK, uri)
        self.assertEqual(go("https://example.com/a", new=True), dw.EXTERNAL)

    def test_only_ordinary_web_links_reach_the_system(self):
        for bad in ("file:///C:/Windows/System32/calc.exe", "javascript:alert(1)", "ms-settings:", "search-ms:query=x",
                    "\\\\server\\share\\x.exe", "C:\\x.exe", "https://u:p@example.com/", "http:///x", "https://a b.com/",
                    "https://example.com/\n--x", "https://example.com/" + "a" * 2100, "http://127.0.0.1:8000@evil.example/",
                    "http://x:99999/", "", "about:blank"):
            self.assertIsNone(dw.external_url(bad), bad)
            for new in (False, True):
                decision = dw.navigation_decision(bad, ORIGIN, user_initiated=True, new_window=new)
                self.assertEqual(decision, dw.ALLOW if bad == "about:blank" and not new else dw.BLOCK, bad)
        self.assertEqual(dw.external_url("https://example.com/a?b=c#d"), "https://example.com/a?b=c#d")

    def test_runtime_environment_overrides_are_dropped(self):
        env = {"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": "--remote-debugging-port=1", "webview2_user_data_folder": "x", "PATH": "p"}
        self.assertEqual(len(ww.drop_webview_environment(env)), 2)
        self.assertEqual(env, {"PATH": "p"})


class StateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_position_round_trip_and_bad_files(self):
        self.assertEqual(dw.load_window_state(self.root), {})
        dw.save_window_state(self.root, (-1500, 20, -300, 800), True)  # a screen to the left of the main one
        self.assertEqual(dw.load_window_state(self.root), {"rect": [-1500, 20, -300, 800], "maximized": True})
        for bad in ("", "[]", "{", '{"rect": [1,2,3]}', '{"rect": [0,0,10,10]}', '{"rect": [0,0,"9","9"]}',
                    '{"rect": [0,0,1e9,1e9]}', '{"rect": [true,0,900,900]}', '{"rect": [0,0,900,99999999999]}'):
            (self.root / dw.WINDOW_STATE_FILENAME).write_text(bad)
            self.assertEqual(dw.load_window_state(self.root), {}, bad)

    def test_pairing_is_remembered_inside_the_profile(self):
        self.assertIsNone(dw.paired_device_id(self.root))
        dw.remember_paired_device(self.root, DEVICE)
        self.assertEqual(dw.paired_device_id(self.root), DEVICE)
        (self.root / dw.WINDOW_PROFILE_DIRNAME / dw.DEVICE_BINDING_FILENAME).write_text('{"device_id": "../x"}')
        self.assertIsNone(dw.paired_device_id(self.root))
        with self.assertRaises(ValueError):
            dw.remember_paired_device(self.root, "x")

    @unittest.skipIf(os.name == "nt", "creating links needs extra rights on Windows")
    def test_links_are_refused(self):
        with tempfile.TemporaryDirectory() as other:
            (self.root / dw.WINDOW_PROFILE_DIRNAME).symlink_to(other)
            with self.assertRaises(PermissionError):
                dw.window_profile_dir(self.root)


class PairingTests(unittest.TestCase):
    """Each profile has its own key, so the launcher must arm the device that belongs to the profile it opens."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def arm(self, own_window, arm_result):
        with mock.patch.object(launcher, "arm_browser_handoff", return_value=arm_result) as arm, \
                mock.patch.object(launcher, "auto_enroll_first_launch_device", return_value={"armed": True, "device_id": OTHER}) as enroll:
            res = launcher._arm_sign_in(state_root=self.root, host="127.0.0.1", port=8000, keyring=None, own_window=own_window)
        return res, arm, enroll

    def test_first_own_window_is_paired_even_when_a_browser_profile_already_is(self):
        res, arm, enroll = self.arm(True, {"armed": True})
        arm.assert_not_called()  # arming the browser's device would leave the window on the unlock screen
        enroll.assert_called_once()
        self.assertTrue(res["armed"])
        self.assertEqual(dw.paired_device_id(self.root), OTHER)

    def test_paired_window_uses_its_device_and_the_browser_never_does(self):
        dw.remember_paired_device(self.root, DEVICE)
        _, arm, enroll = self.arm(True, {"armed": True})
        self.assertEqual((arm.call_args.kwargs["device_id"], arm.call_args.kwargs["exclude_device_id"]), (DEVICE, None))
        enroll.assert_not_called()
        _, arm, _ = self.arm(False, {"armed": True})
        self.assertEqual((arm.call_args.kwargs["device_id"], arm.call_args.kwargs["exclude_device_id"]), (None, DEVICE))

    def test_other_problems_never_pair_a_new_device(self):
        dw.remember_paired_device(self.root, DEVICE)
        for reason in ("KEYRING_KEY_MISSING: x", "ARM_BEGIN_FAILED", "KEYRING_UNAVAILABLE"):
            res, _, enroll = self.arm(True, {"armed": False, "reason": reason})
            enroll.assert_not_called()
            self.assertFalse(res["armed"])

    def test_excluded_and_selected_devices(self):
        from backend.platform_support.local_ipc import current_user_id

        rec = lambda d, used: SimpleNamespace(device_id=d, is_active_at=lambda _n: True, linux_uid=current_user_id(),
                                              expected_origin=ORIGIN, last_used_at_epoch=used, created_at_epoch=1.0)
        store = mock.Mock(**{"list_devices.return_value": [rec(DEVICE, 9.0), rec(OTHER, 1.0)]})
        ring = mock.Mock(**{"load_device_private_key.return_value": None})
        with mock.patch.object(launcher, "TrustedDeviceStore", return_value=store):
            for kwargs, chosen in (({}, DEVICE), ({"device_id": OTHER}, OTHER), ({"exclude_device_id": DEVICE}, OTHER)):
                launcher.arm_browser_handoff(state_root=self.root, keyring=ring, **kwargs)
                self.assertEqual(ring.load_device_private_key.call_args.kwargs["device_id"], chosen)
            res = launcher.arm_browser_handoff(state_root=self.root, keyring=ring, device_id="dev_" + "c" * 24)
            self.assertTrue(res["reason"].startswith("NO_ACTIVE_ENROLLED_DEVICE"))


class LaunchTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.events = []

    def launch(self, *, available=True, hwnd=42, server_error=None, alive=True, **kw):
        ev = self.events
        proc = mock.Mock(**{"poll.return_value": None if alive else 3})
        proc.terminate.side_effect = lambda: ev.append("terminate")

        def server(**_k):
            ev.append("server")
            if server_error:
                raise server_error
            return {"started_new": True}

        def arm(**k):
            ev.append("arm window" if k["own_window"] else "arm browser")
            return {"armed": True}

        with mock.patch.object(dw, "runtime_status", return_value={"available": available, "engine": "webview2", "version": "1", "reason": "no runtime"}), \
                mock.patch.object(ww, "find_window", return_value=None), \
                mock.patch.object(ww, "show_window", create=True, side_effect=lambda h: ev.append(f"show {h}")), \
                mock.patch.object(launcher, "_start_own_window", side_effect=lambda *_a: ev.append("window") or proc), \
                mock.patch.object(launcher, "_wait_for_own_window", side_effect=lambda *_a: ev.append("ready") or hwnd), \
                mock.patch.object(launcher, "ensure_server_running", side_effect=server), \
                mock.patch.object(launcher, "_arm_sign_in", side_effect=arm), \
                mock.patch.object(launcher, "build_chrome_launch_command", return_value=["browser"]), \
                mock.patch.object(launcher.subprocess, "Popen", side_effect=lambda cmd, **_k: ev.append(cmd[0])):
            return launcher.launch_desktop_session(state_root=self.root, **kw)

    def test_sign_in_is_armed_only_when_the_window_can_load_the_page(self):
        res = self.launch()
        self.assertEqual(self.events, ["window", "server", "ready", "arm window", "show 42"])
        self.assertEqual((res["window"], res["browser_launched"], res["chrome_argv"]), ("app", False, []))

    def test_an_open_page_asks_the_address_the_interface_uses(self):
        repo = Path(__file__).resolve().parents[1]
        client = (repo / "frontend" / "src" / "orchestratorApi.ts").read_text(encoding="utf-8")
        self.assertIn("const BASE = '/api/orchestrator';", client)
        self.assertIn("('/auth/session',", client)
        self.assertIn("fetch('/api/orchestrator/auth/session',", ww.SIGN_IN_AGAIN_SCRIPT)

    def test_without_the_runtime_a_browser_window_opens(self):
        res = self.launch(available=False)
        self.assertEqual(self.events, ["server", "arm browser", "browser"])
        self.assertEqual((res["window"], res["window_fallback_reason"]), ("browser", "no runtime"))

    def test_a_web_view_that_fails_falls_back_without_a_leftover_window(self):
        res = self.launch(hwnd=None)
        self.assertEqual(self.events, ["window", "server", "ready", "terminate", "arm browser", "browser"])
        self.assertEqual(res["window"], "browser")

    def test_no_window_is_left_waiting_when_the_server_cannot_start(self):
        with self.assertRaises(launcher.ServerIdentityError):
            self.launch(server_error=launcher.ServerIdentityError("PORT_OCCUPIED_BY_UNEXPECTED_SERVICE"))
        self.assertEqual(self.events, ["window", "server", "terminate"])

    def test_the_browser_can_be_chosen_and_the_window_can_be_required(self):
        self.launch(window="browser")
        self.assertEqual(self.events, ["server", "arm browser", "browser"])
        with self.assertRaisesRegex(RuntimeError, "APP_WINDOW_UNAVAILABLE"):
            self.launch(window="app", available=False)
        self.assertIn("own window", launcher.format_desktop_startup_error(RuntimeError("APP_WINDOW_UNAVAILABLE: x")))

    def test_no_browser_opens_nothing(self):
        res = self.launch(open_browser=False)
        self.assertEqual(self.events, ["server", "arm browser"])
        self.assertEqual(res["window"], "none")
        dw.remember_paired_device(self.root, DEVICE)
        self.events.clear()
        self.launch(open_browser=False)
        self.assertEqual(self.events, ["server", "arm window"])


class WindowsModuleTests(unittest.TestCase):
    def test_tables_are_well_formed(self):
        ids = [iid for iid, _ in ww.INTERFACES.values()] + list(ww.HANDLER_IDS.values())
        self.assertEqual(len(ids), len(set(ids)))
        for iid in ids:
            self.assertEqual(str(uuid.UUID(iid)), iid)
        for kind, (_, slots) in ww.INTERFACES.items():
            self.assertEqual(len(slots), len(set(slots.values())), kind)
            self.assertGreaterEqual(min(slots.values()), 3, f"{kind}: slots 0-2 belong to IUnknown")

    def test_every_method_and_event_used_is_in_the_tables(self):
        tree = ast.parse((ROOT / "backend/platform_support/window_windows.py").read_text(encoding="utf-8"))
        known = {m for _, slots in ww.INTERFACES.values() for m in slots}
        used = {n.args[0].value for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                and n.func.attr in ("call", "get", "text") and n.args and isinstance(n.args[0], ast.Constant)
                and not (isinstance(n.func.value, ast.Name) and n.func.value.id == "saved")}  # saved: a dictionary
        self.assertTrue(used)
        self.assertEqual({u for u in used if u not in known}, set())

    @unittest.skipIf(os.name == "nt", "the refusal of other systems")
    def test_refused_elsewhere(self):
        self.assertFalse(ww.runtime_status()["available"])
        self.assertIsNone(ww.find_window(ROOT))
        self.assertFalse(ww.close_window(ROOT))
        with self.assertRaises(PlatformFeatureUnavailable):
            ww.AppWindow(origin=ORIGIN, state_root=ROOT)

    def test_window_and_start_menu_entry_share_one_identity(self):
        iss = (ROOT / "packaging/windows/deciplain.iss").read_text(encoding="utf-8")
        self.assertIn(f'#define AppModelID "{ww.APP_USER_MODEL_ID}"', iss)
        self.assertEqual(iss.count('AppUserModelID: "{#AppModelID}"'), 2)
        self.assertLess(iss.index("--close-window', Exp"), iss.index("--stop', Exp"))

    def test_one_window_name_per_state_folder(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            self.assertEqual(ww.window_class_name(Path(a)), ww.window_class_name(Path(a) / "x" / ".."))
            self.assertNotEqual(ww.window_class_name(Path(a)), ww.window_class_name(Path(b)))
            self.assertLess(len(ww.window_class_name(Path(a))), 256)


if __name__ == "__main__":
    unittest.main()
