"""
app.py - SecureVault Micro-Finance web application.

Run (HTTPS, normal):   python app.py                 -> https://<server-ip>:8443
Run (plain HTTP demo): python app.py --http          -> http://<server-ip>:8080   (ONLY for the sniffing demo)
"""
import argparse, hmac, os, sys, time
from flask import Flask, g, request, redirect, url_for, render_template, make_response
from jinja2 import DictLoader

import config, auth, audit, rbac, sessions, ui
import crypto_utils as cu
from db import get_db

app = Flask(__name__)
app.jinja_loader = DictLoader(ui.TEMPLATES)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024          # reject oversized bodies
app.config["COOKIE_SECURE"] = True
COOKIE = "sv_token"


def ip():
    return request.remote_addr or "?"


# ------------------------------------------------------------------ session handling
@app.before_request
def load_user():
    g.user, g.cookie_problem = None, None
    token = request.cookies.get(COOKIE)
    if not token:
        return
    payload, err = sessions.read_token(token)
    if err:   # DETECTION: modified or expired cookie -> reject, log, clear it. Never crash.
        g.cookie_problem = err
        audit.log_event("-", "SESSION_REJECTED", f"reason={err} path={request.path}", ip())
        return
    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE username=?", (payload["u"],)).fetchone()
    conn.close()
    if row:   # role is read from the DB on every request, never trusted from the cookie
        g.user = {"id": row["id"], "username": row["username"], "role": row["role"],
                  "customer_id": row["customer_id"], "stage": payload["s"], "csrf": payload["c"]}


@app.after_request
def secure_headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["Cache-Control"] = "no-store"
    resp.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'"
    if app.config["COOKIE_SECURE"]:
        resp.headers["Strict-Transport-Security"] = "max-age=31536000"
    if g.get("cookie_problem"):
        resp.delete_cookie(COOKIE)
    return resp


def set_session(resp, username, stage):
    resp.set_cookie(COOKIE, sessions.issue_token(username, stage), httponly=True,
                    secure=app.config["COOKIE_SECURE"], samesite="Strict",
                    max_age=config.SESSION_MAX_AGE)
    return resp


def csrf_ok():
    sent = request.form.get("csrf", "")
    if g.user and hmac.compare_digest(sent, g.user["csrf"]):
        return True
    audit.log_event(g.user["username"] if g.user else "-", "CSRF_REJECTED", request.path, ip())
    return False


def err(code, msg):
    return render_template("error.html", code=code, message=msg, user=g.user), code


def mask(s: str) -> str:
    return "*" * max(len(s) - 4, 0) + s[-4:]


def customer_plain(row):
    """Decrypt a customer row. AAD ties each ciphertext to its own row and column."""
    return {"id": row["id"], "name": row["name"],
            "id_number": cu.decrypt_field(row["id_number_enc"], f"customer:{row['id']}:id"),
            "income": cu.decrypt_field(row["income_enc"], f"customer:{row['id']}:income")}


@app.errorhandler(404)
def e404(_): return err(404, "Page not found.")

@app.errorhandler(500)
def e500(_):
    audit.log_event(g.user["username"] if g.get("user") else "-", "SERVER_ERROR", request.path, ip())
    return err(500, "Something went wrong. The incident has been logged.")

@app.errorhandler(413)
def e413(_): return err(413, "Request too large.")


# ------------------------------------------------------------------ authentication routes
@app.route("/")
def index():
    return redirect(url_for("dashboard") if g.user else url_for("login"))


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "GET":
        return render_template("login.html", user=None)
    username = request.form.get("username", "").strip()[:64]
    password = request.form.get("password", "")[:256]
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
    conn.close()

    if user and auth.is_locked(user):
        audit.log_event(username, "LOGIN_BLOCKED_LOCKED", "account locked", ip())
        return render_template("login.html", user=None,
                               error="Too many attempts. Try again in a few minutes."), 429

    stored = user["password_hash"] if user else auth.DUMMY_HASH     # equalise timing
    ok = auth.verify_password(stored, password) and user is not None
    if not ok:
        if user:
            locked = auth.register_failure(user["id"])
            audit.log_event(username, "LOGIN_FAILED", "bad password", ip())
            if locked:
                audit.log_event(username, "ACCOUNT_LOCKED", f"{config.MAX_FAILED_LOGINS} failures", ip())
        else:
            audit.log_event(username or "-", "LOGIN_FAILED", "unknown user", ip())
        # Same message either way: do not reveal which usernames exist.
        return render_template("login.html", user=None, error="Invalid username or password."), 401

    audit.log_event(username, "PASSWORD_OK", "", ip())
    if user["mfa_enabled"]:
        return set_session(redirect(url_for("mfa")), username, "mfa")
    auth.reset_failures(user["id"])
    audit.log_event(username, "LOGIN_SUCCESS", "no MFA", ip())
    return set_session(redirect(url_for("dashboard")), username, "full")


