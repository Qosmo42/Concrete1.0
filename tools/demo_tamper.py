"""
demo_tamper.py - simulates a malicious INSIDER who edits the database directly (bypassing the app).
   python tools/demo_tamper.py loan     # change an approved loan amount
   python tools/demo_tamper.py audit    # rewrite an audit-log entry
   python tools/demo_tamper.py forge    # approve a pending loan without a signature
Then refresh /loans (officer) or /audit (auditor) in the browser: TAMPERING DETECTED.
Undo with:  python setup_db.py --reset
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import audit, crypto_utils as cu
from db import get_db

mode = sys.argv[1] if len(sys.argv) > 1 else "loan"
conn = get_db()
if mode == "loan":
    conn.execute("UPDATE loans SET amount = 900000 WHERE id = 2"); conn.commit()
    r = conn.execute("SELECT * FROM loans WHERE id=2").fetchone()
    print("Attacker changed loan #2 amount to 900000 directly in SQLite.")
    print("Signature still valid?", cu.verify(cu.loan_message(r), r["signature"]))
elif mode == "forge":
    conn.execute("UPDATE loans SET status='APPROVED', decided_by='officer1' WHERE id=1"); conn.commit()
    print("Attacker marked loan #1 APPROVED with no valid signature -> app will flag it.")
elif mode == "audit":
    conn.execute("UPDATE audit_log SET detail='(erased)' WHERE id=(SELECT MIN(id) FROM audit_log WHERE action='LOGIN_FAILED' OR id=1)")
    conn.commit()
    print("Attacker rewrote an audit entry.")
    ok, msg, bad = audit.verify_chain()
    print("Verification:", "OK" if ok else "TAMPERING DETECTED - " + msg)
