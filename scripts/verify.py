"""Offline acceptance tests for UDMSR, including a complete SQL restore and rebuild."""

import csv
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from hashlib import sha256
from pathlib import Path

import build

ROOT = Path(__file__).resolve().parents[1]
DIST = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else ROOT / "udmsr/data"


def fingerprint(db):
    # SQL text for all tables, indexes, views and rows. Database page layout is immaterial.
    h = sha256()
    for line in db.iterdump():
        h.update((line + "\n").encode())
    return h.hexdigest()


class Acceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect((DIST / "UDMSR.sqlite").as_uri() + "?mode=ro", uri=True)
        cls.addClassCleanup(cls.db.close)
        cls.q = cls.db.execute

    def n(self, sql, args=()):
        return self.q(sql, args).fetchone()[0]

    def test_integrity_and_scope(self):
        self.assertEqual(self.n("pragma integrity_check"), "ok")
        self.assertEqual(self.n("pragma user_version"), 1)
        self.assertFalse(self.q("pragma foreign_key_check").fetchall())
        self.assertEqual(
            self.n(
                "select count(*) from sqlite_schema where name in ('profiles','database_instances','observations','runs','desk_routes','desk_connectors')"
            ),
            0,
        )
        self.assertEqual(self.n("select count(*) from engines"), 1238)
        self.assertEqual(self.n("select count(*) from engines where name='Apollo'"), 2)
        self.assertEqual(
            self.n("select count(*) from engine_details where engine_id in (46,47)"), 0
        )
        self.assertEqual(
            self.n("select count(*) from versions where scope in ('reference','service')"), 13
        )
        self.assertEqual(
            self.n(
                "select count(*) from versions v where not exists (select 1 from version_evidence where version_id=v.id)"
            ),
            0,
        )

    def test_provenance(self):
        self.assertEqual(
            self.n("select count(*) from inventory"), self.n("select count(*) from features")
        )
        self.assertEqual(
            self.n("select count(*) from rules"), self.n("select count(*) from mappings")
        )
        self.assertEqual(self.n("select count(*) from rules where auto_approved"), 0)
        self.assertFalse(
            self.q(
                "select mapping_id from rule_evidence group by mapping_id having count(*)<3"
            ).fetchall()
        )
        self.assertEqual(
            self.n(
                "select count(*) from mappings m where not exists (select 1 from rule_evidence r where m.id=r.mapping_id)"
            ),
            0,
        )
        for path, h in self.q(
            "select distinct locator,sha256 from sources where kind in ('test','curated','local-policy')"
        ):
            self.assertEqual(build.digest(ROOT / path), h)
        self.assertFalse(
            self.q("select id from sources where grade='observed' and kind='git-refs'").fetchall()
        )

    def test_versions_not_inherited(self):
        self.assertEqual(
            self.n("select count(*) from inventory where version_id=21 and locator like '%/8.4/%'"),
            0,
        )
        self.assertGreater(
            self.n("select count(*) from inventory where version_id=21 and kind='function'"), 250
        )
        self.assertGreater(
            self.n(
                "select count(*) from inventory where engine='PostgreSQL' and version='16.0' and kind='function'"
            ),
            3000,
        )
        self.assertGreater(
            self.n("select count(*) from version_coverage where status='no-profile'"), 0
        )
        self.assertEqual(
            self.n("select count(*) from version_coverage where status='six-areas-sampled'"), 12
        )
        self.assertEqual(self.n("select count(*) from release_tags"), 14197)

    def test_directional_semantics(self):
        self.assertEqual(
            self.n(
                "select risk from rules where src_version_id=1 and src_name='tinyint' and dst_version_id=21 and dst_name='TINYINT UNSIGNED' and basis='integer-domain'"
            ),
            "contained",
        )
        self.assertEqual(
            self.n(
                "select risk from rules where src_version_id=21 and src_name='TINYINT' and dst_version_id=1 and dst_name='tinyint' and basis='integer-domain'"
            ),
            "range-check",
        )
        self.assertEqual(
            self.n(
                "select risk from rules where src_version_id=1 and dst_version_id=21 and src_name='rowversion' and dst_name='TIMESTAMP'"
            ),
            "blocked",
        )
        self.assertEqual(
            self.n(
                "select count(*) from rules where basis='review-rule' and src_name='decimal' and risk='lossy'"
            ),
            3,
        )
        self.assertIn(
            "empty",
            self.n(
                "select condition_text from rules where src_version_id=1 and dst_version_id=5 and basis='text-contract'"
            ),
        )
        self.assertEqual(self.n("select count(*) from mappings where basis='legacy'"), 59)

    def test_model_and_live_samples_are_distinct(self):
        for bits, unsigned, lo, hi in self.q(
            "select bits,unsigned,minimum,maximum from integer_domains"
        ):
            self.assertEqual(int(hi) - int(lo) + 1, 2**bits)
            self.assertEqual(int(lo), 0 if unsigned else -(2 ** (bits - 1)))
        self.assertEqual(
            self.n("select count(*) from checks where method='integer-model'"),
            self.n("select count(*) from mappings where basis='integer-domain'"),
        )
        self.assertEqual(
            self.n("select count(*) from rule_review where testing='scalar-samples-only'"), 14
        )
        self.assertEqual(
            self.n("select sum(samples) from checks where method<>'integer-model'"), 104
        )
        self.assertEqual(self.n("select count(*) from checks where result<>'pass'"), 0)
        self.assertEqual(
            self.n("""select count(*) from mappings m join integer_domains a on a.feature_id=m.src
            join integer_domains b on b.feature_id=m.dst where m.basis='integer-domain' and
            (m.risk='contained') <> (case when a.unsigned=b.unsigned then a.bits<=b.bits
            when a.unsigned=1 then a.bits<b.bits else 0 end)"""),
            0,
        )

    def test_known_gaps(self):
        states = dict(self.q("SELECT status,count(*) FROM pair_coverage GROUP BY status"))
        self.assertEqual(sum(states.values()), 1238 * 1237)
        self.assertEqual(states["rules-to-review"], 20 * 19)
        self.assertGreater(states["unmapped"], 0)
        self.assertEqual(self.n("select count(*) from candidates where auto_approved<>0"), 0)
        self.assertEqual(
            self.n(
                "select count(*) from candidates c join mappings m on m.src=c.src and m.dst=c.dst"
            ),
            0,
        )

    def test_csv(self):
        for fname, table in [("coverage", "version_coverage"), ("directory", "engines")]:
            with (DIST / (fname + ".csv")).open(encoding="utf-8-sig", newline="") as f:
                self.assertEqual(
                    sum(1 for r in csv.DictReader(f)), self.n("select count(*) from " + table)
                )

    def test_restore_and_rebuild(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript((DIST / "UDMSR.sql").read_text("utf8"))
            self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone(), (1,))
            self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (1,))
            self.assertFalse(db.execute("PRAGMA foreign_key_check").fetchall())
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone(), ("ok",))
            self.assertEqual(fingerprint(db), fingerprint(self.db))
        with tempfile.TemporaryDirectory() as tmp:
            build.create(Path(tmp))
            for name in ["UDMSR.sql", "coverage.csv", "directory.csv"]:
                self.assertEqual(build.digest(DIST / name), build.digest(Path(tmp) / name))


if __name__ == "__main__":
    unittest.main(argv=sys.argv[:1], verbosity=2)
