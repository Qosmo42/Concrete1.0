"""Unified test runner executing all automated test suites."""

import os
import shutil
import tempfile
import atexit
import unittest
import sys
from pathlib import Path

# Enforce strict offline test isolation for Selenium and benchmark components
os.environ["SE_AVOID_STATS"] = "true"
os.environ["SE_OFFLINE"] = "true"
os.environ.setdefault("BENCHMARK_ISOLATED_TEST", "1")

if not os.environ.get("BENCHMARK_DB_PATH"):
    _isolated_run_dir = tempfile.mkdtemp(prefix="benchmark_test_suite_")
    atexit.register(lambda: shutil.rmtree(_isolated_run_dir, ignore_errors=True))
    os.environ["BENCHMARK_DB_PATH"] = str(Path(_isolated_run_dir) / "suite_default.db")
    os.environ.setdefault("BENCHMARK_OPERATOR_KEY_PATH", str(Path(_isolated_run_dir) / "operator.key"))
    os.environ.setdefault("BENCHMARK_CATALOG_EVIDENCE_PATH", str(Path(_isolated_run_dir) / "catalog_evidence.json"))

# Add project root to sys.path
root_dir = Path(__file__).parent.parent
sys.path.insert(0, str(root_dir))


def run_all_tests():
    loader = unittest.TestLoader()
    suite = loader.discover(start_dir=str(Path(__file__).parent), pattern="test_*.py")
    runner = unittest.TextTestRunner(verbosity=2)
    print("=" * 80, flush=True)
    print("RUNNING AI MODEL BENCHMARK TEST SUITE (PHASE 1)", flush=True)
    print("=" * 80, flush=True)
    result = runner.run(suite)
    print("=" * 80, flush=True)
    print(f"Tests run: {result.testsRun} | Errors: {len(result.errors)} | Failures: {len(result.failures)}", flush=True)
    print("=" * 80, flush=True)
    return result.wasSuccessful()


if __name__ == "__main__":
    success = run_all_tests()
    sys.exit(0 if success else 1)

