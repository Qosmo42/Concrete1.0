from django.urls import path
from apps.audit_logs import views

app_name = "audit_logs"

urlpatterns = [
    path("", views.owner_audit_logs, name="owner_logs"),
]
