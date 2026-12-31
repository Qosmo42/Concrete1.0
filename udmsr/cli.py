"""Search the offline UDMSR snapshot. Output is one JSON object per line."""

import argparse
import json
import sqlite3
import sys
from pathlib import Path

from . import DATABASE, __version__, connect

COMMANDS = {
    "summary": "Show the snapshot revision and coverage counts",
    "engine": "Look up engines by a case-insensitive substring",
    "versions": "List known version scopes, putting profiles first",
    "features": "Inspect version-specific definitions and evidence",
    "pair": "Review directional rules between two named versions",
    "sources": "Trace a mapping ID to its supporting evidence",
}


def identify(db, engine, version=None):
    rows = db.execute("SELECT id FROM engines WHERE name=? COLLATE NOCASE", (engine,)).fetchall()
    if len(rows) != 1:
        raise ValueError(f"Unknown or ambiguous engine {engine!r}. Check the directory by ID.")
    if version is None:
        return rows[0][0]
    matches = db.execute(
        "SELECT id FROM versions WHERE engine_id=? AND label=?", (rows[0][0], version)
    ).fetchall()
    if len(matches) != 1:
        raise ValueError(
            f"Unknown or ambiguous version {version!r} for {engine}. Check versions and scopes."
        )
    return matches[0][0]


def search(db, args):
    if args.mode == "summary":
        return db.execute("""SELECT revision,as_of_utc,
            (SELECT count(*) FROM engines) AS directory_entries,
            (SELECT count(DISTINCT engine_id) FROM inventory) AS profiled_engines,
            (SELECT count(*) FROM features) AS feature_records,
            (SELECT count(*) FROM mappings) AS review_rules,
            (SELECT count(*) FROM sources) AS sources FROM repository""")
    if args.mode == "engine":
        return db.execute(
            """SELECT d.id, d.name, d.vendors_or_developers, d.models,
            d.reported_year, d.named_versions, d.tags, d.profiles, ed.link AS directory_link
            FROM directory d LEFT JOIN engine_details ed ON ed.engine_id=d.id
            WHERE instr(lower(d.name),lower(?))
            ORDER BY d.name=? COLLATE NOCASE DESC,lower(d.name),d.id LIMIT ?""",
            (args.engine, args.engine, args.limit),
        )
    if args.mode == "sources":
        return db.execute(
            "SELECT * FROM rule_sources WHERE mapping_id=? ORDER BY reason LIMIT ?",
            (args.id, args.limit),
        )
    if args.mode == "versions":
        return db.execute(
            """SELECT v.id,v.label,v.scope,c.facts,c.status FROM versions v
            JOIN version_coverage c ON c.version_id=v.id WHERE v.engine_id=?
            ORDER BY (c.facts>0) DESC, v.id LIMIT ?""",
            (identify(db, args.engine), args.limit),
        )
    sid = identify(db, args.engine, args.version)
    if args.mode == "features":
        return db.execute(
            """SELECT feature_id,kind,name,variant,details,grade,locator,selector
            FROM inventory WHERE version_id=? AND kind=? AND (? IS NULL OR name=? COLLATE NOCASE)
            ORDER BY name,variant,feature_id LIMIT ?""",
            (sid, args.kind, args.name, args.name, args.limit),
        )
    dst = identify(db, args.target, args.release)
    return db.execute(
        """SELECT id,basis,src_name,dst_name,risk,condition_text,strategy,potential_loss,
          alternative,on_failure,grade,testing,auto_approved FROM rule_review
          WHERE src_version_id=? AND dst_version_id=? AND (? IS NULL OR src_name=? COLLATE NOCASE)
          AND (? IS NULL OR dst_name=? COLLATE NOCASE)
          ORDER BY CASE basis WHEN 'legacy' THEN 2 ELSE 1 END,id LIMIT ?""",
        (sid, dst, args.name, args.name, args.to_name, args.to_name, args.limit),
    )


def main(argv=None):
    parser = argparse.ArgumentParser(prog="udmsr", description=__doc__)
    parser.add_argument("--version", action="version", version="%(prog)s " + __version__)
    parser.add_argument(
        "--limit", default=10, type=int, help="Maximum number of rows (default: 10)"
    )
    parser.add_argument("--db", type=Path, default=DATABASE, help="Alternate UDMSR SQLite snapshot")
    modes = parser.add_subparsers(dest="mode", required=True)
    for action, help_text in COMMANDS.items():
        cmd = modes.add_parser(action, help=help_text, description=help_text)
        if action == "summary":
            continue
        if action == "sources":
            cmd.add_argument("id", type=int)
            continue
        cmd.add_argument("engine")
        if action in ("features", "pair"):
            cmd.add_argument("version")
            cmd.add_argument("--name", help="Exact source feature name")
        if action == "features":
            cmd.add_argument("kind", help="e.g. type, function, variable or encoding")
        if action == "pair":
            cmd.add_argument("target")
            cmd.add_argument("release")
            cmd.add_argument("--to-name", help="Exact destination feature name")
    args = parser.parse_args(argv)
    if not 1 <= args.limit <= 100000:
        parser.error("limit must be between 1 and 100000")
    found = False
    try:
        with connect(args.db) as db:
            for row in search(db, args):
                obj = dict(row)
                if "details" in obj:
                    obj["details"] = json.loads(obj["details"])
                print(
                    json.dumps(
                        obj, ensure_ascii=not (sys.stdout.encoding or "").lower().startswith("utf")
                    )
                )
                found = True
    except (ValueError, sqlite3.Error, OSError) as exc:
        parser.error(str(exc))
    if not found:
        print("No recorded match. Do not assume compatibility.", file=sys.stderr)
        return 1
    return 0
