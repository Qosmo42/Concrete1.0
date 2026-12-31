"""Optional local metadata refresh. No user tables, secret values, paths or hostnames."""

import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


def sql_functions(db):
    """Describe literal expressions, never call user-defined routines."""
    examples = [
        "ISNULL(CAST(NULL AS int),1)",
        "COALESCE(NULL,1)",
        "IIF(1=1,1,0)",
        "NULLIF(1,1)",
        "DATALENGTH(N'x')",
        "CONCAT('a','b')",
        "CONCAT_WS(',','a','b')",
        "SUBSTRING(N'abc',1,2)",
        "LEFT('abc',2)",
        "RIGHT('abc',1)",
        "REPLACE('abc','b','x')",
        "REPLICATE('x',2)",
        "TRANSLATE('a','a','b')",
        "STUFF('abc',1,1,'x')",
        "CHARINDEX('a','abc')",
        "PATINDEX('a','abc')",
        "STR(15)",
        "SPACE(4)",
        "CAST(1 AS int)",
        "CONVERT(int,'1')",
        "TRY_CAST('1' AS int)",
        "TRY_CONVERT(int,'1')",
        "CHOOSE(1,'a','b')",
        "ROUND(1.25,1)",
        "POWER(2,3)",
        "ATN2(1,2)",
        "DATEADD(day,1,GETDATE())",
        "DATEDIFF(day,GETDATE(),GETDATE())",
        "DATEPART(day,GETDATE())",
        "DATENAME(month,GETDATE())",
        "DATEFROMPARTS(2023,1,1)",
        "DATETRUNC(day,GETDATE())",
        "ISJSON('{}')",
        "JSON_VALUE('{}','$.a')",
        "JSON_QUERY('{}','$')",
        "JSON_MODIFY('{}','$.a',1)",
        "JSON_OBJECT()",
        "JSON_ARRAY()",
        "JSON_PATH_EXISTS('{}','$.a')",
        "GREATEST(1,2)",
        "LEAST(1,2)",
        "GROUPING_ID(1)",
        "COUNT(*)",
        "COUNT_BIG(*)",
        "CHECKSUM(1)",
        "BINARY_CHECKSUM(1)",
        "RAND(1)",
        "UNICODE(N'x')",
        "NCHAR(65)",
        "CHAR(65)",
        "EOMONTH(GETDATE())",
        "SWITCHOFFSET(SYSDATETIMEOFFSET(),'+00:00')",
    ]
    for names, arg in [
        (
            "ABS ACOS ASIN ATAN CEILING COS COT DEGREES EXP FLOOR LOG LOG10 RADIANS SIGN SIN SQRT SQUARE TAN",
            "1",
        ),
        (
            "ASCII LEN LOWER UPPER TRIM LTRIM RTRIM SOUNDEX QUOTENAME REVERSE ISNUMERIC ISDATE",
            "N'x'",
        ),
        (
            "GETDATE GETUTCDATE SYSDATETIME SYSDATETIMEOFFSET SYSUTCDATETIME NEWID PI CURRENT_TIMEZONE",
            "",
        ),
        ("YEAR MONTH DAY", "GETDATE()"),
        ("MIN MAX SUM AVG STDEV STDEVP VAR VARP", "1"),
    ]:
        examples.extend(f"{n}({arg})" for n in names.split())
    result = []
    sql = (
        "SELECT system_type_name,error_number FROM sys.dm_exec_describe_first_result_set(?,NULL,0)"
    )
    for expr in sorted(examples):
        row = db.execute(sql, "SELECT " + expr).fetchone()
        if row and row[0] and not row[1]:
            result.append(
                {"name": expr.split("(")[0], "expression": expr, "example_result_type": row[0]}
            )
    return ["function", sql, result]


def constraints(db):
    # In-memory only: compile isolated DDL; no inference about full enforcement.
    ddl = "CREATE TABLE t(id INTEGER PRIMARY KEY, n INTEGER UNIQUE NOT NULL CHECK(n>0), parent INTEGER REFERENCES t(id))"
    db.execute(ddl)
    return [
        "constraint",
        ddl,
        [
            {"name": x, "check_level": "accepted DDL"}
            for x in ("PRIMARY KEY", "UNIQUE", "NOT NULL", "CHECK", "FOREIGN KEY")
        ],
    ]


