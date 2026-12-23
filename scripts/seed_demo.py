#!/usr/bin/env python3
"""Seed the local MYRIAD APIXTRACT workspace with fictional demo data.

Usage (from the repository root):

    .venv/bin/python scripts/seed_demo.py

What it does
------------
* Imports the five bundled example files from ``examples/`` through the real
  import pipeline (HAR, Postman, OpenAPI, cURL, request JSON).
* Creates one demo collection, "Northwind Pay — Core flows", with a handful of
  saved requests built around the fictional ``api.northwind-pay.example`` host.

The script is idempotent: re-running it skips example files that were already
imported, keeps the existing collection and only adds saved requests whose
names are not present yet. Nothing here talks to the network and every host,
token and payload is fictional. Secrets are masked by the same storage layer the
API uses (the demo auth configs carry no usable credentials at all).
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.core import config  # noqa: E402
from backend.core.database import get_conn, init_db  # noqa: E402
from backend.models.entities import RequestSpec  # noqa: E402
from backend.services import store  # noqa: E402
from backend.services.importer import import_document  # noqa: E402

EXAMPLES_DIR = ROOT / "examples"
EXAMPLE_FILES = (
    "sample.har",
    "postman_collection.json",
    "openapi.json",
    "curls.txt",
    "requests.json",
)

COLLECTION_NAME = "Northwind Pay — Core flows"
COLLECTION_DESCRIPTION = (
    "Fictional demo collection built around the api.northwind-pay.example host from examples/sample.har. "
    "Replace masked secrets before sending real requests."
)

# (name, RequestSpec kwargs). Hosts, people and tokens are entirely fictional.
DEMO_REQUESTS: list[dict] = [
    {
        "name": "List active customers",
        "method": "GET",
        "url": "https://api.northwind-pay.example/v1/customers",
        "query": [
            {"key": "limit", "value": "20"},
            {"key": "status", "value": "active"},
        ],
        "headers": [{"key": "Accept", "value": "application/json"}],
        "auth": {"type": "bearer"},
    },
    {
        "name": "Get customer 1042",
        "method": "GET",
        "url": "https://api.northwind-pay.example/v1/customers/1042",
        "headers": [{"key": "Accept", "value": "application/json"}],
        "auth": {"type": "bearer"},
    },
    {
        "name": "Create customer",
        "method": "POST",
        "url": "https://api.northwind-pay.example/v1/customers",
        "headers": [{"key": "Content-Type", "value": "application/json"}],
        "body": '{\n  "name": "Grace Hopper",\n  "email": "grace@example.com",\n  "currency": "EUR"\n}',
        "body_type": "json",
        "auth": {"type": "bearer"},
    },
    {
        "name": "List open invoices for a customer",
        "method": "GET",
        "url": "https://api.northwind-pay.example/v1/invoices",
        "query": [
            {"key": "customer_id", "value": "1042"},
            {"key": "status", "value": "open"},
        ],
        "headers": [{"key": "Accept", "value": "application/json"}],
        "auth": {"type": "bearer"},
    },
    {
        "name": "Check API health",
        "method": "GET",
        "url": "https://api.northwind-pay.example/v1/health",
        "headers": [{"key": "Accept", "value": "application/json"}],
    },
]


def seed_examples(conn) -> tuple[int, int]:
    """Import bundled examples that are not in the workspace yet."""
    existing = {row["filename"] for row in conn.execute("SELECT filename FROM sources")}
    imported = 0
    skipped = 0
    for filename in EXAMPLE_FILES:
        path = EXAMPLES_DIR / filename
        if not path.is_file():
            print(f"  ! {filename}: missing from examples/, skipped")
            continue
        if filename in existing:
            print(f"  = {filename}: already imported, skipped")
            skipped += 1
            continue
        content = path.read_text(encoding="utf-8")
        result = import_document(conn, "auto", filename, content)
        imported += 1
        print(f"  + {filename}: {result['imported']} endpoint(s) imported as {result['kind']}")
        for warning in result["warnings"]:
            print(f"      note: {warning}")
    return imported, skipped


def seed_collection(conn) -> tuple[int, int, int]:
    """Ensure the demo collection exists and holds its saved requests."""
    row = conn.execute("SELECT id FROM collections WHERE name = ?", (COLLECTION_NAME,)).fetchone()
    if row is None:
        collection = store.create_collection(conn, COLLECTION_NAME, COLLECTION_DESCRIPTION)
        collection_id = int(collection["id"])
        created = True
        print(f"  + collection created: {COLLECTION_NAME}")
    else:
        collection_id = int(row["id"])
        created = False
        print(f"  = collection already exists: {COLLECTION_NAME}")

    existing_names = {
        saved["name"] for saved in conn.execute("SELECT name FROM saved_requests WHERE collection_id = ?", (collection_id,))
    }
    added = 0
    skipped = 0
    for spec in DEMO_REQUESTS:
        if spec["name"] in existing_names:
            skipped += 1
            continue
        store.add_saved_request(conn, collection_id, RequestSpec(**spec))
        added += 1
        print(f"      + saved request: {spec['method']} {spec['name']}")
    if skipped:
        print(f"      = {skipped} saved request(s) already present, skipped")
    return collection_id, added, (1 if created else 0)


def main() -> int:
    init_db()
    print(f"MYRIAD APIXTRACT demo seed · database: {config.db_path()}")

    with get_conn() as conn:
        print("Examples:")
        imported, skipped = seed_examples(conn)
        print("Demo collection:")
        collection_id, added, created = seed_collection(conn)

        endpoints = conn.execute("SELECT COUNT(*) AS n FROM endpoints").fetchone()["n"]
        sources = conn.execute("SELECT COUNT(*) AS n FROM sources").fetchone()["n"]
        saved = conn.execute("SELECT COUNT(*) AS n FROM saved_requests WHERE collection_id = ?", (collection_id,)).fetchone()["n"]

    print(
        f"Done. Workspace now holds {endpoints} endpoint(s) from {sources} source(s); "
        f"collection #{collection_id} holds {saved} saved request(s)."
    )
    print(f"This run: {imported} example file(s) imported, {skipped} skipped; collection {'created' if created else 'reused'}, {added} request(s) added.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
