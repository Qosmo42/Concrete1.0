"""Create a portable data-only snapshot, never packaging app state or raw pages.
Usage: python tools/freeze.py <cache-directory> <new-snapshot.gz>
Optional dependencies for extraction only: beautifulsoup4, lxml.
"""

import gzip
import json
import re
import sqlite3
import sys
import tarfile
import xml.etree.ElementTree as ET
from collections import Counter
from contextlib import closing
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from bs4 import BeautifulSoup

cache = Path(sys.argv[1])


def raw(name):
    return (cache / name).read_bytes()


def load(name):
    return json.loads(raw(name))


def document(name):
    return BeautifulSoup(raw(name).decode("utf8"), "lxml")


def cells(tr):
    return [" ".join(c.text.split()) for c in tr.select("th,td")]


manifest = json.loads(Path(__file__).with_name("sources.json").read_text("utf8"))
urls = {k: r["url"] for k, r in manifest.items()}
used = {}
for k in [
    "dbdb.json",
    "releases.json",
    "dev.wd",
    "release.wd",
    "pg19rel",
    "sqlite_rels",
    "baseline.sqlite",
    "observed.json",
    "tags.json",
]:
    used[k] = True
out = {}
tables = [
    "database_engines",
    "database_vendors",
    "database_versions",
    "data_types",
    "canonical_data_types",
    "canonical_type_mappings",
    "data_type_parameters",
    "data_type_aliases",
    "database_capabilities",
    "database_editions",
    "database_limits",
    "keyword_inventory",
    "character_encodings",
    "encoding_profiles",
    "collations",
    "code_pages",
    "numeric_domains",
    "data_type_mappings",
    "conversion_rules",
    "conversion_conditions",
    "conversion_fallbacks",
    "function_mappings",
    "index_mappings",
    "constraint_mappings",
    "default_value_mappings",
    "encoding_mappings",
    "collation_mappings",
]
# Allow-list; SQL statements, observations, instances, settings values and server aliases are not copied.
with closing(
    sqlite3.connect((cache / "baseline.sqlite").resolve().as_uri() + "?mode=ro", uri=True)
) as db:
    db.row_factory = sqlite3.Row
    base = {
        t: [dict(r) for r in db.execute("SELECT * FROM " + t + " ORDER BY rowid")] for t in tables
    }
    base["database_settings"] = [
        dict(r)
        for r in db.execute(
            "SELECT version_id,setting_name,scope FROM database_settings WHERE instance_id IS NULL AND observed_value IS NULL"
        )
    ]
    base["source_registry"] = [
        dict(r) for r in db.execute("SELECT * FROM source_registry WHERE id BETWEEN 1 AND 10")
    ]
out["legacy"] = base
count = Counter(r["name"].casefold() for r in base["database_engines"])


def known(name):
    return count[name.casefold()] == 1


directory = load("dbdb.json")
other = Counter(r["name"].casefold() for r in directory)
out["directory"] = [
    {k: r.get(k) for k in ("name", "slug", "country", "project_types", "written_in", "licenses")}
    for r in directory
    if known(r["name"])
    and other[r["name"].casefold()] == 1
    and r.get("fetched")
    and re.fullmatch(r"[a-zA-Z0-9._-]+", r["slug"])
]
for kind in ("dev", "release"):
    matches = []
    rows = load(kind + ".wd")["results"]["bindings"]
    for r in rows:
        n = r["itemLabel"]["value"]
        val = r["valueLabel" if kind == "dev" else "value"]["value"]
        if known(n) and not r.get("person") and not re.fullmatch("Q[0-9]+", val):
            matches.append(
                [n, r["item"]["value"].split("/")[-1], val, r["value"]["value"].split("/")[-1]]
            )
    out[kind] = sorted(matches)
out["tags"] = []
for name, link, digest, tags in load("tags.json"):
    n = "Scylla" if name == "ScyllaDB" else name
    if known(n):
        out["tags"].append([n, link, digest, tags])
out["cycles"] = []
products = {
    "mssqlserver": "SQL Server",
    "oracle-database": "Oracle",
    "mongodb": "MongoDB",
    "couchbase-server": "Couchbase",
    "ibm-db2": "Db2",
    "hbase": "HBase",
}
for p in load("releases.json")["result"]:
    if p["category"] != "database" and p["name"] != "influxdb":
        continue
    n = products.get(p["name"], p["label"].removeprefix("Apache "))
    if not known(n):
        raise ValueError(n)
    for r in p["releases"]:
        out["cycles"].append(
            [n, p["name"], r["name"], r["label"], r.get("releaseDate"), p["links"]["releasePolicy"]]
        )
