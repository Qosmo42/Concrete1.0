"""
phish_server.py - CONSENT-BASED phishing-AWARENESS exercise (run on your own lab VM only).

ETHICS BUILT IN
  * Only tokens listed in participants.csv with consent=yes are served. Anyone else gets a 404.
  * It records ONLY: link clicked (time) and form submitted (yes/no). The password field is NEVER
    read, stored or logged - the server does not even look at it.
  * The moment a form is submitted the person sees a debrief page explaining it was a drill.
Run:   python3 phishing/phish_server.py            (listens on :8081, lab network only)
View:  http://127.0.0.1:8081/results               (localhost only)
"""
import csv, os, time
from flask import Flask, request, abort, render_template_string

HERE = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
people = {}
for r in csv.DictReader(open(os.path.join(HERE, "participants.csv"))):
    if r["consent"].strip().lower() == "yes":
        people[r["token"]] = {"name": r["name"], "clicked": None, "submitted": None, "reported": None}

PAGE = """<!doctype html><title>SecureVault IT - Password expiry</title>
<body style="font-family:sans-serif;max-width:380px;margin:3rem auto">
<h2>SecureVault staff portal</h2><p><b>Your password expires in 24 hours.</b> Sign in to keep your account active.</p>
<form method="post"><p><input name="username" placeholder="Username" style="width:100%"></p>
<p><input name="pw" type="password" placeholder="Password" style="width:100%"></p>
<button>Keep my account</button></form></body>"""

DEBRIEF = """<!doctype html><title>Training exercise</title>
<body style="font-family:sans-serif;max-width:520px;margin:3rem auto">
<h2>This was a phishing drill</h2>
<p>You are part of our consented awareness exercise. <b>Nothing you typed was saved</b> - only the fact that the form was submitted.</p>
<p>Warning signs you could have spotted: urgency ("24 hours"), a link to an unfamiliar address instead of the official SecureVault URL,
a generic greeting, and a request to sign in through an email link. Real SecureVault IT never asks for your password by email.
<br><br>Next time: do not click - open the portal by typing the address, and use the <b>report phishing</b> option.</p></body>"""


@app.route("/p/<token>", methods=["GET", "POST"])
def landing(token):
    p = people.get(token) or abort(404)
    if request.method == "POST":
        p["submitted"] = time.strftime("%H:%M:%S")      # boolean-style record only; form data NOT read
        return DEBRIEF
    p["clicked"] = p["clicked"] or time.strftime("%H:%M:%S")
    return PAGE


@app.route("/reported/<token>")
def reported(token):
    p = people.get(token) or abort(404)
    p["reported"] = time.strftime("%H:%M:%S")
    return "Thanks - reporting a suspicious email is exactly the right reaction."


@app.route("/results")
def results():
    if request.remote_addr not in ("127.0.0.1", "::1"):
        abort(403)
    n = len(people)
    c = sum(1 for p in people.values() if p["clicked"]); s = sum(1 for p in people.values() if p["submitted"])
    rep = sum(1 for p in people.values() if p["reported"])
    rows = "".join(f"<tr><td>{p['name']}</td><td>{p['clicked'] or '-'}</td><td>{p['submitted'] or '-'}</td><td>{p['reported'] or '-'}</td></tr>" for p in people.values())
    return render_template_string(f"""<h2>Results</h2><p>Participants: {n} | Clicked: {c} ({100*c//max(n,1)}%) |
    Submitted credentials: {s} ({100*s//max(n,1)}%) | Reported: {rep}</p>
    <table border=1 cellpadding=6><tr><th>Name</th><th>Clicked</th><th>Submitted</th><th>Reported</th></tr>{rows}</table>""")


if __name__ == "__main__":
    print(f"{len(people)} consenting participants loaded. Links look like http://<lab-ip>:8081/p/<token>")
    app.run(host="0.0.0.0", port=8081)