def read(db, queries):
    result = []
    for kind, sql in queries.items():
        with closing(db.cursor()) as c:
            c.execute(sql)
            cols = [r[0] for r in c.description]
            rows = [dict(zip(cols, r)) for r in c.fetchall()]
        result.append([kind, sql, rows])
    return result


def collect():
    import duckdb
    import pyodbc

    with closing(sqlite3.connect(":memory:")) as lite:
        yield (
            "SQLite",
            sqlite3.sqlite_version,
            read(
                lite,
                {
                    "function": "SELECT name, type, enc, narg, flags FROM pragma_function_list WHERE builtin ORDER BY 1,2,3,4,5",
                    "pragma": "SELECT name FROM pragma_pragma_list ORDER BY 1",
                    "collation": "SELECT name FROM pragma_collation_list ORDER BY 1",
                    "property": "SELECT compile_options AS name FROM pragma_compile_options ORDER BY 1",
                },
            )
            + [constraints(lite)],
        )
    with closing(duckdb.connect(":memory:")) as duck:
        yield (
            "DuckDB",
            duck.execute("SELECT version()").fetchone()[0].lstrip("v"),
            read(
                duck,
                {
                    "type": """SELECT DISTINCT type_name AS name, type_size, logical_type, type_category
                       FROM duckdb_types() WHERE internal ORDER BY ALL""",
                    "function": """SELECT DISTINCT function_name AS name, schema_name, function_type, alias_of,
                          return_type, parameter_types, varargs, stability, has_side_effects
                          FROM duckdb_functions() WHERE internal ORDER BY ALL""",
                    "variable": "SELECT name,input_type,scope,aliases FROM duckdb_settings() ORDER BY ALL",
                    "collation": "SELECT collname AS name FROM pragma_collations() ORDER BY 1",
                    "keyword": "SELECT keyword_name AS name, keyword_category FROM duckdb_keywords() ORDER BY 1",
                },
            )
            + [constraints(duck)],
        )
    with closing(
        pyodbc.connect(
            "DRIVER={ODBC Driver 18 for SQL Server};SERVER=lpc:.;DATABASE=master;"
            "Trusted_Connection=yes;Encrypt=yes;TrustServerCertificate=yes;",
            timeout=6,
        )
    ) as sql:
        ver = sql.execute(
            "SELECT CAST(SERVERPROPERTY('ProductVersion') AS varchar(40))"
        ).fetchone()[0]
        yield (
            "SQL Server",
            ver,
            read(
                sql,
                {
                    "type": """SELECT name,system_type_id,max_length AS max_bytes,precision,scale,is_assembly_type
                      FROM sys.types WHERE is_user_defined=0 ORDER BY name""",
                    "variable": """SELECT name,CAST(minimum AS varchar(64)) AS minimum,CAST(maximum AS varchar(64)) AS maximum,
                          is_dynamic,is_advanced FROM sys.configurations ORDER BY name""",
                    "collation": """SELECT name,CAST(COLLATIONPROPERTY(name,'CodePage') AS int) AS code_page,
                           CAST(COLLATIONPROPERTY(name,'ComparisonStyle') AS int) AS comparison_style
                           FROM sys.fn_helpcollations() ORDER BY name""",
                    "encoding": """SELECT DISTINCT CAST(COLLATIONPROPERTY(name,'CodePage') AS varchar(10)) AS name
                          FROM sys.fn_helpcollations() WHERE COLLATIONPROPERTY(name,'CodePage')>0 ORDER BY 1""",
                    "property": """SELECT name FROM sys.database_scoped_configurations ORDER BY name""",
                },
            )
            + [sql_functions(sql)],
        )


if __name__ == "__main__":
    collected = list(collect())
    for name, v, sets in collected:
        print(name, v, {k: len(rows) for k, s, rows in sets})
    Path(sys.argv[1]).write_text(
        json.dumps(collected, ensure_ascii=False, default=str), encoding="utf8"
    )
