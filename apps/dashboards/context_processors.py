from apps.institutes.models import InstituteRegistrationRequest, PlatformSetting
from apps.notifications.models import Notification


def erp_context(request):
    """Provides shared platform metadata, unread notifications, and navigation counts."""
    platform_settings = PlatformSetting.get_solo()
    ctx = {
        "platform_settings": platform_settings,
        "unread_notifications_count": 0,
        "recent_notifications": [],
        "pending_requests_badge": 0,
    }
    if request.user.is_authenticated:
        unread_qs = Notification.objects.filter(recipient=request.user, is_read=False)
        ctx["unread_notifications_count"] = unread_qs.count()
        ctx["recent_notifications"] = unread_qs[:5]
        if request.user.is_platform_owner:
            ctx["pending_requests_badge"] = InstituteRegistrationRequest.objects.filter(
                decision=InstituteRegistrationRequest.Decision.PENDING
            ).count()
    return ctx
