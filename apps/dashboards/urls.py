from django.urls import path
from apps.dashboards import institute_views, views

app_name = "dashboards"

urlpatterns = [
    # Public SaaS pages
    path("", views.landing_page, name="landing"),
    path("about/", views.about_page, name="about"),
    path("contact/", views.contact_page, name="contact"),
    path("privacy/", views.privacy_page, name="privacy"),
    path("terms/", views.terms_page, name="terms"),
    # Role redirect & global search
    path("dashboard/", views.dashboard_redirect, name="redirect"),
    path("search/", views.global_search, name="search"),
    # Six primary role dashboards
    path("owner/", views.owner_dashboard, name="owner"),
    path("institute/", views.super_admin_dashboard, name="super_admin"),
    path("principal/", views.principal_dashboard, name="principal"),
    path("hod/", views.hod_dashboard, name="hod"),
    path("faculty/", views.faculty_dashboard, name="faculty"),
    path("student/", views.student_dashboard, name="student"),
    # Tenant-isolated institute management views
    path("institute/users/", institute_views.institute_users_list, name="institute_users"),
    path("institute/users/<int:pk>/toggle/", institute_views.toggle_institute_user, name="toggle_institute_user"),
    path("institute/departments/", institute_views.institute_departments, name="institute_departments"),
    path("institute/courses/", institute_views.institute_courses, name="institute_courses"),
    path("institute/sessions/", institute_views.institute_sessions, name="institute_sessions"),
    path("institute/notices/", institute_views.institute_notices, name="institute_notices"),
]
