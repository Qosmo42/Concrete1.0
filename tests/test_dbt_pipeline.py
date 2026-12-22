"""End-to-end test: fake raw data -> dbt build (models + tests) -> incremental run."""

import shutil

import duckdb

from pipeline import load, transform
from tests.conftest import ROOT


def test_dbt_build_and_incremental(tmp_path, raw_files):
    # dbt writes target/ and logs/ next to the project, so work on a copy
    project = tmp_path / "dbt_project"
    shutil.copytree(ROOT / "dbt_project", project,
                    ignore=shutil.ignore_patterns("target", "logs", "dbt_packages"))
    db = tmp_path / "wh.duckdb"

    con = load.connect(db)
    load.load_zones(con, raw_files["zones"])
    load.load_trips(con, raw_files["2024-01"], "2024-01")
    con.close()
    assert transform.run_dbt(["build"], db, project_dir=project)  # all dbt tests pass

    def count(sql: str) -> int:
        # same settings as dbt's own open connection (DuckDB requires that)
        with duckdb.connect(str(db)) as c:
            return c.execute(sql).fetchone()[0]

    assert count("select count(*) from main_marts.fct_trips") == 6
    # the null payment type became 5 = Unknown in staging
    assert count("select count(*) from main_marts.fct_trips where payment_type_id = 5") == 1

    # second month: the incremental model only adds the new trips
    con = load.connect(db)
    load.load_trips(con, raw_files["2024-02"], "2024-02")
    con.close()
    assert transform.run_dbt(["build"], db, project_dir=project)
    assert count("select count(*) from main_marts.fct_trips") == 12
    assert count("select max(revenue_rank_in_day) from main_marts.mart_daily_borough_revenue") >= 1