out["patches"] = []
for year in [2016, 2017, 2019, 2022, 2025]:
    k = str(year) + ".ms"
    used[k] = True
    for tr in document(k).select("tr"):
        fields = cells(tr)
        if len(fields) < 4 or not re.fullmatch(r"1[3-7]\.0\.\d+\.\d+", fields[1]):
            continue
        try:
            date = datetime.strptime(fields[-1], "%B %d, %Y").date().isoformat()
        except ValueError:
            date = None
        out["patches"].append(
            [
                "SQL Server",
                k,
                fields[1],
                date,
                {"series": year, "kb": fields[-2], "update": fields[0]},
            ]
        )
for tr in document("sqlite_rels").select("tr"):
    fields = cells(tr)
    if (
        len(fields) == 2
        and re.fullmatch(r"\d{4}-\d\d-\d\d", fields[0])
        and re.fullmatch(r"\d+(\.\d+)+", fields[1])
    ):
        out["patches"].append(["SQLite", "sqlite_rels", fields[1], fields[0], {}])
for a in document("pg19rel").select('a[href^="/docs/release/"]'):
    v = a.get_text(strip=True)
    if re.fullmatch(r"\d+(\.\d+)+", v):
        out["patches"].append(["PostgreSQL", "pg19rel", v, None, {}])
out["observed"] = load("observed.json")
sets = out["extracted"] = []


def batch(engine, v, scope, kind, k, selector, rows):
    used[k] = True
    if not rows:
        raise ValueError((engine, v, kind, k))
    sets.append([engine, v, scope, kind, k, selector, rows])


for major in range(14, 19):
    v = str(major)
    for kind, table, key, fields in [
        (
            "function",
            "pg_proc",
            "proname",
            "oid prorettype proargtypes prokind provolatile proisstrict proretset provariadic proargmodes proparallel",
        ),
        (
            "type",
            "pg_type",
            "typname",
            "oid typlen typbyval typtype typcategory typalign typstorage typelem typcollation",
        ),
        (
            "collation",
            "pg_collation",
            "collname",
            "oid collprovider collencoding collcollate collctype colliculocale",
        ),
    ]:
        k = f"{v}-{table}.dat"
        text = raw(k).decode()
        rows = []
        for block in re.findall(r"(?ms)^\{ oid => .*?\},\s*$", text):
            pairs = dict(re.findall(r"(\w+) => '((?:\\.|[^'\\])*)'", block))
            rows.append(
                [pairs[key], pairs["oid"], {s: pairs[s] for s in fields.split() if s in pairs}]
            )
        if text.count(key + " =>") != len(rows):
            raise ValueError(k)
        batch(
            "PostgreSQL",
            v + ".0",
            "release",
            kind,
            k,
            table + " / OID (explicit attributes only)",
            rows,
        )
    k = v + "-postgresql.conf.sample"
    rows = [
        [name, "", {"scope": "sample configuration key"}]
        for name in sorted(
            set(re.findall(r"(?m)^#?([a-z][a-z0-9_]+)\s*=", raw(k).decode()))
            - {"include", "include_dir", "include_if_exists"}
        )
    ]
    batch(
        "PostgreSQL",
        v + ".0",
        "release",
        "variable",
        k,
        "configuration keys; not actual settings",
        rows,
    )
    k = v + "-kwlist.h"
    rows = [
        [name, "", {"class": role, "label": lbl}]
        for name, role, lbl in re.findall(
            r'PG_KEYWORD\("(\w+)",\s*\w+,\s*(\w+),\s*(\w+)\)', raw(k).decode()
        )
    ]
    batch("PostgreSQL", v + ".0", "release", "keyword", k, "PG_KEYWORD", rows)
    k = v + "-enc.html"
    rows = []
    for tr in document(k).select_one("table.table").select("tr")[1:]:
        a = cells(tr)
        rows.append([a[0], "", {"server": a[3], "icu": a[4], "bytes": a[5], "aliases": a[6]}])
    batch("PostgreSQL", v, "family", "encoding", k, "Supported character sets", rows)
    k = "pg" + v + ".constraints"
    headings = document(k).get_text(" ", strip=True)
    rows = [
        [sql, "", {"chapter": title}]
        for sql, title in [
            ("CHECK", "Check Constraints"),
            ("NOT NULL", "Not-Null Constraints"),
            ("UNIQUE", "Unique Constraints"),
            ("PRIMARY KEY", "Primary Keys"),
            ("FOREIGN KEY", "Foreign Keys"),
            ("EXCLUDE", "Exclusion Constraints"),
        ]
        if title in headings
    ]
    batch("PostgreSQL", v, "family", "constraint", k, "constraint headings", rows)

