"""The public-export leak scan: deny-file identifiers, owner-approved public strings ("allow:" lines) and file types."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from tools import export_public_tree as ept


class LeakScanTests(unittest.TestCase):
    def _scan(self, files, deny):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for rel, text in files.items():
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(text, encoding="utf-8")
            return ept.scan(root, list(files), deny)

    def test_identifier_is_found(self):
        f = self._scan({"a.md": "hello\nmade by Zorblat\n"}, ["zorblat"])
        self.assertEqual([(x["file"], x["line"]) for x in f], [("a.md", "2")])

    def test_owner_approved_public_string_is_ignored_but_the_bare_identifier_is_not(self):
        deny = ["zorblat", "allow:docs.zorblat.example"]
        self.assertEqual(self._scan({"a.md": "site: https://docs.zorblat.example/\n"}, deny), [])
        f = self._scan({"a.md": "site: https://docs.zorblat.example/\nby Zorblat\n"}, deny)
        self.assertEqual([x["line"] for x in f], ["2"])

    def test_allow_and_comment_lines_are_not_identifiers(self):
        self.assertEqual(self._scan({"a.md": "allow:docs.zorblat.example # note\n"},
                                    ["allow:docs.zorblat.example", "# note"]), [])

    def test_installer_and_script_files_are_scanned(self):
        for name in ("setup.iss", "Info.plist", "run.ps1", "run.cmd"):
            f = self._scan({name: "Publisher=Zorblat\n"}, ["zorblat"])
            self.assertEqual(len(f), 1, name)


if __name__ == "__main__":
    unittest.main()
