import json
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
REF = BACKEND / "data" / "reference"


@pytest.fixture(scope="session")
def margin_results():
    from risk_engine import margin_pipeline
    return margin_pipeline.run_all()


@pytest.fixture(scope="session")
def peer_results():
    from risk_engine import peer_pipeline
    return peer_pipeline.run("accepted")


@pytest.fixture(scope="session")
def reproduction():
    return json.loads((REF / "reproduction_results.json").read_text())


def _build_with(tmp_path_factory, results, vintage):
    from risk_engine import build, margin_pipeline
    orig = margin_pipeline.run_all
    margin_pipeline.run_all = lambda rolling=None, vintage="reference": results
    try:
        out = tmp_path_factory.mktemp(f"build_{vintage}") / "risk_dashboard.json"
        build.build(out, vintage)
    finally:
        margin_pipeline.run_all = orig
    return out


@pytest.fixture(scope="session")
def dashboard(tmp_path_factory, margin_results):
    """Dashboard JSON built from the frozen reference data (reusing the session's pipeline results)."""
    return _build_with(tmp_path_factory, margin_results, "reference")


def _need_current():
    from risk_engine.data import snapshot
    if not snapshot.has_vintage("current"):
        pytest.skip("current snapshot not present (run backend/scripts/fetch_current.py)")


@pytest.fixture(scope="session")
def current_margin_results():
    _need_current()
    from risk_engine import margin_pipeline
    return margin_pipeline.run_all(vintage="current")


@pytest.fixture(scope="session")
def current_peer_results():
    _need_current()
    from risk_engine import peer_pipeline
    return peer_pipeline.run("accepted", vintage="current")


@pytest.fixture(scope="session")
def dashboard_current(tmp_path_factory, current_margin_results):
    """Dashboard JSON built from the current snapshot, as published."""
    return _build_with(tmp_path_factory, current_margin_results, "current")
