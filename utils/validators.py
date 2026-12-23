from urllib.parse import urlsplit

from email_validator import validate_email, EmailNotValidError

from constants import (
    DEPARTMENTS,
    MIN_PASSWORD_LENGTH,
    MAX_PASSWORD_LENGTH,
)


def normalize_email(value):
    try:
        return validate_email(
            value.strip(),
            check_deliverability=False,
        ).normalized.lower()
    except EmailNotValidError:
        return None


def validate_profile(name, department):
    errors = []

    if not 2 <= len(name) <= 100:
        errors.append("Name must contain 2-100 characters.")

    if department not in DEPARTMENTS:
        errors.append("Select a valid department.")

    return errors


def validate_password(password, confirmation):
    errors = []

    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        errors.append("Password must contain 12-128 characters.")

    if password != confirmation:
        errors.append("Passwords do not match.")

    return errors


def safe_redirect(target):
    if not target:
        return False

    if "\\" in target or any(ord(c) < 32 for c in target):
        return False

    parsed = urlsplit(target)

    return (
        not parsed.scheme
        and not parsed.netloc
        and target.startswith("/")
        and not target.startswith("//")
    )
