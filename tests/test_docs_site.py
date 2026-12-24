"""The documentation website stays in step with the repository.

The site source (mkdocs.yml and docs/) sits at the repository root in the public repository and under
release/public_root in a development checkout. Checks: every page in the navigation exists and every page is in the
navigation; the site's logo copies match brand/svg; the download table links only to GitHub Releases."""
from __future__ import annotations

import importlib.util
import re
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SITE = next((p for p in (REPO, REPO / "release" / "public_root") if (p / "mkdocs.yml").is_file()), None)

ASSET_SOURCES = {
    "deciplain-mark-on-dark.svg": "deciplain-mark-on-dark.svg",
    "deciplain-logo-on-dark.svg": "deciplain-logo-on-dark.svg",
    "deciplain-logo-on-light.svg": "deciplain-logo-on-light.svg",
    "favicon.svg": "deciplain-favicon.svg",
}


@unittest.skipIf(SITE is None, "no documentation site in this tree")
class DocsSiteTests(unittest.TestCase):
    def setUp(self):
        self.docs = SITE / "docs"
        self.mkdocs = (SITE / "mkdocs.yml").read_text(encoding="utf-8")
        nav = self.mkdocs.split("\nnav:", 1)[1]
        self.nav = re.findall(r":\s*([\w./-]+\.md)\s*$", nav, flags=re.M)

    def test_every_nav_page_exists(self):
        self.assertTrue(self.nav)
        for rel in self.nav:
            self.assertTrue((self.docs / rel).is_file(), rel)

    def test_every_page_is_in_the_nav(self):
        pages = {p.relative_to(self.docs).as_posix() for p in self.docs.rglob("*.md")
                 if p.relative_to(self.docs).parts[0] not in ("hooks", "overrides")}
        self.assertEqual(pages - set(self.nav), set())

    def test_logo_copies_match_the_brand_sources(self):
        brand = REPO / "brand" / "svg"
        if not brand.is_dir():
            self.skipTest("brand/svg not in this tree")
        for copy, source in ASSET_SOURCES.items():
            self.assertEqual((self.docs / "assets" / copy).read_bytes(), (brand / source).read_bytes(), copy)

    def test_download_page_has_the_release_marker(self):
        self.assertIn("<!-- RELEASE-DOWNLOADS -->", (self.docs / "download.md").read_text(encoding="utf-8"))

    def test_download_table_links_only_to_github_releases(self):
        spec = importlib.util.spec_from_file_location("releases_hook", self.docs / "hooks" / "releases.py")
        hook = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(hook)
        base = "https://github.com/example/deciplain/releases/download/v0.2.0-rc.1/"
        names = ["Deciplain-0.2.0-rc.1-windows-x64-experimental-setup.exe",
                 "Deciplain-0.2.0-rc.1-macos-arm64-experimental.dmg",
                 "Deciplain-0.2.0-rc.1-macos-x86_64-experimental.dmg",
                 "deciplain-0.2.0-rc.1.tar.gz", "SHA256SUMS.txt"]
        rel = {"tag_name": "v0.2.0-rc.1", "name": "Deciplain 0.2.0-rc.1", "prerelease": True,
               "published_at": "2027-01-01T00:00:00Z",
               "html_url": "https://github.com/example/deciplain/releases/tag/v0.2.0-rc.1",
               "assets": [{"name": n, "browser_download_url": base + n, "size": 50 * 1048576} for n in names]}
        table = hook._table("example/deciplain", rel)
        links = re.findall(r"\]\((https?://[^)]+)\)", table)
        self.assertTrue(links)
        for url in links:
            self.assertTrue(url.startswith("https://github.com/example/deciplain/releases"), url)
        self.assertEqual(table.count("| Experimental |"), 3)
        self.assertIn("| Prerelease |", table)  # the Linux archive of a prerelease
        self.assertIn("SHA256SUMS.txt", table)
        # Before the first release, and for the placeholder repository, the page links to the Releases page.
        self.assertIn("github.com/example/deciplain/releases", hook._table("example/deciplain", None))
        self.assertIsNone(hook._latest_release("OWNER/deciplain"))


if __name__ == "__main__":
    unittest.main()
