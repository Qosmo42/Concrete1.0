"""Tests for the load step (raw tables in DuckDB)."""

from pipeline import load


def test_load_trips_is_idempotent(tmp_path, raw_files):
    """Loading the same month twice must not duplicate rows."""
    con = load.connect(tmp_path / "wh.duckdb")
    assert load.load_trips(con, raw_files["2024-01"], "2024-01") == 6
    assert load.load_trips(con, raw_files["2024-01"], "2024-01") == 6
    assert load.load_trips(con, raw_files["2024-02"], "2024-02") == 6
    total = con.execute("SELECT count(*) FROM raw.green_trips").fetchone()[0]
    assert total == 12


def test_load_zones(tmp_path, raw_files):
    """The zone lookup has the 265 official NYC taxi zones."""
    con = load.connect(tmp_path / "wh.duckdb")
    assert load.load_zones(con, raw_files["zones"]) == 265
