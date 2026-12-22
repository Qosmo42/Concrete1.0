from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy import create_engine

from app.core.config import Settings


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run PostgreSQL integration tests in a disposable local database."
    )
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument(
        "--suite",
        choices=("postgresql", "all"),
        default="postgresql",
    )
    arguments = parser.parse_args()

    base_url = sa.engine.make_url(Settings().database_url)
    if not base_url.drivername.startswith("postgresql+"):
        raise SystemExit("Configured DATABASE_URL is not PostgreSQL")
    if base_url.host not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit("Refusing to create a test database on a non-local PostgreSQL server")

    database_name = f"knowledge_vault_d16_test_{uuid4().hex}"
    admin_url = base_url.set(drivername="postgresql+psycopg", database="postgres")
    test_url = base_url.set(database=database_name)
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    quoted_name = admin_engine.dialect.identifier_preparer.quote(database_name)
    created = False
    result = 1
    try:
        with admin_engine.connect() as connection:
            connection.exec_driver_sql(f"CREATE DATABASE {quoted_name}")
        created = True
        environment = {
            **os.environ,
            "TEST_DATABASE_URL": test_url.render_as_string(hide_password=False),
        }
        arguments.report.parent.mkdir(parents=True, exist_ok=True)
        command = [sys.executable, "-m", "pytest"]
        if arguments.suite == "postgresql":
            command.append("tests/test_postgresql_integration.py")
        command.extend([f"--junitxml={arguments.report}", "--disable-warnings"])
        completed = subprocess.run(
            command,
            cwd=Path(__file__).resolve().parents[1],
            env=environment,
            check=False,
        )
        result = completed.returncode
    finally:
        if created:
            with admin_engine.connect() as connection:
                connection.execute(
                    sa.text(
                        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                        "WHERE datname=:database_name AND pid <> pg_backend_pid()"
                    ),
                    {"database_name": database_name},
                )
                connection.exec_driver_sql(f"DROP DATABASE IF EXISTS {quoted_name}")
        admin_engine.dispose()

    print(
        f"isolated_{arguments.suite}_tests="
        + ("passed" if result == 0 else f"failed(exit={result})")
    )
    raise SystemExit(result)


if __name__ == "__main__":
    main()
