import os
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.institutes.validators import validate_supporting_document


def institute_document_path(instance, filename):
    ext = os.path.splitext(filename)[1].lower()
    return f"institute_docs/{uuid.uuid4().hex}/{uuid.uuid4().hex}{ext}"


def institute_logo_path(instance, filename):
    ext = os.path.splitext(filename)[1].lower()
    return f"institute_logos/{uuid.uuid4().hex}{ext}"


class Institute(models.Model):
    """Represents a single college / tenant in the multi-institute ERP platform."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending Approval"
        ACTIVE = "active", "Active"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"

    class InstituteType(models.TextChoices):
        ENGINEERING = "engineering", "Engineering & Technology"
        DEGREE = "degree", "Arts, Science & Commerce"
        MANAGEMENT = "management", "Management / Business School"
        MEDICAL = "medical", "Medical / Pharmacy"
        LAW = "law", "Law College"
        POLYTECHNIC = "polytechnic", "Polytechnic / Diploma"
        UNIVERSITY = "university", "Autonomous / University"
        OTHER = "other", "Other"

    name = models.CharField(max_length=200, db_index=True)
    institute_type = models.CharField(
        max_length=32,
        choices=InstituteType.choices,
        default=InstituteType.ENGINEERING,
    )
    code = models.CharField(max_length=40, unique=True, db_index=True)
    university_affiliation = models.CharField(max_length=200)
    registration_number = models.CharField(max_length=100, unique=True)
    official_email = models.EmailField(unique=True)
    contact_number = models.CharField(max_length=24)
    address = models.TextField()
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    website = models.URLField(blank=True)
    logo = models.ImageField(upload_to=institute_logo_path, null=True, blank=True)
    supporting_document = models.FileField(
        upload_to=institute_document_path,
        validators=[validate_supporting_document],
        null=True,
        blank=True,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    rejection_reason = models.TextField(blank=True)
    suspension_reason = models.TextField(blank=True)

    director = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="directed_institute",
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_institutes",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    suspended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"]),
            models.Index(fields=["code", "status"]),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"

    @property
    def status_badge_class(self):
        return {
            self.Status.ACTIVE: "success",
            self.Status.PENDING: "warning",
            self.Status.REJECTED: "danger",
            self.Status.SUSPENDED: "danger",
        }.get(self.status, "secondary")

    @property
    def document_filename(self):
        if not self.supporting_document:
            return ""
        return os.path.basename(self.supporting_document.name)


class InstituteRegistrationRequest(models.Model):
    """Tracks the approval workflow for an institute registration submission."""

    class Decision(models.TextChoices):
        PENDING = "pending", "Pending Review"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    institute = models.OneToOneField(
        Institute,
        on_delete=models.CASCADE,
        related_name="registration_request",
    )
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="submitted_requests",
    )
    decision = models.CharField(
        max_length=20,
        choices=Decision.choices,
        default=Decision.PENDING,
        db_index=True,
    )
    reviewer_notes = models.TextField(blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="processed_requests",
    )
    submitted_at = models.DateTimeField(default=timezone.now, db_index=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-submitted_at"]

    def __str__(self):
        return f"Request: {self.institute.name} ({self.get_decision_display()})"


class InstituteSubscription(models.Model):
    """Subscription plan and billing status for an institute."""

    class Plan(models.TextChoices):
        TRIAL = "trial", "Free Trial"
        STARTER = "starter", "Starter"
        PROFESSIONAL = "professional", "Professional"
        ENTERPRISE = "enterprise", "Enterprise"

    class BillingStatus(models.TextChoices):
        TRIALING = "trialing", "Trialing"
        ACTIVE = "active", "Active"
        PAST_DUE = "past_due", "Past Due"
        CANCELLED = "cancelled", "Cancelled"
        EXPIRED = "expired", "Expired"

    institute = models.OneToOneField(
        Institute,
        on_delete=models.CASCADE,
        related_name="subscription",
    )
    plan = models.CharField(max_length=24, choices=Plan.choices, default=Plan.TRIAL)
    status = models.CharField(
        max_length=24,
        choices=BillingStatus.choices,
        default=BillingStatus.TRIALING,
        db_index=True,
    )
    max_students = models.PositiveIntegerField(default=500)
    max_faculty = models.PositiveIntegerField(default=50)
    monthly_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    start_date = models.DateField(default=timezone.localdate)
    end_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.institute.name} — {self.get_plan_display()} ({self.get_status_display()})"

    @property
    def is_expired(self):
        return bool(self.end_date and self.end_date < timezone.localdate())

    @property
    def status_badge_class(self):
        return {
            self.BillingStatus.ACTIVE: "success",
            self.BillingStatus.TRIALING: "info",
            self.BillingStatus.PAST_DUE: "warning",
            self.BillingStatus.CANCELLED: "danger",
            self.BillingStatus.EXPIRED: "danger",
        }.get(self.status, "secondary")

    @classmethod
    def create_default_for(cls, institute, trial_days=30):
        return cls.objects.get_or_create(
            institute=institute,
            defaults={
                "plan": cls.Plan.TRIAL,
                "status": cls.BillingStatus.TRIALING,
                "start_date": timezone.localdate(),
                "end_date": timezone.localdate() + timedelta(days=trial_days),
                "max_students": 500,
                "max_faculty": 50,
            },
        )[0]


class PlatformSetting(models.Model):
    """Singleton DB-backed platform configuration managed by the Platform Owner."""

    platform_name = models.CharField(max_length=120, default="EduSphere ERP")
    tagline = models.CharField(
        max_length=200,
        default="Smart College Management, Simplified.",
    )
    support_email = models.EmailField(default="support@edusphere-erp.local")
    support_phone = models.CharField(max_length=32, default="+91 98765 43210")
    allow_new_registrations = models.BooleanField(default=True)
    default_trial_days = models.PositiveIntegerField(default=30)
    maintenance_banner = models.CharField(max_length=240, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Platform Setting"
        verbose_name_plural = "Platform Settings"

    def __str__(self):
        return self.platform_name

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj
