from apps.audit_logs.models import AuditLog


def get_client_ip(request):
    if not request:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def log_activity(
    action,
    description,
    request=None,
    actor=None,
    institute=None,
    target_type="",
    target_id="",
    metadata=None,
):
    """Create a structured audit log entry safely."""
    resolved_actor = actor
    if resolved_actor is None and request is not None and request.user.is_authenticated:
        resolved_actor = request.user

    resolved_institute = institute
    if resolved_institute is None and resolved_actor is not None:
        resolved_institute = getattr(resolved_actor, "institute", None)

    ua = ""
    if request is not None:
        ua = request.META.get("HTTP_USER_AGENT", "")[:300]

    return AuditLog.objects.create(
        actor=resolved_actor,
        institute=resolved_institute,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id else "",
        description=description,
        metadata=metadata or {},
        ip_address=get_client_ip(request),
        user_agent=ua,
    )
