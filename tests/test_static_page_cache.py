"""The served page must be revalidated so a new frontend build is picked up on the next launch."""
import unittest

from fastapi.testclient import TestClient

from backend.orchestrator_server import select_shared_app
from backend.product_app import frontend_dist

app, _ = select_shared_app("auto")  # the app the server serves


class StaticPageCacheTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app, base_url="http://127.0.0.1:8000")

    def test_page_is_revalidated_on_every_load(self) -> None:
        first = self.client.get("/")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.headers.get("cache-control"), "no-cache")
        again = self.client.get("/", headers={"If-None-Match": first.headers["etag"]})
        self.assertEqual(again.status_code, 304)
        self.assertEqual(again.headers.get("cache-control"), "no-cache")

    def test_hashed_assets_keep_default_caching(self) -> None:
        import os

        name = next(n for n in os.listdir(os.path.join(frontend_dist, "assets")) if n.endswith(".js"))
        response = self.client.get(f"/assets/{name}")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.headers.get("cache-control"))


if __name__ == "__main__":
    unittest.main()
