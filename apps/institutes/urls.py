from django.urls import path
from apps.institutes import views

app_name = "institutes"

urlpatterns = [
    # Platform Owner routes
    path("owner/requests/", views.owner_requests_list, name="owner_requests_list"),
    path("owner/requests/<int:pk>/", views.owner_request_detail, name="owner_request_detail"),
    path("owner/requests/<int:pk>/approve/", views.owner_approve_request, name="owner_approve_request"),
    path("owner/requests/<int:pk>/reject/", views.owner_reject_request, name="owner_reject_request"),
    path("owner/all/", views.owner_all_institutes, name="owner_all_institutes"),
    path("owner/active/", views.owner_active_institutes, name="owner_active_institutes"),
    path("owner/suspended/", views.owner_suspended_institutes, name="owner_suspended_institutes"),
    path("owner/<int:pk>/", views.owner_institute_detail, name="owner_institute_detail"),
    path("owner/<int:pk>/suspend/", views.owner_suspend_institute, name="owner_suspend_institute"),
    path("owner/<int:pk>/reactivate/", views.owner_reactivate_institute, name="owner_reactivate_institute"),
    path(
        "owner/<int:institute_pk>/users/<int:user_pk>/toggle/",
        views.owner_toggle_admin_user,
        name="owner_toggle_admin_user",
    ),
    path("owner/subscriptions/", views.owner_subscriptions, name="owner_subscriptions"),
    path("owner/settings/", views.owner_settings, name="owner_settings"),
    # Shared authorized document download
    path("<int:pk>/document/", views.download_supporting_document, name="download_document"),
    # Director General own institute profile
    path("profile/", views.institute_profile_view, name="institute_profile"),
]
