import os
import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone


def avatar_upload_path(instance, filename):
    ext = os.path.splitext(filename)[1].lower()
    return f"avatars/{uuid.uuid4().hex}{ext}"


class User(AbstractUser):
    """Custom User model with exactly six primary ERP roles and tenant linkage."""

    class Role(models.TextChoices):
        PLATFORM_OWNER = "platform_owner", "Platform Owner"
        SUPER_ADMIN = "super_admin", "Director General"
        PRINCIPAL = "principal", "Principal"
        HOD = "hod", "Head of Department (HOD)"
        FACULTY = "faculty", "Teacher / Faculty"
        STUDENT = "student", "Student"

    email = models.EmailField(unique=True, db_index=True)
    role = models.CharField(
        max_length=24,
        choices=Role.choices,
        default=Role.STUDENT,
        db_index=True,
    )
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="users",
        help_text="Null only for Platform Owner accounts.",
    )
    department = models.ForeignKey(
        "departments.Department",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="members",
        help_text="Primary department assignment for HOD, Faculty, and Students.",
    )
    phone = models.CharField(max_length=20, blank=True)
    designation = models.CharField(max_length=120, blank=True)
    avatar = models.ImageField(upload_to=avatar_upload_path, null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date_joined"]
        indexes = [
            models.Index(fields=["role", "is_active"]),
            models.Index(fields=["institute", "role"]),
        ]

    def __str__(self):
        return f"{self.get_full_name() or self.username} ({self.get_role_display()})"

    @property
    def full_name(self):
        name = self.get_full_name().strip()
        return name if name else self.username

    @property
    def initials(self):
        parts = self.full_name.split()
        if len(parts) >= 2:
            return f"{parts[0][0]}{parts[-1][0]}".upper()
        return self.full_name[:2].upper()

    @property
    def display_designation(self):
        return self.designation or self.get_role_display()

    @property
    def is_platform_owner(self):
        return self.role == self.Role.PLATFORM_OWNER

    @property
    def is_super_admin(self):
        return self.role == self.Role.SUPER_ADMIN

    @property
    def is_principal(self):
        return self.role == self.Role.PRINCIPAL

    @property
    def is_hod(self):
        return self.role == self.Role.HOD

    @property
    def is_faculty(self):
        return self.role == self.Role.FACULTY

    @property
    def is_student(self):
        return self.role == self.Role.STUDENT

    def get_dashboard_url_name(self):
        role_map = {
            self.Role.PLATFORM_OWNER: "dashboards:owner",
            self.Role.SUPER_ADMIN: "dashboards:super_admin",
            self.Role.PRINCIPAL: "dashboards:principal",
            self.Role.HOD: "dashboards:hod",
            self.Role.FACULTY: "dashboards:faculty",
            self.Role.STUDENT: "dashboards:student",
        }
        return role_map.get(self.role, "dashboards:landing")

    def clean(self):
        super().clean()
        if self.email:
            self.email = self.email.strip().lower()


class LoginAttempt(models.Model):
    """Tracks failed login attempts for rate limiting across workers."""

    identifier = models.CharField(max_length=255, db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    attempted_at = models.DateTimeField(default=timezone.now, db_index=True)
    was_successful = models.BooleanField(default=False)

    class Meta:
        ordering = ["-attempted_at"]
        indexes = [
            models.Index(fields=["identifier", "ip_address", "attempted_at"]),
        ]

    def __str__(self):
        status = "OK" if self.was_successful else "FAIL"
        return f"{self.identifier} [{status}] from {self.ip_address}"
