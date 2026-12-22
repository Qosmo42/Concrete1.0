from datetime import timedelta

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone

from apps.accounts.forms import LoginForm, ProfileUpdateForm, StyledPasswordChangeForm
from apps.accounts.models import LoginAttempt
from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import get_client_ip, log_activity
from apps.institutes.forms import InstituteRegistrationForm
from apps.institutes.models import (
    Institute,
    InstituteRegistrationRequest,
    InstituteSubscription,
    PlatformSetting,
)
from apps.notifications.services import notify_platform_owners

User = get_user_model()


def _is_rate_limited(identifier, ip_address):
    max_attempts = getattr(settings, "LOGIN_RATE_LIMIT_ATTEMPTS", 5)
    window_seconds = getattr(settings, "LOGIN_RATE_LIMIT_WINDOW_SECONDS", 600)
    cutoff = timezone.now() - timedelta(seconds=window_seconds)
    recent_failures = LoginAttempt.objects.filter(
        identifier__iexact=identifier,
        ip_address=ip_address,
        was_successful=False,
        attempted_at__gte=cutoff,
    ).count()
    return recent_failures >= max_attempts


def login_view(request):
    if request.user.is_authenticated:
        return redirect("dashboards:redirect")

    form = LoginForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        identifier = form.cleaned_data["identifier"].strip()
        password = form.cleaned_data["password"]
        remember_me = form.cleaned_data["remember_me"]
        ip = get_client_ip(request)

        if _is_rate_limited(identifier, ip):
            log_activity(
                AuditLog.Action.LOGIN_BLOCKED,
                f"Rate-limited login attempt for '{identifier}' from {ip}",
                request=request,
                target_type="Auth",
                target_id=identifier,
            )
            messages.error(
                request,
                "Too many failed login attempts. Please wait 10 minutes before trying again.",
            )
            return render(request, "authentication/login.html", {"form": form}, status=429)

        user = authenticate(request, username=identifier, password=password)
        if user is None:
            LoginAttempt.objects.create(
                identifier=identifier,
                ip_address=ip,
                was_successful=False,
            )
            log_activity(
                AuditLog.Action.LOGIN_FAILED,
                f"Failed login attempt for '{identifier}'",
                request=request,
                target_type="Auth",
                target_id=identifier,
            )
            messages.error(request, "Invalid username/email or password. Please try again.")
            return render(request, "authentication/login.html", {"form": form}, status=401)

        # Enforce institute approval & active status before establishing session
        if not user.is_platform_owner:
            institute = user.institute
            if institute is None or institute.status != Institute.Status.ACTIVE:
                status = institute.status if institute else "missing"
                reason = ""
                if institute:
                    if status == Institute.Status.PENDING:
                        messages.warning(
                            request,
                            "Your institute registration is still under review. You will receive access after Platform Owner approval.",
                        )
                    elif status == Institute.Status.REJECTED:
                        reason = f" Reason: {institute.rejection_reason}" if institute.rejection_reason else ""
                        messages.error(
                            request,
                            f"Your institute registration was rejected.{reason}",
                        )
                    elif status == Institute.Status.SUSPENDED:
                        reason = f" Reason: {institute.suspension_reason}" if institute.suspension_reason else ""
                        messages.error(
                            request,
                            f"Your institute has been suspended.{reason} Please contact platform support.",
                        )
                else:
                    messages.error(request, "Your account is not linked to an active institute.")
                log_activity(
                    AuditLog.Action.LOGIN_BLOCKED,
                    f"Blocked login for {user.username} — institute status: {status}",
                    request=request,
                    actor=user,
                    institute=institute,
                    target_type="Institute",
                    target_id=institute.pk if institute else "",
                )
                return render(request, "authentication/login.html", {"form": form}, status=403)

        LoginAttempt.objects.create(
            identifier=identifier,
            ip_address=ip,
            was_successful=True,
        )
        login(request, user)
        if not remember_me:
            request.session.set_expiry(0)
        else:
            request.session.set_expiry(settings.SESSION_COOKIE_AGE)

        log_activity(
            AuditLog.Action.LOGIN,
            f"User {user.username} ({user.get_role_display()}) logged in successfully.",
            request=request,
            actor=user,
            target_type="User",
            target_id=user.pk,
        )
        messages.success(request, f"Welcome back, {user.full_name}!")

        next_url = request.GET.get("next") or request.POST.get("next")
        if next_url and next_url.startswith("/") and not next_url.startswith("//"):
            return redirect(next_url)
        return redirect("dashboards:redirect")

    return render(request, "authentication/login.html", {"form": form})


