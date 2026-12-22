from django.conf import settings
from django.db import models


class Analysis(models.Model):
    """One resume-vs-job-description analysis, owned by a user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="analyses",
    )
    job_title = models.CharField(max_length=200, blank=True)
    resume_text = models.TextField()
    job_description = models.TextField()
    score = models.PositiveSmallIntegerField(default=0)
    matched_skills = models.JSONField(default=list)
    missing_skills = models.JSONField(default=list)
    extra_skills = models.JSONField(default=list)
    suggestions = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "analyses"

    def __str__(self):
        title = self.job_title or "Untitled role"
        return f"{title} — {self.score}% ({self.user.username})"
