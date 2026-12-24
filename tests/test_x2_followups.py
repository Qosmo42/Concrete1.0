"""X2 follow-ups (owner request, 20 December 2026).

1. Credential-store wording follows the store really in use: "System keyring" in generic text, the backend's own name
   ("KDE Wallet", "Windows Credential Manager", "macOS Keychain", ...) where it matters.
2. The offline demonstration no longer crashes a worker when it meets a turn it has no scripted answer for (the
   reported KeyError ('None', 'plan_correction') on a project other than the built-in demo, as when no model is
   connected). It is refused before dispatch, blames no model, and a repeat of the same block adds no new alert.

Everything runs offline in temporary folders: no network, no keyring, no paid request.
"""
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from backend.platform_support import secrets as ps_secrets  # noqa: E402
from tests.synthetic_fixtures import install_synthetic_configuration, synthetic_system_config  # noqa: E402


class KeyringWordingTests(unittest.TestCase):
    def test_display_name_follows_platform_and_desktop(self):
        with mock.patch.object(sys, "platform", "linux"):
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_CURRENT_DESKTOP": "KDE"}), "KDE Wallet")
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_SESSION_DESKTOP": "plasma"}), "KDE Wallet")
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_CURRENT_DESKTOP": "ubuntu:GNOME"}), "GNOME Keyring")
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_CURRENT_DESKTOP": "XFCE"}), "System keyring")
            self.assertEqual(ps_secrets.keyring_display_name({}), "System keyring")
        with mock.patch.object(sys, "platform", "win32"):
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_CURRENT_DESKTOP": "KDE"}), "Windows Credential Manager")
        with mock.patch.object(sys, "platform", "darwin"):
            self.assertEqual(ps_secrets.keyring_display_name({}), "macOS Keychain")
        with mock.patch.object(sys, "platform", "freebsd14"):
            self.assertEqual(ps_secrets.keyring_display_name({"XDG_CURRENT_DESKTOP": "KDE"}), "System keyring")

    def test_status_endpoint_reports_the_name(self):
        api = (REPO / "backend/orchestrator_api.py").read_text(encoding="utf-8")
        self.assertIn('"keyring_name": keyring_display_name(),', api)

    def test_interface_has_no_hard_coded_store_name(self):
        allowed = {"keyringWording.ts", "orchestratorTypes.ts", "HelpGuideView.tsx"}
        offenders = []
        for path in (REPO / "frontend/src").rglob("*.ts*"):
            if path.name in allowed:
                continue
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if re.search(r"KDE Wallet|KWallet", line):
                    offenders.append(f"{path.relative_to(REPO)}:{n}")
        self.assertEqual(offenders, [])
        wording = (REPO / "frontend/src/keyringWording.ts").read_text(encoding="utf-8")
        self.assertIn("export const SYSTEM_KEYRING = 'System keyring';", wording)
        ws = (REPO / "frontend/src/components/WorkspaceView.tsx").read_text(encoding="utf-8")
        self.assertIn("Save Key to ${keyringTitle}", ws)
        # The D-Bus service name is shown only for the Linux Secret Service stores.
        self.assertIn("keyringIsSecretService(credStatus) ?", ws)
        unlock = (REPO / "frontend/src/components/UnlockScreen.tsx").read_text(encoding="utf-8")
        self.assertIn("Protected by the system keyring", unlock)


class OfflineDemoNotScriptedTests(unittest.TestCase):
    def test_unscripted_turn_is_refused_before_dispatch(self):
        from integration.demo_local_workflow import SimulatedLedgerLiteTransport
        from integration.live_project_auth import LiveAuthorizationError

        cfg = synthetic_system_config()  # works in the public tree too (no frozen selection needed)
        t = SimulatedLedgerLiteTransport()
        with self.assertRaises(LiveAuthorizationError) as ctx:
            t.invoke(role="sol", model=cfg.sol.primary, turn_type="plan_correction", task_id=None, attempt_index=1,
                     prompt_payload={})
        self.assertIn("OFFLINE_DEMO_NOT_SCRIPTED", str(ctx.exception))
        self.assertIn("Nothing was sent", str(ctx.exception))
        with self.assertRaises(LiveAuthorizationError):
            t.invoke(role="observer", model=cfg.sol.primary, turn_type="anything", task_id="T9", attempt_index=1,
                     prompt_payload={})
        # Scripted turns are unchanged.
        ok = t.invoke(role="sol", model=cfg.sol.primary, turn_type="oneshot", task_id="T2", attempt_index=1,
                      prompt_payload={})
        self.assertTrue(ok.completed)
        self.assertFalse(ok.is_live_paid_call)
        plan = t.invoke(role="sol", model=cfg.sol.primary, turn_type="plan", task_id=None, attempt_index=1,
                        prompt_payload={})
        self.assertTrue(plan.completed)

    def test_reported_scenario_worker_waits_without_crash_incident_or_alert_flood(self):
        with tempfile.TemporaryDirectory(prefix="x2-demo-") as tmp:
            root = Path(tmp)
            (root / "ws").mkdir()
            (root / "home").mkdir()
            env = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY")}
            env.update(HOME=str(root / "home"), DBUS_SESSION_BUS_ADDRESS="unix:path=/nonexistent",
                       PYTHONDONTWRITEBYTECODE="1", LUNA_SOL_DISABLE_DESKTOP_NOTIFICATIONS="1")
            proj = root / "proj"
            cli = [sys.executable, "-m", "integration.operator_cli", "--state-dir", str(proj),
                   "--operator-key-path", str(proj / "operator.key")]

            def run(*args, timeout=120):
                return subprocess.run(cli + list(args), cwd=REPO, env=env, capture_output=True, text=True,
                                      timeout=timeout, stdin=subprocess.DEVNULL)

            self.assertEqual(run("init-operator-key").returncode, 0)
            # A configured role, as in the owner's tree (frozen selection) and in a public copy (signed settings).
            install_synthetic_configuration(proj)
            made = run("project", "create", "--project-id", "devtest", "--workspace", str(root / "ws"),
                       "--objective", "device test", "--seed-quotaguard-pilot")
            self.assertEqual(made.returncode, 0, made.stderr[-2000:])
            res = run("service", "run", "--project-id", "devtest", "--mode", "offline-demo",
                      "--allow-unauthenticated-offline-demo", "--max-cycles", "4", "--max-wait-seconds", "0.05",
                      timeout=300)
            self.assertEqual(res.returncode, 0, res.stderr[-3000:])
            self.assertNotIn("KeyError", res.stderr)
            self.assertNotIn("Traceback", res.stderr)

            db = sqlite3.connect(f"file:{root / 'proj' / 'workflow_state.db'}?mode=ro", uri=True)
            try:
                alerts = db.execute("SELECT summary FROM operator_alerts WHERE alert_code='LIVE_PREFLIGHT_OR_AUTH_BLOCKED'"
                                    ).fetchall()
                incidents = db.execute("SELECT COUNT(*) FROM model_incidents").fetchone()[0]
                routes = [r[0] for r in db.execute("SELECT availability_status FROM model_route_state")]
            finally:
                db.close()
            self.assertEqual(len(alerts), 1, alerts)  # four blocked cycles, one alert
            self.assertIn("OFFLINE_DEMO_NOT_SCRIPTED", alerts[0][0])
            self.assertEqual(incidents, 0)  # no model is blamed
            self.assertTrue(routes and all(r == "REACHABLE" for r in routes), routes)


if __name__ == "__main__":
    unittest.main()
