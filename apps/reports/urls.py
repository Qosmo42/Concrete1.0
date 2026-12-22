from django.urls import path
from apps.reports import views

app_name = "reports"

urlpatterns = [
    path("owner/", views.owner_reports, name="owner_reports"),
]
