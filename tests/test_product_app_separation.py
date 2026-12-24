"""The public product runtime is separate from the private benchmark tooling.

The server serves backend.product_app unless the private benchmark web application is present in the tree; the
product's own modules never import the benchmark runner, evaluator, reports or web app; and the product app answers
no benchmark route.
"""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from backend.orchestrator_api import get_active_orchestrator_runtime, set_active_orchestrator_runtime
from backend.orchestrator_server import BENCHMARK_ARCHIVE_MODES, build_arg_parser, select_shared_app
from backend.product_app import app as product_app
from tests.synthetic_fixtures import private_benchmark_present

ROOT = Path(__file__).resolve().parent.parent
BENCHMARK_MODULES = (
    "backend.app", "backend.service", "cli", "client.mock_client", "evaluator", "reports", "scenarios",
    "runner.executor", "runner.planner", "runner.cache_experiment", "storage.exporter",
)
PRODUCT_ENTRY_POINTS = (
    "backend.product_app", "backend.orchestrator_server", "backend.orchestrator_launcher", "backend.worker_supervisor",
    "backend.doctor", "integration.operator_cli",
)


class ProductAppSeparationTests(unittest.TestCase):
    def setUp(self) -> None:
        self._prev = get_active_orchestrator_runtime()
        set_active_orchestrator_runtime(None)

    def tearDown(self) -> None:
        set_active_orchestrator_runtime(self._prev)

    def test_product_app_serves_no_benchmark_route(self) -> None:
        with TestClient(product_app, base_url="http://127.0.0.1:8000") as c:
            health = c.get("/api/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json(), {"status": "ok", "service": "Deciplain"})
            for path in ("/api/benchmark/status", "/api/models", "/api/scenarios", "/api/benchmark/comparison"):
                self.assertEqual(c.get(path).status_code, 404, path)
            for path in ("/api/benchmark/start", "/api/benchmark/authorize", "/api/models/verify"):
                self.assertEqual(c.post(path, json={}).status_code, 404, path)
            # the product API itself is mounted (no runtime configured in this test)
            self.assertEqual(c.get("/api/orchestrator/auth/session").status_code, 503)

    def test_off_always_selects_the_product_app(self) -> None:
        app, mounted = select_shared_app("off")
        self.assertIs(app, product_app)
        self.assertFalse(mounted)

    def test_auto_mounts_the_archive_only_when_the_private_app_is_present(self) -> None:
        app, mounted = select_shared_app("auto")
        self.assertEqual(mounted, private_benchmark_present("backend.app"))
        if not mounted:
            self.assertIs(app, product_app)
            with self.assertRaises(ModuleNotFoundError):
                select_shared_app("on")

    def test_mode_is_validated_and_defaults_to_auto(self) -> None:
        with self.assertRaises(ValueError):
            select_shared_app("sometimes")
        self.assertEqual(BENCHMARK_ARCHIVE_MODES, ("auto", "on", "off"))
        self.assertEqual(build_arg_parser().parse_args([]).benchmark_archive, "auto")

    def test_product_entry_points_import_no_benchmark_module(self) -> None:
        code = (
            "import importlib, json, sys\n"
            f"for m in {PRODUCT_ENTRY_POINTS!r}: importlib.import_module(m)\n"
            f"bad = sorted(m for m in sys.modules if any(m == b or m.startswith(b + '.') for b in {BENCHMARK_MODULES!r}))\n"
            "print(json.dumps(bad))\n"
        )
        env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
        out = subprocess.run([sys.executable, "-c", code], cwd=str(ROOT), env=env, capture_output=True, text=True, timeout=120)
        self.assertEqual(out.returncode, 0, out.stderr[-2000:])
        self.assertEqual(json.loads(out.stdout.strip().splitlines()[-1]), [])


if __name__ == "__main__":
    unittest.main()
