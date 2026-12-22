from functools import wraps
from django.contrib.auth.views import redirect_to_login
from django.core.exceptions import PermissionDenied
from django.shortcuts import render

from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.institutes.models import Institute


def role_required(*allowed_roles):
    """Restrict a view strictly to the specified ERP roles and active tenants."""

    def decorator(view_func):
        @wraps(view_func)
        def _wrapped(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return redirect_to_login(request.get_full_path())

            user = request.user
            if user.role not in allowed_roles:
                log_activity(
                    AuditLog.Action.UNAUTHORIZED,
                    f"Unauthorized access attempt to {request.path} by {user.username} ({user.role})",
                    request=request,
                    actor=user,
                    target_type="URL",
                    target_id=request.path,
                )
                return render(
                    request,
                    "errors/403.html",
                    {
                        "error_message": "You do not have permission to access this module with your current role."
                    },
                    status=403,
                )

            if not user.is_platform_owner:
                if not user.institute or user.institute.status != Institute.Status.ACTIVE:
                    raise PermissionDenied("Your institute does not have active ERP access.")

            return view_func(request, *args, **kwargs)

        return _wrapped

    return decorator


def get_tenant_queryset(queryset, user):
    """Always isolate queries to the user's institute unless user is Platform Owner."""
    if user.is_platform_owner:
        return queryset
    if not user.institute_id:
        return queryset.none()
    return queryset.filter(institute_id=user.institute_id)
