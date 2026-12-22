import os
from django.conf import settings
from django.core.exceptions import ValidationError


def validate_supporting_document(file_obj):
    if not file_obj:
        return
    ext = os.path.splitext(file_obj.name)[1].lower()
    allowed = getattr(settings, "ALLOWED_DOCUMENT_EXTENSIONS", [".pdf", ".jpg", ".jpeg", ".png"])
    if ext not in allowed:
        raise ValidationError(
            f"Unsupported file format '{ext}'. Allowed formats: {', '.join(allowed)}."
        )
    max_mb = getattr(settings, "MAX_UPLOAD_SIZE_MB", 5)
    if file_obj.size > max_mb * 1024 * 1024:
        raise ValidationError(f"File size exceeds the {max_mb} MB limit.")
