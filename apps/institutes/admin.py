from django.contrib import admin
from apps.institutes.models import (
    Institute,
    InstituteRegistrationRequest,
    InstituteSubscription,
    PlatformSetting,
)


@admin.register(Institute)
class InstituteAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "institute_type", "official_email", "status", "created_at")
    list_filter = ("status", "institute_type")
    search_fields = ("name", "code", "registration_number", "official_email")


@admin.register(InstituteRegistrationRequest)
class InstituteRegistrationRequestAdmin(admin.ModelAdmin):
    list_display = ("institute", "submitted_by", "decision", "submitted_at", "reviewed_at")
    list_filter = ("decision",)


@admin.register(InstituteSubscription)
class InstituteSubscriptionAdmin(admin.ModelAdmin):
    list_display = ("institute", "plan", "status", "max_students", "end_date")
    list_filter = ("plan", "status")


@admin.register(PlatformSetting)
class PlatformSettingAdmin(admin.ModelAdmin):
    list_display = ("platform_name", "support_email", "allow_new_registrations", "default_trial_days")
