"""Run: python -I -m unittest discover -s tests   (Linux/Windows; the Windows-only parts are not covered)"""
import json, os, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from wmcp import core


class T(unittest.TestCase):
    def test_add_remove_keeps_other_servers_and_backs_up(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "claude_desktop_config.json"
            p.write_text(json.dumps({"mcpServers": {"other": {"command": "x"}}, "theme": "dark"}))
            b = core.add_claude_entry(p, r"C:\u\uvx.exe")
            data = json.loads(p.read_text())
            self.assertIn("other", data["mcpServers"]); self.assertEqual(data["theme"], "dark")
            self.assertEqual(data["mcpServers"]["windows-mcp"]["args"], ["windows-mcp", "serve"])
            self.assertTrue(b and b.exists())
            self.assertTrue(core.remove_claude_entry(p))
            self.assertEqual(list(json.loads(p.read_text())["mcpServers"]), ["other"])

    def test_missing_file_is_created_and_broken_json_untouched(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "new" / "c.json"
            self.assertIsNone(core.add_claude_entry(p, "uvx"))
            bad = Path(d) / "bad.json"; bad.write_text("{oops")
            with self.assertRaises(Exception): core.add_claude_entry(bad, "uvx")
            self.assertEqual(bad.read_text(), "{oops")

    def test_serve_args_are_local_only_and_token_not_in_args(self):
        a = core.serve_args("uvx")
        self.assertIn("127.0.0.1", a); self.assertNotIn("0.0.0.0", a); self.assertNotIn("--auth-key", a)


if __name__ == "__main__":
    unittest.main()
