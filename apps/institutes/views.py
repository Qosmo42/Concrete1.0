import csv
from datetime import timedelta

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.http import FileResponse, Http404, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.accounts.decorators import role_required
from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.institutes.forms import (
    InstituteProfileForm,
    InstituteSubscriptionForm,
    PlatformSettingForm,
)
from apps.institutes.models import (
    Institute,
    InstituteRegistrationRequest,
    InstituteSubscription,
    PlatformSetting,
)
from apps.notifications.services import notify_user

User = get_user_model()


# ---------------------------------------------------------------------------
# Platform Owner: Institute Requests
# ---------------------------------------------------------------------------

@role_required(User.Role.PLATFORM_OWNER)
def owner_requests_list(request):
    qs = InstituteRegistrationRequest.objects.select_related(
        "institute", "submitted_by", "reviewed_by"
    )
    q = request.GET.get("q", "").strip()
    decision = request.GET.get("status", "pending").strip()
    sort = request.GET.get("sort", "-submitted_at")

    if decision and decision != "all":
        qs = qs.filter(decision=decision)
    if q:
        qs = qs.filter(
            Q(institute__name__icontains=q)
            | Q(institute__code__icontains=q)
            | Q(institute__official_email__icontains=q)
            | Q(submitted_by__first_name__icontains=q)
            | Q(submitted_by__last_name__icontains=q)
            | Q(submitted_by__email__icontains=q)
        )

    allowed_sorts = {
        "submitted_at", "-submitted_at", "institute__name", "-institute__name", "decision", "-decision"
    }
    if sort not in allowed_sorts:
        sort = "-submitted_at"
    qs = qs.order_by(sort)

    if request.GET.get("export") == "csv":
        return _export_requests_csv(request, qs)

    counts = {
        "all": InstituteRegistrationRequest.objects.count(),
        "pending": InstituteRegistrationRequest.objects.filter(decision="pending").count(),
        "approved": InstituteRegistrationRequest.objects.filter(decision="approved").count(),
        "rejected": InstituteRegistrationRequest.objects.filter(decision="rejected").count(),
    }

    paginator = Paginator(qs, 10)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "owner/requests_list.html",
        {
            "page_obj": page_obj,
            "counts": counts,
            "q": q,
            "status_filter": decision,
            "sort": sort,
            "page_title": "Institute Requests",
        },
    )


@role_required(User.Role.PLATFORM_OWNER)
def owner_request_detail(request, pk):
    reg_request = get_object_or_404(
        InstituteRegistrationRequest.objects.select_related(
            "institute", "submitted_by", "reviewed_by", "institute__subscription"
        ),
        pk=pk,
    )
    return render(
        request,
        "owner/request_detail.html",
        {
            "reg_request": reg_request,
            "institute": reg_request.institute,
            "page_title": f"Review: {reg_request.institute.name}",
        },
    )


