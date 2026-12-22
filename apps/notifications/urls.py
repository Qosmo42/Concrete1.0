from django.urls import path
from apps.notifications import views

app_name = "notifications"

urlpatterns = [
    path("", views.notifications_list, name="list"),
    path("<int:pk>/read/", views.mark_read, name="mark_read"),
    path("mark-all-read/", views.mark_all_read, name="mark_all_read"),
]
