# Using UDMSR

Choose one access method. All methods query the same snapshot.

| Method | Requirement | Entry point |
| --- | --- | --- |
| SQL | SQLite 3.38+ with JSON support | [Binary database](../udmsr/data/UDMSR.sqlite) or [SQLite dump](../udmsr/data/UDMSR.sql) |
| CLI | Python 3.12+ with SQLite JSON | `python -m udmsr --help` from the checkout |
| Installed CLI / API | An isolated environment and a local wheel or checkout | `udmsr summary`, `from udmsr import connect` |
| Spreadsheet review | A CSV reader with UTF-8 support | [Directory](../udmsr/data/directory.csv) and [coverage](../udmsr/data/coverage.csv) |

## SQL

Open the SQLite file read-only. To reconstruct it from SQL instead, start with a **new** file:

```sh
sqlite3 -bail reconstructed.sqlite ".read udmsr/data/UDMSR.sql"
sqlite3 -readonly reconstructed.sqlite "PRAGMA integrity_check; PRAGMA foreign_key_check;"
```

Expect one `ok` and no foreign-key rows. The dump targets SQLite only. The [schema](../sql/schema.sql) creates empty tables and views; do not run it before the full dump.

Run [these queries](../sql/examples.sql) individually. Always resolve names before joining. The directory preserves homonyms: searching for `Apollo` returns two entries, and a version lookup by name alone is intentionally rejected for these engines.

## CLI

```sh
python -m udmsr summary
python -m udmsr --limit 2 engine Apollo
python -m udmsr versions PostgreSQL
python -m udmsr features PostgreSQL 16.0 function --name abs
python -m udmsr pair "SQL Server" 2022 MySQL 8.0.43 --name tinyint
python -m udmsr sources 85
python -m udmsr --db reconstructed.sqlite --limit 3 versions MySQL
```

Global options precede the command. The row limit defaults to 10 (range 1–100,000). The engine directory performs a substring lookup; other commands require unambiguous engine names and exact version labels. Select a feature kind, for example `type`, `variable`, `encoding`, `constraint`, `function`, `property` or `collation`. A general `reference` scope is not a numbered release.

Data commands emit one JSON object per line on stdout. Diagnostics go to stderr. Exit codes: **0** success, **1** no recorded match, **2** invalid argument, unknown/ambiguous scope or inaccessible/incompatible snapshot. A missing result does not mean the databases are incompatible.

## Python

```python
from udmsr import connect

with connect() as db:
    rows = db.execute(
        """SELECT name, variant, grade, locator
           FROM inventory
           WHERE engine=? AND version=? AND kind=? AND name=?
           ORDER BY variant""",
        ("PostgreSQL", "16.0", "function", "abs"),
    )
    for row in rows:
        print(row["name"], row["variant"], row["grade"])
```

Pass a trusted file path to `connect(path)` to use a different schema-v1 snapshot. It opens the database with read-only URI mode and query-only SQL, returns rows addressable by name, and closes the connection when the context exits. Do not bind untrusted strings as SQL identifiers or interpolate condition text into queries.

To use the package outside the checkout, install a release wheel or run `python -m pip install .`. The wheel carries the SQLite snapshot and notices. The full source distribution also contains inputs, export formats, tools and documentation.