@login_required
def logout_view(request):
    if request.method == "POST":
        user = request.user
        log_activity(
            AuditLog.Action.LOGOUT,
            f"User {user.username} logged out.",
            request=request,
            actor=user,
            target_type="User",
            target_id=user.pk,
        )
        logout(request)
        messages.info(request, "You have been securely logged out.")
    return redirect("accounts:login")


def register_institute_view(request):
    if request.user.is_authenticated:
        return redirect("dashboards:redirect")

    platform_settings = PlatformSetting.get_solo()
    if not platform_settings.allow_new_registrations:
        return render(
            request,
            "authentication/register_closed.html",
            {"platform_settings": platform_settings},
        )

    form = InstituteRegistrationForm(request.POST or None, request.FILES or None)
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        full_name = data["director_full_name"].strip()
        name_parts = full_name.split(" ", 1)
        first_name = name_parts[0]
        last_name = name_parts[1] if len(name_parts) > 1 else ""

        with transaction.atomic():
            institute = Institute.objects.create(
                name=data["institute_name"].strip(),
                institute_type=data["institute_type"],
                code=data["institute_code"],
                university_affiliation=data["university_affiliation"].strip(),
                registration_number=data["registration_number"],
                official_email=data["official_email"],
                contact_number=data["contact_number"].strip(),
                city=data.get("city", "").strip(),
                state=data.get("state", "").strip(),
                address=data["address"].strip(),
                supporting_document=data.get("supporting_document"),
                status=Institute.Status.PENDING,
            )

            director = User.objects.create_user(
                username=data["director_username"],
                email=data["director_email"],
                password=data["password"],
                first_name=first_name,
                last_name=last_name,
                role=User.Role.SUPER_ADMIN,
                institute=institute,
                designation="Director General",
                phone=data["contact_number"].strip(),
                is_active=True,
            )

            institute.director = director
            institute.save(update_fields=["director"])

            reg_request = InstituteRegistrationRequest.objects.create(
                institute=institute,
                submitted_by=director,
                decision=InstituteRegistrationRequest.Decision.PENDING,
            )

            InstituteSubscription.create_default_for(
                institute, trial_days=platform_settings.default_trial_days
            )

            request_url = reverse("institutes:owner_request_detail", args=[reg_request.pk])
            notify_platform_owners(
                title=f"New Institute Registration: {institute.name}",
                message=(
                    f"{director.full_name} submitted a registration request for "
                    f"{institute.name} ({institute.code})."
                ),
                category="registration",
                link_url=request_url,
                institute=institute,
            )

            log_activity(
                AuditLog.Action.REGISTER,
                f"New institute registration submitted: {institute.name} ({institute.code}) by {director.full_name}",
                request=request,
                actor=director,
                institute=institute,
                target_type="Institute",
                target_id=institute.pk,
            )

        request.session["last_registered_institute"] = {
            "name": institute.name,
            "code": institute.code,
            "email": institute.official_email,
            "director": director.full_name,
        }
        return redirect("accounts:registration_success")

    return render(
        request,
        "authentication/register_institute.html",
        {"form": form, "platform_settings": platform_settings},
    )


def registration_success_view(request):
    info = request.session.pop("last_registered_institute", None)
    return render(request, "public/registration_success.html", {"info": info})


def access_blocked_view(request):
    status = request.GET.get("status", "suspended")
    reason = request.GET.get("reason", "")
    return render(
        request,
        "authentication/access_blocked.html",
        {"status": status, "reason": reason},
    )


@login_required
def profile_view(request):
    user = request.user
    profile_form = ProfileUpdateForm(instance=user)
    password_form = StyledPasswordChangeForm(user)

    if request.method == "POST":
        action = request.POST.get("form_type")
        if action == "profile":
            profile_form = ProfileUpdateForm(request.POST, request.FILES, instance=user)
            if profile_form.is_valid():
                profile_form.save()
                log_activity(
                    AuditLog.Action.UPDATE,
                    f"Updated profile details for {user.username}",
                    request=request,
                    target_type="User",
                    target_id=user.pk,
                )
                messages.success(request, "Your profile has been updated successfully.")
                return redirect("accounts:profile")
        elif action == "password":
            password_form = StyledPasswordChangeForm(user, request.POST)
            if password_form.is_valid():
                updated_user = password_form.save()
                update_session_auth_hash(request, updated_user)
                log_activity(
                    AuditLog.Action.UPDATE,
                    f"Changed password for {user.username}",
                    request=request,
                    target_type="User",
                    target_id=user.pk,
                )
                messages.success(request, "Your password has been changed securely.")
                return redirect("accounts:profile")

    template = "owner/profile.html" if user.is_platform_owner else "authentication/profile.html"
    return render(
        request,
        template,
        {
            "profile_form": profile_form,
            "password_form": password_form,
            "page_title": "My Profile",
        },
    )
