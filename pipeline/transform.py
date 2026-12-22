"""Transform step: run dbt (models + tests) inside Python using dbt's programmatic API."""

import os
from pathlib import Path

from pipeline.config import DBT_DIR


def run_dbt(args: list[str], db_path: Path, project_dir: Path = DBT_DIR) -> bool:
    """Run a dbt command such as ["build"] and return True if every node succeeded."""
    from dbt.cli.main import dbtRunner  # imported here: dbt is slow to import

    os.environ["DUCKDB_PATH"] = str(db_path)
    result = dbtRunner().invoke(
        [*args, "--project-dir", str(project_dir), "--profiles-dir", str(project_dir)]
    )
    return bool(result.success)