for v, prefix in [("8.0", "my8"), ("8.4", "my84")]:
    k = prefix + ".functions"
    groups = {"operator": [], "function": []}
    for i, tr in enumerate(document(k).select("tr")[1:], 1):
        n, _, deprecated = cells(tr)
        names = [a.get_text(" ", strip=True) for a in tr.select("th code")]
        ref = tr.select_one("th a")
        href = ref.get("href", "") if ref else ""
        for j, name in enumerate(names or [n]):
            kind = (
                "function"
                if "#function_" in href or ("(" in name and "#operator_" not in href)
                else "operator"
            )
            groups[kind].append(
                [
                    name.removesuffix("()"),
                    str(i) + "." + str(j),
                    {
                        "notation": name,
                        "deprecated": deprecated,
                        "section": href,
                        "internal": href.startswith("internal-functions"),
                    },
                ]
            )
    for kind, rows in groups.items():
        batch("MySQL", v, "family", kind, k, "built-in functions and operators table", rows)
    k = prefix + (".vars" if v == "8.4" else ".server-system-variables")
    rows = []
    for i, table in enumerate(document(k).select("table")):
        props = {a[0]: a[1] for tr in table.select("tr") if len(a := cells(tr)) == 2}
        if "System Variable" in props:
            rows.append(
                [
                    props["System Variable"],
                    str(i),
                    {
                        k: props[k]
                        for k in (
                            "Scope",
                            "Dynamic",
                            "Type",
                            "Minimum Value",
                            "Maximum Value",
                            "Unit",
                            "Deprecated",
                        )
                        if k in props
                    },
                ]
            )
    batch("MySQL", v, "family", "variable", k, "system variable properties", rows)
rows = []
for s in document("my8.charset-charsets").select_one("pre").text.splitlines():
    a = [x.strip() for x in s.strip("|").split("|")]
    if len(a) == 4 and a[3].isdigit():
        rows.append([a[0], "", {"default_collation": a[2], "max_bytes": int(a[3])}])
batch(
    "MySQL", "8.0", "family", "encoding", "my8.charset-charsets", "SHOW CHARACTER SET example", rows
)
rows = []
for cs in ET.fromstring(raw("Index.xml")).findall("charset"):
    for coll in cs.findall("collation"):
        rows.append(
            [coll.attrib["name"], coll.attrib.get("id", ""), {"charset": cs.attrib["name"]}]
        )
batch("MySQL", "8.0.43", "build", "collation", "Index.xml", "installed charset index subset", rows)
for k, kind, pattern in [
    ("sys_vars.cc", "variable", r'(?s)static\s+(Sys_var_\w+)\s+\w+\s*\(\s*"(\w+)"'),
    ("item_create.cc", "function", r'\{"([A-Z][A-Z_0-9]+)",\s*(SQL_FN\w*)\('),
    ("lex.h", "keyword", r'\{(SYM\w*)\("([A-Z][A-Z_0-9]+)"'),
]:
    rows = []
    for i, (x, y) in enumerate(re.findall(pattern, raw(k).decode())):
        n, marker = (x, y) if kind == "function" else (y, x)
        if marker == "SYM_FN":
            continue
        rows.append(
            [n, str(i), {"declaration": marker, "availability": "source; build flags may apply"}]
        )
    batch(
        "MySQL",
        "8.0.43",
        "build",
        kind,
        k,
        "source declarations; not evidence of runtime activation",
        rows,
    )
with tarfile.open(cache / "redis.tar.gz") as tf:
    rows = []
    for m in tf:
        if not re.fullmatch(r"redis-7\.2\.0/src/commands/[\w-]+\.json", m.name) or not m.isfile():
            continue
        for n, r in json.load(tf.extractfile(m)).items():
            rows.append(
                [
                    n,
                    m.name.split("/")[-1],
                    {
                        k: r[k]
                        for k in (
                            "arity",
                            "group",
                            "since",
                            "command_flags",
                            "container",
                            "deprecated_since",
                        )
                        if k in r
                    },
                ]
            )
    batch(
        "Redis", "7.2.0", "release", "command", "redis.tar.gz", "src/commands/*.json", sorted(rows)
    )
    conf = tf.extractfile("redis-7.2.0/redis.conf").read().decode()
    rows = [
        [n, "", {"profile": "sample active setting"}]
        for n in sorted(set(re.findall(r"(?m)^([a-z][a-z0-9-]+) ", conf)))
    ]
    batch("Redis", "7.2.0", "release", "variable", "redis.tar.gz", "redis.conf", rows)
out["files"] = {k: [urls.get(k, k), sha256(raw(k)).hexdigest()] for k in sorted(used)}
for file, (_, h) in out["files"].items():
    if manifest[file]["sha256"] != h:
        raise ValueError("Review changed source before updating: " + file)
with Path(sys.argv[2]).open("xb") as f:
    f.write(
        gzip.compress(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    )
print({k: len(v) for k, v in out.items()})
