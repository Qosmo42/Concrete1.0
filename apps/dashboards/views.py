import json
from datetime import timedelta

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncMonth
from django.shortcuts import redirect, render
from django.utils import timezone

from apps.academics.models import AcademicSession, Course, Subject
from apps.accounts.decorators import get_tenant_queryset, role_required
from apps.assignments.models import Assignment
from apps.attendance.models import Attendance
from apps.audit_logs.models import AuditLog
from apps.departments.models import Department
from apps.examinations.models import Examination, Marks
from apps.faculty.models import FacultyProfile, FacultySubjectAssignment
from apps.institutes.models import Institute, InstituteRegistrationRequest
from apps.notices.models import Notice
from apps.students.models import StudentProfile
from apps.timetable.models import TimetableEntry

User = get_user_model()


# ---------------------------------------------------------------------------
# Public SaaS Pages
# ---------------------------------------------------------------------------

def landing_page(request):
    if request.user.is_authenticated:
        return redirect("dashboards:redirect")
    stats = {
        "institutes": Institute.objects.filter(status=Institute.Status.ACTIVE).count(),
        "students": User.objects.filter(role=User.Role.STUDENT).count(),
        "faculty": User.objects.filter(role=User.Role.FACULTY).count(),
        "departments": Department.objects.count(),
    }
    return render(request, "public/landing.html", {"stats": stats})


def about_page(request):
    return render(request, "public/about.html", {"page_title": "About EduSphere ERP"})


def contact_page(request):
    if request.method == "POST":
        name = request.POST.get("name", "").strip()
        email = request.POST.get("email", "").strip()
        message_text = request.POST.get("message", "").strip()
        if name and email and message_text:
            messages.success(
                request,
                "Thank you for reaching out! Our onboarding team will respond shortly.",
            )
            return redirect("dashboards:contact")
        messages.error(request, "Please fill out all required fields.")
    return render(request, "public/contact.html", {"page_title": "Contact Us"})


def privacy_page(request):
    return render(request, "public/privacy.html", {"page_title": "Privacy Policy"})


def terms_page(request):
    return render(request, "public/terms.html", {"page_title": "Terms of Service"})


# ---------------------------------------------------------------------------
# Role-Based Dashboard Redirect
# ---------------------------------------------------------------------------

@login_required
def dashboard_redirect(request):
    return redirect(request.user.get_dashboard_url_name())


# ---------------------------------------------------------------------------
# Global Search (role-scoped & tenant-isolated)
# ---------------------------------------------------------------------------

@login_required
def global_search(request):
    q = request.GET.get("q", "").strip()
    user = request.user
    results = {"institutes": [], "users": [], "departments": [], "courses": [], "notices": []}

    if q:
        if user.is_platform_owner:
            results["institutes"] = Institute.objects.filter(
                Q(name__icontains=q) | Q(code__icontains=q) | Q(official_email__icontains=q)
            )[:10]
            results["users"] = User.objects.filter(
                Q(username__icontains=q) | Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q)
            ).select_related("institute")[:10]
        else:
            results["users"] = get_tenant_queryset(User.objects.all(), user).filter(
                Q(username__icontains=q) | Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q)
            )[:10]
            results["departments"] = get_tenant_queryset(Department.objects.all(), user).filter(
                Q(name__icontains=q) | Q(code__icontains=q)
            )[:10]
            results["courses"] = get_tenant_queryset(Course.objects.all(), user).filter(
                Q(name__icontains=q) | Q(code__icontains=q)
            )[:10]
            results["notices"] = get_tenant_queryset(Notice.objects.all(), user).filter(
                Q(title__icontains=q) | Q(content__icontains=q)
            )[:10]

    return render(
        request,
        "dashboards/search_results.html",
        {"q": q, "results": results, "page_title": "Search Results"},
    )


# ---------------------------------------------------------------------------
# 1. Platform Owner Dashboard
# ---------------------------------------------------------------------------

