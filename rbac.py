"""
rbac.py - Role-Based Access Control (deny by default).
Each role gets an explicit set of permissions; anything not listed is refused AND audited.
"""
from functools import wraps
from flask import g, request, redirect, url_for, render_template
import audit

PERMISSIONS = {
    # Fast path for loan officers: see (masked) records, reveal on demand, decide loans.
    "loan_officer": {"customers:list", "customers:view", "customers:reveal", "loans:list", "loans:decide"},
    # Auditors: read-only. Decisions + masked data + audit log. NEVER raw ID numbers or income.
    "auditor": {"customers:list", "customers:view", "loans:list", "audit:read"},
    # Customers: only their OWN data (no id in the URL -> no IDOR) and applying for a loan.
    "customer": {"self:view", "loans:apply"},
}


def require(permission: str):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if not g.user or g.user["stage"] != "full":
                return redirect(url_for("login"))
            if permission not in PERMISSIONS.get(g.user["role"], set()):
                audit.log_event(g.user["username"], "ACCESS_DENIED",
                                f"permission={permission} path={request.path}", request.remote_addr or "")
                return render_template("error.html", code=403,
                                       message="Your role is not allowed to do that."), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator
