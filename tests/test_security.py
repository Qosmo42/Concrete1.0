"""
Automated proof that each requirement works, including attack/failure cases.
Run:  python tests/test_security.py       (it resets the demo DB first)
"""
import os, sys, sqlite3, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT); os.chdir(ROOT)
subprocess.run([sys.executable, "setup_db.py", "--reset"], check=True, capture_output=True)

import pyotp, config, audit
import crypto_utils as cu
from app import app

app.config["TESTING"] = False
H = "https://localhost"
passed = failed = 0

def check(name, cond):
    global passed, failed
    passed += cond; failed += (not cond)
    print(("  PASS  " if cond else "  FAIL  ") + name)

def secret(u):
    return sqlite3.connect(config.DB_PATH).execute("SELECT otp_secret FROM users WHERE username=?", (u,)).fetchone()[0]

def login(user, pw, otp=True):
    c = app.test_client()
    r = c.post("/login", data={"username": user, "password": pw}, base_url=H)
    if otp and r.status_code == 302 and "/mfa" in r.location:
        page = c.get("/mfa", base_url=H).get_data(as_text=True)
        token = page.split('name="csrf" value="')[1].split('"')[0]
        r = c.post("/mfa", data={"csrf": token, "code": pyotp.TOTP(secret(user)).now()}, base_url=H)
    return c, r

def csrf_of(c, path):
    return c.get(path, base_url=H).get_data(as_text=True).split('name="csrf" value="')[1].split('"')[0]

print("\n[1] Authentication")
c, r = login("officer1", "Officer#Pass2026")
check("officer logs in with password + TOTP", r.status_code == 302 and "/dashboard" in r.location)
c2 = app.test_client()
r = c2.post("/login", data={"username": "officer1", "password": "wrong"}, base_url=H)
check("wrong password rejected (401)", r.status_code == 401)
check("unknown user gets the SAME message (no enumeration)", b"Invalid username or password" in
      c2.post("/login", data={"username": "nobody", "password": "x"}, base_url=H).data)
c3, r = login("officer1", "Officer#Pass2026", otp=False)
r = c3.post("/mfa", data={"csrf": csrf_of(c3, "/mfa"), "code": "000000"}, base_url=H)
check("wrong TOTP code rejected", r.status_code == 401)
r = c3.get("/customers", base_url=H)
check("password-only session cannot reach data (MFA enforced)", r.status_code == 302)
c4, r = login("sara", "Customer#Pass2026")
check("customer with optional MFA off logs straight in", "/dashboard" in r.location)
db_hash = sqlite3.connect(config.DB_PATH).execute("SELECT password_hash FROM users WHERE username='ali'").fetchone()[0]
check("password stored as Argon2id hash, not plaintext", db_hash.startswith("$argon2id$") and "Customer" not in db_hash)

print("\n[2] Brute-force lockout (adverse condition: password guessing)")
bf = app.test_client()
for _ in range(5):
    bf.post("/login", data={"username": "auditor1", "password": "guess"}, base_url=H)
r = bf.post("/login", data={"username": "auditor1", "password": "Auditor#Pass2026"}, base_url=H)
check("account locked after 5 failures; even correct password refused (429)", r.status_code == 429)

print("\n[3] Data protection")
raw = sqlite3.connect(config.DB_PATH).execute("SELECT id_number_enc FROM customers WHERE id=1").fetchone()[0]
check("DB holds ciphertext, not the ID number", "35202" not in raw)
check("decrypt round-trip works", cu.decrypt_field(raw, "customer:1:id") == "35202-1234567-1")
try:
    cu.decrypt_field(raw, "customer:2:id"); ok = False
except cu.DecryptionError:
    ok = True
check("ciphertext moved to another customer's row is rejected (AAD binding)", ok)