@role_required(User.Role.PLATFORM_OWNER)
@require_POST
def owner_approve_request(request, pk):
    reg_request = get_object_or_404(
        InstituteRegistrationRequest.objects.select_related("institute", "submitted_by"),
        pk=pk,
    )
    institute = reg_request.institute
    notes = request.POST.get("notes", "").strip()

    if reg_request.decision == InstituteRegistrationRequest.Decision.APPROVED:
        messages.info(request, f"{institute.name} is already approved.")
        return redirect("institutes:owner_request_detail", pk=pk)

    now = timezone.now()
    institute.status = Institute.Status.ACTIVE
    institute.rejection_reason = ""
    institute.suspension_reason = ""
    institute.reviewed_by = request.user
    institute.reviewed_at = now
    institute.suspended_at = None
    institute.save()

    reg_request.decision = InstituteRegistrationRequest.Decision.APPROVED
    reg_request.reviewer_notes = notes
    reg_request.reviewed_by = request.user
    reg_request.reviewed_at = now
    reg_request.save()

    platform_settings = PlatformSetting.get_solo()
    sub = InstituteSubscription.create_default_for(
        institute, trial_days=platform_settings.default_trial_days
    )
    if sub.status in (InstituteSubscription.BillingStatus.CANCELLED, InstituteSubscription.BillingStatus.EXPIRED):
        sub.status = InstituteSubscription.BillingStatus.ACTIVE
        sub.end_date = timezone.localdate() + timedelta(days=platform_settings.default_trial_days)
        sub.save()

    if institute.director:
        notify_user(
            recipient=institute.director,
            title="Institute Approved — Welcome to EduSphere ERP!",
            message=(
                f"Congratulations! Your institute '{institute.name}' ({institute.code}) "
                f"has been approved. You now have full access to your Director General dashboard."
            ),
            category="success",
            link_url=reverse("dashboards:super_admin"),
            institute=institute,
        )

    log_activity(
        AuditLog.Action.APPROVE,
        f"Approved institute registration: {institute.name} ({institute.code})."
        + (f" Notes: {notes}" if notes else ""),
        request=request,
        institute=institute,
        target_type="Institute",
        target_id=institute.pk,
    )
    messages.success(request, f"'{institute.name}' has been approved and activated.")
    next_url = request.POST.get("next")
    if next_url and next_url.startswith("/"):
        return redirect(next_url)
    return redirect("institutes:owner_requests_list")


@role_required(User.Role.PLATFORM_OWNER)
@require_POST
def owner_reject_request(request, pk):
    reg_request = get_object_or_404(
        InstituteRegistrationRequest.objects.select_related("institute", "submitted_by"),
        pk=pk,
    )
    institute = reg_request.institute
    reason = request.POST.get("reason", "").strip()
    if not reason:
        messages.error(request, "Please provide a clear reason for rejecting the registration.")
        return redirect(request.POST.get("next") or reverse("institutes:owner_request_detail", args=[pk]))

    now = timezone.now()
    institute.status = Institute.Status.REJECTED
    institute.rejection_reason = reason
    institute.reviewed_by = request.user
    institute.reviewed_at = now
    institute.save()

    reg_request.decision = InstituteRegistrationRequest.Decision.REJECTED
    reg_request.reviewer_notes = reason
    reg_request.reviewed_by = request.user
    reg_request.reviewed_at = now
    reg_request.save()

    log_activity(
        AuditLog.Action.REJECT,
        f"Rejected institute registration: {institute.name} ({institute.code}). Reason: {reason}",
        request=request,
        institute=institute,
        target_type="Institute",
        target_id=institute.pk,
    )
    messages.warning(request, f"'{institute.name}' registration has been rejected.")
    next_url = request.POST.get("next")
    if next_url and next_url.startswith("/"):
        return redirect(next_url)
    return redirect("institutes:owner_requests_list")


# ---------------------------------------------------------------------------
# Platform Owner: All / Active / Suspended Institutes
# ---------------------------------------------------------------------------

def _render_institutes_list(request, forced_status=None, page_title="All Institutes"):
    qs = Institute.objects.select_related("director", "subscription").annotate(
        total_users=Count("users", distinct=True),
        total_departments=Count("departments", distinct=True),
        total_students=Count("users", filter=Q(users__role=User.Role.STUDENT), distinct=True),
        total_faculty=Count("users", filter=Q(users__role=User.Role.FACULTY), distinct=True),
    )

    q = request.GET.get("q", "").strip()
    status_filter = forced_status or request.GET.get("status", "all").strip()
    type_filter = request.GET.get("type", "").strip()
    sort = request.GET.get("sort", "-created_at")

    if status_filter and status_filter != "all":
        qs = qs.filter(status=status_filter)
    if type_filter:
        qs = qs.filter(institute_type=type_filter)
    if q:
        qs = qs.filter(
            Q(name__icontains=q)
            | Q(code__icontains=q)
            | Q(official_email__icontains=q)
            | Q(city__icontains=q)
            | Q(director__first_name__icontains=q)
            | Q(director__last_name__icontains=q)
        )

    allowed_sorts = {"name", "-name", "created_at", "-created_at", "code", "-code", "status", "-status"}
    if sort not in allowed_sorts:
        sort = "-created_at"
    qs = qs.order_by(sort)

    if request.GET.get("export") == "csv":
        return _export_institutes_csv(request, qs)

    paginator = Paginator(qs, 10)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "owner/institutes_list.html",
        {
            "page_obj": page_obj,
            "q": q,
            "status_filter": status_filter,
            "forced_status": forced_status,
            "type_filter": type_filter,
            "institute_types": Institute.InstituteType.choices,
            "sort": sort,
            "page_title": page_title,
        },
    )


