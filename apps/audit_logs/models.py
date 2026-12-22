from django.conf import settings
from django.db import models
from django.utils import timezone


class AuditLog(models.Model):
    """Immutable security and activity log across the platform and institutes."""

    class Action(models.TextChoices):
        CREATE = "CREATE", "Created"
        UPDATE = "UPDATE", "Updated"
        DELETE = "DELETE", "Deleted"
        LOGIN = "LOGIN", "Logged In"
        LOGOUT = "LOGOUT", "Logged Out"
        LOGIN_FAILED = "LOGIN_FAILED", "Login Failed"
        LOGIN_BLOCKED = "LOGIN_BLOCKED", "Login Blocked"
        APPROVE = "APPROVE", "Approved"
        REJECT = "REJECT", "Rejected"
        SUSPEND = "SUSPEND", "Suspended"
        REACTIVATE = "REACTIVATE", "Reactivated"
        UNAUTHORIZED = "UNAUTHORIZED", "Unauthorized Access"
        EXPORT = "EXPORT", "Exported Data"
        SETTINGS = "SETTINGS", "Updated Settings"
        REGISTER = "REGISTER", "Institute Registered"

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_logs",
    )
    action = models.CharField(max_length=24, choices=Action.choices, db_index=True)
    target_type = models.CharField(max_length=80, blank=True, db_index=True)
    target_id = models.CharField(max_length=80, blank=True)
    description = models.TextField()
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["action", "created_at"]),
            models.Index(fields=["institute", "created_at"]),
        ]

    def __str__(self):
        who = self.actor.username if self.actor else "System"
        return f"[{self.action}] {who}: {self.description[:60]}"

    @property
    def badge_class(self):
        mapping = {
            self.Action.APPROVE: "success",
            self.Action.REACTIVATE: "success",
            self.Action.LOGIN: "success",
            self.Action.CREATE: "primary",
            self.Action.REGISTER: "info",
            self.Action.UPDATE: "primary",
            self.Action.SETTINGS: "primary",
            self.Action.EXPORT: "secondary",
            self.Action.LOGOUT: "secondary",
            self.Action.REJECT: "danger",
            self.Action.SUSPEND: "warning",
            self.Action.DELETE: "danger",
            self.Action.LOGIN_FAILED: "warning",
            self.Action.LOGIN_BLOCKED: "danger",
            self.Action.UNAUTHORIZED: "danger",
        }
        return mapping.get(self.action, "secondary")
