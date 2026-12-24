import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("security_filters", ROOT / "tools/security_filters.py")
filters = importlib.util.module_from_spec(spec)
spec.loader.exec_module(filters)


class SecurityFilterTests(unittest.TestCase):
    def test_only_declared_hashes_in_their_own_files_are_allowed(self):
        pin = json.loads((ROOT / "sources/librenms.json").read_text(encoding="utf-8"))["revision"]
        feed = json.loads((ROOT / "feeds/v1/stable.json").read_text(encoding="utf-8"))
        bundle_digest = feed["bundle"]["sha256"]
        notices_digest = feed["notices"]["sha256"]

        self.assertTrue(filters.is_catalogue_digest(pin, "sources/librenms.json"))
        self.assertTrue(filters.is_catalogue_digest(bundle_digest, "feeds/v1/stable.json"))
        self.assertTrue(filters.is_catalogue_digest(notices_digest, "feeds/v1/stable.json"))

        self.assertFalse(filters.is_catalogue_digest(pin, "tools/publish.py"))
        self.assertFalse(filters.is_catalogue_digest(pin, "feeds/v1/stable.json"))
        self.assertFalse(filters.is_catalogue_digest(bundle_digest, "sources/librenms.json"))
        self.assertFalse(filters.is_catalogue_digest("not-a-declared-digest", "feeds/v1/stable.json"))

    def test_undeclared_keys_and_repeated_digests_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "sources").mkdir()
            (root / "feeds/v1").mkdir(parents=True)
            revision = "a" * 40
            bundle_sha = "b" * 64
            notices_sha = "c" * 64
            rogue_sha = "d" * 64
            (root / "sources/librenms.json").write_text(
                json.dumps({"revision": revision, "token": rogue_sha}),
                encoding="utf-8",
            )
            (root / "feeds/v1/stable.json").write_text(
                json.dumps({
                    "bundle": {"sha256": bundle_sha},
                    "notices": {"sha256": notices_sha},
                    "token": rogue_sha,
                    "duplicated": bundle_sha,
                }),
                encoding="utf-8",
            )
            filters.metadata_hashes.cache_clear()
            with patch.object(filters, "ROOT", root):
                self.assertTrue(filters.is_catalogue_digest(revision, "sources/librenms.json"))
                self.assertFalse(filters.is_catalogue_digest(rogue_sha, "sources/librenms.json"))
                self.assertFalse(filters.is_catalogue_digest(bundle_sha, "feeds/v1/stable.json"))
                self.assertTrue(filters.is_catalogue_digest(notices_sha, "feeds/v1/stable.json"))
                self.assertFalse(filters.is_catalogue_digest(rogue_sha, "feeds/v1/stable.json"))
            filters.metadata_hashes.cache_clear()

    def test_malformed_metadata_returns_no_exemptions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "sources").mkdir()
            (root / "feeds/v1").mkdir(parents=True)
            (root / "sources/librenms.json").write_text("{not json", encoding="utf-8")
            (root / "feeds/v1/stable.json").write_text(
                json.dumps({"bundle": None, "notices": "invalid"}),
                encoding="utf-8",
            )
            filters.metadata_hashes.cache_clear()
            with patch.object(filters, "ROOT", root):
                self.assertFalse(filters.is_catalogue_digest("a" * 40, "sources/librenms.json"))
                self.assertFalse(filters.is_catalogue_digest("b" * 64, "feeds/v1/stable.json"))
            filters.metadata_hashes.cache_clear()


if __name__ == "__main__":
    unittest.main()
