"""Optional one-time migration of the old local feedback.db into MongoDB."""
from __future__ import annotations
import os
import sqlite3
from pathlib import Path
from pymongo import MongoClient
try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
except ImportError:
    pass

ROOT = Path(__file__).resolve().parents[1]
SQLITE_FILE = Path(os.getenv("SQLITE_PATH", str(ROOT / "feedback.db")))
MONGODB_URI = os.getenv("MONGODB_URI", "")
MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "product_feedback_tracker")

if not MONGODB_URI:
    raise SystemExit("Set MONGODB_URI in your environment before running this migration.")
if not SQLITE_FILE.exists():
    raise SystemExit(f"SQLite database not found: {SQLITE_FILE}")

client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=10000)
client.admin.command("ping")
database = client[MONGODB_DATABASE]
connection = sqlite3.connect(SQLITE_FILE)
connection.row_factory = sqlite3.Row

for collection_name in ("accounts", "feedback", "tasks", "meeting_notes", "feature_requests", "lifecycle_events", "dataset_versions"):
    try:
        records = [dict(row) for row in connection.execute(f"SELECT * FROM {collection_name}").fetchall()]
    except sqlite3.OperationalError:
        continue
    collection = database[collection_name]
    for index, record in enumerate(records):
        record.pop("_id", None)
        # Preserve a stable key when possible; otherwise assign a deterministic migration key.
        key = record.get("id") or record.get("feedback_id") or record.get("version") or record.get("key")
        if key is None:
            key = f"sqlite-migration-{collection_name}-{index}"
        collection.replace_one({"_migration_key": str(key)}, {**record, "_migration_key": str(key), "record_origin": "sqlite_migration"}, upsert=True)
    print(f"{collection_name}: migrated {len(records)} records")

connection.close()
client.close()
print("Migration complete. Verify the MongoDB collections before retiring feedback.db.")
