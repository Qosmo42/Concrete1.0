from django.contrib import messages
from django.contrib.auth import get_user_model
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from apps.academics.models import AcademicSession, Course
from apps.accounts.decorators import get_tenant_queryset, role_required
from apps.accounts.forms import InstituteUserCreateForm, StyledFormMixin
from apps.audit_logs.models import AuditLog
from apps.audit_logs.services import log_activity
from apps.departments.models import Department
from apps.faculty.models import FacultyProfile
from apps.notices.models import Notice
from apps.students.models import StudentProfile
from django import forms

User = get_user_model()


class DepartmentForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = Department
        fields = ["name", "code", "hod", "description", "is_active"]

    def __init__(self, *args, institute=None, **kwargs):
        super().__init__(*args, **kwargs)
        if institute:
            self.fields["hod"].queryset = User.objects.filter(
                institute=institute, role__in=[User.Role.HOD, User.Role.FACULTY], is_active=True
            )
        self._apply_widget_styles()


class CourseForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = Course
        fields = ["department", "name", "code", "duration_years", "total_semesters", "is_active"]

    def __init__(self, *args, institute=None, **kwargs):
        super().__init__(*args, **kwargs)
        if institute:
            self.fields["department"].queryset = Department.objects.filter(institute=institute, is_active=True)
        self._apply_widget_styles()


class AcademicSessionForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = AcademicSession
        fields = ["name", "start_date", "end_date", "is_current"]
        widgets = {
            "start_date": forms.DateInput(attrs={"type": "date"}),
            "end_date": forms.DateInput(attrs={"type": "date"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()


class NoticeForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = Notice
        fields = ["title", "audience", "department", "content", "is_pinned"]

    def __init__(self, *args, institute=None, **kwargs):
        super().__init__(*args, **kwargs)
        if institute:
            self.fields["department"].queryset = Department.objects.filter(institute=institute, is_active=True)
        self._apply_widget_styles()


# ---------------------------------------------------------------------------
# Super Admin: Users (Principal / HOD / Faculty / Student)
# ---------------------------------------------------------------------------

@role_required(User.Role.SUPER_ADMIN, User.Role.PRINCIPAL)
def institute_users_list(request):
    institute = request.user.institute
    role_filter = request.GET.get("role", "all").strip()
    q = request.GET.get("q", "").strip()

    qs = get_tenant_queryset(User.objects.select_related("department"), request.user)
    if role_filter and role_filter != "all":
        qs = qs.filter(role=role_filter)
    if q:
        qs = qs.filter(
            Q(first_name__icontains=q)
            | Q(last_name__icontains=q)
            | Q(username__icontains=q)
            | Q(email__icontains=q)
        )

    allowed_create_roles = [User.Role.PRINCIPAL, User.Role.HOD, User.Role.FACULTY, User.Role.STUDENT]
    if request.user.is_principal:
        allowed_create_roles = [User.Role.HOD, User.Role.FACULTY, User.Role.STUDENT]

    create_form = InstituteUserCreateForm(institute=institute, allowed_roles=allowed_create_roles)
    if request.method == "POST":
        create_form = InstituteUserCreateForm(
            request.POST, institute=institute, allowed_roles=allowed_create_roles
        )
        if create_form.is_valid():
            with transaction.atomic():
                new_user = create_form.save(commit=False)
                new_user.institute = institute
                new_user.email = create_form.cleaned_data["email"]
                new_user.set_password(create_form.cleaned_data["password"])
                new_user.save()

                if new_user.role in (User.Role.FACULTY, User.Role.HOD):
                    FacultyProfile.objects.get_or_create(
                        user=new_user,
                        defaults={
                            "institute": institute,
                            "department": new_user.department,
                            "employee_id": f"EMP-{new_user.pk:04d}",
                        },
                    )
                elif new_user.role == User.Role.STUDENT:
                    StudentProfile.objects.get_or_create(
                        user=new_user,
                        defaults={
                            "institute": institute,
                            "department": new_user.department,
                            "enrollment_number": f"{institute.code}-STU-{new_user.pk:04d}",
                        },
                    )

                log_activity(
                    AuditLog.Action.CREATE,
                    f"Created {new_user.get_role_display()} account: {new_user.username}",
                    request=request,
                    institute=institute,
                    target_type="User",
                    target_id=new_user.pk,
                )
            messages.success(request, f"Account '{new_user.full_name}' created successfully.")
            return redirect("dashboards:institute_users")

    paginator = Paginator(qs.order_by("-date_joined"), 12)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "super_admin/users_list.html",
        {
            "page_obj": page_obj,
            "create_form": create_form,
            "q": q,
            "role_filter": role_filter,
            "role_choices": [
                (r, lbl) for r, lbl in User.Role.choices if r != User.Role.PLATFORM_OWNER
            ],
            "page_title": "User Management",
        },
    )


@role_required(User.Role.SUPER_ADMIN)
@require_POST
def toggle_institute_user(request, pk):
    target = get_object_or_404(
        get_tenant_queryset(User.objects.all(), request.user).exclude(pk=request.user.pk),
        pk=pk,
    )
    target.is_active = not target.is_active
    target.save(update_fields=["is_active"])
    state = "activated" if target.is_active else "deactivated"
    log_activity(
        AuditLog.Action.UPDATE,
        f"{state.title()} user account: {target.username}",
        request=request,
        institute=request.user.institute,
        target_type="User",
        target_id=target.pk,
    )
    messages.success(request, f"User '{target.full_name}' has been {state}.")
    return redirect("dashboards:institute_users")


# ---------------------------------------------------------------------------
# Departments Management
# ---------------------------------------------------------------------------

@role_required(User.Role.SUPER_ADMIN, User.Role.PRINCIPAL)
def institute_departments(request):
    institute = request.user.institute
    form = DepartmentForm(institute=institute)
    if request.method == "POST":
        form = DepartmentForm(request.POST, institute=institute)
        if form.is_valid():
            dept = form.save(commit=False)
            dept.institute = institute
            dept.code = dept.code.strip().upper()
            dept.save()
            if dept.hod:
                dept.hod.department = dept
                dept.hod.role = User.Role.HOD
                dept.hod.save(update_fields=["department", "role"])
            log_activity(
                AuditLog.Action.CREATE,
                f"Created department: {dept.name} ({dept.code})",
                request=request,
                institute=institute,
                target_type="Department",
                target_id=dept.pk,
            )
            messages.success(request, f"Department '{dept.name}' created.")
            return redirect("dashboards:institute_departments")

    departments = (
        get_tenant_queryset(Department.objects.select_related("hod"), request.user)
        .annotate(
            faculty_count=Count("faculty_profiles", distinct=True),
            student_count=Count("student_profiles", distinct=True),
            course_count=Count("courses", distinct=True),
        )
        .order_by("name")
    )
    return render(
        request,
        "super_admin/departments.html",
        {"departments": departments, "form": form, "page_title": "Departments"},
    )


# ---------------------------------------------------------------------------
# Courses & Academic Sessions
# ---------------------------------------------------------------------------

@role_required(User.Role.SUPER_ADMIN, User.Role.PRINCIPAL)
def institute_courses(request):
    institute = request.user.institute
    form = CourseForm(institute=institute)
    if request.method == "POST":
        form = CourseForm(request.POST, institute=institute)
        if form.is_valid():
            course = form.save(commit=False)
            course.institute = institute
            course.code = course.code.strip().upper()
            course.save()
            log_activity(
                AuditLog.Action.CREATE,
                f"Created course: {course.name} ({course.code})",
                request=request,
                institute=institute,
                target_type="Course",
                target_id=course.pk,
            )
            messages.success(request, f"Course '{course.name}' added.")
            return redirect("dashboards:institute_courses")

    courses = get_tenant_queryset(Course.objects.select_related("department"), request.user).order_by("name")
    return render(
        request,
        "super_admin/courses.html",
        {"courses": courses, "form": form, "page_title": "Courses"},
    )


@role_required(User.Role.SUPER_ADMIN)
def institute_sessions(request):
    institute = request.user.institute
    form = AcademicSessionForm()
    if request.method == "POST":
        form = AcademicSessionForm(request.POST)
        if form.is_valid():
            session = form.save(commit=False)
            session.institute = institute
            if session.is_current:
                AcademicSession.objects.filter(institute=institute, is_current=True).update(is_current=False)
            session.save()
            log_activity(
                AuditLog.Action.CREATE,
                f"Created academic session: {session.name}",
                request=request,
                institute=institute,
                target_type="AcademicSession",
                target_id=session.pk,
            )
            messages.success(request, f"Academic session '{session.name}' added.")
            return redirect("dashboards:institute_sessions")

    sessions = get_tenant_queryset(AcademicSession.objects.all(), request.user)
    return render(
        request,
        "super_admin/sessions.html",
        {"sessions": sessions, "form": form, "page_title": "Academic Sessions"},
    )


# ---------------------------------------------------------------------------
# Notices
# ---------------------------------------------------------------------------

@role_required(
    User.Role.SUPER_ADMIN,
    User.Role.PRINCIPAL,
    User.Role.HOD,
    User.Role.FACULTY,
    User.Role.STUDENT,
)
def institute_notices(request):
    institute = request.user.institute
    can_publish = request.user.role in (
        User.Role.SUPER_ADMIN,
        User.Role.PRINCIPAL,
        User.Role.HOD,
        User.Role.FACULTY,
    )
    form = NoticeForm(institute=institute) if can_publish else None

    if request.method == "POST" and can_publish:
        form = NoticeForm(request.POST, institute=institute)
        if form.is_valid():
            notice = form.save(commit=False)
            notice.institute = institute
            notice.author = request.user
            notice.save()
            log_activity(
                AuditLog.Action.CREATE,
                f"Published notice: {notice.title}",
                request=request,
                institute=institute,
                target_type="Notice",
                target_id=notice.pk,
            )
            messages.success(request, "Notice published successfully.")
            return redirect("dashboards:institute_notices")

    notices = get_tenant_queryset(Notice.objects.select_related("author", "department"), request.user)
    if request.user.is_student:
        notices = notices.filter(
            Q(audience__in=[Notice.Audience.ALL, Notice.Audience.STUDENTS])
            | Q(department=request.user.department)
        )
    elif request.user.is_faculty:
        notices = notices.filter(
            Q(audience__in=[Notice.Audience.ALL, Notice.Audience.FACULTY])
            | Q(department=request.user.department)
        )

    paginator = Paginator(notices, 10)
    page_obj = paginator.get_page(request.GET.get("page"))

    return render(
        request,
        "super_admin/notices.html",
        {
            "page_obj": page_obj,
            "form": form,
            "can_publish": can_publish,
            "page_title": "Notices & Announcements",
        },
    )
