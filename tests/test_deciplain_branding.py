"""Deciplain rename: user-visible name + logo wiring, and the internal identifiers that must NOT change."""
import importlib.util
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class DeciplainBrandingTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform.startswith("linux"), "the Linux applications-menu entry (.desktop file)")
    def test_desktop_entry_is_named_and_has_an_icon(self) -> None:
        from backend.orchestrator_launcher import install_kde_desktop_entry, render_kde_desktop_entry

        text = render_kde_desktop_entry(state_root=Path("/tmp/deciplain-state-test"))
        self.assertIn("\nName=Deciplain\n", text)
        self.assertIn("\nIcon=deciplain\n", text)
        self.assertNotIn("Luna/Sol", text)
        # installing must write icons next to the (temporary) applications dir, never into the real home
        with tempfile.TemporaryDirectory() as tmp:
            apps = Path(tmp) / "applications"
            res = install_kde_desktop_entry(state_root=Path(tmp) / "state", applications_dir=apps)
            self.assertTrue(res["installed"])
            self.assertTrue((Path(tmp) / "icons" / "hicolor" / "256x256" / "apps" / "deciplain.png").is_file())
            self.assertTrue((Path(tmp) / "icons" / "hicolor" / "scalable" / "apps" / "deciplain.svg").is_file())
            for path in res["icons_installed"]:
                self.assertTrue(path.startswith(tmp))

    def test_page_title_and_favicon(self) -> None:
        html = (ROOT / "frontend" / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>Deciplain</title>", html)
        self.assertNotIn("Luna/Sol", html)
        for name in ("favicon.svg", "favicon-32.png", "apple-touch-icon.png"):
            self.assertTrue((ROOT / "frontend" / "public" / name).is_file(), name)
            self.assertIn(name, html)

    def test_no_old_product_name_in_ui_sources(self) -> None:
        offenders = []
        for path in (ROOT / "frontend" / "src").rglob("*"):
            if path.suffix in {".ts", ".tsx"} and path.name != "deviceCrypto.ts":
                if "Luna/Sol" in path.read_text(encoding="utf-8"):
                    offenders.append(path.name)
        self.assertEqual(offenders, [])

    def test_logo_code_matches_generator(self) -> None:
        font = Path("/usr/share/fonts/truetype/noto/NotoSansDisplay-SemiBold.ttf")
        if not font.is_file():
            self.skipTest("Noto Sans Display not installed")
        spec = importlib.util.spec_from_file_location("build_brand", ROOT / "brand" / "source" / "build_brand.py")
        mod = importlib.util.module_from_spec(spec)
        import sys

        sys.path.insert(0, str(ROOT / "brand" / "source"))
        try:
            spec.loader.exec_module(mod)
        finally:
            sys.path.pop(0)
        on_disk = (ROOT / "frontend" / "src" / "components" / "brandPaths.ts").read_text(encoding="utf-8")
        self.assertEqual(on_disk, mod.ts_module(), "brandPaths.ts is out of date: run brand/source/build_brand.py")
        for name in ("deciplain-logo-on-dark.svg", "deciplain-mark-on-dark.svg", "deciplain-app-icon.svg"):
            self.assertTrue((ROOT / "brand" / "svg" / name).is_file(), name)

    def test_internal_identifiers_were_not_renamed(self) -> None:
        """Renaming these would orphan the trusted device identity or break signed bindings."""
        crypto = (ROOT / "frontend" / "src" / "deviceCrypto.ts").read_text(encoding="utf-8")
        for token in ("luna_sol_device_identity_v2", "luna-sol-browser-enroll-v2", "luna-sol-browser-session-v2", "luna-sol-step-up-v1"):
            self.assertIn(token, crypto)
        launcher = (ROOT / "backend" / "orchestrator_launcher.py").read_text(encoding="utf-8")
        self.assertIn('CHROME_APP_CLASS = "luna-sol-orchestrator"', launcher)
        self.assertIn('DESKTOP_ENTRY_FILENAME = "luna-sol-orchestrator.desktop"', launcher)
        keyring = (ROOT / "backend" / "kde_keyring.py").read_text(encoding="utf-8")
        self.assertIn("Luna/Sol Trusted Device", keyring)
        self.assertIn("Luna/Sol Provider Credential", keyring)


if __name__ == "__main__":
    unittest.main()
