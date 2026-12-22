"""Dashboard JSON validation and committee PDF generation."""
import json

import pytest

from risk_engine.schemas.dashboard import SCHEMA_VERSION, RiskDashboard

pytestmark = pytest.mark.slow


def test_json_validates_and_versioned(dashboard):
    raw = json.loads(dashboard.read_text())
    d = RiskDashboard.model_validate(raw)
    assert d.metadata.schema_version == SCHEMA_VERSION
    assert "not a production clearing-house margin methodology" in d.metadata.disclaimer


def test_json_has_no_nan_and_nulls_preserved(dashboard):
    text = dashboard.read_text()
    assert "NaN" not in text and "Infinity" not in text
    d = json.loads(text)
    inst = d["margin"]["instruments"][0]
    s = inst["series"]
    first_oos = s["dates"].index(d["margin"]["oos_start"])
    assert first_oos == 500
    assert all(x is None for x in s["var99_pct"]["garch_t"][:first_oos])  # unavailable, not zero
    assert all(x is not None for x in s["var99_pct"]["garch_t"][first_oos:])
    covid = next(x for x in inst["stress"] if x["window"] == "covid19")
    assert covid["oos_observations"] == 0 and covid["breaches_99"]["garch_t"] is None


def test_json_figures_trace_to_pipeline(dashboard, margin_results):
    d = json.loads(dashboard.read_text())
    for inst in d["margin"]["instruments"]:
        res = margin_results[inst["name"]]
        g = next(b for b in inst["backtests"] if b["model"] == "garch_t" and b["level"] == 0.99)
        assert g["breaches"] == int(res.breach[("garch_t", 0.99)].sum())
        assert len(inst["series"]["breach_dates_99"]["garch_t"]) == g["breaches"]
    summ = next(s for s in d["margin"]["model_summary"] if s["model"] == "garch_t" and s["level"] == 0.99)
    assert round(summ["avg_breach_rate_pct"], 2) == 1.28
    statuses = {r["metric"]: r["status"] for r in d["provenance"]["reproduction"]}
    assert statuses["kmeans_k4_2024_cluster_sharpe"].startswith("ACCEPTED")
    assert all(s != "FAIL" for s in statuses.values())


def test_committee_observations_are_rule_based(dashboard):
    d = json.loads(dashboard.read_text())
    obs = d["committee"]["observations"]
    assert 0 < len(obs) <= 3
    assert all(o["evidence"] and o["consideration"] for o in obs)


def test_pdf_is_one_page(dashboard, tmp_path):
    from pypdf import PdfReader

    from risk_engine.reporting.generate_note import generate
    out = tmp_path / "note.pdf"
    generate(dashboard, [out])
    reader = PdfReader(str(out))
    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    assert "RISK COMMITTEE NOTE" in text and "illustrative research prototype" in text
    d = json.loads(dashboard.read_text())
    assert d["reporting_period"]["start"] in text
