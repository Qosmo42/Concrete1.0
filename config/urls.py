from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("accounts/", include("apps.accounts.urls")),
    path("institutes/", include("apps.institutes.urls")),
    path("audit-logs/", include("apps.audit_logs.urls")),
    path("notifications/", include("apps.notifications.urls")),
    path("reports/", include("apps.reports.urls")),
    path("", include("apps.dashboards.urls")),
]

# Custom error handlers
handler403 = "config.urls.custom_403"
handler404 = "config.urls.custom_404"
handler500 = "config.urls.custom_500"

from django.shortcuts import render


def custom_403(request, exception=None):
    return render(request, "errors/403.html", status=403)


def custom_404(request, exception=None):
    return render(request, "errors/404.html", status=404)


def custom_500(request):
    return render(request, "errors/500.html", status=500)


if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
