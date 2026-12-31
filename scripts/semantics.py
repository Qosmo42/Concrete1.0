"""Curated native semantics and review-only mapping policies. No implicit conversions."""

import csv
import hashlib
import json
from itertools import product
from pathlib import Path

# Each line defines a candidate-screening question; never a proof of equivalence.
POLICIES = """
INTEGER|Compare bounds, sign and runtime storage class|overflow or wrap|wider integer or canonical decimal text
NUMERIC|Check whole digits, scale, rounding and exceptional values|precision or scale|scaled integer plus scale, or decimal text
TEXT|Round trip the actual repertoire, trailing spaces, length units and comparison keys|characters, uniqueness or ordering|original bytes with encoding and sort key
TEMPORAL|Check calendar range, fractional precision and offset model|fraction or instant|ISO text, precision and timezone metadata
VERSION|Determine token generation and update rules|optimistic concurrency|retain source token as opaque bytes
UUID|Confirm octet order, parsing and canonical text|identifier mismatch|canonical hyphenated text
BOOLEAN|Verify accepted literals and three-valued logic|unknown collapsed to false|nullable checked integer
BINARY|Check octet budget and padding|truncation or padding|external blob with length and checksum
FLOAT|Test NaN, infinity, signed zero and mantissa|rounding or unsupported special values|tagged bit pattern
DATE|Verify calendars, zero dates and range|out-of-range date|tagged ISO or raw literal
TIME|Distinguish time of day from duration|days, sign or precision|integer ticks plus unit and semantic tag
DATETIME|Compare time zone interpretation, precision and range|day rollover or shifted time|local fields plus zone
OFFSET|Check preservation of instant and original offset|lost offset or ambiguity|UTC instant plus original zone and offset
XML|Check schema, namespaces and normalization|whitespace, entities, namespaces|source XML bytes and schema
VARIANT|Enumerate runtime types, typed nulls and coercions|type erasure|tagged envelope
SPATIAL|Match SRID, dimension, topology and axis order|geometry or distance|WKB and CRS metadata
TREE|Check parent dependencies and path ordering|tree structure|adjacency table and stable path
SPECIAL|Require a native adapter and an explicit contract|unsupported runtime object|keep at source
BITS|Check bit order, exact width and unused bits|lost high bits|binary with bit length
JSON|Test duplicate keys, large numbers, null and ordering|normalization or number rounding|original JSON text plus parsed projection
ENUM|Match labels, ordinal order and future additions|unknown value or changed order|lookup table with ordinal and label
INTERVAL|Separate months, days and fractional seconds|calendar duration drift|three-part duration
NETWORK|Check address family, prefix and mapped addresses|mask or address family|packed address plus prefix
SEARCH|Compare analyzers, stop lists, stemming and language|search results|reindex original content
RANGE|Check inclusivity, unbounded and empty cases|endpoint or empty-set semantics|two endpoints with flags
NULL|Distinguish absent, SQL NULL and JSON null|missing values conflated|presence and value tag
DOCUMENT|Check duplicate keys, order and native scalar types|field order or typed values|lossless tagged document
ARRAY|Verify indices, shape, nesting and nullable elements|shape or order|child rows with full subscripts
COLLECTION|Distinguish set, bag, ordered list, map and key identity|multiplicity or key collisions|child table with position and key
VECTOR|Verify dimensions, element precision, sparsity and metric|nearest-neighbor drift|raw vector plus shape and metric
"""


def concepts(b):
    src = b.policy("POLICIES / semantic family screening")
    for line in POLICIES.strip().splitlines():
        b.q("INSERT INTO concepts VALUES(?,?,?,?,?)", (*line.split("|"), src))


MS = "https://learn.microsoft.com/en-us/sql/t-sql/"
MY = "https://dev.mysql.com/doc/refman/"
PG = "https://www.postgresql.org/docs/"
LITE = "https://www.sqlite.org/"
DUCK = "https://duckdb.org/docs/lts/sql/"


