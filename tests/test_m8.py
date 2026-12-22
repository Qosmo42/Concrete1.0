"""Acceptance checks for M8 (dashboard), on a database built by the synthetic demo."""
import hashlib
import os
import stat
import subprocess
import sys

import pytest
from streamlit.testing.v1 import AppTest

from conftest import ROOT

APP = str(ROOT / "dashboard" / "app.py")
LABEL = {"Overview": "Vue d'ensemble", "Policies": "Politiques", "Timeline": "Chronologie", "Evidence": "Preuves",
         "Findings & Reports": "Constats & rapports", "Benchmark": "Benchmark"}


@pytest.fixture(scope="module")
def demo(tmp_path_factory):
    out = tmp_path_factory.mktemp("m8") / "demo"
    subprocess.run([sys.executable, str(ROOT / "scripts" / "demo_synthetic_session.py"), str(out)],
                   check=True, capture_output=True)
    return out


@pytest.fixture
def app(demo, monkeypatch):
    monkeypatch.setenv("PG_DB", str(demo / "demo.db"))
    monkeypatch.setenv("PG_VAULT", str(demo / "vault"))

    def run(view):
        at = AppTest.from_file(APP, default_timeout=60).run()
        at.sidebar.radio[0].set_value(view).run()
        assert not at.exception, at.exception
        return at
    return run


def text(at) -> str:
    parts = [str(e.value) for e in (*at.markdown, *at.caption, *at.warning, *at.info, *at.error, *at.success,
                                    *at.subheader)]
    return " ".join(parts + [f"{m.label} {m.value}" for m in at.metric])


def test_every_view_renders_without_writing(app, demo):
    db = demo / "demo.db"
    before = hashlib.sha256(db.read_bytes()).hexdigest()
    for view in ("Overview", "Policies", "Timeline", "Evidence", "Findings & Reports", "Benchmark"):
        at = app(view)
        assert at.title[0].value == LABEL[view]
    assert hashlib.sha256(db.read_bytes()).hexdigest() == before


def test_overview_and_benchmark_content(app):
    t = text(app("Overview"))
    assert "synthétiques" in t and "Constats confirmés" in t and "18 éléments dont 18 non vérifiés" in t
    b = app("Benchmark")
    t = text(b)
    assert "Une seule : résultats descriptifs" in t and "Aucune : pas de comparaison possible" in t
    assert "18 / 18 éléments du référentiel non vérifiés" in t


def test_policies_shows_n2_refusal(app):
    at = app("Policies")
    decisions = next(d.value for d in at.dataframe if "reason_code" in d.value.columns)
    assert "N2_CONTROL_UNAVAILABLE" in set(decisions["reason_code"])
    assert "Information insuffisante" in text(at) and "Signature" in text(at)


def test_tampered_evidence_is_reported(app, demo):
    stored = next(p for p in (demo / "vault").rglob("*") if p.is_file())
    os.chmod(stored, stat.S_IWRITE | stat.S_IREAD)
    original = stored.read_bytes()
    try:
        stored.write_bytes(b"forged")
        at = app("Evidence")
        at.button[0].click().run()
        assert "EMPREINTE DIFFÉRENTE" in set(at.dataframe[-2].value["résultat"])
        assert at.error and "preuves conformes" in at.error[0].value
    finally:
        stored.write_bytes(original)


def test_missing_database(monkeypatch, tmp_path):
    monkeypatch.setenv("PG_DB", str(tmp_path / "none.db"))
    at = AppTest.from_file(APP, default_timeout=60).run()
    assert "Base introuvable" in at.error[0].value
    assert not (tmp_path / "none.db").exists()  # read-only: never creates a database


def test_view_from_url(demo, monkeypatch):
    monkeypatch.setenv("PG_DB", str(demo / "demo.db"))
    at = AppTest.from_file(APP, default_timeout=60)
    at.query_params["view"] = "Timeline"
    assert at.run().title[0].value == "Chronologie"


def test_untrusted_text_is_escaped(app, demo):
    """Finding titles can come from the AI: they must reach the page as text, never as HTML."""
    import sqlite3
    db = sqlite3.connect(demo / "demo.db")
    db.execute("DROP TRIGGER finding_no_update")  # test-only copy of the demo database
    db.execute("UPDATE finding SET title = '<img src=x onerror=alert(1)>' WHERE rowid = 1")
    db.commit()
    db.close()
    at = app("Findings & Reports")
    html = " ".join(str(m.value) for m in at.markdown)
    assert "<img src=x" not in html


def test_confidential_names_stay_hidden(app):
    for view in ("Evidence", "Timeline"):
        at = app(view)
        assert not any("notes-confidentielles" in str(d.value.to_dict()) for d in at.dataframe), view
