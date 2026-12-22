from django.contrib import admin

from .models import Analysis


@admin.register(Analysis)
class AnalysisAdmin(admin.ModelAdmin):
    list_display = ["job_title", "user", "score", "created_at"]
    list_filter = ["created_at"]
    search_fields = ["job_title", "user__username"]
    readonly_fields = ["created_at"]
