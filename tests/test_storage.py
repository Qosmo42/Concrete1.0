"""Offline storage checks. Only inspect generated files inside a temporary tree."""
import contextlib
import io
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "skills/macos/scripts/macos-storage"
storage = runpy.run_path(str(SCRIPT))


class StorageTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "scratch"
        self.root.mkdir()
        self.file = self.root / "example.zip"
        self.file.write_bytes(os.urandom(16384))

    def invoke(self, *args, root=None, code=0):
        out, err = io.StringIO(), io.StringIO()
        with patch.object(sys, "argv", [str(SCRIPT), args[0], str(root or self.root), *args[1:]]), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            result = storage["main"]()
        self.assertEqual(result, code, err.getvalue())
        return json.loads(out.getvalue()) if out.getvalue() else {}

    def test_available_and_rank(self):
        self.assertGreater(self.invoke("status")["capacity_bytes"], 0)
        child = self.root / "nested"
        child.mkdir()
        (child / "small.dmg").write_bytes(os.urandom(4096))
        report = self.invoke("plan", "--target", "1KB")
        self.assertNotIn("example", str(report))
        self.assertEqual(report["matched_files"], 2)
        self.assertEqual(len(report["ranked"]), 1)
        self.assertEqual(report["ranked_bytes"], self.file.stat().st_blocks * 512)
        self.assertEqual(report["shortfall_bytes"], 0)
        self.assertEqual(self.invoke("scan", "--category", "installers", "--paths")
                         ["ranked"][0]["relative_path"], "nested/small.dmg")

    def test_partial_and_drift_refuse(self):
        plan = self.invoke("plan", "--target", "10GB")
        self.assertEqual(plan["shortfall_bytes"], 10**10 - plan["ranked_bytes"])
        args = ("plan", "--target", "10GB", "--check", plan["review_id"])
        self.assertTrue(self.invoke(*args)["unchanged_selection"])
        self.file.write_bytes(b"edited")
        self.assertFalse(self.invoke(*args, code=1)["unchanged_selection"])
        with patch.object(os, "scandir", side_effect=PermissionError()):
            denied = self.invoke("plan", code=1)
        self.assertEqual(denied["coverage"], "partial")
        self.assertNotIn("review_id", denied)

    def test_filters_and_aliases(self):
        os.link(self.file, self.root / "duplicate")
        (self.root / "link").symlink_to(self.file)
        (self.root / "Fake.app").mkdir()
        (self.root / "Fake.app/file").write_bytes(b"hidden")
        (self.root / ".private").write_bytes(b"hidden")
        (self.root / "café").mkdir()
        (self.root / "café/photo.jpg").write_bytes(b"excluded")
        result = self.invoke("scan", "--exclude", "CAFE\u0301")
        self.assertEqual(result["matched_files"], 0)
        self.assertEqual(result["skipped"], dict(hard_link=2, link_or_special=1,
                                                 package=1, hidden_or_protected=1, excluded=1))
        alias = self.root / "alias"
        alias.symlink_to(self.root)
        self.assertFalse(self.invoke("scan", root=alias, code=1))
        self.assertFalse(self.invoke("scan", root=self.root / "Fake.app", code=1))

    def test_age_size_and_sparse_file(self):
        sparse = self.root / "sparse"
        with sparse.open("wb") as stream:
            stream.truncate(1024**3)
        os.utime(self.file, (0, 0))
        result = self.invoke("plan", "--older-than", "30", "--minimum", "1KiB")
        self.assertEqual(result["matched_files"], 1)
        self.assertEqual(self.invoke("scan", "--minimum", "1GiB")["matched_files"], 0)

    def test_ownership_placeholder_and_volume_boundary(self):
        original = os.stat

        def substitute(name, *args, **kwargs):
            s = original(name, *args, **kwargs)
            if name == self.file.name:
                from types import SimpleNamespace
                attrs = {k: getattr(s, k) for k in dir(s) if k.startswith("st_")}
                attrs.update(change)
                return SimpleNamespace(**attrs)
            return s

        for key, change in [("placeholder", dict(st_flags=storage["DATALESS"])),
                            ("other_volume", dict(st_dev=-1)), ("other_owner", dict(st_uid=-1))]:
            with patch.object(os, "stat", side_effect=substitute):
                self.assertEqual(self.invoke("plan")["skipped"], {key: 1})

    def test_rehearse_put_back_no_overwrite(self):
        before = self.invoke("scan")
        holding = self.root.parent / "simulated-trash"
        self.file.rename(holding)
        self.assertEqual(self.invoke("scan")["matched_files"], 0)
        self.assertFalse(self.file.exists())
        holding.rename(self.file)
        self.assertEqual(self.invoke("scan")["matched_bytes"], before["matched_bytes"])


if __name__ == "__main__":
    unittest.main()