@role_required(User.Role.PLATFORM_OWNER)
def owner_dashboard(request):
    now = timezone.now()
    today = timezone.localdate()

    total_institutes = Institute.objects.count()
    pending_requests = InstituteRegistrationRequest.objects.filter(
        decision=InstituteRegistrationRequest.Decision.PENDING
    ).count()
    active_institutes = Institute.objects.filter(status=Institute.Status.ACTIVE).count()
    suspended_institutes = Institute.objects.filter(status=Institute.Status.SUSPENDED).count()
    rejected_institutes = Institute.objects.filter(status=Institute.Status.REJECTED).count()
    total_students = User.objects.filter(role=User.Role.STUDENT).count()
    total_faculty = User.objects.filter(role=User.Role.FACULTY).count()

    # Registration Growth Chart (last 6 months, DB-backed)
    months = []
    for i in range(5, -1, -1):
        dt = (today.replace(day=1) - timedelta(days=i * 28)).replace(day=1)
        label = dt.strftime("%b %Y")
        if not any(m[0] == label for m in months):
            months.append((label, dt.year, dt.month))

    # Ensure strictly 6 consecutive months
    months = []
    y, m = today.year, today.month
    for _ in range(6):
        months.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()

    raw_growth = (
        Institute.objects.filter(created_at__gte=now - timedelta(days=200))
        .annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(count=Count("id"))
    )
    growth_map = {(r["month"].year, r["month"].month): r["count"] for r in raw_growth if r["month"]}

    import calendar
    growth_labels = [f"{calendar.month_abbr[m]} {y}" for y, m in months]
    growth_data = [growth_map.get((y, m), 0) for y, m in months]

    recent_requests = InstituteRegistrationRequest.objects.select_related(
        "institute", "submitted_by"
    ).order_by("-submitted_at")[:8]

    recent_activity = AuditLog.objects.select_related("actor", "institute")[:8]

    return render(
        request,
        "owner/dashboard.html",
        {
            "today": today,
            "stats": {
                "total_institutes": total_institutes,
                "pending_requests": pending_requests,
                "active_institutes": active_institutes,
                "suspended_institutes": suspended_institutes,
                "rejected_institutes": rejected_institutes,
                "total_students": total_students,
                "total_faculty": total_faculty,
            },
            "growth_labels_json": json.dumps(growth_labels),
            "growth_data_json": json.dumps(growth_data),
            "status_chart_json": json.dumps([
                active_institutes,
                pending_requests,
                suspended_institutes,
                rejected_institutes,
            ]),
            "recent_requests": recent_requests,
            "recent_activity": recent_activity,
            "page_title": "Platform Overview",
        },
    )


# ---------------------------------------------------------------------------
# 2. Institute Super Admin (Director General) Dashboard
# ---------------------------------------------------------------------------

@role_required(User.Role.SUPER_ADMIN)
def super_admin_dashboard(request):
    institute = request.user.institute
    today = timezone.localdate()

    departments = Department.objects.filter(institute=institute)
    total_departments = departments.count()
    total_faculty = User.objects.filter(institute=institute, role=User.Role.FACULTY).count()
    total_students = User.objects.filter(institute=institute, role=User.Role.STUDENT).count()
    active_courses = Course.objects.filter(institute=institute, is_active=True).count()
    upcoming_exams = Examination.objects.filter(institute=institute, start_date__gte=today).count()

    today_att_qs = Attendance.objects.filter(institute=institute, date=today)
    today_att_total = today_att_qs.count()
    today_att_present = today_att_qs.filter(status__in=[Attendance.Status.PRESENT, Attendance.Status.LATE]).count()
    today_att_pct = round((today_att_present / today_att_total) * 100, 1) if today_att_total else 0

    dept_stats = (
        departments.annotate(
            student_count=Count("student_profiles", distinct=True),
            faculty_count=Count("faculty_profiles", distinct=True),
        )
        .order_by("name")[:6]
    )

    recent_users = User.objects.filter(institute=institute).order_by("-date_joined")[:6]
    recent_notices = Notice.objects.filter(institute=institute)[:5]
    recent_activity = AuditLog.objects.filter(institute=institute).select_related("actor")[:6]

    return render(
        request,
        "super_admin/dashboard.html",
        {
            "institute": institute,
            "today": today,
            "stats": {
                "total_departments": total_departments,
                "total_faculty": total_faculty,
                "total_students": total_students,
                "active_courses": active_courses,
                "today_attendance_pct": today_att_pct,
                "upcoming_exams": upcoming_exams,
            },
            "dept_labels_json": json.dumps([d.code for d in dept_stats]),
            "dept_students_json": json.dumps([d.student_count for d in dept_stats]),
            "dept_faculty_json": json.dumps([d.faculty_count for d in dept_stats]),
            "recent_users": recent_users,
            "recent_notices": recent_notices,
            "recent_activity": recent_activity,
            "page_title": "Director General Dashboard",
        },
    )


