from django.contrib.auth import get_user_model
from apps.notifications.models import Notification


def notify_user(recipient, title, message, category="info", link_url="", institute=None):
    return Notification.objects.create(
        recipient=recipient,
        institute=institute,
        title=title,
        message=message,
        category=category,
        link_url=link_url,
    )


def notify_platform_owners(title, message, category="registration", link_url="", institute=None):
    User = get_user_model()
    owners = User.objects.filter(role=User.Role.PLATFORM_OWNER, is_active=True)
    notifications = [
        Notification(
            recipient=owner,
            institute=institute,
            title=title,
            message=message,
            category=category,
            link_url=link_url,
        )
        for owner in owners
    ]
    if notifications:
        Notification.objects.bulk_create(notifications)
    return len(notifications)
