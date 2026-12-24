#!/usr/bin/env python3
"""Seeds threads.db with fictional demo data (used for the README screenshot). Run in the repo dir, then:
   SORNE_DEMO=1 SORNE_PORT=8799 .venv/bin/python panel.py"""
import os, sqlite3, time
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
c = sqlite3.connect("threads.db")
c.executescript("""CREATE TABLE IF NOT EXISTS projects(repo TEXT PRIMARY KEY, base TEXT DEFAULT 'main', local_path TEXT, paths TEXT, archived INTEGER DEFAULT 0, check_cmd TEXT);
CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY, repo TEXT, title TEXT, session_id TEXT, branch TEXT, pr TEXT DEFAULT '', mode TEXT DEFAULT 'turbo', model TEXT DEFAULT 'sonnet', cost INTEGER DEFAULT 0, status TEXT DEFAULT 'idle', diff TEXT DEFAULT '', created REAL, updated REAL, archived INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, kind TEXT, text TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS seen(thread TEXT, eid TEXT, PRIMARY KEY(thread, eid));""")
for t in ("projects", "threads", "messages", "seen"):
    c.execute(f"DELETE FROM {t}")
now = time.time()
c.execute("INSERT INTO projects(repo,base,local_path,check_cmd) VALUES('acme/payment-api','main','/Users/you/Projects/payment-api','pytest -q')")
c.execute("INSERT INTO projects(repo,base,paths,check_cmd) VALUES('acme/my-game','main','Narrative','python3 validate_narrative.py Narrative')")

diff = """diff --git a/billing/refunds.py b/billing/refunds.py
--- a/billing/refunds.py
+++ b/billing/refunds.py
@@ -18,7 +18,8 @@ def refund_amount(order_cents, fee_bps, partial_cents=None):
     if base <= 0:
         return 0
-    fee = base * fee_bps // 10000
-    return base - fee
+    if partial_cents is not None and partial_cents > order_cents:
+        raise ValueError("refund exceeds order total")
+    fee = (base * fee_bps + 5000) // 10000
+    return max(base - fee, 0)
diff --git a/tests/test_refunds.py b/tests/test_refunds.py
--- a/tests/test_refunds.py
+++ b/tests/test_refunds.py
@@ -22,3 +22,6 @@ def test_full_refund():
     assert refund_amount(1000, 290) == 971
+
+def test_partial_refund_exceeds_total():
+    with pytest.raises(ValueError):
+        refund_amount(1000, 290, partial_cents=1200)
"""
c.execute(
    "INSERT INTO threads VALUES('d1','acme/payment-api','Fix refund rounding bug and guard against over-refunds',?,?,?,?,?,23,'idle',?,?,?,0)",
    ("sesn_demo", "sorne/fix-refund-rounding-8f2a", "https://github.com/acme/payment-api/pull/42", "turbo", "sonnet", diff, now - 3000, now),
)
c.execute(
    "INSERT INTO threads(id,repo,title,branch,pr,mode,model,cost,status,created,updated) VALUES('d2','acme/payment-api','Add retry backoff to webhook worker','sorne/webhook-retry-backoff-31bc','https://github.com/acme/payment-api/pull/41','turbo','sonnet',14,'idle',?,?)",
    (now - 9000, now - 8000),
)
c.execute(
    "INSERT INTO threads(id,repo,title,branch,pr,mode,model,cost,status,created,updated) VALUES('d3','acme/my-game','Fix broken quest transitions in act 2','sorne/act2-quest-links-9a14','https://github.com/acme/my-game/pull/14','turbo','sonnet',12,'idle',?,?)",
    (now - 20000, now - 19000),
)
M = [
    ("user", "Fix the rounding error in refund_amount() and reject partial refunds larger than the order total."),
    ("action", "📖 get_file_contents billing/refunds.py"),
    ("action", "📖 get_file_contents tests/test_refunds.py"),
    ("action", "✏️ create_or_update_file billing/refunds.py"),
    ("action", "✏️ create_or_update_file tests/test_refunds.py"),
    ("action", "✅ Running pre-PR check"),
    ("action", "✅ Pre-PR check passed"),
    ("action", "🔀 create_pull_request Fix refund rounding and over-refund guard"),
    ("agent", "Fixed both issues and opened PR #42.\n\n**What I checked**\n- `billing/refunds.py` used floor division for fees and accepted `partial_cents > order_cents`.\n- Pre-PR check (`pytest -q`): `CHECK: OK` (18 passed).\n\n**What I changed**\n- `billing/refunds.py`: round fee half-up, reject over-refunds with `ValueError`, clamp floor at `0`.\n- `tests/test_refunds.py`: added `test_partial_refund_exceeds_total`.\n\nPR: https://github.com/acme/payment-api/pull/42"),
    ("cost", "14|14"),
    ("user", "Does the webhook worker reuse refund_amount()? Audit only."),
    ("action", "📖 search_code refund_amount"),
    ("agent", "No — `refund_amount()` is only called from `api/routes/refunds.py` and `tests/test_refunds.py`. The webhook worker only reads the stored refund record."),
    ("cost", "9|23"),
]
for i, (k, t) in enumerate(M):
    c.execute("INSERT INTO messages(thread,kind,text,ts) VALUES('d1',?,?,?)", (k, t, now - 3000 + i * 40))
c.commit()
print("seeded")
