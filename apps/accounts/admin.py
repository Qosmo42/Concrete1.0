from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from apps.accounts.models import LoginAttempt, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "full_name", "role", "institute", "is_active", "date_joined")
    list_filter = ("role", "is_active", "institute")
    search_fields = ("username", "email", "first_name", "last_name")
    fieldsets = BaseUserAdmin.fieldsets + (
        ("ERP Profile", {"fields": ("role", "institute", "department", "phone", "designation", "avatar")}),
    )


@admin.register(LoginAttempt)
class LoginAttemptAdmin(admin.ModelAdmin):
    list_display = ("identifier", "ip_address", "was_successful", "attempted_at")
    list_filter = ("was_successful",)
    search_fields = ("identifier", "ip_address")
