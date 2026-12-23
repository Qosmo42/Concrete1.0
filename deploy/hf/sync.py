"""Keep SVT AI's data alive on a free Hugging Face Space, whose disk is wiped on every restart.

The app keeps using plain SQLite on the local disk (fast, and exactly what it was written for).
This helper copies that data to a PRIVATE Hugging Face dataset repo:

    restore   at boot, before the app starts: download the database + uploads.
              If the download fails we stop: starting with an empty database and then
              uploading it would overwrite the real data.
    loop      every SYNC_EVERY seconds: if the database changed, upload a verified copy,
              plus any new/changed uploaded files. On SIGTERM (Space sleeping/restarting)
              it does one last upload before exiting.

The repo also keeps one copy per day in backups/ (last BACKUP_DAYS days), so a bad
overwrite can always be undone from the Hub's web page.
"""
import hashlib
import json
import logging
import os
import shutil
import signal
import sqlite3
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

from huggingface_hub import CommitOperationAdd, CommitOperationDelete, HfApi, snapshot_download

DATA = Path(os.environ.get("DATA_DIR", "/data"))
DB = DATA / "database" / "svt_ai.db"
UPLOADS = DATA / "uploads"
STATE = DATA / ".sync-state.json"        # what is already on the Hub
RESTORED = DATA / ".restored"            # written only after a successful restore
REPO = os.environ.get("DATA_REPO", "")
TOKEN = os.environ.get("HF_TOKEN") or None
EVERY = int(os.environ.get("SYNC_EVERY", "180"))
BACKUP_DAYS = int(os.environ.get("BACKUP_DAYS", "14"))

log = logging.getLogger("hf-sync")
api = HfApi(token=TOKEN)


def _sha(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _load_state() -> dict:
    try:
        return json.loads(STATE.read_text())
    except (OSError, ValueError):
        return {"db": None, "uploads": {}, "days": []}


def _save_state(state: dict) -> None:
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state))
    tmp.replace(STATE)


def restore() -> None:
    DB.parent.mkdir(parents=True, exist_ok=True)
    UPLOADS.mkdir(parents=True, exist_ok=True)
    if not REPO:
        log.warning("DATA_REPO not set: data will NOT survive a restart.")
        return
    api.create_repo(REPO, repo_type="dataset", private=True, exist_ok=True)
    files = api.list_repo_files(REPO, repo_type="dataset")
    state = {"db": None, "uploads": {}, "days": sorted({f.split("/")[-1][7:15] for f in files
                                                         if f.startswith("backups/svt_ai-")})}
    wanted = [f for f in files if f == "database/svt_ai.db" or f.startswith("uploads/")]
    if wanted:
        with tempfile.TemporaryDirectory() as tmp:
            snapshot_download(REPO, repo_type="dataset", local_dir=tmp, allow_patterns=wanted, token=TOKEN)
            src_db = Path(tmp) / "database" / "svt_ai.db"
            if src_db.exists():
                con = sqlite3.connect(f"file:{src_db}?mode=ro", uri=True)
                ok = con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
                con.close()
                if not ok:
                    raise RuntimeError("Downloaded database fails integrity_check: restore a file from backups/ on the Hub")
                shutil.copy2(src_db, DB)
                state["db"] = _sha(DB)
            for f in wanted:
                if f.startswith("uploads/"):
                    dst = DATA / f
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(Path(tmp) / f, dst)
                    state["uploads"][f] = _sha(dst)
        log.info("Restored database=%s and %d uploaded files from %s",
                 state["db"] is not None, len(state["uploads"]), REPO)
    else:
        log.info("Data repo %s is empty: starting with a new database.", REPO)
    _save_state(state)
    RESTORED.write_text(datetime.now(timezone.utc).isoformat())


def sync_once() -> bool:
    """Upload what changed. Returns True if a commit was made."""
    if not REPO or not RESTORED.exists() or not DB.exists():
        return False   # never upload without a successful restore first
    state = _load_state()
    ops, tmpdir = [], tempfile.mkdtemp()
    try:
        # 1) database: consistent copy through SQLite's online backup API, then verify it
        snap = Path(tmpdir) / "svt_ai.db"
        src, dst = sqlite3.connect(DB), sqlite3.connect(snap)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        chk = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
        ok = chk.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        chk.close()
        if not ok:
            log.error("Local snapshot failed integrity_check: not uploading it")
            return False
        digest = _sha(snap)
        today = datetime.now(timezone.utc).strftime("%Y%m%d")
        if digest != state["db"]:
            ops.append(CommitOperationAdd("database/svt_ai.db", str(snap)))
        if today not in state["days"]:
            ops.append(CommitOperationAdd(f"backups/svt_ai-{today}.db", str(snap)))
            days = sorted(state["days"])
            for old in days[:max(0, len(days) - (BACKUP_DAYS - 1))]:
                ops.append(CommitOperationDelete(f"backups/svt_ai-{old}.db"))
        # 2) uploads: add new or changed files (never deletes anything on the Hub)
        new_uploads = {}
        for p in UPLOADS.rglob("*"):
            if p.is_file():
                rel = "uploads/" + p.relative_to(UPLOADS).as_posix()
                h = _sha(p)
                if state["uploads"].get(rel) != h:
                    ops.append(CommitOperationAdd(rel, str(p)))
                    new_uploads[rel] = h
        if not ops:
            return False
        api.create_commit(REPO, repo_type="dataset", operations=ops,
                          commit_message=f"sync {datetime.now(timezone.utc):%Y-%m-%d %H:%M}")
        state["db"] = digest
        state["uploads"].update(new_uploads)
        if today not in state["days"]:
            days = sorted(state["days"])
            state["days"] = days[max(0, len(days) - (BACKUP_DAYS - 1)):] + [today]
        _save_state(state)
        log.info("Synced %d file(s) to %s", len(ops), REPO)
        return True
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def loop() -> None:
    stopping = {"now": False}

    def _stop(*_):
        stopping["now"] = True

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    squashed_on = datetime.now(timezone.utc).date()
    while not stopping["now"]:
        for _ in range(EVERY):
            if stopping["now"]:
                break
            time.sleep(1)
        try:
            if sync_once() and datetime.now(timezone.utc).date() != squashed_on:
                # Once a day, drop old commit history so the repo stays small
                # (the files themselves, including backups/, are kept).
                api.super_squash_history(REPO, repo_type="dataset")
                squashed_on = datetime.now(timezone.utc).date()
        except Exception:
            log.exception("Sync failed (will retry)")
    try:
        sync_once()
        log.info("Final sync done")
    except Exception:
        log.exception("Final sync failed")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    {"restore": restore, "loop": loop, "once": sync_once}[sys.argv[1]]()
