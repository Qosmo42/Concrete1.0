import json, os, subprocess, sys, tempfile, unittest
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
def validate(files):
    with tempfile.TemporaryDirectory() as d:
        for name, content in files.items(): open(os.path.join(d, name), "w", encoding="utf-8").write(content)
        r = subprocess.run([sys.executable, os.path.join(ROOT, "validate_narrative.py"), d], capture_output=True, text=True)
        return r.returncode, r.stdout
class Validator(unittest.TestCase):
    def test_ok(self):
        rc, out = validate({"a.json": json.dumps({"nodes": [{"id": "n1", "text_id": "L1", "next": "n2"}, {"id": "n2", "text_id": "L2"}]}), "loc.csv": "id,en\nL1,Hi\nL2,Bye\n"})
        self.assertEqual(rc, 0); self.assertIn("VALIDATION OK", out)
    def test_broken_link_and_missing_string(self):
        rc, out = validate({"a.json": json.dumps({"nodes": [{"id": "n1", "text_id": "L9", "next": "ghost"}]}), "loc.csv": "id,en\nL1,Hi\n"})
        self.assertEqual(rc, 1); self.assertIn("links to missing", out); self.assertIn("missing localization", out)
class Prompts(unittest.TestCase):
    def test_generic(self):
        import prompts
        p = prompts.first_prompt("o/r", "main", "sorne/x-1", "", "npm test", "Fix the bug")
        self.assertIn("npm test", p); self.assertNotIn("sparse-checkout", p); self.assertIn("sorne/x-1", p); self.assertTrue(p.rstrip().endswith("Fix the bug"))
    def test_sparse_and_empty_check(self):
        import prompts
        p = prompts.first_prompt("o/r", "main", "sorne/x-1", "src, docs", "", "t")
        self.assertIn("sparse-checkout set src docs", p); self.assertIn("git diff", p)
    def test_narrative_preset_embeds_validator(self):
        import prompts
        p = prompts.first_prompt("o/r", "main", "b", "", "python3 validate_narrative.py Narrative", "t")
        self.assertIn("/tmp/validate_narrative.py", p); self.assertIn("VALIDATION OK", p)
class Panel(unittest.TestCase):
    def test_helpers(self):
        import panel
        self.assertEqual(panel.slugify("Fix the Bartender dialogue now"), "fix-the-bartender-dialogue")
        d = "diff --git a/x.py b/x.py\n--- a/x.py\n+++ b/x.py\n@@ -1 +1,2 @@\n-a\n+b\n+c\n"
        self.assertEqual(panel.files_of(d), [{"file": "x.py", "add": 2, "del": 1}])
class Secrets(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "win32", "round-trip is only exercised against the Windows Credential Manager in CI")
    def test_roundtrip(self):
        import secrets_store as s
        s.set("sorne-test-item", "v1"); self.assertEqual(s.get("sorne-test-item"), "v1"); s.delete("sorne-test-item"); self.assertIsNone(s.get("sorne-test-item"))
class LocalTools(unittest.TestCase):
    def test_crud_and_diff(self):
        import local_tools as lt
        with tempfile.TemporaryDirectory() as d:
            out, err, _ = lt.execute("local_list_dir", {"path": d}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("empty", out)
            _, err, df = lt.execute("local_write_file", {"path": os.path.join(d, "a.txt"), "content": "hello\nworld\n"}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("+hello", df)
            out, err, _ = lt.execute("local_read_file", {"path": os.path.join(d, "a.txt")}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("1: hello", out)
            _, err, df = lt.execute("local_edit_file", {"path": os.path.join(d, "a.txt"), "old_text": "world", "new_text": "sorne"}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("-world", df); self.assertIn("+sorne", df)
            out, err, _ = lt.execute("local_glob", {"pattern": "*.txt", "root": d}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("a.txt", out)
            out, err, _ = lt.execute("local_bash", {"command": "echo hi-local", "cwd": d}, mode="turbo", roots=[d])
            self.assertFalse(err); self.assertIn("hi-local", out)
    def test_audit_blocks_writes_and_bash(self):
        import local_tools as lt
        with tempfile.TemporaryDirectory() as d:
            for nm, ip in (("local_write_file", {"path": os.path.join(d, "x"), "content": "1"}),
                           ("local_edit_file", {"path": os.path.join(d, "x"), "old_text": "a", "new_text": "b"}),
                           ("local_bash", {"command": "echo x", "cwd": d})):
                out, err, _ = lt.execute(nm, ip, mode="audit", roots=[d])
                self.assertTrue(err); self.assertIn("Audit-only", out)
    def test_scope_and_secret_blocking(self):
        import local_tools as lt
        with tempfile.TemporaryDirectory() as d1, tempfile.TemporaryDirectory() as d2:
            _, err, _ = lt.execute("local_list_dir", {"path": d2}, mode="turbo", roots=[d1], full_disk=False)
            self.assertTrue(err)
            _, err, _ = lt.execute("local_list_dir", {"path": d2}, mode="turbo", roots=[d1], full_disk=True)
            self.assertFalse(err)
            sec_file = os.path.join(d1, ".panel_token")
            open(sec_file, "w").write("secret")
            out, err, _ = lt.execute("local_read_file", {"path": sec_file}, mode="turbo", roots=[d1], full_disk=True)
            self.assertTrue(err); self.assertIn("Blocked secret", out)
    def test_extract_paths(self):
        import local_tools as lt
        self.assertIn("/Users/alice/my-project", lt.extract_paths("Check /Users/alice/my-project please."))
        self.assertIn("C:\\Users\\alice\\game", lt.extract_paths("Look at C:\\Users\\alice\\game"))
if __name__ == "__main__": unittest.main()
