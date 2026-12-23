"""Input validation for accounts. Returns (clean_value, error_message)."""
import re

USERNAME = re.compile(r"^[A-Za-z0-9._-]{3,40}$")
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,}$")
# Massar codes are short alphanumeric identifiers (commonly one letter + 9 digits). We stay
# permissive because we cannot verify them anyway: there is no public Massar API.
MASSAR = re.compile(r"^[A-Za-z0-9]{6,20}$")
PROFILE_FIELDS = {"full_name": 160, "school": 160, "level": 60, "class_name": 60, "subject": 120,
                  "bio": 2000, "contact_email": 255, "phone": 40}


def password_error(pw: str) -> str | None:
    if len(pw) < 8:
        return "Le mot de passe doit contenir au moins 8 caractères."
    if len(pw) > 128:
        return "Mot de passe trop long."
    if pw.isdigit() or pw.isalpha():
        return "Le mot de passe doit mélanger lettres et chiffres (ou symboles)."
    return None


def clean_username(v) -> tuple[str, str | None]:
    v = str(v or "").strip()
    return (v, None) if USERNAME.match(v) else (v, "Identifiant invalide : 3 à 40 caractères (lettres, chiffres, . _ -).")


def clean_email(v, required=False) -> tuple[str | None, str | None]:
    v = str(v or "").strip().lower()
    if not v:
        return None, ("L'adresse email est obligatoire." if required else None)
    return (v, None) if EMAIL.match(v) else (v, "Adresse email invalide.")


def clean_massar(v) -> tuple[str | None, str | None]:
    v = str(v or "").strip().upper()
    if not v:
        return None, None
    return (v, None) if MASSAR.match(v) else (v, "Code Massar invalide (lettres et chiffres uniquement, sans espace).")


def clean_profile(data: dict) -> dict:
    return {k: str(data[k] or "").strip()[:n] for k, n in PROFILE_FIELDS.items() if k in data}


def clean_list(v, max_items=30) -> str:
    items = v if isinstance(v, list) else str(v or "").split(",")
    return ",".join(dict.fromkeys(str(i).strip()[:80] for i in items if str(i).strip()))[:2000] if items else ""
