from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend
from django.db.models import Q

User = get_user_model()


class EmailOrUsernameBackend(ModelBackend):
    """Authenticate using either username or email (case-insensitive)."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        if username is None:
            username = kwargs.get(User.USERNAME_FIELD)
        if not username or not password:
            return None

        identifier = username.strip()
        try:
            user = User.objects.select_related("institute", "department").get(
                Q(username__iexact=identifier) | Q(email__iexact=identifier)
            )
        except User.DoesNotExist:
            # Mitigate timing attack
            User().set_password(password)
            return None
        except User.MultipleObjectsReturned:
            user = (
                User.objects.select_related("institute", "department")
                .filter(Q(username__iexact=identifier) | Q(email__iexact=identifier))
                .first()
            )

        if user and user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