# ---------------------------------------------------------------------------
# 3. Principal Dashboard
# ---------------------------------------------------------------------------

@role_required(User.Role.PRINCIPAL)
def principal_dashboard(request):
    institute = request.user.institute
    today = timezone.localdate()

    departments = Department.objects.filter(institute=institute).annotate(
        student_count=Count("student_profiles", distinct=True),
        faculty_count=Count("faculty_profiles", distinct=True),
    )
    att_total = Attendance.objects.filter(institute=institute).count()
    att_present = Attendance.objects.filter(
        institute=institute, status__in=[Attendance.Status.PRESENT, Attendance.Status.LATE]
    ).count()
    att_pct = round((att_present / att_total) * 100, 1) if att_total else 0

    recent_notices = Notice.objects.filter(institute=institute)[:5]
    upcoming_exams = Examination.objects.filter(institute=institute, start_date__gte=today)[:5]

    return render(
        request,
        "principal/dashboard.html",
        {
            "institute": institute,
            "today": today,
            "stats": {
                "total_students": User.objects.filter(institute=institute, role=User.Role.STUDENT).count(),
                "total_faculty": User.objects.filter(institute=institute, role=User.Role.FACULTY).count(),
                "department_count": departments.count(),
                "attendance_pct": att_pct,
                "upcoming_exams": upcoming_exams.count(),
            },
            "departments": departments[:8],
            "dept_labels_json": json.dumps([d.code for d in departments[:8]]),
            "dept_students_json": json.dumps([d.student_count for d in departments[:8]]),
            "recent_notices": recent_notices,
            "upcoming_exams": upcoming_exams,
            "page_title": "Principal Dashboard",
        },
    )


# ---------------------------------------------------------------------------
# 4. HOD Dashboard (strictly scoped to assigned department)
# ---------------------------------------------------------------------------

@role_required(User.Role.HOD)
def hod_dashboard(request):
    institute = request.user.institute
    department = request.user.department
    today = timezone.localdate()

    faculty_qs = FacultyProfile.objects.filter(institute=institute, department=department) if department else FacultyProfile.objects.none()
    student_qs = StudentProfile.objects.filter(institute=institute, department=department) if department else StudentProfile.objects.none()
    subject_qs = Subject.objects.filter(institute=institute, department=department) if department else Subject.objects.none()

    notices_qs = Notice.objects.filter(institute=institute).filter(
        Q(department=department) | Q(audience=Notice.Audience.ALL)
    )[:5]

    return render(
        request,
        "hod/dashboard.html",
        {
            "institute": institute,
            "department": department,
            "today": today,
            "stats": {
                "faculty_count": faculty_qs.count(),
                "student_count": student_qs.count(),
                "subject_count": subject_qs.count(),
                "course_count": Course.objects.filter(institute=institute, department=department).count() if department else 0,
            },
            "faculty_list": faculty_qs.select_related("user")[:8],
            "subjects": subject_qs.select_related("semester")[:8],
            "recent_notices": notices_qs,
            "page_title": "HOD Dashboard",
        },
    )


# ---------------------------------------------------------------------------
# 5. Teacher / Faculty Dashboard (strictly scoped to assigned classes)
# ---------------------------------------------------------------------------

