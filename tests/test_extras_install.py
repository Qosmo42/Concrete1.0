"""Contract tests for extras/install.sh (install, uninstall, backup, IPC)."""

import os
import stat
import subprocess
import unittest
from pathlib import Path

from tests.utils import TempEnv

_REPO = Path(__file__).resolve().parent.parent
_SCRIPT = _REPO / "extras" / "install.sh"
_PLACEHOLDER_HOME = "/home/user"

_CORE_BIN = (
    "mpvpaper-autopause",
    "record-toggle",
    "kitty-smart-paste",
    "kitty",
    "welcome",
    "ocr",
)
_LOCAL_BIN = ("glitch-focus-accent", "nvim-open")
_YAZI_FILES = ("yazi.toml", "keymap.toml", "init.lua", "package.toml", "theme.toml")


class TestExtrasInstaller(unittest.TestCase):
    def setUp(self):
        self._ctx = TempEnv()
        self._ctx.__enter__()
        self.home = self._ctx.home
        self.stub_dir = self.home / "stub-bin"
        self.stub_dir.mkdir()
        self.noctalia_log = self.home / "noctalia.log"
        self.sudo_log = self.home / "sudo.log"
        self.sources_file = self.home / "sources.txt"
        self.sources_file.write_text("", encoding="utf-8")
        self._write_stub(
            "noctalia",
            '#!/bin/sh\n'
            'printf "%s\\n" "$*" >> "$NOCTALIA_STUB_LOG"\n'
            'if [ "$1" = msg ] && [ "$2" = plugins ] && [ "$3" = source ] && [ "$4" = list ]; then\n'
            '    cat "$NOCTALIA_STUB_SOURCES" 2>/dev/null || true\n'
            'fi\n'
            'exit 0\n',
        )
        self._write_stub(
            "sudo",
            '#!/bin/sh\n'
            'printf "%s\\n" "$*" >> "$SUDO_STUB_LOG"\n'
            'if [ "$1" = test ]; then exit 1; fi\n'
            'exit 0\n',
        )
        self.plugin_root = self.home / "Projects" / "noctalia-plugins"
        self.plugin_dir = self.plugin_root / "pkg-center"
        self.state_dir = self.home / ".local" / "state" / "glitch-extras"

    def tearDown(self):
        self._ctx.__exit__()

    def _write_stub(self, name, body):
        path = self.stub_dir / name
        path.write_text(body, encoding="utf-8")
        path.chmod(0o755)

    def _run(self, *args, noctalia_bin=None):
        env = os.environ.copy()
        env["PATH"] = f"{self.stub_dir}:/usr/bin:/bin"
        env["LANG"] = "C"
        env["NOCTALIA_STUB_LOG"] = str(self.noctalia_log)
        env["NOCTALIA_STUB_SOURCES"] = str(self.sources_file)
        env["SUDO_STUB_LOG"] = str(self.sudo_log)
        if noctalia_bin is not None:
            env["NOCTALIA_BIN"] = noctalia_bin
        return subprocess.run(
            ["/bin/bash", str(_SCRIPT), *args],
            capture_output=True,
            text=True,
            timeout=30,
            env=env,
            cwd=str(_REPO),
        )

    def test_default_install_backs_up_and_uninstall_restores(self):
        custom_welcome = self.home / "bin" / "welcome"
        custom_welcome.parent.mkdir(parents=True)
        custom_welcome.write_text("#!/bin/sh\necho mine\n", encoding="utf-8")
        custom_welcome.chmod(0o700)

        self.plugin_dir.mkdir(parents=True)
        (self.plugin_dir / "old.txt").write_text("keep me\n", encoding="utf-8")

        proc = self._run("install")
        self.assertEqual(proc.returncode, 0, proc.stderr)

        for name in _CORE_BIN:
            target = self.home / "bin" / name
            self.assertTrue(target.is_file(), f"missing {target}")
            self.assertTrue(target.stat().st_mode & stat.S_IXUSR, f"not executable: {target}")
        for name in _LOCAL_BIN:
            target = self.home / ".local" / "bin" / name
            self.assertTrue(target.is_file(), f"missing {target}")
            self.assertTrue(target.stat().st_mode & stat.S_IXUSR, f"not executable: {target}")

        desktop = self.home / ".local" / "share" / "applications" / "nvim-remote.desktop"
        desktop_text = desktop.read_text(encoding="utf-8")
        self.assertIn(f"{self.home}/.local/bin/nvim-open", desktop_text)
        self.assertNotIn(_PLACEHOLDER_HOME, desktop_text)

        self.assertTrue((self.plugin_dir / "plugin.toml").is_file())
        self.assertFalse((self.plugin_dir / "old.txt").exists())

        backup = self.state_dir / "backup" / "home" / "bin" / "welcome"
        self.assertEqual(backup.read_text(encoding="utf-8"), "#!/bin/sh\necho mine\n")

        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertIn(f"msg plugins source add local path {self.plugin_root}", log)
        self.assertIn("msg plugins enable steven/pkg-center", log)

        status = self._run("status")
        self.assertEqual(status.returncode, 0, status.stderr)
        self.assertIn(f"[✓] {self.home / 'bin' / 'welcome'}", status.stdout)

        # Re-installing must keep the original backup, not overwrite it with ours.
        proc = self._run("install")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(backup.read_text(encoding="utf-8"), "#!/bin/sh\necho mine\n")

        proc = self._run("uninstall")
        self.assertEqual(proc.returncode, 0, proc.stderr)

        for name in _CORE_BIN:
            if name == "welcome":
                continue
            self.assertFalse((self.home / "bin" / name).exists(), f"left behind: {name}")
        for name in _LOCAL_BIN:
            self.assertFalse((self.home / ".local" / "bin" / name).exists(), f"left behind: {name}")
        self.assertFalse(desktop.exists())
        self.assertFalse((self.plugin_dir / "plugin.toml").exists())
        self.assertEqual((self.plugin_dir / "old.txt").read_text(encoding="utf-8"), "keep me\n")
        self.assertEqual(custom_welcome.read_text(encoding="utf-8"), "#!/bin/sh\necho mine\n")
        self.assertFalse(self.state_dir.exists())

        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertIn("msg plugins disable steven/pkg-center", log)
        self.assertIn("msg plugins source remove local", log)

    def test_optional_configs_settings_and_polkit(self):
        tmux_conf = self.home / ".config" / "tmux" / "tmux.conf"
        tmux_conf.parent.mkdir(parents=True)
        tmux_conf.write_text("# my tmux\n", encoding="utf-8")
        settings = self.home / ".local" / "state" / "noctalia" / "settings.toml"
        settings.parent.mkdir(parents=True)
        settings.write_text("old = true\n", encoding="utf-8")

        proc = self._run("install", "--with-configs", "--with-settings", "--with-polkit")
        self.assertEqual(proc.returncode, 0, proc.stderr)

        tmux_text = tmux_conf.read_text(encoding="utf-8")
        self.assertNotIn(_PLACEHOLDER_HOME, tmux_text)
        self.assertIn(f"{self.home}/.config/tmux/themes/noctalia.conf", tmux_text)
        self.assertTrue((self.home / ".config" / "tmux" / "themes" / "noctalia.conf").is_file())
        for name in _YAZI_FILES:
            self.assertTrue((self.home / ".config" / "yazi" / name).is_file(), f"missing {name}")

        settings_text = settings.read_text(encoding="utf-8")
        self.assertNotIn(_PLACEHOLDER_HOME, settings_text)
        self.assertIn(f"{self.home}/Projects/noctalia-plugins", settings_text)

        sudo_log = self.sudo_log.read_text(encoding="utf-8")
        self.assertIn(
            "install -Dm644 -- ",
            sudo_log,
        )
        self.assertIn("/etc/polkit-1/rules.d/49-pkg-center-pacman.rules", sudo_log)

        manifest = (self.state_dir / "manifest.tsv").read_text(encoding="utf-8")
        self.assertIn(
            "/etc/polkit-1/rules.d/49-pkg-center-pacman.rules\t",
            manifest,
        )
        root_lines = [
            line for line in manifest.splitlines()
            if line.startswith("/etc/polkit-1/rules.d/49-pkg-center-pacman.rules\t")
        ]
        self.assertTrue(root_lines and root_lines[0].endswith("\t1"))

        proc = self._run("uninstall")
        self.assertEqual(proc.returncode, 0, proc.stderr)

        self.assertEqual(tmux_conf.read_text(encoding="utf-8"), "# my tmux\n")
        self.assertEqual(settings.read_text(encoding="utf-8"), "old = true\n")
        for name in _YAZI_FILES:
            self.assertFalse((self.home / ".config" / "yazi" / name).exists(), f"left behind: {name}")
        sudo_log = self.sudo_log.read_text(encoding="utf-8")
        self.assertIn(
            "rm -rf -- /etc/polkit-1/rules.d/49-pkg-center-pacman.rules",
            sudo_log,
        )
        self.assertFalse(self.state_dir.exists())

    def test_existing_source_name_collision_uses_unique_name(self):
        self.sources_file.write_text("local path /opt/other-plugins\n", encoding="utf-8")

        proc = self._run("install")
        self.assertEqual(proc.returncode, 0, proc.stderr)

        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertIn(f"msg plugins source add glitch-local path {self.plugin_root}", log)

        proc = self._run("uninstall")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertIn("msg plugins source remove glitch-local", log)

    def test_existing_matching_source_is_not_added_or_removed(self):
        self.sources_file.write_text(f"local path {self.plugin_root}\n", encoding="utf-8")

        proc = self._run("install")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertNotIn("msg plugins source add", log)
        self.assertIn("msg plugins enable steven/pkg-center", log)

        proc = self._run("uninstall")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        log = self.noctalia_log.read_text(encoding="utf-8")
        self.assertNotIn("msg plugins source remove", log)

    def test_noctalia_unavailable_prints_manual_hint(self):
        proc = self._run("install", noctalia_bin="/bin/false")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("plugins source add", proc.stderr + proc.stdout)
        self.assertIn("plugins enable steven/pkg-center", proc.stderr + proc.stdout)
        self.assertFalse((self.state_dir / "added-source").exists())


if __name__ == "__main__":
    unittest.main()
