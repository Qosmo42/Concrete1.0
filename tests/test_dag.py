"""DAG checks.

* The structure test reads the DAG file as plain Python syntax (ast), so it runs
  everywhere, even on Windows where Airflow is not installed.
* The DagBag test really imports the DAG with Airflow; it runs in the CI job
  that installs Airflow and is skipped elsewhere.
"""

import ast

import pytest

from tests.conftest import ROOT

DAG_FILE = ROOT / "dags" / "nyc_taxi_elt.py"
EXPECTED_TASKS = ["extract", "load_raw", "dbt_build", "quality_check", "export_to_s3"]


def test_dag_file_structure():
    tree = ast.parse(DAG_FILE.read_text(encoding="utf-8"))
    task_ids = [kw.value.value for node in ast.walk(tree) if isinstance(node, ast.Call)
                for kw in node.keywords if kw.arg == "task_id"]
    assert task_ids == EXPECTED_TASKS
    assert "nyc_taxi_elt" in {kw.value.value for node in ast.walk(tree)
                              if isinstance(node, ast.Call) for kw in node.keywords
                              if kw.arg == "dag_id"}


def test_dag_imports_with_airflow():
    pytest.importorskip("airflow")
    try:  # Airflow 3 location, then the classic one
        from airflow.dag_processing.dagbag import DagBag
    except ImportError:
        from airflow.models import DagBag

    try:  # Airflow 2 / early 3 accept include_examples; newer 3.x removed it
        bag = DagBag(dag_folder=str(ROOT / "dags"), include_examples=False)
    except TypeError:
        bag = DagBag(dag_folder=str(ROOT / "dags"))
    assert bag.import_errors == {}
    dag = bag.dags["nyc_taxi_elt"]  # in-memory; get_dag() needs the Airflow metadata DB
    assert sorted(dag.task_ids) == sorted(EXPECTED_TASKS)
    for upstream, downstream in zip(EXPECTED_TASKS[:-1], EXPECTED_TASKS[1:], strict=True):
        assert dag.get_task(upstream).downstream_task_ids == {downstream}
