import io
import json
import re
import threading
import zipfile

import duckdb
import pandas as pd
import sqlglot
from sqlglot import exp

from backend.app.core.config import settings
from backend.app.core.exceptions import AppException

LOCK = threading.RLock()
MAX_ROWS = 200_000
MAX_COLUMNS = 200
SAFE_FUNCTIONS = {
    "SUM",
    "AVG",
    "COUNT",
    "MIN",
    "MAX",
    "ROUND",
    "ABS",
    "LOWER",
    "UPPER",
    "LENGTH",
    "COALESCE",
    "NULLIF",
    "CAST",
    "TRY_CAST",
    "DATE_TRUNC",
    "EXTRACT",
    "YEAR",
    "MONTH",
    "DAY",
    "STDDEV",
    "STDDEV_POP",
    "MEDIAN",
    "QUANTILE",
    "QUANTILE_CONT",
    "ROW_NUMBER",
    "RANK",
    "DENSE_RANK",
    "LAG",
    "LEAD",
    "CASE",
    "IF",
    "AND",
    "OR",
    "NOT",
    "IN",
    "BETWEEN",
    "LIKE",
    "ILIKE",
    "IS",
    "DISTINCT",
    "CEIL",
    "FLOOR",
    "CONCAT",
    "SUBSTRING",
    "TRIM",
}


def normalize(names):
    used = set()
    result = []
    for name in names:
        base = (
            re.sub(r"[^a-z0-9_]+", "_", str(name).lower()).strip("_")[:80] or "column"
        )
        base = "c_" + base if base[0].isdigit() else base
        candidate = base
        i = 2
        while candidate in used:
            candidate = f"{base}_{i}"
            i += 1
        used.add(candidate)
        result.append(candidate)
    return result


def parse_file(raw, suffix):
    try:
        if suffix == ".csv":
            frame = pd.read_csv(io.BytesIO(raw), nrows=MAX_ROWS + 1)
        elif suffix == ".xlsx":
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if sum(x.file_size for x in archive.infolist()) > 100_000_000:
                    raise AppException("Expanded Excel file is too large", 413)
            frame = pd.read_excel(
                io.BytesIO(raw), engine="openpyxl", nrows=MAX_ROWS + 1
            )
        else:
            raise AppException("Only CSV and XLSX are supported", 415)
    except (
        ValueError,
        OSError,
        UnicodeError,
        zipfile.BadZipFile,
        pd.errors.ParserError,
    ) as exc:
        raise AppException("Cannot parse dataset") from exc
    if frame.empty or len(frame) > MAX_ROWS or len(frame.columns) > MAX_COLUMNS:
        raise AppException("Dataset must contain 1–200000 rows and 1–200 columns")
    original = list(map(str, frame.columns))
    frame.columns = normalize(original)
    return frame, original


def records(frame):
    return json.loads(frame.to_json(orient="records", date_format="iso"))


def profile(frame, original):
    columns = []
    for name, label in zip(frame.columns, original, strict=True):
        series = frame[name]
        item = {
            "name": name,
            "original_name": label,
            "dtype": str(series.dtype),
            "missing": int(series.isna().sum()),
            "unique": int(series.nunique()),
        }
        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(
            series
        ):
            item["statistics"] = json.loads(series.describe().to_json())
        columns.append(item)
    return {
        "rows": len(frame),
        "columns": columns,
        "missing": int(frame.isna().sum().sum()),
        "duplicates": int(frame.duplicated().sum()),
    }


def table_name(dataset_id):
    return f"dataset_{int(dataset_id)}"


def connection(read_only=False):
    path = settings.analytics_database_path
    path.parent.mkdir(parents=True, exist_ok=True)
    return duckdb.connect(
        str(path),
        read_only=read_only,
        config={
            "enable_external_access": "false",
            "memory_limit": "512MB",
            "threads": "2",
        },
    )


def store(dataset_id, frame):
    with LOCK, connection() as conn:
        conn.register("incoming", frame)
        conn.execute(f"CREATE TABLE {table_name(dataset_id)} AS SELECT * FROM incoming")
        return [
            {"name": row[0], "type": row[1]}
            for row in conn.execute(f"DESCRIBE {table_name(dataset_id)}").fetchall()
        ]


def drop(dataset_id):
    with LOCK, connection() as conn:
        conn.execute(f"DROP TABLE IF EXISTS {table_name(dataset_id)}")


def validate_sql(sql, dataset_id):
    if len(sql) > 12000:
        raise AppException("SQL too long")
    try:
        trees = sqlglot.parse(sql, read="duckdb")
    except sqlglot.errors.SqlglotError as exc:
        raise AppException("Invalid SQL") from exc
    if len(trees) != 1 or not isinstance(trees[0], exp.Select):
        raise AppException("Only a single SELECT is allowed")
    tree = trees[0]
    tables = list(tree.find_all(exp.Table))
    if len(tables) != 1 or any(
        t.name.lower() != table_name(dataset_id)
        or t.db
        or t.catalog
        or not isinstance(t.this, exp.Identifier)
        for t in tables
    ):
        raise AppException("Query must access only the selected dataset once")
    if any(
        isinstance(n, (exp.Subquery, exp.Join, exp.CTE, exp.Into, exp.Command))
        for n in tree.walk()
    ):
        raise AppException("Subqueries, joins and CTEs are disabled")
    for func in tree.find_all(exp.Func):
        name = (
            func.name.upper()
            if isinstance(func, exp.Anonymous)
            else func.sql_name().upper()
        )
        if name not in SAFE_FUNCTIONS:
            raise AppException(f"Unsupported SQL function: {name}")
    limit = tree.args.get("limit")
    if limit is not None:
        value = limit.expression
        if (
            not isinstance(value, exp.Literal)
            or not value.is_int
            or int(value.this) < 0
        ):
            raise AppException("Invalid LIMIT")
        if int(value.this) <= 501:
            return tree.sql(dialect="duckdb")
    return tree.limit(501).sql(dialect="duckdb")


def execute(sql, dataset_id):
    safe = validate_sql(sql, dataset_id)
    with LOCK, connection(read_only=True) as conn:
        timer = threading.Timer(10, conn.interrupt)
        timer.start()
        try:
            frame = conn.execute(safe).fetchdf()
        finally:
            timer.cancel()
            timer.join()
    return {
        "columns": list(frame.columns),
        "rows": records(frame.head(500)),
        "truncated": len(frame) > 500,
        "sql": safe,
    }
