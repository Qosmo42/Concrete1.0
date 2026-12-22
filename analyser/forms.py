from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User

MAX_PDF_BYTES = 5 * 1024 * 1024


class RegisterForm(UserCreationForm):
    email = forms.EmailField(required=False)

    class Meta:
        model = User
        fields = ["username", "email", "password1", "password2"]


class AnalysisForm(forms.Form):
    job_title = forms.CharField(
        max_length=200,
        required=False,
        label="Job title (optional)",
        widget=forms.TextInput(attrs={"placeholder": "e.g. Front-End Developer Intern"}),
    )
    resume_file = forms.FileField(
        required=False,
        label="Upload resume (PDF)",
        help_text="PDF only, max 5 MB. Or paste your resume text below instead.",
    )
    resume_text = forms.CharField(
        required=False,
        label="…or paste resume text",
        widget=forms.Textarea(attrs={"rows": 8, "placeholder": "Paste your full resume text here"}),
    )
    job_description = forms.CharField(
        label="Job description",
        widget=forms.Textarea(
            attrs={"rows": 10, "placeholder": "Paste the full job description, including required skills"}
        ),
    )

    def clean_resume_file(self):
        uploaded = self.cleaned_data.get("resume_file")
        if uploaded:
            if not uploaded.name.lower().endswith(".pdf"):
                raise forms.ValidationError("Please upload a PDF file.")
            if uploaded.size > MAX_PDF_BYTES:
                raise forms.ValidationError("PDF is larger than 5 MB.")
        return uploaded

    def clean(self):
        cleaned = super().clean()
        if not cleaned.get("resume_file") and not (cleaned.get("resume_text") or "").strip():
            raise forms.ValidationError(
                "Upload your resume PDF or paste your resume text."
            )
        return cleaned