def ms(section):
    return MS + section + "-transact-sql?view=sql-server-ver16"


def extend(b):
    def doc(link, section):
        return b.source(link, section, "documented")

    def named(v, k, n, s, info, concept=None, variant=""):
        key = b.fact(v, k, n, s, info, variant)
        if concept:
            b.bind(key, concept, b.policy("manual semantic category assignment"))
        return key

    sql = 1
    pg = 3
    lite = b.vid("SQLite", "3.45.1")
    duck = b.vid("DuckDB", "1.4.3")
    m80 = b.vid("MySQL", "8.0", "family")
    msbuild = b.vid("SQL Server", "16.0.1220.3", "build")
    mysqls = [(2, "8.4"), (m80, "8.0"), (21, "8.0")]
    sql_constraint = doc(ms("statements/create-table"), "column/table constraints")

    def constraints(v, s, note):
        for name in ["CHECK", "UNIQUE", "PRIMARY KEY", "FOREIGN KEY", "NOT NULL"]:
            named(v, "constraint", name, s, {"review": note})

    for v in [sql, msbuild]:
        constraints(
            v, sql_constraint, "Verify enabled/trusted state, column types and existing data."
        )
    for v, series in mysqls:
        root = MY + series + "/en/"
        constraints(
            v,
            doc(root + "create-table.html", "CREATE TABLE / " + series),
            "Check storage engine and enforcement; CHECK enforcement requires 8.0.16+ in the 8.0 family.",
        )
        src = doc(
            root + "data-types.html", "MySQL " + series + " family; verify patch and SQL mode"
        )
        for concept, names in {
            "TEXT": "CHAR VARCHAR TINYTEXT TEXT MEDIUMTEXT LONGTEXT",
            "BINARY": "BINARY VARBINARY TINYBLOB BLOB MEDIUMBLOB LONGBLOB",
            "DATE": "DATE YEAR",
            "TIME": "TIME",
            "DATETIME": "TIMESTAMP",
            "BITS": "BIT",
            "ENUM": "ENUM SET",
            "FLOAT": "FLOAT DOUBLE",
            "JSON": "JSON",
            "SPATIAL": "GEOMETRY POINT LINESTRING POLYGON MULTIPOINT MULTILINESTRING MULTIPOLYGON GEOMETRYCOLLECTION",
        }.items():
            for n in names.split():
                named(v, "type", n, src, {"manual_series": series}, concept)
        s = doc(root + "charset-charsets.html", "character repertoire")
        named(v, "encoding", "utf8mb4", s, {"max_bytes": 4, "manual_series": series})
        named(v, "encoding", "utf8mb3", s, {"max_bytes": 3, "manual_series": series})
        named(
            v,
            "property",
            "fractional second precision",
            doc(root + "fractional-seconds.html", "fsp"),
            {"minimum": 0, "maximum": 6, "unit": "digits", "manual_series": series},
        )
    # A concrete scope is always named. Manual-based notes are not runtime observations.
    for v in (sql, msbuild):
        s = doc(ms("data-types/nchar-and-nvarchar"), "Unicode byte-pair capacity")
        named(
            v,
            "encoding",
            "UTF-16",
            s,
            {"when": "nchar/nvarchar with supplementary-character-enabled collation"},
        )
        named(v, "property", "nvarchar length unit", s, {"unit": "byte pair", "bounded_max": 4000})
        named(
            v,
            "variable",
            "@@LANGUAGE",
            doc(ms("functions/language"), "session language"),
            {"scope": "session"},
        )
        named(
            v,
            "function",
            "LEN",
            doc(ms("functions/len"), "counts excluding trailing spaces"),
            {"excludes": "trailing spaces"},
        )
    for v in (4, lite):
        s = doc(LITE + "datatype3.html", "storage classes, affinity and encoding")
        for n, family in [
            ("NULL", "NULL"),
            ("REAL", "FLOAT"),
            ("TEXT", "TEXT"),
            ("BLOB", "BINARY"),
        ]:
            named(v, "type", n, s, {"role": "storage class, not a fixed column domain"}, family)
        for enc in ["UTF-8", "UTF-16le", "UTF-16be"]:
            named(v, "encoding", enc, s, {"role": "database text encoding"})
        s = doc(LITE + "pragma.html", "per-connection controls; build-dependent")
        for n in [
            "foreign_keys",
            "busy_timeout",
            "cache_size",
            "recursive_triggers",
            "read_uncommitted",
        ]:
            named(v, "variable", n, s, {"interface": "PRAGMA", "scope": "connection"})
        named(
            v,
            "property",
            "type affinity",
            doc(LITE + "datatype3.html", "column affinity"),
            {"review": "check typeof(value), not just declared column type"},
        )
    constraints(
        4,
        doc(LITE + "lang_createtable.html", "constraint syntax"),
        "Check PRAGMA foreign_keys and PK nullability exceptions.",
    )
    named(
        duck,
        "encoding",
        "UTF-8",
        doc(DUCK + "data_types/text", "VARCHAR storage"),
        {"applies_to": "VARCHAR"},
    )
    named(
        duck,
        "property",
        "decimal width",
        doc(DUCK + "data_types/numeric", "DECIMAL"),
        {"maximum": 38, "unit": "digits"},
    )
    for major in range(14, 19):
        series = str(major)
        release = b.vid("PostgreSQL", series + ".0", "release")
        family = b.vid("PostgreSQL", series, "family")
        s = doc(PG + series + "/ddl-constraints.html", "constraint syntax for major " + series)
        constraints(release, s, "Check deferrability, NULL semantics and action clauses.")
        for v in (release, family):
            named(
                v,
                "encoding",
                "UTF8",
                doc(PG + series + "/multibyte.html", "server character sets"),
                {"max_bytes": 4},
            )
            named(
                v,
                "property",
                "maximum identifier length",
                doc(PG + series + "/limits.html", "standard build"),
                {"default_bytes": 63, "depends_on": "NAMEDATALEN"},
            )
    domains = []

    def integers(v, url, values):
        s = doc(url, "exact whole-number value domain")
        for n, bits in values.items():
            unsigned = int(bits < 0)
            width = abs(bits)
            end = 1 << (width - 1 + unsigned)
            lo, hi = (0 if unsigned else -end), end - 1
            f = named(
                v,
                "type",
                n,
                s,
                {"bits": width, "unsigned": bool(unsigned), "minimum": str(lo), "maximum": str(hi)},
                "INTEGER",
                "value-domain",
            )
            b.q(
                "INSERT INTO integer_domains VALUES(?,?,?,?,?,?)",
                (f, width, unsigned, str(lo), str(hi), s),
            )
            domains.append(
                (b.q("SELECT engine_id FROM versions WHERE id=?", (v,)).fetchone()[0], f, lo, hi)
            )

    for v in (sql, msbuild):
        integers(
            v,
            ms("data-types/int-bigint-smallint-and-tinyint"),
            {"tinyint": -8, "smallint": 16, "int": 32, "bigint": 64},
        )
    mysql = {"TINYINT": 8, "SMALLINT": 16, "MEDIUMINT": 24, "INT": 32, "BIGINT": 64}
    mysql.update({k + " UNSIGNED": -bits for k, bits in list(mysql.items())})
    for v, series in mysqls:
        integers(v, MY + series + "/en/integer-types.html", mysql)
    for major in range(14, 19):
        integers(
            b.vid("PostgreSQL", str(major), "family"),
            PG + str(major) + "/datatype-numeric.html",
            {"smallint": 16, "integer": 32, "bigint": 64},
        )
    for v in [4, lite]:
        integers(v, LITE + "datatype3.html", {"INTEGER": 64})
    ints = {"TINYINT": 8, "SMALLINT": 16, "INTEGER": 32, "BIGINT": 64, "HUGEINT": 128}
    integers(duck, DUCK + "data_types/numeric", ints | {"U" + k: -v for k, v in ints.items()})
    integers(
        9,
        "https://clickhouse.com/docs/sql-reference/data-types/int-uint",
        {
            u + "Int" + str(w): (-w if u else w)
            for u in ["", "U"]
            for w in (8, 16, 32, 64, 128, 256)
        },
    )
    integers(
        6, "https://www.mongodb.com/docs/manual/reference/bson-types/", {"int": 32, "long": 64}
    )
    integers(
        11,
        "https://cassandra.apache.org/doc/latest/cassandra/developing/cql/types.html",
        {"tinyint": 8, "smallint": 16, "int": 32, "bigint": 64},
    )
    integers(
        13,
        "https://docs.cloud.google.com/bigquery/docs/reference/standard-sql/data-types",
        {"INT64": 64},
    )
    integers(
        15,
        "https://mariadb.com/docs/server/reference/data-types/numeric-data-types/numeric-data-type-overview",
        mysql,
    )
    integers(
        16,
        "https://www.elastic.co/docs/reference/elasticsearch/mapping-reference/number",
        {"byte": 8, "short": 16, "integer": 32, "long": 64, "unsigned_long": -64},
    )
    integers(
        19,
        "https://docs.influxdata.com/influxdb/v2/reference/syntax/line-protocol/",
        {"Integer": 64, "Unsigned integer": -64},
    )
    cross_check_legacy(b)
    ranges(b, domains)
    text_contracts(b, msbuild, lite, duck, m80)

    def propose(a, z, condition, strategy, risk, loss, alt):
        b.rule(
            a,
            z,
            "review-rule",
            condition,
            strategy,
            risk,
            loss,
            alt,
            b.policy("directional non-integer review"),
        )

    def typ(v, name, url, concept, **details):
        return named(v, "type", name, doc(url, name), details, concept)

    sqlnum = typ(
        sql,
        "decimal",
        ms("data-types/decimal-and-numeric"),
        "NUMERIC",
        precision_max=38,
        scale_max=38,
    )
    dt = typ(sql, "datetime2", ms("data-types/datetime2"), "TEMPORAL", fsp_max=7)
    token = typ(
        sql,
        "rowversion",
        ms("data-types/rowversion"),
        "VERSION",
        bytes=8,
        semantic="version token, not a time",
    )
    length = named(
        sql,
        "function",
        "LEN",
        doc(ms("functions/len"), "counts excluding trailing spaces"),
        {"excludes": "trailing spaces"},
    )
    pgjson = typ(pg, "json", PG + "16/datatype-json.html", "JSON", text_preserving=True)
    pgjsonb = typ(pg, "jsonb", PG + "16/datatype-json.html", "JSON", text_preserving=False)
    for v, series in mysqls:
        root = MY + series + "/en/"
        dec = typ(
            v,
            "DECIMAL",
            root + "precision-math-decimal-characteristics.html",
            "NUMERIC",
            precision_max=65,
            scale_max=30,
        )
        propose(
            sqlnum,
            dec,
            "s <= 30, target scale >= s and target whole digits >= p-s; verify exact decimal transport",
            "Bind as an exact decimal, not floating point",
            "conditional",
            "Clipping, rounding or client precision loss",
            "Store the unscaled integer as text and preserve the scale",
        )
        propose(
            sqlnum,
            dec,
            "s > 30 and discarded digits include a nonzero digit",
            "Reject direct assignment",
            "lossy",
            "Significant digits would be rounded or truncated",
            "Keep the decimal string and source precision and scale",
        )
        propose(
            dec,
            sqlnum,
            "p <= 38 and target keeps all fractional and whole digits; otherwise profile actual values",
            "Bind exact decimal only after preflight",
            "conditional",
            "SQL Server precision or scale exceeded",
            "Use canonical text or split coefficient and scale",
        )
        target = typ(
            v, "DATETIME", root + "datetime.html", "TEMPORAL", fsp_max=6, minimum_year=1000
        )
        propose(
            dt,
            target,
            "year >= 1000 and fractional seconds exactly representable at target precision <= 6",
            "Preserve wall time; explicitly choose target fractional precision",
            "conditional",
            "Seventh digit lost, rounding across midnight or unsupported year",
            "Preserve ISO text plus 100 ns residual or split date and ticks",
        )
        stamp = typ(v, "TIMESTAMP", root + "datetime.html", "DATETIME", kind="temporal")
        propose(
            token,
            stamp,
            "No time semantics exist in the source token",
            "Never interpret the octets as a timestamp",
            "blocked",
            "Concurrency token is not an instant",
            "Preserve BINARY(8) and implement local change tracking separately",
        )
        charlen = named(
            v,
            "function",
            "CHAR_LENGTH",
            doc(root + "string-functions.html", "CHAR_LENGTH"),
            {"unit": "code points"},
        )
        propose(
            length,
            charlen,
            "Require matched character counting, supplementary characters and trailing-space behavior",
            "Compare with explicit trailing-space policy",
            "conditional",
            "Different counts for padded or supplementary text",
            "Compute and retain the original length in the source",
        )
        native = typ(v, "JSON", root + "json.html", "JSON", storage="native")
        for a, z in [(pgjson, native), (native, pgjsonb)]:
            propose(
                a,
                z,
                "Validate encoding, numeric bounds, key uniqueness and treatment of JSON null",
                "Use a parser preserving numeric precision",
                "conditional",
                "Duplicate keys, order, formatting or number precision",
                "Store original JSON bytes and a separately validated parsed projection",
            )
        for source, target in [("utf8mb4", "utf8mb3"), ("utf8mb3", "utf8mb4")]:
            enc = [
                named(
                    v,
                    "encoding",
                    e,
                    doc(root + "charset-charsets.html", "character repertoire"),
                    {"max_bytes": 4 if e == "utf8mb4" else 3, "manual_series": series},
                )
                for e in (source, target)
            ]
            propose(
                *enc,
                "Check supplementary code points, index byte budget, collation and unique keys",
                "Require strict round trip without substitution",
                "conditional",
                "Unrepresentable characters or changed comparisons",
                "Retain utf8mb4, original bytes and source comparison metadata",
            )
    sl = named(
        lite,
        "function",
        "length",
        doc(LITE + "lang_corefunc.html", "length"),
        {"text_stops_at": "U+0000"},
    )
    propose(
        length,
        sl,
        "No embedded NUL; align trailing spaces and supplementary-character handling",
        "Compare length after explicit normalization policy",
        "conditional",
        "Mismatch in character counts",
        "Carry the source count as a separate field",
    )
    pgtext = typ(pg, "text", PG + "16/datatype-character.html", "TEXT", embedded_nul=False)
    st = typ(lite, "TEXT", LITE + "datatype3.html", "TEXT", check="typeof(x)")
    propose(
        st,
        pgtext,
        "typeof(x)='text', no NUL, valid target encoding, value within size limit",
        "Bind text only after a strict decoding check",
        "conditional",
        "Embedded NUL or invalid encoding",
        "Use bytea with encoding metadata",
    )


