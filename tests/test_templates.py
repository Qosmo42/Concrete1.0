"""Template rendering: portable /home/user placeholders become real $HOME."""

import unittest

from tests.utils import TempEnv


class TestRenderTemplates(unittest.TestCase):
    def setUp(self):
        self._ctx = TempEnv()
        self._ctx.__enter__()
        self.env = self._ctx.env
        self.home = str(self.env.home)
        self.niri_dir = self.env.config_dir / "niri"
        self.niri_dir.mkdir(parents=True, exist_ok=True)

        self.niri_conf = self.niri_dir / "config.kdl"
        self.niri_conf.write_text(
            'spawn-at-startup "/home/user/bin/mpvpaper-autopause"\n',
            encoding="utf-8",
        )
        self.niri_custom = self.niri_dir / "__custom__.kdl"
        self.niri_custom.write_text(
            'environment {\n'
            '    PATH "/home/user/bin:/usr/bin"\n'
            '}\n'
            'binds {\n'
            '    Mod+Shift+S { spawn "/home/user/.local/bin/babry"; }\n'
            '}\n',
            encoding="utf-8",
        )
    def tearDown(self):
        self._ctx.__exit__()

    def test_full_render_replaces_placeholders_everywhere(self):
        from nyxuri.deploy.templates import _phase_render_templates

        _phase_render_templates()

        niri_conf = self.niri_conf.read_text(encoding="utf-8")
        self.assertIn(f"{self.home}/bin/mpvpaper-autopause", niri_conf)
        self.assertNotIn("/home/user", niri_conf)

        niri_custom = self.niri_custom.read_text(encoding="utf-8")
        self.assertIn(f'{self.home}/bin:/usr/bin', niri_custom)
        self.assertIn(f"{self.home}/.local/bin/babry", niri_custom)
        self.assertNotIn("/home/user", niri_custom)

    def test_only_app_scopes_custom_files(self):
        from nyxuri.deploy.templates import _phase_render_templates

        _phase_render_templates(only_app="kitty")

        self.assertIn("/home/user", self.niri_conf.read_text(encoding="utf-8"))
        self.assertIn("/home/user", self.niri_custom.read_text(encoding="utf-8"))

        self.niri_conf.write_text(
            'spawn-at-startup "/home/user/bin/mpvpaper-autopause"\n',
            encoding="utf-8",
        )
        self.niri_custom.write_text(
            'binds {\n'
            '    Mod+Shift+S { spawn "/home/user/.local/bin/babry"; }\n'
            '}\n',
            encoding="utf-8",
        )

        _phase_render_templates(only_app="niri")

        self.assertIn(self.home, self.niri_conf.read_text(encoding="utf-8"))
        self.assertIn(self.home, self.niri_custom.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
