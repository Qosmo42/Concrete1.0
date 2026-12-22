from django.conf import settings
from django.db import models
from django.utils import timezone


class FacultyProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="faculty_profile",
    )
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="faculty_profiles",
    )
    department = models.ForeignKey(
        "departments.Department",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="faculty_profiles",
    )
    employee_id = models.CharField(max_length=40)
    qualification = models.CharField(max_length=160, blank=True)
    specialization = models.CharField(max_length=160, blank=True)
    experience_years = models.PositiveSmallIntegerField(default=0)
    joining_date = models.DateField(default=timezone.localdate)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["employee_id"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "employee_id"],
                name="unique_employee_id_per_institute",
            ),
        ]

    def __str__(self):
        return f"{self.user.full_name} ({self.employee_id})"


class FacultySubjectAssignment(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="faculty_subject_assignments",
    )
    faculty = models.ForeignKey(
        FacultyProfile,
        on_delete=models.CASCADE,
        related_name="subject_assignments",
    )
    subject = models.ForeignKey(
        "academics.Subject",
        on_delete=models.CASCADE,
        related_name="faculty_assignments",
    )
    section = models.ForeignKey(
        "academics.Section",
        on_delete=models.CASCADE,
        related_name="faculty_assignments",
    )
    academic_session = models.ForeignKey(
        "academics.AcademicSession",
        on_delete=models.CASCADE,
        related_name="faculty_assignments",
    )
    assigned_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["subject", "section", "academic_session"],
                name="unique_subject_section_session_assignment",
            ),
        ]

    def __str__(self):
        return f"{self.faculty.user.full_name} -> {self.subject.code} ({self.section.name})"
