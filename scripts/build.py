"""Build a self-contained UDMSR release offline with Python 3.12 + SQLite JSON."""

import csv
import gzip
import json
import re
import sqlite3
import sys
import tempfile
from collections import defaultdict
from contextlib import closing
from hashlib import sha256
from pathlib import Path

import semantics

ROOT = Path(__file__).resolve().parents[1]
DATE = "2026-12-19"  # UTC snapshot date, not a claim of current support.


def pack(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


class Builder:
    def __init__(self, db):
        self.db = db
        self.q = db.execute
        self.data = json.loads(gzip.decompress((ROOT / "inputs/metadata.json.gz").read_bytes()))
        self.lookup = defaultdict(list)
        self.features = {}
        self.srcs = {}
        db.executescript((ROOT / "sql/schema.sql").read_text("utf8"))
        self.q(
            "INSERT INTO repository VALUES(?,?,?,?)",
            (
                "Universal Database Metadata and Semantic Mapping Repository",
                "المستودع الشامل للبيانات الوصفية والربط الدلالي بين قواعد البيانات",
                "1.0",
                DATE,
            ),
        )

    def source(self, locator, selector, grade, kind="document", sha=None, stamp=DATE):
        key = (locator, selector, grade)
        if key not in self.srcs:
            self.srcs[key] = self.q(
                "INSERT INTO sources VALUES(NULL,?,?,?,?,?,?)",
                (kind, locator, selector, stamp, grade, sha),
            ).lastrowid
        return self.srcs[key]

    def file(self, k, selector, grade="documented", url=None):
        loc, sha = self.data["files"][k]
        return self.source(url or loc, selector, grade, "snapshot", sha)

    def policy(self, name, grade="proposed"):
        return self.source(
            "scripts/semantics.py",
            name,
            grade,
            "local-policy",
            digest(ROOT / "scripts/semantics.py"),
        )

    def eid(self, name):
        ids = self.lookup[name.casefold()]
        if len(ids) != 1:
            raise ValueError(("ambiguous or absent engine", name))
        return ids[0]

    def org(self, engine, name, role, src, ref=None):
        self.q(
            "INSERT INTO organizations(name,source_id) VALUES(?,?) ON CONFLICT(name) DO NOTHING",
            (name, src),
        )
        self.q(
            "INSERT INTO affiliations SELECT ?,id,?,?,? FROM organizations WHERE name=?",
            (engine, role, ref, src, name),
        )

    def version(self, engine, label, scope, src, date=None, native=None, details=None, pk=None):
        key = (self.eid(engine), label, scope)
        row = self.q(
            "SELECT id FROM versions WHERE engine_id=? AND label=? AND scope=?", key
        ).fetchone()
        vid = (
            row[0]
            if row
            else self.q("INSERT INTO versions VALUES(?,?,?,?,?)", (pk, *key, src)).lastrowid
        )
        info = (vid, src, date, native or label, pack(details or {}))
        self.q(
            """INSERT INTO version_evidence VALUES(?,?,?,?,?)
               ON CONFLICT(version_id,source_id,native_label) DO NOTHING""",
            info,
        )
        return vid

    def vid(self, name, label, scope=None):
        ids = self.q(
            "SELECT id FROM versions WHERE engine_id=? AND label=? AND (? IS NULL OR scope=?)",
            (self.eid(name), label, scope, scope),
        ).fetchall()
        if len(ids) != 1:
            raise ValueError((name, label, scope, ids))
        return ids[0][0]

    def fact(self, v, kind, name, src, details=None, variant=""):
        row = (v, kind, name, variant, pack(details or {}), src)
        if row not in self.features:
            self.features[row] = self.q(
                "INSERT INTO features VALUES(NULL,?,?,?,?,?,?)", row
            ).lastrowid
        return self.features[row]

    def bind(self, feature, concept, src):
        self.q("INSERT INTO bindings VALUES(?,?,?)", (feature, concept, src))

    def rule(self, a, b, basis, criterion, strategy, risk, loss, alternative, src, other=()):
        mid = self.q(
            """INSERT INTO mappings(src,dst,basis,condition_text,strategy,risk,potential_loss,alternative,source_id)
                    VALUES(?,?,?,?,?,?,?,?,?)""",
            (a, b, basis, criterion, strategy, risk, loss, alternative, src),
        ).lastrowid
        for f, role in ((a, "source definition"), (b, "target definition")):
            self.q(
                "INSERT INTO rule_evidence SELECT ?,source_id,? FROM features WHERE id=?",
                (mid, role, f),
            )
        for s, reason in [(src, "decision basis"), *other]:
            self.q("INSERT INTO rule_evidence VALUES(?,?,?)", (mid, s, reason))
        return mid

    def directory(self):
        data = self.data
        b = data["legacy"]
        old = self.old = self.file(
            "baseline.sqlite",
            "HeteroSync v0.4 reference rows; unverified import",
            "legacy",
            "HeteroSync-v0.4.sqlite",
        )
        sources = self.legacy_sources = {}
        for r in b["source_registry"]:
            grade = {"legacy-unverified": "legacy"}.get(r["confidence"], r["confidence"])
            sources[r["id"]] = self.source(
                r["locator"],
                "imported digest from v0.4 source_registry#" + str(r["id"]),
                grade,
                "inherited",
                r["digest"],
                r["collected"],
            )
        vendors = {r["id"]: r["name"] for r in b["database_vendors"]}
        engines = {}
        for r in b["database_engines"]:
            i, n = r["id"], r["name"]
            engines[i] = n
            self.lookup[n.casefold()].append(i)
            self.q(
                "INSERT INTO engines VALUES(?,?,?,?,?,?,?,?,?)",
                (
                    i,
                    n,
                    r["model_list"],
                    r["start_year_reported"],
                    r["dialect"],
                    r["docs"],
                    r["source_url"],
                    r["source_row"],
                    old,
                ),
            )
            if r["vendor_id"]:
                self.org(i, vendors[r["vendor_id"]], "reported_vendor", old)
        for r in b["database_versions"]:
            label = r["version_label"]
            scope = (
                label
                if label in ("service", "reference")
                else "build"
                if r["id"] == 21
                else "family"
            )
            self.version(
                engines[r["engine_id"]],
                label,
                scope,
                sources[10] if scope == "build" else old,
                pk=r["id"],
            )
        src = self.file(
            "dbdb.json",
            "tamnd/dbdb-index; exact unambiguous name only, historical snapshot",
            "secondary",
        )
        for r in data["directory"]:
            self.q(
                "INSERT INTO engine_details VALUES(?,?,?,?,?,?,?)",
                (
                    self.eid(r["name"]),
                    "https://dbdb.io/db/" + r["slug"],
                    r["country"],
                    *(
                        pack(r[k]) if r[k] else None
                        for k in ["project_types", "written_in", "licenses"]
                    ),
                    src,
                ),
            )
        for name, item, org, code in data["dev"]:
            s = self.file(
                "dev.wd",
                "P178; exact unambiguous label; snapshot digest for full response",
                "secondary",
                "https://www.wikidata.org/wiki/" + item,
            )
            self.org(self.eid(name), org, "developer", s, code)
        for name, product, native, label, date, policy in data["cycles"]:
            src = self.file("releases.json", "endoflife.date cycle " + product, "secondary")
            value = {
                "mssqlserver": {
                    "16.0": "2022",
                    "17.0": "2025",
                    "15.0": "2019",
                    "14.0": "2017",
                    "13.0": "2016",
                },
                "oracle-database": {"19": "19c"},
            }.get(product, {}).get(native, native)
            self.version(
                name, value, "family", src, date, native, {"display": label, "policy": policy}
            )
        for name, k, label, date, details in data["patches"]:
            src = self.file(k, "published version/build rows")
            self.version(
                name,
                label,
                "build" if name == "SQL Server" else "release",
                src,
                date,
                details.get("update", label) + " / " + label,
                details,
            )
        for name, item, label, _ in data["release"]:
            if not re.fullmatch(r"\d+(?:\.\d+)+", label):
                continue
            s = self.file(
                "release.wd",
                "P348; exact label; snapshot digest for full response",
                "secondary",
                "https://www.wikidata.org/wiki/" + item,
            )
            self.version(name, label, "release", s)
        for name, url, h, tags in data["tags"]:
            s = self.source(
                url + "/tags",
                "refs/tags; filtered numeric tags, not verified release dates",
                "documented",
                "git-refs",
                h,
            )
            eid = self.eid(name)
            self.org(eid, url.split("/")[-2], "repository_namespace", s)
            self.db.executemany(
                "INSERT INTO release_tags VALUES(?,?,?,?,?)", [(eid, *t, s) for t in tags]
            )

    def legacy(self):
        base = self.data["legacy"]
        old = self.old
        ext = self.legacy_sources
        types = {}
        for r in base["data_types"]:
            types[r["id"]] = self.fact(
                r["version_id"],
                "type",
                r["name"],
                old,
                {"syntax": r["syntax_args"], "limits": r["limits_info"], "legacy_id": r["id"]},
            )
        self.legacy_types = types
        canon = {r["id"]: r["name"] for r in base["canonical_data_types"]}
        for r in base["canonical_type_mappings"]:
            self.bind(types[r["type_id"]], canon[r["canonical_id"]], old)
        by_type = {r["id"]: r for r in base["data_types"]}
        for k, kind, key in [
            ("data_type_parameters", "parameter", "parameter"),
            ("data_type_aliases", "alias", "alias"),
        ]:
            for r in base[k]:
                t = by_type[r["type_id"]]
                self.fact(t["version_id"], kind, r[key], old, r, t["name"])
        for k, kind, key in [
            ("database_limits", "limit", "parameter"),
            ("database_settings", "variable", "setting_name"),
            ("database_editions", "edition", "name"),
            ("database_capabilities", "capability", "feature"),
        ]:
            for r in base[k]:
                self.fact(r["version_id"], kind, r[key], old, r)
        for r in base["keyword_inventory"]:
            self.fact(
                r["version_id"],
                "keyword",
                r["token"],
                ext[r["source_id"]],
                {"classification": r["classification"]},
            )
        encs = {}
        colls = {}
        profiles = {r["encoding_id"]: r for r in base["encoding_profiles"]}
        pages = {r["id"]: r["number"] for r in base["code_pages"]}
        for r in base["character_encodings"]:
            p = profiles.get(r["id"], {})
            sid = ext[p["source_id"]] if p else old
            detail = dict(
                max_bytes=r["max_bytes"],
                code_page=pages.get(r["code_page_id"]),
                **{k: p.get(k) for k in ["default_collation", "server_supported", "icu_supported"]},
            )
            encs[r["id"]] = (
                r["version_id"],
                r["name"],
                self.fact(r["version_id"], "encoding", r["name"], sid, detail),
            )
        for r in base["collations"]:
            v, enc, _ = encs[r["encoding_id"]]
            colls[r["id"]] = (
                v,
                r["name"],
                self.fact(
                    v,
                    "collation",
                    r["name"],
                    old,
                    {
                        "encoding": enc,
                        "case_sensitive": r["case_sensitive"],
                        "accent_sensitive": r["accent_sensitive"],
                    },
                ),
            )
        rulebook = {r["id"]: r["strategy"] for r in base["conversion_rules"]}
        fallbacks = {r["rule_id"]: r["alternative"] for r in base["conversion_fallbacks"]}
        for r in base["data_type_mappings"]:
            rid = r["rule_id"]
            # Preserve old 'exact' as a reported claim, not as an independent acceptance.
            self.rule(
                types[r["source_type"]],
                types[r["target_type"]],
                "legacy",
                r["condition_text"],
                r["target_pattern"] + "; " + rulebook[rid],
                "conditional" if r["risk"] == "exact" else r["risk"],
                "Original assessment: "
                + r["risk"]
                + "; value or semantics may change outside the stated domain.",
                fallbacks.get(
                    rid, "Keep original in source staging; require an independent round trip."
                ),
                old,
            )
        for kind, lookup in [("encoding", encs), ("collation", colls)]:
            for r in base[kind + "_mappings"]:
                self.rule(
                    lookup[r["source_" + kind]][2],
                    lookup[r["target_" + kind]][2],
                    "legacy",
                    r["required_check"],
                    "Compare keys and round-trip the actual corpus",
                    "blocked" if r.get("verdict") == "blocked" else "conditional",
                    "Replacement characters, changed order or key collisions",
                    "Store original bytes with encoding label; preserve source sort key separately",
                    old,
                )
        for kind in ("constraint", "function", "index", "default"):
            for r in base[("default_value" if kind == "default" else kind) + "_mappings"]:
                a, b = [
                    self.fact(
                        r[x + "_version"],
                        kind,
                        r[x + "_expr"] or "[no target expression]",
                        old,
                        {"role": "mapping expression", "native": r[x + "_expr"]},
                    )
                    for x in ("source", "target")
                ]
                self.rule(
                    a,
                    b,
                    "legacy",
                    r["review"],
                    "Review and rewrite the expression for the target",
                    "unknown" if r["target_expr"] else "blocked",
                    "Behavior can diverge: " + r["review"],
                    "Retain source-side evaluation until equivalence tests pass",
                    old,
                )

    def profiles(self):
        for name, version, scope, kind, k, selector, rows in self.data["extracted"]:
            src = self.file(k, selector)
            v = self.version(name, version, scope, src)
            for label, variant, details in rows:
                self.fact(v, kind, label, src, details, variant)
        for name, version, sets in self.data["observed"]:
            for kind, sql, rows in sets:
                s = self.source(
                    "tools/observe.py#" + name.replace(" ", "-") + "/" + version,
                    sql,
                    "observed",
                    "query",
                    sha256(pack(rows).encode()).hexdigest(),
                )
                v = self.version(name, version, "build" if name == "SQL Server" else "release", s)
                for i, row in enumerate(rows):
                    self.fact(
                        v,
                        kind,
                        row["name"],
                        s,
                        {k: x for k, x in row.items() if k != "name"},
                        str(i),
                    )

    def probes(self):
        report = ROOT / "inputs/roundtrips.json"
        src = self.source(
            "inputs/roundtrips.json",
            "tools/probe.py: typed scalar values only, no table or driver guarantees",
            "observed",
            "test",
            digest(report),
        )
        for r in json.loads(report.read_text("utf8")):
            a, v, t = r["src"]
            z, w, u = r["dst"]
            ids = self.q(
                """SELECT id FROM rules WHERE src_engine=? AND src_version=? AND src_name=?
                           AND dst_engine=? AND dst_version=? AND dst_name=?
                           AND basis IN ('text-contract','integer-domain')""",
                (a, v, t, z, w, u),
            ).fetchall()
            if len(ids) != 1:
                raise ValueError(("Test outside recorded scope", r))
            mid = ids[0][0]
            self.q(
                "INSERT INTO checks VALUES(?,?,?,?,?,?)",
                (mid, r["method"], len(r["samples"]), "pass", pack(r), src),
            )
            self.q("INSERT INTO rule_evidence VALUES(?,?,?)", (mid, src, r["method"]))


def create(folder):
    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True)
    path = folder / "UDMSR.sqlite"
    with path.open("xb"):
        pass
    with closing(sqlite3.connect(path)) as db, db:
        b = Builder(db)
        b.directory()
        semantics.concepts(b)
        b.legacy()
        b.profiles()
        semantics.extend(b)
        b.probes()
        db.commit()
        if db.execute("PRAGMA foreign_key_check").fetchall() or db.execute(
            "PRAGMA integrity_check"
        ).fetchall() != [("ok",)]:
            raise ValueError("Integrity check failed")
        with (folder / "UDMSR.sql").open("x", encoding="utf8", newline="\n") as f:
            f.write(
                "-- SQLite 3.38+; import only into an empty database.\nPRAGMA foreign_keys=OFF;\n"
            )
            for line in db.iterdump():
                f.write(line + "\n")
            f.write("PRAGMA user_version=1;\nPRAGMA foreign_keys=ON;\nPRAGMA foreign_key_check;\n")
        for file, query in [
            ("coverage.csv", "SELECT * FROM version_coverage ORDER BY version_id"),
            (
                "directory.csv",
                "SELECT id,name,vendors_or_developers,named_versions,tags,profiles FROM directory ORDER BY id",
            ),
        ]:
            with (folder / file).open("x", encoding="utf-8-sig", newline="") as f:
                c = db.execute(query)
                w = csv.writer(f)
                w.writerow([r[0] for r in c.description])
                w.writerows(c)
        counts = {
            table: db.execute("SELECT count(*) FROM " + table).fetchone()[0]
            for table in [
                "engines",
                "organizations",
                "versions",
                "release_tags",
                "features",
                "mappings",
                "checks",
                "sources",
            ]
        }
        print(pack(counts))
    return counts


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python scripts/build.py NEW_OUTPUT_DIRECTORY")
    dest = Path(sys.argv[1]).resolve()
    if dest.exists():
        sys.exit("Use a new directory; published artifacts are never overwritten.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as td:
        built = Path(td) / "publish"
        create(built)
        built.rename(dest)
