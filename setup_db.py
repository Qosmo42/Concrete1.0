"""
setup_db.py - create the database and demo data.   python setup_db.py [--reset]
Demo accounts (CHANGE in real life):
  officer1 / Officer#Pass2026   (loan_officer, MFA on)
  auditor1 / Auditor#Pass2026   (auditor,      MFA on)
  ali      / Customer#Pass2026  (customer,     MFA on  - optional for customers)
  sara     / Customer#Pass2026  (customer,     MFA off - shows the optional-MFA trade-off)
"""
import os, sys, time
import config, db, auth, audit
import crypto_utils as cu

if "--reset" in sys.argv:
    for p in (config.DB_PATH, config.AUDIT_ANCHOR_PATH):
        if os.path.exists(p):
            os.remove(p)
db.init_db()
conn = db.get_db()
if conn.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]:
    sys.exit("Database already seeded. Use --reset to rebuild.")

# 1. customers: ID number and income are ENCRYPTED before they touch the database
customers = [(1, "Ali Raza", "35202-1234567-1", "85000"),
             (2, "Sara Khan", "37405-7654321-2", "120000"),
             (3, "Bilal Ahmed", "61101-1122334-5", "60000")]
for cid, name, nic, income in customers:
    conn.execute("INSERT INTO customers VALUES (?,?,?,?)",
                 (cid, name, cu.encrypt_field(nic, f"customer:{cid}:id"),
                  cu.encrypt_field(income, f"customer:{cid}:income")))

# 2. users: passwords stored only as Argon2id hashes
users = [("officer1", "Officer#Pass2026", "loan_officer", None, 1),
         ("auditor1", "Auditor#Pass2026", "auditor", None, 1),
         ("ali", "Customer#Pass2026", "customer", 1, 1),
         ("sara", "Customer#Pass2026", "customer", 2, 0)]
secrets_out = []
for u, pw, role, cid, mfa in users:
    sec = auth.new_totp_secret()
    conn.execute("INSERT INTO users (username,password_hash,role,customer_id,otp_secret,mfa_enabled) "
                 "VALUES (?,?,?,?,?,?)", (u, auth.hash_password(pw), role, cid, sec, mfa))
    secrets_out.append(f"{u}: {sec}")

# 3. loans: one pending, one already decided + signed
conn.execute("INSERT INTO loans (customer_id, amount) VALUES (1, 25000)")
decided = {"id": 2, "customer_id": 2, "amount": 40000, "status": "APPROVED",
           "decided_by": "officer1", "decided_at": "2026-12-01T09:00:00Z"}
conn.execute("INSERT INTO loans VALUES (2,2,40000,'APPROVED','officer1','2026-12-01T09:00:00Z',?)",
             (cu.sign(cu.loan_message(decided)),))
conn.commit(); conn.close()
audit.log_event("system", "DB_INITIALISED", "demo data created", "local")

with open(os.path.join(config.DATA_DIR, "totp_secrets_DEMO_ONLY.txt"), "w") as f:
    f.write("\n".join(secrets_out) + "\n")
print("Database ready. Demo users created (see docstring). TOTP secrets -> data/totp_secrets_DEMO_ONLY.txt")
print("Get a current code with:  python tools/totp_now.py officer1      (add --qr to scan into your phone)")
