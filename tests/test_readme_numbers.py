"""Pass/fail check: README headline numbers must match what the code writes."""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def test_results_reproduce_from_raw():
    before = (ROOT / "results" / "results.json").read_text()
    subprocess.run([sys.executable, str(ROOT / "src" / "analyze.py")], check=True, capture_output=True)
    assert (ROOT / "results" / "results.json").read_text() == before


def test_readme_matches_results():
    import render_readme
    assert (ROOT / "README.md").read_text() == render_readme.render()


def test_headline_numbers_present():
    import render_readme
    res = json.loads((ROOT / "results" / "results.json").read_text())
    readme = (ROOT / "README.md").read_text()
    for k in ["pct_originals_with_rin_later_extended_or_reopened", "pct_originals_moved_excluding_2025",
              "pct_original_proposals_null_close_in_api", "null_close_recovered_from_dates_text",
              "pct_extensions_published_within_7_days_of_old_deadline_or_after"]:
        assert render_readme.fmt(res[k]) in readme, k
