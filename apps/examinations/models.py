from django.conf import settings
from django.db import models
from django.utils import timezone


class Examination(models.Model):
    class ExamType(models.TextChoices):
        INTERNAL = "internal", "Internal Assessment"
        MID_TERM = "mid_term", "Mid-Term"
        FINAL = "final", "Final Semester Exam"
        PRACTICAL = "practical", "Practical / Viva"

    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="examinations",
    )
    academic_session = models.ForeignKey(
        "academics.AcademicSession",
        on_delete=models.CASCADE,
        related_name="examinations",
    )
    semester = models.ForeignKey(
        "academics.Semester",
        on_delete=models.CASCADE,
        related_name="examinations",
    )
    name = models.CharField(max_length=160)
    exam_type = models.CharField(max_length=24, choices=ExamType.choices, default=ExamType.INTERNAL)
    start_date = models.DateField()
    end_date = models.DateField()
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-start_date"]

    def __str__(self):
        return f"{self.name} ({self.institute.code})"


class Marks(models.Model):
    institute = models.ForeignKey(
        "institutes.Institute",
        on_delete=models.CASCADE,
        related_name="marks_records",
    )
    examination = models.ForeignKey(
        Examination,
        on_delete=models.CASCADE,
        related_name="marks_records",
    )
    student = models.ForeignKey(
        "students.StudentProfile",
        on_delete=models.CASCADE,
        related_name="marks_records",
    )
    subject = models.ForeignKey(
        "academics.Subject",
        on_delete=models.CASCADE,
        related_name="marks_records",
    )
    marks_obtained = models.DecimalField(max_digits=6, decimal_places=2)
    max_marks = models.DecimalField(max_digits=6, decimal_places=2, default=100)
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="entered_marks",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["examination", "student", "subject"],
                name="unique_marks_per_exam_student_subject",
            ),
        ]

    @property
    def percentage(self):
        if not self.max_marks:
            return 0
        return round((float(self.marks_obtained) / float(self.max_marks)) * 100, 1)

    def __str__(self):
        return f"{self.student.enrollment_number} - {self.subject.code}: {self.marks_obtained}/{self.max_marks}"
