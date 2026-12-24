from pathlib import Path

from django import forms
from django.conf import settings

ALLOWED = {".xlsx", ".xlsm", ".xls", ".csv"}


class UploadForm(forms.Form):
    file = forms.FileField(label="Dataset file (.xlsx or .csv)")

    def clean_file(self):
        f = self.cleaned_data["file"]
        ext = Path(f.name).suffix.lower()
        if ext not in ALLOWED:
            raise forms.ValidationError("Unsupported file type. Upload an .xlsx or .csv file in the Online Retail format.")
        if f.size > settings.MAX_UPLOAD_MB * 1024 * 1024:
            raise forms.ValidationError(f"File is larger than {settings.MAX_UPLOAD_MB} MB.")
        if f.size < 200:
            raise forms.ValidationError("File looks empty.")
        return f