@app.route("/mfa", methods=["GET", "POST"])
def mfa():
    if not g.user or g.user["stage"] != "mfa":
        return redirect(url_for("login"))
    if request.method == "GET":
        return render_template("mfa.html", user=g.user)
    if not csrf_ok():
        return err(400, "Invalid request.")
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE id=?", (g.user["id"],)).fetchone()
    conn.close()
    if auth.is_locked(user):
        return render_template("mfa.html", user=g.user, error="Account locked. Try later."), 429
    if auth.verify_totp(user["otp_secret"], request.form.get("code", "")):
        auth.reset_failures(user["id"])
        audit.log_event(user["username"], "LOGIN_SUCCESS", "password + TOTP", ip())
        return set_session(redirect(url_for("dashboard")), user["username"], "full")
    locked = auth.register_failure(user["id"])
    audit.log_event(user["username"], "MFA_FAILED", "bad one-time code", ip())
    if locked:
        audit.log_event(user["username"], "ACCOUNT_LOCKED", "MFA failures", ip())
    return render_template("mfa.html", user=g.user, error="That code is not valid."), 401


@app.route("/logout", methods=["POST"])
def logout():
    if g.user and csrf_ok():
        audit.log_event(g.user["username"], "LOGOUT", "", ip())
    resp = redirect(url_for("login"))
    resp.delete_cookie(COOKIE)
    return resp


@app.route("/dashboard")
def dashboard():
    if not g.user or g.user["stage"] != "full":
        return redirect(url_for("login"))
    return render_template("dashboard.html", user=g.user)


# ------------------------------------------------------------------ customer records
@app.route("/customers")
@rbac.require("customers:list")
def customers():
    conn = get_db()
    rows = conn.execute("SELECT * FROM customers ORDER BY id").fetchall()
    conn.close()
    out = []
    for r in rows:
        try:
            out.append({"id": r["id"], "name": r["name"], "masked": mask(customer_plain(r)["id_number"])})
        except cu.DecryptionError:
            out.append({"id": r["id"], "name": r["name"], "masked": "!! DATA TAMPERED !!"})
    audit.log_event(g.user["username"], "CUSTOMER_LIST_VIEW", f"{len(rows)} rows (masked)", ip())
    return render_template("customers.html", user=g.user, rows=out)


def _show_customer(cid, revealed):
    conn = get_db()
    row = conn.execute("SELECT * FROM customers WHERE id=?", (cid,)).fetchone()
    conn.close()
    if not row:
        return err(404, "Customer not found.")
    try:
        c = customer_plain(row)
    except cu.DecryptionError:
        audit.log_event(g.user["username"], "TAMPER_DETECTED", f"customer {cid} ciphertext invalid", ip())
        return err(500, "Stored data failed its integrity check. Incident logged.")
    if not revealed:
        c["id_number"] = mask(c["id_number"]); c["income"] = None
    can_reveal = "customers:reveal" in rbac.PERMISSIONS[g.user["role"]]
    return render_template("customer.html", user=g.user, c=c, revealed=revealed, can_reveal=can_reveal)


@app.route("/customers/<int:cid>")
@rbac.require("customers:view")
def customer(cid):
    audit.log_event(g.user["username"], "CUSTOMER_VIEW_MASKED", f"customer={cid}", ip())
    return _show_customer(cid, revealed=False)


@app.route("/customers/<int:cid>/reveal", methods=["POST"])
@rbac.require("customers:reveal")
def reveal(cid):
    if not csrf_ok():
        return err(400, "Invalid request.")
    audit.log_event(g.user["username"], "CUSTOMER_REVEAL_FULL", f"customer={cid}", ip())  # logged BEFORE showing
    return _show_customer(cid, revealed=True)


