import unittest

from scripts.update import BASE, updated_recipe


class UpdateTests(unittest.TestCase):
    def setUp(self):
        self.recipe = "pkgver=2.3.0.0\npkgrel=5\nsha256sums=('" + "0" * 64 + "')\n"
        self.release = {
            "tag_name": "v2.3.1.0",
            "draft": False,
            "prerelease": False,
            "assets": [
                {
                    "name": "KeePassHttp.plgx",
                    "browser_download_url": f"{BASE}/v2.3.1.0/KeePassHttp.plgx",
                    "digest": "sha256:" + "a" * 64,
                }
            ],
        }

    def test_new_release(self):
        updated = updated_recipe(self.recipe, self.release)
        self.assertIn("pkgver=2.3.1.0\n", updated)
        self.assertIn("pkgrel=1\n", updated)
        self.assertIn("sha256sums=('" + "a" * 64 + "')", updated)
        self.assertEqual(updated_recipe(updated, self.release), updated)

    def test_rejects_replaced_asset(self):
        updated = updated_recipe(self.recipe, self.release)
        self.release["assets"][0]["digest"] = "sha256:" + "b" * 64
        with self.assertRaises(ValueError):
            updated_recipe(updated, self.release)

    def test_rejects_missing_digest(self):
        self.release["assets"][0]["digest"] = None
        with self.assertRaises(ValueError):
            updated_recipe(self.recipe, self.release)

    def test_rejects_invalid_asset_url(self):
        self.release["assets"][0]["browser_download_url"] = "https://example.invalid"
        with self.assertRaises(ValueError):
            updated_recipe(self.recipe, self.release)

    def test_rejects_prerelease(self):
        self.release["prerelease"] = True
        with self.assertRaises(ValueError):
            updated_recipe(self.recipe, self.release)

    def test_rejects_downgrade(self):
        self.release["tag_name"] = "v2.2.0.0"
        self.release["assets"][0]["browser_download_url"] = (
            f"{BASE}/v2.2.0.0/KeePassHttp.plgx"
        )
        with self.assertRaises(ValueError):
            updated_recipe(self.recipe, self.release)
