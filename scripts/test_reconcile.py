"""Only synthetic records are used. No accounts or network access required."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from reconcile import normalize_doi, parse_source, review, rows


class ReviewTests(unittest.TestCase):
    def test_doi(self):
        self.assertEqual(normalize_doi("https://doi.org/10.0000%2FABC?x=1"), "10.0000/abc")
        self.assertEqual(normalize_doi("DOI:10.0000/X(3)"), "10.0000/x(3)")
        self.assertEqual(normalize_doi("other"), "")

    def test_combined_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            (p/"wos").write_text("FN Test\nPT J\nTI Model\n   comparison\nDI 10.0000/B\n"
                                 "CR Example, DOI 10.0000/A\nER\nPT J\nTI Theory\n"
                                 "DI 10.0000/A\nER\nEF\n", encoding="utf-8-sig")
            data = [{"id": "W1", "title": "Theory", "doi": "10.0000/A"},
                    {"id": "W2", "title": "Model comparison", "doi": "https://doi.org/10.0000/b",
                     "referenced_works": ["https://openalex.org/W1", "W2", "W3"]}]
            (p/"oa").write_text(json.dumps({"results": data}), encoding="utf-8")
            library = [{"title": "Theory", "DOI": "10.0000/a"},
                       {"title": "Theory", "DOI": "10.0000/other"},
                       {"title": "Library-only record", "note": "private note"}]
            (p/"local").write_text(json.dumps(library), encoding="utf-8")
            cmd = [sys.executable, str(Path(__file__).with_name("reconcile.py")),
                   "--wos", "wos", "--openalex", "oa", "--zotero", "local", "--out", "report"]
            subprocess.run(cmd, check=True, cwd=p, capture_output=True)
            output = (p/"report").read_text(encoding="utf-8")
            r = json.loads(output)
            self.assertEqual((r["search_rows"], r["candidate_groups"], r["doi_matched_groups"]), (4, 2, 1))
            self.assertEqual(r["direct_citations"], [
                {"citing": "10.0000/b", "cited": "10.0000/a", "sources": ["openalex", "wos"]}])
            self.assertNotIn("Library-only", output)
            self.assertNotIn("private note", output)
            self.assertIn("check_versions", r["candidates"][1]["review"])
            self.assertEqual(r["candidates"][0]["titles"], ["Model comparison"])
            self.assertNotEqual(subprocess.run(cmd, cwd=p, capture_output=True).returncode, 0)
            self.assertEqual((p/"report").read_text(encoding="utf-8"), output)
            (p/"wos").write_text("PT J\nTI Cut off", encoding="utf-8")
            with self.assertRaises(ValueError):
                list(rows(p/"wos", "wos"))

    def test_ambiguous_identity(self):
        raw = [{"title": "A"}, {"title": "A"}, {"title": "B", "doi": "10.0000/b"},
               {"title": "C", "doi": "10.0000/B"}]
        report = review([parse_source("openalex", row, str(i)) for i, row in enumerate(raw)])
        self.assertEqual(report["candidate_groups"], 3)
        self.assertEqual(report["candidates"][0]["possible_versions"], ["1"])
        self.assertIn("conflicting_titles", report["candidates"][2]["review"])
        self.assertEqual(len(report["rows_without_reference_field"]), 4)


if __name__ == "__main__":
    unittest.main()
