from django.conf import settings
from django.db import models
from django.utils import timezone


class Notice(models.Model):
    class Audience(models.TextChoices):
        ALL = "all", "Everyone in Institute"
        FACULTY = "faculty", "Faculty Only"
        STUDENTS = "students", "Students Only"
        DEPARTMENT = "department", "Specific Department"

    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="notices",
    )
    department = models.ForeignKey(
        "departments.Department",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notices",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="published_notices",
    )
    title = models.CharField(max_length=180)
    content = models.TextField()
    audience = models.CharField(max_length=20, choices=Audience.choices, default=Audience.ALL)
    is_pinned = models.BooleanField(default=False)
    published_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-is_pinned", "-published_at"]

    def __str__(self):
        return f"{self.title} ({self.institute.code})"
