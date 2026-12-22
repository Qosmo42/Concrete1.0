import csv
import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.shortcuts import render
from django.utils import timezone

from apps.accounts.decorators import role_required
from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.institutes.models import Institute, InstituteSubscription

User = get_user_model()


@role_required(User.Role.PLATFORM_OWNER)
def owner_reports(request):
    now = timezone.now()
    six_months_ago = now - timedelta(days=180)

    monthly_qs = (
        Institute.objects.filter(created_at__gte=six_months_ago)
        .annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(count=Count("id"))
        .order_by("month")
    )
    monthly_labels = [row["month"].strftime("%b %Y") for row in monthly_qs]
    monthly_counts = [row["count"] for row in monthly_qs]

    by_type_qs = (
        Institute.objects.values("institute_type")
        .annotate(count=Count("id"))
        .order_by("-count")
    )
    type_labels_map = dict(Institute.InstituteType.choices)
    type_labels = [type_labels_map.get(r["institute_type"], r["institute_type"]) for r in by_type_qs]
    type_counts = [r["count"] for r in by_type_qs]

    by_plan_qs = (
        InstituteSubscription.objects.values("plan")
        .annotate(count=Count("id"))
        .order_by("-count")
    )
    plan_labels_map = dict(InstituteSubscription.Plan.choices)
    plan_labels = [plan_labels_map.get(r["plan"], r["plan"]) for r in by_plan_qs]
    plan_counts = [r["count"] for r in by_plan_qs]

    top_institutes = (
        Institute.objects.filter(status=Institute.Status.ACTIVE)
        .annotate(
            student_count=Count("users", filter=Q(users__role=User.Role.STUDENT), distinct=True),
            faculty_count=Count("users", filter=Q(users__role=User.Role.FACULTY), distinct=True),
            department_count=Count("departments", distinct=True),
        )
        .order_by("-student_count", "name")[:10]
    )

    if request.GET.get("export") == "csv":
        log_activity(
            AuditLog.Action.EXPORT,
            "Exported platform summary report to CSV.",
            request=request,
            target_type="Report",
        )
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="platform_report.csv"'
        writer = csv.writer(response)
        writer.writerow(["Institute", "Code", "Status", "Departments", "Faculty", "Students"])
        for inst in Institute.objects.annotate(
            student_count=Count("users", filter=Q(users__role=User.Role.STUDENT), distinct=True),
            faculty_count=Count("users", filter=Q(users__role=User.Role.FACULTY), distinct=True),
            department_count=Count("departments", distinct=True),
        ).order_by("name"):
            writer.writerow([
                inst.name,
                inst.code,
                inst.get_status_display(),
                inst.department_count,
                inst.faculty_count,
                inst.student_count,
            ])
        return response

    summary = {
        "total_institutes": Institute.objects.count(),
        "active_institutes": Institute.objects.filter(status=Institute.Status.ACTIVE).count(),
        "pending_institutes": Institute.objects.filter(status=Institute.Status.PENDING).count(),
        "suspended_institutes": Institute.objects.filter(status=Institute.Status.SUSPENDED).count(),
        "rejected_institutes": Institute.objects.filter(status=Institute.Status.REJECTED).count(),
        "total_students": User.objects.filter(role=User.Role.STUDENT).count(),
        "total_faculty": User.objects.filter(role=User.Role.FACULTY).count(),
        "total_users": User.objects.count(),
    }

    return render(
        request,
        "owner/reports.html",
        {
            "summary": summary,
            "top_institutes": top_institutes,
            "monthly_labels_json": json.dumps(monthly_labels),
            "monthly_counts_json": json.dumps(monthly_counts),
            "type_labels_json": json.dumps(type_labels),
            "type_counts_json": json.dumps(type_counts),
            "plan_labels_json": json.dumps(plan_labels),
            "plan_counts_json": json.dumps(plan_counts),
            "page_title": "Platform Reports",
        },
    )
