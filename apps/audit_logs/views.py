import csv
from django.contrib.auth import get_user_model
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import render

from apps.accounts.decorators import role_required
from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.institutes.models import Institute

User = get_user_model()


@role_required(User.Role.PLATFORM_OWNER)
def owner_audit_logs(request):
    qs = AuditLog.objects.select_related("actor", "institute")
    q = request.GET.get("q", "").strip()
    action = request.GET.get("action", "").strip()
    institute_id = request.GET.get("institute", "").strip()

    if action:
        qs = qs.filter(action=action)
    if institute_id:
        qs = qs.filter(institute_id=institute_id)
    if q:
        qs = qs.filter(
            Q(description__icontains=q)
            | Q(actor__username__icontains=q)
            | Q(actor__email__icontains=q)
            | Q(target_type__icontains=q)
            | Q(ip_address__icontains=q)
        )

    if request.GET.get("export") == "csv":
        log_activity(
            AuditLog.Action.EXPORT,
            "Exported platform audit logs to CSV.",
            request=request,
            target_type="AuditLog",
        )
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="platform_audit_logs.csv"'
        writer = csv.writer(response)
        writer.writerow(["Timestamp", "Action", "Actor", "Institute", "Target", "IP Address", "Description"])
        for entry in qs[:5000]:
            writer.writerow([
                entry.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                entry.get_action_display(),
                entry.actor.username if entry.actor else "System",
                entry.institute.code if entry.institute else "Platform",
                f"{entry.target_type}:{entry.target_id}" if entry.target_type else "",
                entry.ip_address or "",
                entry.description,
            ])
        return response

    paginator = Paginator(qs, 20)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "owner/audit_logs.html",
        {
            "page_obj": page_obj,
            "actions": AuditLog.Action.choices,
            "institutes": Institute.objects.order_by("name").only("id", "name", "code"),
            "q": q,
            "action_filter": action,
            "institute_filter": institute_id,
            "page_title": "Activity & Audit Logs",
        },
    )
