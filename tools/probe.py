"""Optional scalar-only interop probes. Does not create tables or read business rows."""

import json
import sqlite3
import sys
from contextlib import closing
from itertools import permutations
from pathlib import Path


def run():
    import duckdb
    import pyodbc

    with (
        closing(sqlite3.connect(":memory:")) as lite,
        closing(duckdb.connect(":memory:")) as duck,
        closing(
            pyodbc.connect(
                "DRIVER={ODBC Driver 18 for SQL Server};SERVER=lpc:.;DATABASE=master;"
                "Trusted_Connection=yes;Encrypt=yes;TrustServerCertificate=yes;",
                timeout=6,
            )
        ) as ms,
    ):
        # Exact labels prevent attributing a test run to a different build.
        endpoints = [
            ("SQLite", sqlite3.sqlite_version, lite, "INTEGER", "TEXT", "SELECT CAST(? AS {})"),
            (
                "DuckDB",
                duck.execute("SELECT version()").fetchone()[0].lstrip("v"),
                duck,
                "BIGINT",
                "VARCHAR",
                "SELECT CAST(? AS {})",
            ),
            (
                "SQL Server",
                ms.execute(
                    "SELECT CONVERT(varchar(40),SERVERPROPERTY('ProductVersion'))"
                ).fetchone()[0],
                ms,
                "bigint",
                "nvarchar",
                "SELECT CAST(? AS {})",
            ),
        ]
        for src, dst in permutations(endpoints, 2):
            for idx, values in [
                (3, [-(2**63), -(2**53) - 1, -1, 0, 1, 2**53 + 1, 2**63 - 1]),
                (4, ["", "عربي", "فَتْح", "Latin  ", "𐍈🧭", "e\u0301", "é", "سجل\nثانٍ"]),
            ]:

                def statement(endpoint, idx=idx):
                    return endpoint[5].format(
                        "nvarchar(4000)" if endpoint[idx] == "nvarchar" else endpoint[idx]
                    )

                a, z = statement(src), statement(dst)
                for value in values:
                    x = src[2].execute(a, (value,)).fetchone()[0]
                    y = dst[2].execute(z, (x,)).fetchone()[0]
                    back = src[2].execute(a, (y,)).fetchone()[0]
                    if not all(type(v) == type(value) and v == value for v in (x, y, back)):
                        raise ValueError((src[:2], dst[:2], value, x, y, back))
                yield {
                    "src": [*src[:2], src[idx]],
                    "dst": [*dst[:2], dst[idx]],
                    "method": "scalar-roundtrip",
                    "statements": [a, z, a],
                    "samples": values,
                }
        for kind, db, sql in [
            ("DuckDB", duck, "SELECT TRY_CAST(? AS SMALLINT)"),
            ("SQL Server", ms, "SELECT TRY_CAST(? AS smallint)"),
        ]:
            target = next(o for o in endpoints if o[0] == kind)
            vals = [-32769, -32768, -1, 0, 1, 32767, 32768]
            for x in vals:
                val = lite.execute("SELECT CAST(? AS INTEGER)", (x,)).fetchone()[0]
                got = db.execute(sql, (val,)).fetchone()[0]
                if got != (x if -32768 <= x <= 32767 else None):
                    raise ValueError((x, got))
            yield {
                "src": ["SQLite", sqlite3.sqlite_version, "INTEGER"],
                "dst": [*target[:2], "SMALLINT" if kind == "DuckDB" else "smallint"],
                "method": "narrowing-boundary",
                "statements": ["SELECT CAST(? AS INTEGER)", sql],
                "rejected": [-32769, 32768],
                "samples": vals,
            }


if __name__ == "__main__":
    results = list(run())
    print(len(results), "directional checks;", sum(len(t["samples"]) for t in results), "values OK")
    Path(sys.argv[1]).write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf8")
