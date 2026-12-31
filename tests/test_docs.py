import json
import re
import tomllib
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from udmsr import __version__

ROOT = Path(__file__).resolve().parents[1]


class PublicationTests(unittest.TestCase):
    def test_local_links(self):
        for path in [*ROOT.glob("*.md"), *(ROOT / "docs").rglob("*.md")]:
            body = path.read_text("utf8")
            for link in re.findall(r'(?:\]\(|(?:src|href)=")([^)"\s]+)', body):
                if link.startswith(("https://", "#")):
                    continue
                p = (path.parent / link.split("#")[0]).resolve()
                self.assertTrue(p.is_relative_to(ROOT) and p.exists(), (path.name, link))

    def test_assets(self):
        for svg in (ROOT / "docs/assets").glob("*.svg"):
            self.assertEqual(ET.parse(svg).getroot().tag, "{http://www.w3.org/2000/svg}svg")

    def test_archival_metadata(self):
        citation = (ROOT / "CITATION.cff").read_text("utf8")
        release_url = f"https://github.com/saddamalsalfi/UDMSR/releases/tag/v{__version__}"
        self.assertIn(f'url: "{release_url}"', citation)
        self.assertIn("abstract:", citation)
        self.assertIn("type: software", citation)
        self.assertIn(release_url, (ROOT / "README.md").read_text("utf8"))
        self.assertIn(release_url, (ROOT / "CHANGELOG.md").read_text("utf8"))
        self.assertIn(__version__, (ROOT / "docs/assets/release.svg").read_text("utf8"))

    def test_version_and_repository_metadata(self):
        project = tomllib.loads((ROOT / "pyproject.toml").read_text("utf8"))["project"]
        self.assertEqual(project["version"], __version__)
        self.assertEqual(project["license"], "MIT")
        self.assertIn('version: "' + __version__ + '"', (ROOT / "CITATION.cff").read_text("utf8"))
        config = ROOT / ".github/repository.json"
        if config.is_file():
            meta = json.loads(config.read_bytes())
            self.assertLessEqual(len(meta["description"]), 350)
            self.assertTrue(0 < len(meta["topics"]) <= 20)
            self.assertEqual(len(set(meta["topics"])), len(meta["topics"]))
            for topic in meta["topics"]:
                self.assertRegex(topic, r"^[a-z0-9-]{1,50}$")
