"""Analysis cache keyed by immutable Git blobs and the parser version."""

import ast
from contextlib import closing, nullcontext
import json
import sqlite3
import sys

from .repository import blob_batch

PARSER = f"python-ast-v2-{sys.version_info.major}.{sys.version_info.minor}"
BATCH = 256


def definitions(nodes, prefix=""):
    for node in nodes:
        if isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            name = prefix + node.name
            yield name
            if isinstance(node, ast.ClassDef):
                yield from definitions(node.body, name + ".")
        if isinstance(node, (ast.Assign, ast.AnnAssign)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for target in targets:
                if isinstance(target, ast.Name):
                    yield prefix + target.id


def analyze(raw, name):
    if b"\0" in raw:
        return None
    try:
        tree = ast.parse(raw.decode("utf-8"), filename=name)
    except (SyntaxError, ValueError, RecursionError):
        return None
    imports = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports.extend((0, item.name, ()) for item in node.names)
        elif isinstance(node, ast.ImportFrom):
            imports.append((node.level, node.module, tuple(item.name for item in node.names)))
    return {"symbols": list(dict.fromkeys(definitions(tree.body))), "imports": imports,
            "description": (ast.get_docstring(tree) or "")[:350],
            "definition_docs": " ".join((ast.get_docstring(node) or "")[:160] for node in ast.walk(tree)
                                         if isinstance(node, (ast.ClassDef, ast.FunctionDef,
                                                              ast.AsyncFunctionDef)))[:3000]}


def read_cache(db, objects, parser=PARSER):
    if db is None:
        return {}
    db.execute(
        "CREATE TABLE IF NOT EXISTS blob_analysis (parser TEXT NOT NULL, oid TEXT NOT NULL, "
        "metadata TEXT NOT NULL, PRIMARY KEY (parser, oid))"
    )
    result = {}
    for offset in range(0, len(objects), BATCH):
        delta = objects[offset:offset + BATCH]
        params = ",".join("?" for _ in delta)
        for oid, data in db.execute(
                f"SELECT oid, metadata FROM blob_analysis WHERE parser=? AND oid IN ({params})",
                [parser, *delta]):
            try:
                entry = json.loads(data)
                if entry is None or (
                    isinstance(entry, dict) and isinstance(entry.get("symbols"), list)
                    and isinstance(entry.get("imports"), list)
                    and isinstance(entry.get("description"), str)
                    and isinstance(entry.get("definition_docs"), str)
                ):
                    result[oid.encode()] = entry
            except ValueError:
                # The record is disposable. Rebuild it from the committed blob.
                pass
    return result


def metadata_for(repo, entries, database=None, *, parser=PARSER, analyze_batch=None):
    if not entries:
        return {}, {"paths": 0, "blobs": 0, "cache_hits": 0, "blobs_read": 0}
    unique = {oid: (name, oid, size) for name, oid, size in entries}
    keys = [oid.decode() for oid in unique]
    connection = closing(sqlite3.connect(database)) if database is not None else nullcontext()
    with connection as db:
        try:
            records = read_cache(db, keys, parser)
        except sqlite3.DatabaseError:
            records = {}
            persist = False
        else:
            persist = db is not None
        missing = [entry for oid, entry in unique.items() if oid not in records]
        with_ids = {name: oid for name, oid, _ in missing}
        computed = {}
        if missing:
            blobs = blob_batch(repo, missing)
            findings = ((name, analyze(raw, name)) for name, raw in blobs) if analyze_batch is None else analyze_batch(blobs)
            computed = {with_ids[name]: result for name, result in findings}
        if persist and computed:
            try:
                with db:
                    db.executemany("INSERT OR REPLACE INTO blob_analysis (parser, oid, metadata) VALUES (?, ?, ?)",
                                   ((parser, oid.decode(), json.dumps(value, separators=(",", ":"), ensure_ascii=False))
                                    for oid, value in computed.items()))
            except sqlite3.DatabaseError:
                persist = False
    return records | computed, {
        "paths": len(entries),
        "blobs": len(unique),
        "cache_hits": len(records),
        "cache_available": int(persist),
        "blobs_read": len(computed),
    }