@role_required(User.Role.PLATFORM_OWNER)
def owner_all_institutes(request):
    return _render_institutes_list(request, forced_status=None, page_title="All Institutes")


@role_required(User.Role.PLATFORM_OWNER)
def owner_active_institutes(request):
    return _render_institutes_list(request, forced_status=Institute.Status.ACTIVE, page_title="Active Institutes")


@role_required(User.Role.PLATFORM_OWNER)
def owner_suspended_institutes(request):
    return _render_institutes_list(request, forced_status=Institute.Status.SUSPENDED, page_title="Suspended Institutes")


@role_required(User.Role.PLATFORM_OWNER)
def owner_institute_detail(request, pk):
    institute = get_object_or_404(
        Institute.objects.select_related("director", "reviewed_by", "subscription"),
        pk=pk,
    )
    sub = InstituteSubscription.create_default_for(institute)
    sub_form = InstituteSubscriptionForm(instance=sub)

    if request.method == "POST" and request.POST.get("form_type") == "subscription":
        sub_form = InstituteSubscriptionForm(request.POST, instance=sub)
        if sub_form.is_valid():
            sub_form.save()
            log_activity(
                AuditLog.Action.UPDATE,
                f"Updated subscription for {institute.name}: {sub.get_plan_display()} ({sub.get_status_display()})",
                request=request,
                institute=institute,
                target_type="InstituteSubscription",
                target_id=sub.pk,
            )
            messages.success(request, "Subscription details updated successfully.")
            return redirect("institutes:owner_institute_detail", pk=institute.pk)

    role_counts = {
        "total_users": institute.users.count(),
        "departments": institute.departments.count(),
        "principals": institute.users.filter(role=User.Role.PRINCIPAL).count(),
        "hods": institute.users.filter(role=User.Role.HOD).count(),
        "faculty": institute.users.filter(role=User.Role.FACULTY).count(),
        "students": institute.users.filter(role=User.Role.STUDENT).count(),
    }
    recent_logs = AuditLog.objects.filter(institute=institute).select_related("actor")[:10]
    admin_users = institute.users.filter(role__in=[User.Role.SUPER_ADMIN, User.Role.PRINCIPAL])

    return render(
        request,
        "owner/institute_detail.html",
        {
            "institute": institute,
            "subscription": sub,
            "sub_form": sub_form,
            "role_counts": role_counts,
            "recent_logs": recent_logs,
            "admin_users": admin_users,
            "page_title": institute.name,
        },
    )


@role_required(User.Role.PLATFORM_OWNER)
@require_POST
def owner_suspend_institute(request, pk):
    institute = get_object_or_404(Institute, pk=pk)
    reason = request.POST.get("reason", "").strip()
    if not reason:
        reason = "Suspended by Platform Owner."

    institute.status = Institute.Status.SUSPENDED
    institute.suspension_reason = reason
    institute.suspended_at = timezone.now()
    institute.save(update_fields=["status", "suspension_reason", "suspended_at", "updated_at"])

    log_activity(
        AuditLog.Action.SUSPEND,
        f"Suspended institute: {institute.name} ({institute.code}). Reason: {reason}",
        request=request,
        institute=institute,
        target_type="Institute",
        target_id=institute.pk,
    )
    messages.warning(
        request,
        f"'{institute.name}' has been suspended. All active user sessions are immediately blocked.",
    )
    return redirect(request.POST.get("next") or reverse("institutes:owner_institute_detail", args=[pk]))


