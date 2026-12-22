from django.conf import settings
from django.db import models
from django.utils import timezone


class Department(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="departments",
    )
    name = models.CharField(max_length=160)
    code = models.CharField(max_length=32)
    description = models.TextField(blank=True)
    hod = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="headed_departments",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "code"],
                name="unique_department_code_per_institute",
            ),
        ]
        indexes = [models.Index(fields=["institute", "is_active"])]

    def __str__(self):
        return f"{self.name} ({self.code}) - {self.institute.code}"
