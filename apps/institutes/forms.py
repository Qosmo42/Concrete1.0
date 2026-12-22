from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password

from apps.accounts.forms import StyledFormMixin
from apps.institutes.models import (
    Institute,
    InstituteSubscription,
    PlatformSetting,
)
from apps.institutes.validators import validate_supporting_document

User = get_user_model()


class InstituteRegistrationForm(StyledFormMixin, forms.Form):
    # Institute Details
    institute_name = forms.CharField(
        label="Institute Name",
        max_length=200,
        widget=forms.TextInput(attrs={"placeholder": "e.g., Horizon Institute of Technology"}),
    )
    institute_type = forms.ChoiceField(
        label="Institute Type",
        choices=Institute.InstituteType.choices,
    )
    institute_code = forms.CharField(
        label="Institute Code",
        max_length=40,
        widget=forms.TextInput(attrs={"placeholder": "e.g., HIT-2026"}),
    )
    university_affiliation = forms.CharField(
        label="University Affiliation",
        max_length=200,
        widget=forms.TextInput(attrs={"placeholder": "e.g., AICTE / State Technical University"}),
    )
    registration_number = forms.CharField(
        label="Registration Number",
        max_length=100,
        widget=forms.TextInput(attrs={"placeholder": "Official trust/society/govt reg. no."}),
    )
    official_email = forms.EmailField(
        label="Official Institute Email",
        widget=forms.EmailInput(attrs={"placeholder": "admin@college.edu"}),
    )
    contact_number = forms.CharField(
        label="Contact Number",
        max_length=24,
        widget=forms.TextInput(attrs={"placeholder": "+91 98765 43210"}),
    )
    city = forms.CharField(
        label="City",
        max_length=100,
        required=False,
        widget=forms.TextInput(attrs={"placeholder": "City"}),
    )
    state = forms.CharField(
        label="State",
        max_length=100,
        required=False,
        widget=forms.TextInput(attrs={"placeholder": "State / Province"}),
    )
    address = forms.CharField(
        label="Complete Address",
        widget=forms.Textarea(attrs={"rows": 2, "placeholder": "Campus street address, PIN/ZIP code"}),
    )
    supporting_document = forms.FileField(
        label="Supporting Documents (Affiliation / Registration Proof)",
        required=False,
        validators=[validate_supporting_document],
        help_text="PDF, JPG, or PNG (max 5 MB).",
    )

    # Director General Details
    director_full_name = forms.CharField(
        label="Full Name",
        max_length=150,
        widget=forms.TextInput(attrs={"placeholder": "Dr. / Prof. Full Name"}),
    )
    director_email = forms.EmailField(
        label="Email Address",
        widget=forms.EmailInput(attrs={"placeholder": "director@college.edu"}),
    )
    director_username = forms.CharField(
        label="Username",
        max_length=150,
        widget=forms.TextInput(attrs={"placeholder": "Choose a unique username"}),
    )
    password = forms.CharField(
        label="Password",
        widget=forms.PasswordInput(attrs={"placeholder": "Create a strong password", "id": "id_reg_password"}),
    )
    confirm_password = forms.CharField(
        label="Confirm Password",
        widget=forms.PasswordInput(attrs={"placeholder": "Confirm your password", "id": "id_reg_confirm_password"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()

    def clean_institute_code(self):
        code = self.cleaned_data["institute_code"].strip().upper()
        if Institute.objects.filter(code__iexact=code).exists():
            raise forms.ValidationError("This institute code is already registered.")
        return code

    def clean_registration_number(self):
        reg = self.cleaned_data["registration_number"].strip()
        if Institute.objects.filter(registration_number__iexact=reg).exists():
            raise forms.ValidationError("This registration number is already registered.")
        return reg

    def clean_official_email(self):
        email = self.cleaned_data["official_email"].strip().lower()
        if Institute.objects.filter(official_email__iexact=email).exists():
            raise forms.ValidationError("An institute with this official email already exists.")
        return email

    def clean_director_email(self):
        email = self.cleaned_data["director_email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("A user account with this email already exists.")
        return email

    def clean_director_username(self):
        username = self.cleaned_data["director_username"].strip()
        if User.objects.filter(username__iexact=username).exists():
            raise forms.ValidationError("This username is already taken.")
        return username

    def clean(self):
        cleaned = super().clean()
        password = cleaned.get("password")
        confirm = cleaned.get("confirm_password")
        if password and confirm and password != confirm:
            self.add_error("confirm_password", "Passwords do not match.")
        elif password:
            try:
                validate_password(password)
            except forms.ValidationError as exc:
                self.add_error("password", exc)
        return cleaned


class InstituteProfileForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = Institute
        fields = [
            "name",
            "institute_type",
            "university_affiliation",
            "official_email",
            "contact_number",
            "city",
            "state",
            "website",
            "address",
            "logo",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()


class InstituteSubscriptionForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = InstituteSubscription
        fields = ["plan", "status", "max_students", "max_faculty", "monthly_fee", "start_date", "end_date", "notes"]
        widgets = {
            "start_date": forms.DateInput(attrs={"type": "date"}),
            "end_date": forms.DateInput(attrs={"type": "date"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()


class PlatformSettingForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = PlatformSetting
        fields = [
            "platform_name",
            "tagline",
            "support_email",
            "support_phone",
            "allow_new_registrations",
            "default_trial_days",
            "maintenance_banner",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()
