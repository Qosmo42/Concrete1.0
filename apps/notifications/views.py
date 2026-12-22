from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from apps.notifications.models import Notification


@login_required
def notifications_list(request):
    qs = Notification.objects.filter(recipient=request.user)
    status_filter = request.GET.get("filter", "all")
    if status_filter == "unread":
        qs = qs.filter(is_read=False)
    elif status_filter == "read":
        qs = qs.filter(is_read=True)

    unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
    paginator = Paginator(qs, 15)
    page_obj = paginator.get_page(request.GET.get("page"))

    template = "owner/notifications.html" if request.user.is_platform_owner else "notifications/list.html"
    return render(
        request,
        template,
        {
            "page_obj": page_obj,
            "unread_count": unread_count,
            "status_filter": status_filter,
            "page_title": "Notifications",
        },
    )


@login_required
@require_POST
def mark_read(request, pk):
    notif = get_object_or_404(Notification, pk=pk, recipient=request.user)
    notif.is_read = True
    notif.save(update_fields=["is_read"])
    if request.POST.get("follow") == "1" and notif.link_url and notif.link_url.startswith("/"):
        return redirect(notif.link_url)
    return redirect("notifications:list")


@login_required
@require_POST
def mark_all_read(request):
    updated = Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True)
    messages.success(request, f"Marked {updated} notification(s) as read.")
    return redirect("notifications:list")
