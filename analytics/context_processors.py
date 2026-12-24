from django.conf import settings


def globals(request):
    from .services import gemini
    return {"gemini_configured": gemini.is_configured(), "app_name": "Nova Analytics"}
