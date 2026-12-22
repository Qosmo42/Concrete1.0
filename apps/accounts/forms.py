from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import PasswordChangeForm
from django.contrib.auth.password_validation import validate_password

User = get_user_model()


class StyledFormMixin:
    """Applies consistent Bootstrap 5 SaaS styling to form widgets."""

    def _apply_widget_styles(self):
        for field in self.fields.values():
            widget = field.widget
            css = widget.attrs.get("class", "")
            if isinstance(widget, forms.CheckboxInput):
                widget.attrs["class"] = f"form-check-input {css}".strip()
            elif isinstance(widget, forms.Select):
                widget.attrs["class"] = f"form-select {css}".strip()
            elif isinstance(widget, forms.Textarea):
                widget.attrs["class"] = f"form-control {css}".strip()
                widget.attrs.setdefault("rows", 3)
            else:
                widget.attrs["class"] = f"form-control {css}".strip()


class LoginForm(StyledFormMixin, forms.Form):
    identifier = forms.CharField(
        label="Username or Email",
        max_length=255,
        widget=forms.TextInput(
            attrs={
                "placeholder": "Enter your username or email",
                "autocomplete": "username",
                "autofocus": True,
            }
        ),
    )
    password = forms.CharField(
        label="Password",
        widget=forms.PasswordInput(
            attrs={
                "placeholder": "Enter your password",
                "autocomplete": "current-password",
                "id": "id_password",
            }
        ),
    )
    remember_me = forms.BooleanField(
        label="Remember me on this device",
        required=False,
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()


class ProfileUpdateForm(StyledFormMixin, forms.ModelForm):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "email", "phone", "designation", "avatar"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()
        self.fields["first_name"].required = True
        self.fields["last_name"].required = True

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        qs = User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk)
        if qs.exists():
            raise forms.ValidationError("This email address is already in use.")
        return email


class StyledPasswordChangeForm(StyledFormMixin, PasswordChangeForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._apply_widget_styles()


class InstituteUserCreateForm(StyledFormMixin, forms.ModelForm):
    password = forms.CharField(
        label="Temporary Password",
        widget=forms.PasswordInput(attrs={"placeholder": "Minimum 8 characters"}),
    )
    confirm_password = forms.CharField(
        label="Confirm Password",
        widget=forms.PasswordInput(attrs={"placeholder": "Re-enter password"}),
    )

    class Meta:
        model = User
        fields = [
            "first_name",
            "last_name",
            "username",
            "email",
            "phone",
            "role",
            "department",
            "designation",
        ]

    def __init__(self, *args, institute=None, allowed_roles=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.institute = institute
        if allowed_roles:
            self.fields["role"].choices = [
                (r, label) for r, label in User.Role.choices if r in allowed_roles
            ]
        if institute:
            self.fields["department"].queryset = institute.departments.filter(is_active=True)
        self.fields["first_name"].required = True
        self.fields["last_name"].required = True
        self._apply_widget_styles()

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("A user with this email already exists.")
        return email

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
