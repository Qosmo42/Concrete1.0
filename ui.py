"""ui.py - minimal HTML templates (Jinja2 auto-escapes all variables -> defends against XSS)."""

TEMPLATES = {}

TEMPLATES["base.html"] = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{% block title %}SecureVault{% endblock %}</title>
<style>
 :root{--ink:#1d2b2a;--paper:#f6f7f5;--line:#d5dad7;--accent:#0f6b5c;--bad:#a4282a;--good:#1b7a3e;--warn:#8a5a00}
 *{box-sizing:border-box} body{margin:0;font:16px/1.5 system-ui,Segoe UI,sans-serif;color:var(--ink);background:var(--paper)}
 header{display:flex;justify-content:space-between;align-items:center;padding:.8rem 1.4rem;background:var(--ink);color:#fff}
 header a{color:#cfe8e2;margin-right:1rem;text-decoration:none} header form{display:inline}
 main{max-width:960px;margin:1.5rem auto;padding:0 1rem}
 table{width:100%;border-collapse:collapse;background:#fff} th,td{padding:.55rem .7rem;border-bottom:1px solid var(--line);text-align:left}
 th{background:#eaeeec} .card{background:#fff;border:1px solid var(--line);padding:1rem 1.2rem;margin-bottom:1rem}
 input,select{padding:.5rem;border:1px solid var(--line);font:inherit;width:100%;max-width:320px}
 button{padding:.5rem .9rem;border:0;background:var(--accent);color:#fff;font:inherit;cursor:pointer}
 button.alt{background:#5b6b68} button.bad{background:var(--bad)}
 .err{color:var(--bad);font-weight:600} .ok{color:var(--good);font-weight:600} .warn{color:var(--warn);font-weight:600}
 .tag{padding:.1rem .5rem;font-size:.85rem;font-weight:600;border:1px solid currentColor}
 code{background:#eaeeec;padding:.1rem .3rem;word-break:break-all} .mono{font-family:ui-monospace,monospace;font-size:.85rem}
</style></head><body>
<header><div><strong>SecureVault</strong> Micro-Finance</div>
{% if user %}<div>
 <a href="{{ url_for('dashboard') }}">Home</a>
 <span>{{ user.username }} ({{ user.role }})</span>
 <form method="post" action="{{ url_for('logout') }}"><input type="hidden" name="csrf" value="{{ user.csrf }}">
 <button class="alt">Sign out</button></form></div>{% endif %}</header>
<main>{% block body %}{% endblock %}</main></body></html>"""

TEMPLATES["login.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>Sign in</h2>
{% if error %}<p class="err">{{ error }}</p>{% endif %}
<form method="post"><p><label>Username<br><input name="username" autocomplete="username" required></label></p>
<p><label>Password<br><input name="password" type="password" autocomplete="current-password" required></label></p>
<button>Continue</button></form></div>{% endblock %}"""

TEMPLATES["mfa.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>Enter your one-time code</h2>
<p>Open your authenticator app and type the 6-digit code for SecureVault.</p>
{% if error %}<p class="err">{{ error }}</p>{% endif %}
<form method="post"><input type="hidden" name="csrf" value="{{ user.csrf }}">
<p><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></p>
<button>Verify</button></form></div>{% endblock %}"""

TEMPLATES["error.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>{{ code }}</h2><p class="err">{{ message }}</p></div>{% endblock %}"""

TEMPLATES["dashboard.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>Welcome, {{ user.username }}</h2><p>Role: <strong>{{ user.role }}</strong></p><ul>
{% if user.role in ('loan_officer','auditor') %}<li><a href="{{ url_for('customers') }}">Customer records (ID numbers masked)</a></li>
<li><a href="{{ url_for('loans') }}">Loan applications and decisions</a></li>{% endif %}
{% if user.role == 'auditor' %}<li><a href="{{ url_for('audit_view') }}">Audit trail and integrity check</a></li>{% endif %}
{% if user.role == 'customer' %}<li><a href="{{ url_for('me') }}">My profile and loans</a></li>{% endif %}
</ul></div>{% endblock %}"""

TEMPLATES["customers.html"] = """{% extends "base.html" %}{% block body %}
<h2>Customers</h2><table><tr><th>#</th><th>Name</th><th>ID number</th><th></th></tr>
{% for c in rows %}<tr><td>{{ c.id }}</td><td>{{ c.name }}</td><td class="mono">{{ c.masked }}</td>
<td><a href="{{ url_for('customer', cid=c.id) }}">Open</a></td></tr>{% endfor %}</table>{% endblock %}"""

TEMPLATES["customer.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>{{ c.name }}</h2>
<p>ID number: <code>{{ c.id_number }}</code></p>
{% if revealed %}<p>Monthly income: <code>PKR {{ c.income }}</code></p>
<p class="warn">Full data shown. This access has been written to the audit log.</p>
{% elif can_reveal %}<form method="post" action="{{ url_for('reveal', cid=c.id) }}">
<input type="hidden" name="csrf" value="{{ user.csrf }}"><button class="bad">Reveal full ID and income (logged)</button></form>
{% else %}<p>Income and full ID number are hidden for your role.</p>{% endif %}</div>
<p><a href="{{ url_for('customers') }}">Back to customers</a></p>{% endblock %}"""

TEMPLATES["me.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>My profile</h2><p>Name: {{ c.name }}</p><p>ID number: <code>{{ c.id_number }}</code></p>
<p>Monthly income: <code>PKR {{ c.income }}</code></p></div>
<div class="card"><h3>Apply for a loan</h3>{% if error %}<p class="err">{{ error }}</p>{% endif %}
<form method="post" action="{{ url_for('apply') }}"><input type="hidden" name="csrf" value="{{ user.csrf }}">
<p><label>Amount (PKR 1,000 to 100,000)<br><input name="amount" type="number" min="1000" max="100000" required></label></p>
<button>Submit application</button></form></div>
<h3>My loans</h3><table><tr><th>#</th><th>Amount</th><th>Status</th></tr>
{% for l in loans %}<tr><td>{{ l.id }}</td><td>{{ l.amount }}</td><td>{{ l.status }}</td></tr>
{% else %}<tr><td colspan="3">No applications yet.</td></tr>{% endfor %}</table>{% endblock %}"""

TEMPLATES["loans.html"] = """{% extends "base.html" %}{% block body %}
<h2>Loans</h2><table><tr><th>#</th><th>Customer</th><th>Amount</th><th>Status</th><th>Decided by</th><th>Signature</th><th></th></tr>
{% for l in rows %}<tr><td>{{ l.id }}</td><td>{{ l.name }}</td><td>{{ l.amount }}</td><td>{{ l.status }}</td>
<td>{{ l.decided_by or '-' }}</td>
<td>{% if l.verified is none %}-{% elif l.verified %}<span class="tag ok">VERIFIED</span>{% else %}<span class="tag err">TAMPERING DETECTED</span>{% endif %}</td>
<td>{% if can_decide and l.status == 'PENDING' %}<form method="post" action="{{ url_for('decide', lid=l.id) }}" style="display:inline">
<input type="hidden" name="csrf" value="{{ user.csrf }}">
<button name="decision" value="APPROVED">Approve</button>
<button name="decision" value="REJECTED" class="bad">Reject</button></form>{% endif %}</td></tr>
{% else %}<tr><td colspan="7">No loans.</td></tr>{% endfor %}</table>{% endblock %}"""

TEMPLATES["audit.html"] = """{% extends "base.html" %}{% block body %}
<div class="card"><h2>Audit trail</h2>
{% if ok %}<p class="ok">{{ message }}</p>{% else %}<p class="err">TAMPERING DETECTED: {{ message }}</p>{% endif %}</div>
<table><tr><th>#</th><th>Time (UTC)</th><th>User</th><th>Action</th><th>Detail</th><th>IP</th></tr>
{% for r in rows %}<tr{% if bad_id == r.id %} style="background:#f7d9d9"{% endif %}><td>{{ r.id }}</td><td class="mono">{{ r.ts }}</td>
<td>{{ r.username }}</td><td>{{ r.action }}</td><td>{{ r.detail }}</td><td class="mono">{{ r.ip }}</td></tr>{% endfor %}</table>{% endblock %}"""