@app.route("/me")
@rbac.require("self:view")
def me(error=None):
    conn = get_db()
    row = conn.execute("SELECT * FROM customers WHERE id=?", (g.user["customer_id"],)).fetchone()
    loans = conn.execute("SELECT id,amount,status FROM loans WHERE customer_id=? ORDER BY id",
                         (g.user["customer_id"],)).fetchall()
    conn.close()
    audit.log_event(g.user["username"], "SELF_VIEW", "", ip())
    return render_template("me.html", user=g.user, c=customer_plain(row), loans=loans, error=error)


# ------------------------------------------------------------------ loans
@app.route("/loans/apply", methods=["POST"])
@rbac.require("loans:apply")
def apply():
    if not csrf_ok():
        return err(400, "Invalid request.")
    try:
        amount = int(request.form.get("amount", ""))
        assert 1000 <= amount <= 100000
    except (ValueError, AssertionError):
        return me(error="Enter an amount between 1,000 and 100,000.")
    conn = get_db()
    conn.execute("INSERT INTO loans (customer_id, amount) VALUES (?,?)", (g.user["customer_id"], amount))
    conn.commit(); conn.close()
    audit.log_event(g.user["username"], "LOAN_APPLIED", f"amount={amount}", ip())
    return redirect(url_for("me"))


@app.route("/loans")
@rbac.require("loans:list")
def loans():
    conn = get_db()
    rows = conn.execute("SELECT l.*, c.name FROM loans l JOIN customers c ON c.id=l.customer_id ORDER BY l.id").fetchall()
    conn.close()
    out = []
    for r in rows:
        if r["status"] == "PENDING":
            verified = None if r["signature"] is None else False     # pending must have NO signature
        else:
            verified = bool(r["signature"]) and cu.verify(cu.loan_message(r), r["signature"])
        if verified is False:
            audit.log_event(g.user["username"], "TAMPER_DETECTED", f"loan {r['id']} signature invalid", ip())
        out.append({**dict(r), "verified": verified})
    audit.log_event(g.user["username"], "LOAN_LIST_VIEW", f"{len(rows)} rows", ip())
    return render_template("loans.html", user=g.user, rows=out,
                           can_decide="loans:decide" in rbac.PERMISSIONS[g.user["role"]])


@app.route("/loans/<int:lid>/decide", methods=["POST"])
@rbac.require("loans:decide")
def decide(lid):
    if not csrf_ok():
        return err(400, "Invalid request.")
    decision = request.form.get("decision")
    if decision not in ("APPROVED", "REJECTED"):
        return err(400, "Invalid decision.")
    conn = get_db()
    loan = conn.execute("SELECT * FROM loans WHERE id=?", (lid,)).fetchone()
    if not loan or loan["status"] != "PENDING":
        conn.close()
        return err(400, "Loan not found or already decided.")
    decided_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    signed = {**dict(loan), "status": decision, "decided_by": g.user["username"], "decided_at": decided_at}
    sig = cu.sign(cu.loan_message(signed))                    # RSA-PSS over every decision field
    conn.execute("UPDATE loans SET status=?, decided_by=?, decided_at=?, signature=? WHERE id=?",
                 (decision, g.user["username"], decided_at, sig, lid))
    conn.commit(); conn.close()
    audit.log_event(g.user["username"], "LOAN_DECISION", f"loan={lid} decision={decision}", ip())
    return redirect(url_for("loans"))


# ------------------------------------------------------------------ audit trail
@app.route("/audit")
@rbac.require("audit:read")
def audit_view():
    audit.log_event(g.user["username"], "AUDIT_VIEW", "", ip())
    ok, message, bad_id = audit.verify_chain()
    conn = get_db()
    rows = conn.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT 200").fetchall()
    conn.close()
    return render_template("audit.html", user=g.user, rows=rows, ok=ok, message=message, bad_id=bad_id)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--http", action="store_true", help="plain HTTP (sniffing demo ONLY)")
    ap.add_argument("--port", type=int)
    a = ap.parse_args()
    if a.http:
        app.config["COOKIE_SECURE"] = False
        print("WARNING: plain HTTP mode - for the packet-sniffing demo only.")
        app.run(host="0.0.0.0", port=a.port or 8080)
    else:
        if not (os.path.exists(config.CERT_PATH) and os.path.exists(config.KEY_PATH)):
            sys.exit("No TLS certificate. Run:  python make_cert.py <server-ip>")
        app.run(host="0.0.0.0", port=a.port or 8443, ssl_context=(config.CERT_PATH, config.KEY_PATH))