def cross_check_legacy(b):
    for r in b.data["legacy"]["numeric_domains"]:
        f = b.legacy_types[r["type_id"]]
        v, name = b.q("SELECT version_id,name FROM features WHERE id=?", (f,)).fetchone()
        if r["unsigned"] and v == 2:
            name += " UNSIGNED"
        got = b.q(
            """SELECT minimum,maximum FROM integer_domains d JOIN features f ON d.feature_id=f.id
                   WHERE f.version_id=? AND f.name=? AND d.unsigned=?""",
            (v, name, r["unsigned"]),
        ).fetchone()
        if got != (r["lo"], r["hi"]):
            raise ValueError(("legacy bound mismatch", name, got))


def text_contracts(b, msbuild, lite, duck, m80):
    path = Path(__file__).resolve().parents[1] / "inputs/text-contracts.tsv"
    src = b.source(
        "inputs/text-contracts.tsv",
        "text endpoints / directional review requirements",
        "proposed",
        "curated",
        hashlib.sha256(path.read_bytes()).hexdigest(),
    )
    policy = b.policy("text_contracts / strict text interchange; not schema conversion")
    endpoints = []
    with path.open(encoding="utf8", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    for row in rows:
        name = row["engine"]
        profiles = [b.vid(name, row["version"])]
        profiles += {
            "SQL Server": [msbuild],
            "SQLite": [lite],
            "MySQL": [21, m80],
            "Redis": [b.vid("Redis", "7.2.0", "release")],
        }.get(name, [])
        for v in profiles:
            link = row["url"]
            if name == "MySQL" and v != 2:
                link = link.replace("/8.4/", "/8.0/")
            s = b.source(link, name + " / " + row["type"] + " native type reference", "documented")
            key = b.fact(
                v,
                "type",
                row["type"],
                s,
                {"manual_scope": ("8.0" if name == "MySQL" and v != 2 else row["version"])},
                "text-exchange endpoint",
            )
            b.q(
                "INSERT INTO text_contracts VALUES(?,?,?,?,?,?)",
                (
                    key,
                    row["read_requirement"],
                    row["write_requirement"],
                    row["loss_mode"],
                    row["alternative"],
                    src,
                ),
            )
            endpoints.append((key, row))
    for (a, x), (z, y) in product(endpoints, repeat=2):
        if x["engine"] == y["engine"]:
            continue
        b.rule(
            a,
            z,
            "text-contract",
            x["read_requirement"]
            + ". "
            + y["write_requirement"]
            + ". Confirm versions, null/missing semantics, collation and unique-key behavior.",
            "Strict decode, Unicode scalar round trip, no implicit normalization; verify target read-back.",
            "conditional",
            x["loss_mode"] + "; " + y["loss_mode"],
            y["alternative"],
            policy,
            [(src, "endpoint review gates")],
        )


def ranges(b, domains):
    source = b.policy("ranges / compare closed integer intervals only", "derived")
    test = b.policy("ranges / independent signed and unsigned byte round trips", "derived")
    for (engine, a, lo, hi), (other, z, left, right) in product(domains, repeat=2):
        if engine == other:
            continue
        fits = left <= lo and hi <= right
        mid = b.rule(
            a,
            z,
            "integer-domain",
            f"Exact integer input; require {left} <= x <= {right}. Verify runtime type, nulls, signedness and driver precision.",
            "Bind without floating point; reject out-of-domain values before any write.",
            "contained" if fits else "range-check",
            "No integer range loss; representation and transport still require review."
            if fits
            else "Overflow, clipping or sign change outside target bounds.",
            "Widen after checking its bounds or preserve canonical integer text with a type tag.",
            source,
        )
        # This tests the interval model, not a vendor driver. All configured widths are byte-aligned.
        samples = sorted(
            {
                x
                for x in [lo, hi, -1, 0, 1, left - 1, left, left + 1, right - 1, right, right + 1]
                if lo <= x <= hi
            }
        )
        nbytes = (right.bit_length() + int(left < 0)) // 8
        for x in samples:
            try:
                packed = x.to_bytes(nbytes, "big", signed=left < 0)
                accepted = int.from_bytes(packed, "big", signed=left < 0) == x
            except OverflowError:
                accepted = False
            if accepted != (left <= x <= right):
                raise ValueError((mid, x))
        b.q(
            "INSERT INTO checks VALUES(?,?,?,?,?,?)",
            (
                mid,
                "integer-model",
                len(samples),
                "pass",
                json.dumps(
                    {
                        "accepted": [str(x) for x in samples if left <= x <= right],
                        "rejected": [str(x) for x in samples if not left <= x <= right],
                    },
                    separators=(",", ":"),
                ),
                test,
            ),
        )
