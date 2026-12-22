from django.db import models
from django.utils import timezone


class AcademicSession(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="academic_sessions",
    )
    name = models.CharField(max_length=60, help_text="e.g., 2026-2027")
    start_date = models.DateField()
    end_date = models.DateField()
    is_current = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-start_date"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "name"],
                name="unique_session_per_institute",
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.institute.code})"


class Course(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="courses",
    )
    department = models.ForeignKey(
        "departments.Department",
        on_delete=models.CASCADE,
        related_name="courses",
    )
    name = models.CharField(max_length=160)
    code = models.CharField(max_length=32)
    duration_years = models.PositiveSmallIntegerField(default=4)
    total_semesters = models.PositiveSmallIntegerField(default=8)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "code"],
                name="unique_course_code_per_institute",
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"


class Semester(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="semesters",
    )
    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name="semesters",
    )
    number = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=60, blank=True)

    class Meta:
        ordering = ["course", "number"]
        constraints = [
            models.UniqueConstraint(
                fields=["course", "number"],
                name="unique_semester_number_per_course",
            ),
        ]

    def __str__(self):
        return self.name or f"{self.course.code} - Sem {self.number}"


class Section(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="sections",
    )
    semester = models.ForeignKey(
        Semester,
        on_delete=models.CASCADE,
        related_name="sections",
    )
    name = models.CharField(max_length=20, help_text="e.g., A, B, C")
    capacity = models.PositiveIntegerField(default=60)

    class Meta:
        ordering = ["semester", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["semester", "name"],
                name="unique_section_per_semester",
            ),
        ]

    def __str__(self):
        return f"{self.semester} - Sec {self.name}"


class Subject(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="subjects",
    )
    department = models.ForeignKey(
        "departments.Department",
        on_delete=models.CASCADE,
        related_name="subjects",
    )
    semester = models.ForeignKey(
        Semester,
        on_delete=models.CASCADE,
        related_name="subjects",
    )
    name = models.CharField(max_length=160)
    code = models.CharField(max_length=32)
    credits = models.PositiveSmallIntegerField(default=3)
    is_elective = models.BooleanField(default=False)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["institute", "code"],
                name="unique_subject_code_per_institute",
            ),
        ]

    def __str__(self):
        return f"{self.code} - {self.name}"
