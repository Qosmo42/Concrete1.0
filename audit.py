"""
audit.py - tamper-EVIDENT audit trail (hash chain).

entry_hash = SHA-256(prev_hash | ts | user | action | detail | ip)
Editing or deleting any old row breaks every hash after it. The newest hash is ALSO written to
a separate anchor file, so deleting the tail of the log or rebuilding the whole chain is caught
(unless the attacker also edits the anchor - see design note: production would ship it off-box).
"""
import hashlib, os, time
from db import get_db
import config

GENESIS = "0" * 64


def _hash(prev, ts, user, action, detail, ip) -> str:
    return hashlib.sha256(f"{prev}|{ts}|{user}|{action}|{detail}|{ip}".encode()).hexdigest()


def log_event(username: str, action: str, detail: str = "", ip: str = ""):
    ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    conn = get_db()
    conn.execute("BEGIN IMMEDIATE")                      # serialise writers so the chain stays linear
    row = conn.execute("SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1").fetchone()
    prev = row["entry_hash"] if row else GENESIS
    h = _hash(prev, ts, username, action, detail, ip)
    conn.execute("INSERT INTO audit_log (ts,username,action,detail,ip,prev_hash,entry_hash) "
                 "VALUES (?,?,?,?,?,?,?)", (ts, username, action, detail, ip, prev, h))
    conn.commit(); conn.close()
    with open(config.AUDIT_ANCHOR_PATH, "w") as f:
        f.write(h)


def verify_chain():
    """Return (ok, message, first_bad_row_id)."""
    conn = get_db()
    rows = conn.execute("SELECT * FROM audit_log ORDER BY id").fetchall()
    conn.close()
    expected_prev = GENESIS
    for r in rows:
        if r["prev_hash"] != expected_prev:
            return False, f"Chain broken at entry #{r['id']}: a previous row was changed or deleted.", r["id"]
        if _hash(r["prev_hash"], r["ts"], r["username"], r["action"], r["detail"], r["ip"]) != r["entry_hash"]:
            return False, f"Entry #{r['id']} was modified after it was written.", r["id"]
        expected_prev = r["entry_hash"]
    if os.path.exists(config.AUDIT_ANCHOR_PATH):
        with open(config.AUDIT_ANCHOR_PATH) as f:
            anchor = f.read().strip()
        if rows and anchor != expected_prev:
            return False, "Log head does not match the stored anchor: entries were deleted or the chain was rebuilt.", None
    return True, f"Audit chain intact ({len(rows)} entries verified).", None