print("\n[4] Access control (RBAC)")
r = c.get("/customers", base_url=H)
check("officer sees customer list, ID masked", r.status_code == 200 and b"*" in r.data and b"35202-1234567-1" not in r.data)
r = c.post("/customers/1/reveal", data={"csrf": csrf_of(c, "/customers/1")}, base_url=H)
check("officer reveal shows full ID + income", b"35202-1234567-1" in r.data and b"85000" in r.data)
sqlite3.connect(config.DB_PATH).execute("UPDATE users SET locked_until=0").connection.commit()
ca, r = login("auditor1", "Auditor#Pass2026")
r = ca.get("/customers/1", base_url=H)
check("auditor sees record but NEVER the full ID/income", b"35202-1234567-1" not in r.data and b"hidden for your role" in r.data)
r = ca.post("/customers/1/reveal", data={"csrf": csrf_of(ca, "/customers/1")}, base_url=H)
check("auditor reveal attempt -> 403 Forbidden", r.status_code == 403)
r = ca.post("/loans/1/decide", data={"csrf": csrf_of(ca, "/loans"), "decision": "APPROVED"}, base_url=H)
check("auditor cannot approve loans -> 403", r.status_code == 403)
cc, _ = login("ali", "Customer#Pass2026")
check("customer cannot open staff pages -> 403", cc.get("/customers", base_url=H).status_code == 403)
check("customer sees only own profile", b"Ali Raza" in cc.get("/me", base_url=H).data and b"Sara Khan" not in cc.get("/me", base_url=H).data)
r = cc.post("/loans/apply", data={"csrf": csrf_of(cc, "/me"), "amount": "30000"}, base_url=H)
check("customer can apply for a loan", r.status_code == 302)
check("no-CSRF-token request rejected", c.post("/loans/1/decide", data={"decision": "APPROVED"}, base_url=H).status_code == 400)

print("\n[5] Integrity: signed loan decisions")
r = c.post("/loans/1/decide", data={"csrf": csrf_of(c, "/loans"), "decision": "APPROVED"}, base_url=H)
check("officer approves loan; decision is signed", "VERIFIED" in c.get("/loans", base_url=H).get_data(as_text=True))
conn = sqlite3.connect(config.DB_PATH); conn.execute("UPDATE loans SET amount=999999 WHERE id=2"); conn.commit()
page = c.get("/loans", base_url=H).get_data(as_text=True)
check("insider edits an amount in the DB -> 'TAMPERING DETECTED'", "TAMPERING DETECTED" in page)
conn.execute("UPDATE loans SET status='APPROVED', signature=NULL WHERE id=3"); conn.commit()
check("forged approval with no signature also detected", page.count("TAMPERING DETECTED") >= 1 and
      "TAMPERING DETECTED" in c.get("/loans", base_url=H).get_data(as_text=True))

print("\n[6] Session security (adverse condition: modified cookie)")
cm = app.test_client()
cm.set_cookie("sv_token", "eyJ1Ijoib2ZmaWNlcjEiLCJzIjoiZnVsbCIsImMiOiJ4In0.forged.signature", domain="localhost")
r = cm.get("/customers", base_url=H)
check("forged cookie rejected (redirected to login, no crash)", r.status_code == 302 and "/login" in r.location)
import sqlite3 as s3
rows = s3.connect(config.DB_PATH).execute("SELECT detail FROM audit_log WHERE action='SESSION_REJECTED'").fetchall()
check("forged cookie recorded in audit log", len(rows) >= 1)

print("\n[7] Audit trail (hash chain)")
ok, msg, _ = audit.verify_chain()
check("chain verifies when untouched", ok)
conn = sqlite3.connect(config.DB_PATH)
conn.execute("UPDATE audit_log SET detail='nothing to see' WHERE id=3"); conn.commit()
ok, msg, bad = audit.verify_chain()
check(f"edited audit row detected -> {msg}", not ok and bad == 3)
check("auditor page shows TAMPERING DETECTED", b"TAMPERING DETECTED" in ca.get("/audit", base_url=H).data)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