@role_required(User.Role.PLATFORM_OWNER)
@require_POST
def owner_reactivate_institute(request, pk):
    institute = get_object_or_404(Institute, pk=pk)
    institute.status = Institute.Status.ACTIVE
    institute.suspension_reason = ""
    institute.suspended_at = None
    institute.save(update_fields=["status", "suspension_reason", "suspended_at", "updated_at"])

    if institute.director:
        notify_user(
            recipient=institute.director,
            title="Institute Access Reactivated",
            message=f"Access to '{institute.name}' has been restored by the Platform Owner.",
            category="success",
            link_url=reverse("dashboards:super_admin"),
            institute=institute,
        )

    log_activity(
        AuditLog.Action.REACTIVATE,
        f"Reactivated institute: {institute.name} ({institute.code}).",
        request=request,
        institute=institute,
        target_type="Institute",
        target_id=institute.pk,
    )
    messages.success(request, f"'{institute.name}' has been reactivated.")
    return redirect(request.POST.get("next") or reverse("institutes:owner_institute_detail", args=[pk]))


@role_required(User.Role.PLATFORM_OWNER)
@require_POST
def owner_toggle_admin_user(request, institute_pk, user_pk):
    institute = get_object_or_404(Institute, pk=institute_pk)
    target_user = get_object_or_404(
        User,
        pk=user_pk,
        institute=institute,
        role__in=[User.Role.SUPER_ADMIN, User.Role.PRINCIPAL],
    )
    target_user.is_active = not target_user.is_active
    target_user.save(update_fields=["is_active"])
    state = "activated" if target_user.is_active else "deactivated"
    log_activity(
        AuditLog.Action.UPDATE,
        f"{state.title()} institute admin account '{target_user.username}' for {institute.name}",
        request=request,
        institute=institute,
        target_type="User",
        target_id=target_user.pk,
    )
    messages.success(request, f"Account '{target_user.username}' has been {state}.")
    return redirect("institutes:owner_institute_detail", pk=institute.pk)


# ---------------------------------------------------------------------------
# Platform Owner: Subscriptions & Settings
# ---------------------------------------------------------------------------

@role_required(User.Role.PLATFORM_OWNER)
def owner_subscriptions(request):
    # Ensure all institutes have a subscription record
    for inst in Institute.objects.filter(subscription__isnull=True):
        InstituteSubscription.create_default_for(inst)

    qs = InstituteSubscription.objects.select_related("institute")
    q = request.GET.get("q", "").strip()
    plan = request.GET.get("plan", "").strip()
    status = request.GET.get("status", "").strip()

    if q:
        qs = qs.filter(Q(institute__name__icontains=q) | Q(institute__code__icontains=q))
    if plan:
        qs = qs.filter(plan=plan)
    if status:
        qs = qs.filter(status=status)

    summary = {
        "total": InstituteSubscription.objects.count(),
        "active": InstituteSubscription.objects.filter(status="active").count(),
        "trialing": InstituteSubscription.objects.filter(status="trialing").count(),
        "expired_or_due": InstituteSubscription.objects.filter(status__in=["past_due", "expired", "cancelled"]).count(),
    }

    paginator = Paginator(qs, 12)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "owner/subscriptions.html",
        {
            "page_obj": page_obj,
            "summary": summary,
            "q": q,
            "plan_filter": plan,
            "status_filter": status,
            "plan_choices": InstituteSubscription.Plan.choices,
            "status_choices": InstituteSubscription.BillingStatus.choices,
            "page_title": "Subscription Management",
        },
    )