@role_required(User.Role.FACULTY)
def faculty_dashboard(request):
    institute = request.user.institute
    today = timezone.localdate()
    profile = FacultyProfile.objects.filter(user=request.user, institute=institute).first()

    assignments_qs = (
        FacultySubjectAssignment.objects.filter(institute=institute, faculty=profile)
        .select_related("subject", "section", "section__semester")
        if profile
        else FacultySubjectAssignment.objects.none()
    )
    assigned_section_ids = assignments_qs.values_list("section_id", flat=True).distinct()
    assigned_subject_ids = assignments_qs.values_list("subject_id", flat=True).distinct()

    total_students = StudentProfile.objects.filter(
        institute=institute, section_id__in=assigned_section_ids
    ).count()
    pending_assignments = Assignment.objects.filter(
        institute=institute, created_by=request.user, due_date__gte=timezone.now()
    ).count()
    todays_classes = (
        TimetableEntry.objects.filter(
            institute=institute, faculty=profile, day_of_week=today.weekday()
        ).select_related("subject", "section")
        if profile
        else TimetableEntry.objects.none()
    )
    recent_notices = Notice.objects.filter(
        institute=institute, audience__in=[Notice.Audience.ALL, Notice.Audience.FACULTY]
    )[:5]

    return render(
        request,
        "faculty/dashboard.html",
        {
            "institute": institute,
            "profile": profile,
            "today": today,
            "stats": {
                "assigned_classes": assigned_section_ids.count(),
                "assigned_subjects": assigned_subject_ids.count(),
                "total_students": total_students,
                "pending_assignments": pending_assignments,
                "todays_classes": todays_classes.count(),
            },
            "subject_assignments": assignments_qs[:8],
            "todays_timetable": todays_classes,
            "recent_notices": recent_notices,
            "page_title": "Faculty Dashboard",
        },
    )


# ---------------------------------------------------------------------------
# 6. Student Dashboard (strictly scoped to own personal records)
# ---------------------------------------------------------------------------

@role_required(User.Role.STUDENT)
def student_dashboard(request):
    institute = request.user.institute
    today = timezone.localdate()
    profile = (
        StudentProfile.objects.filter(user=request.user, institute=institute)
        .select_related("department", "course", "semester", "section")
        .first()
    )

    att_total = Attendance.objects.filter(institute=institute, student=profile).count() if profile else 0
    att_present = (
        Attendance.objects.filter(
            institute=institute,
            student=profile,
            status__in=[Attendance.Status.PRESENT, Attendance.Status.LATE],
        ).count()
        if profile
        else 0
    )
    att_pct = round((att_present / att_total) * 100, 1) if att_total else 0

    subjects = (
        Subject.objects.filter(institute=institute, semester=profile.semester)
        if profile and profile.semester
        else Subject.objects.none()
    )
    upcoming_assignments = (
        Assignment.objects.filter(
            institute=institute, section=profile.section, due_date__gte=timezone.now()
        ).select_related("subject")[:5]
        if profile and profile.section
        else Assignment.objects.none()
    )
    todays_timetable = (
        TimetableEntry.objects.filter(
            institute=institute, section=profile.section, day_of_week=today.weekday()
        ).select_related("subject", "faculty__user")
        if profile and profile.section
        else TimetableEntry.objects.none()
    )
    marks = (
        Marks.objects.filter(
            institute=institute, student=profile, examination__is_published=True
        ).select_related("subject", "examination")[:6]
        if profile
        else Marks.objects.none()
    )
    recent_notices = Notice.objects.filter(
        institute=institute, audience__in=[Notice.Audience.ALL, Notice.Audience.STUDENTS]
    )[:5]

    return render(
        request,
        "student/dashboard.html",
        {
            "institute": institute,
            "profile": profile,
            "today": today,
            "attendance_pct": att_pct,
            "attendance_total": att_total,
            "attendance_present": att_present,
            "subjects": subjects,
            "upcoming_assignments": upcoming_assignments,
            "todays_timetable": todays_timetable,
            "marks": marks,
            "marks_labels_json": json.dumps([m.subject.code for m in marks]),
            "marks_data_json": json.dumps([m.percentage for m in marks]),
            "recent_notices": recent_notices,
            "page_title": "Student Dashboard",
        },
    )
