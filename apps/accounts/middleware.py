from django.contrib import messages
from django.contrib.auth import logout
from django.shortcuts import redirect
from django.urls import reverse

from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.institutes.models import Institute


class InstituteAccessMiddleware:
    """
    Enforces real-time multi-tenant access control on every request.
    If an institute is suspended, rejected, or still pending approval,
    existing sessions are immediately terminated and redirected.
    """

    EXEMPT_PREFIXES = (
        "/static/",
        "/media/",
        "/accounts/login/",
        "/accounts/logout/",
        "/accounts/register/",
        "/accounts/registration-success/",
        "/accounts/access-blocked/",
        "/accounts/password-reset/",
        "/about/",
        "/contact/",
        "/privacy/",
        "/terms/",
    )

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        if (
            request.user.is_authenticated
            and path != "/"
            and not any(path.startswith(p) for p in self.EXEMPT_PREFIXES)
        ):
            user = request.user
            if not user.is_active:
                log_activity(
                    AuditLog.Action.LOGOUT,
                    f"Inactive user session terminated: {user.username}",
                    request=request,
                    actor=user,
                    target_type="User",
                    target_id=user.pk,
                )
                logout(request)
                messages.error(request, "Your account has been deactivated. Please contact your administrator.")
                return redirect("accounts:login")

            # Platform Owner is exempt from institute checks
            if not user.is_platform_owner:
                institute = getattr(user, "institute", None)
                if institute is None or institute.status != Institute.Status.ACTIVE:
                    status = institute.status if institute else "missing"
                    reason = ""
                    if institute:
                        if status == Institute.Status.SUSPENDED:
                            reason = institute.suspension_reason
                        elif status == Institute.Status.REJECTED:
                            reason = institute.rejection_reason
                    log_activity(
                        AuditLog.Action.LOGOUT,
                        f"Session terminated for {user.username} — institute status: {status}",
                        request=request,
                        actor=user,
                        institute=institute,
                        target_type="Institute",
                        target_id=institute.pk if institute else "",
                    )
                    request.session.flush()
                    logout(request)
                    blocked_url = reverse("accounts:access_blocked")
                    return redirect(f"{blocked_url}?status={status}&reason={reason[:200]}")

        return self.get_response(request)