@role_required(User.Role.PLATFORM_OWNER)
def owner_settings(request):
    setting = PlatformSetting.get_solo()
    form = PlatformSettingForm(request.POST or None, instance=setting)
    if request.method == "POST" and form.is_valid():
        form.save()
        log_activity(
            AuditLog.Action.SETTINGS,
            "Updated global platform settings.",
            request=request,
            target_type="PlatformSetting",
            target_id=setting.pk,
        )
        messages.success(request, "Platform settings saved successfully.")
        return redirect("institutes:owner_settings")

    return render(
        request,
        "owner/settings.html",
        {"form": form, "setting": setting, "page_title": "Platform Settings"},
    )


# ---------------------------------------------------------------------------
# Authorized Supporting Document Download
# ---------------------------------------------------------------------------

def download_supporting_document(request, pk):
    if not request.user.is_authenticated:
        return redirect("accounts:login")

    institute = get_object_or_404(Institute, pk=pk)
    allowed = request.user.is_platform_owner or (
        request.user.is_super_admin and request.user.institute_id == institute.pk
    )
    if not allowed:
        log_activity(
            AuditLog.Action.UNAUTHORIZED,
            f"Unauthorized document download attempt for {institute.name} by {request.user.username}",
            request=request,
            target_type="Institute",
            target_id=institute.pk,
        )
        return render(request, "errors/403.html", status=403)

    if not institute.supporting_document:
        raise Http404("No supporting document uploaded for this institute.")

    try:
        return FileResponse(
            institute.supporting_document.open("rb"),
            as_attachment=True,
            filename=institute.document_filename,
        )
    except FileNotFoundError:
        raise Http404("Document file not found on disk.")


# ---------------------------------------------------------------------------
# Director General: Own Institute Profile
# ---------------------------------------------------------------------------

@role_required(User.Role.SUPER_ADMIN)
def institute_profile_view(request):
    institute = request.user.institute
    form = InstituteProfileForm(request.POST or None, request.FILES or None, instance=institute)
    if request.method == "POST" and form.is_valid():
        form.save()
        log_activity(
            AuditLog.Action.UPDATE,
            f"Updated institute profile for {institute.name}",
            request=request,
            institute=institute,
            target_type="Institute",
            target_id=institute.pk,
        )
        messages.success(request, "Institute profile updated successfully.")
        return redirect("institutes:institute_profile")

    return render(
        request,
        "super_admin/institute_profile.html",
        {"form": form, "institute": institute, "page_title": "Institute Profile"},
    )


# ---------------------------------------------------------------------------
# CSV Export Helpers
# ---------------------------------------------------------------------------

def _export_requests_csv(request, qs):
    log_activity(
        AuditLog.Action.EXPORT,
        "Exported institute registration requests to CSV.",
        request=request,
        target_type="InstituteRegistrationRequest",
    )
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="institute_requests.csv"'
    writer = csv.writer(response)
    writer.writerow(["Institute Name", "Code", "Director", "Contact Email", "Submitted Date", "Status", "Notes"])
    for req in qs:
        writer.writerow([
            req.institute.name,
            req.institute.code,
            req.submitted_by.full_name if req.submitted_by else "",
            req.institute.official_email,
            req.submitted_at.strftime("%Y-%m-%d %H:%M"),
            req.get_decision_display(),
            req.reviewer_notes,
        ])
    return response


def _export_institutes_csv(request, qs):
    log_activity(
        AuditLog.Action.EXPORT,
        "Exported institutes directory to CSV.",
        request=request,
        target_type="Institute",
    )
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="institutes.csv"'
    writer = csv.writer(response)
    writer.writerow(["Name", "Code", "Type", "Affiliation", "Official Email", "Phone", "Status", "Created At"])
    for inst in qs:
        writer.writerow([
            inst.name,
            inst.code,
            inst.get_institute_type_display(),
            inst.university_affiliation,
            inst.official_email,
            inst.contact_number,
            inst.get_status_display(),
            inst.created_at.strftime("%Y-%m-%d"),
        ])
    return response
