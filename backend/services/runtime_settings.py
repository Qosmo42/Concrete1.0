"""Integrations & API keys editable from the admin page (v9.2).

Before v9.2 every external service (OpenRouter, Cloudflare, SMTP, TURN...) was configured only in
`.env`, which needs a server restart and shell access. Now an administrator can set them from
« Admin → Intégrations & API ». Rules:

* `.env` stays the base. A value saved in the admin page OVERRIDES it; « Rétablir » removes the
  override and the `.env` value (or the default) applies again.
* Secrets (API keys, passwords) are encrypted in the database with a key derived from SECRET_KEY
  (Fernet = AES-128-CBC + HMAC-SHA256). They are write-only: the API never returns them, only
  « configurée · …a1b2 ». If SECRET_KEY changes, stored secrets cannot be decrypted any more:
  the page says so and asks to enter them again (nothing crashes).
* Several server processes (gunicorn workers) stay in sync: every change bumps a version number
  in the database, and each process re-reads the overrides when it sees a new version (checked
  at most every few seconds, one tiny query).
"""
from __future__ import annotations

import base64
import ipaddress
import json
import logging
import threading
import time
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from ..extensions import db
from ..models import Setting

log = logging.getLogger(__name__)

PREFIX = "cfg:"
VERSION_KEY = "cfg:__version"
CHECK_EVERY_SECONDS = 5
ENC_PREFIX = "enc:v1:"

# --------------------------------------------------------------------------- registry
# kind: secret | text | url | list | int | bool | select
GROUPS = [
    {"id": "ai", "title": "Assistant IA — OpenRouter", "icon": "sparkle",
     "help": "Clé gratuite sur openrouter.ai → Keys. Seuls les modèles gratuits (prix 0) sont appelés.",
     "test": "openrouter"},
    {"id": "gemini", "title": "Google Gemini", "icon": "sparkle",
     "help": "Clé gratuite sur aistudio.google.com/apikey. Sert à l’assistant (en secours ou en premier), lit les images, "
             "génère des leçons/QCM dans l’import, et peut créer les images IA. Offre gratuite avec limites quotidiennes.",
     "test": "gemini"},
    {"id": "ai_extra", "title": "Autre fournisseur IA (compatible OpenAI)", "icon": "layers",
     "help": "Groq, Google Gemini, Mistral, Ollama… Utilisé en secours quand OpenRouter échoue, ou en premier. "
             "Attention : selon le fournisseur et le modèle choisis, l’usage peut être payant.",
     "test": "ai_extra"},
    {"id": "images", "title": "Images IA & services scientifiques", "icon": "palette",
     "help": "Cloudflare Workers AI (quota gratuit quotidien) ou Pollinations (gratuit, sans compte).",
     "test": "cloudflare"},
    {"id": "email", "title": "E-mail (SMTP)", "icon": "chat",
     "help": "Pour les liens de réinitialisation et les invitations. Sans SMTP, l’admin copie les liens à la main.",
     "test": "smtp"},
    {"id": "calls", "title": "Appels — relais TURN", "icon": "phone",
     "help": "Facultatif : un serveur coturn (use-auth-secret) pour les réseaux qui bloquent les appels directs.",
     "test": None},
    {"id": "site", "title": "Inscriptions & limites", "icon": "gear", "help": "", "test": None},
]

FIELDS = [
    # ---- OpenRouter
    {"key": "OPENROUTER_API_KEY", "group": "ai", "kind": "secret", "label": "Clé API OpenRouter",
     "placeholder": "sk-or-v1-…"},
    {"key": "OPENROUTER_MODELS", "group": "ai", "kind": "list", "label": "Modèles préférés (facultatif)",
     "help": "Identifiants séparés par des virgules. Vide = découverte automatique des modèles gratuits."},
    {"key": "OPENROUTER_TIMEOUT_SECONDS", "group": "ai", "kind": "int", "min": 10, "max": 600,
     "label": "Délai max sans réponse (s)"},
    {"key": "OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS", "group": "ai", "kind": "int", "min": 5, "max": 300,
     "label": "Délai avant de passer au modèle suivant (s)"},
    {"key": "AI_MAX_TOKENS", "group": "ai", "kind": "int", "min": 500, "max": 8000,
     "label": "Longueur maximale d’une réponse du tuteur (tokens)",
     "help": "v11 : 3500 par défaut, assez pour une résolution complète d’exercice. Plus haut = réponses plus longues possibles."},
    # ---- Google Gemini
    {"key": "GEMINI_API_KEY", "group": "gemini", "kind": "secret", "label": "Clé API Gemini", "placeholder": "AIza…"},
    {"key": "GEMINI_MODE", "group": "gemini", "kind": "select", "label": "Utilisation pour l’assistant",
     "options": [["fallback", "En secours (si OpenRouter échoue)"], ["first", "En premier"], ["off", "Pas pour l’assistant"]]},
    {"key": "GEMINI_MODELS", "group": "gemini", "kind": "list", "label": "Modèle(s)",
     "help": "Essayés dans l’ordre, séparés par des virgules."},
    {"key": "GEMINI_IMAGE_MODEL", "group": "gemini", "kind": "text", "label": "Modèle d’images (facultatif)",
     "help": "Ex. gemini-2.5-flash-image. Vide = Gemini ne crée pas d’images. La création d’images peut ne pas être gratuite.",
     "placeholder": "gemini-2.5-flash-image"},
    # ---- extra OpenAI-compatible provider
    {"key": "AI_EXTRA_MODE", "group": "ai_extra", "kind": "select", "label": "Utilisation",
     "options": [["off", "Désactivé"], ["fallback", "En secours (si OpenRouter échoue)"], ["first", "En premier"]]},
    {"key": "AI_EXTRA_NAME", "group": "ai_extra", "kind": "text", "label": "Nom affiché", "placeholder": "Groq"},
    {"key": "AI_EXTRA_BASE_URL", "group": "ai_extra", "kind": "url", "label": "Adresse de l’API (base URL)",
     "placeholder": "https://api.groq.com/openai/v1"},
    {"key": "AI_EXTRA_API_KEY", "group": "ai_extra", "kind": "secret", "label": "Clé API"},
    {"key": "AI_EXTRA_MODELS", "group": "ai_extra", "kind": "list", "label": "Modèle(s)",
     "help": "Un ou plusieurs identifiants, séparés par des virgules, essayés dans l’ordre.",
     "placeholder": "llama-3.3-70b-versatile"},
    {"key": "AI_EXTRA_VISION", "group": "ai_extra", "kind": "bool", "label": "Ces modèles lisent les images"},
    # ---- images & science
    {"key": "IMAGE_GEN_PROVIDER", "group": "images", "kind": "select", "label": "Créateur d’images",
     "options": [["auto", "Automatique (Cloudflare, puis Gemini, sinon Pollinations)"], ["cloudflare", "Cloudflare uniquement"],
                 ["gemini", "Gemini uniquement"],
                 ["pollinations", "Pollinations uniquement"], ["off", "Désactivé"]]},
    {"key": "CLOUDFLARE_ACCOUNT_ID", "group": "images", "kind": "text", "label": "Cloudflare Account ID"},
    {"key": "CLOUDFLARE_API_TOKEN", "group": "images", "kind": "secret", "label": "Jeton Cloudflare (Workers AI)"},
    {"key": "POLLINATIONS_TOKEN", "group": "images", "kind": "secret", "label": "Jeton Pollinations (facultatif)"},
    {"key": "IMAGE_GEN_DAILY_LIMIT", "group": "images", "kind": "int", "min": 0, "max": 500,
     "label": "Images par élève et par jour"},
    {"key": "SCIENCE_APIS_ENABLED", "group": "images", "kind": "bool",
     "label": "Services scientifiques gratuits (séismes, molécules 3D, Wikipédia, images)"},
    # ---- SMTP
    {"key": "SMTP_HOST", "group": "email", "kind": "text", "label": "Serveur SMTP", "placeholder": "smtp.gmail.com"},
    {"key": "SMTP_PORT", "group": "email", "kind": "int", "min": 1, "max": 65535, "label": "Port"},
    {"key": "SMTP_USER", "group": "email", "kind": "text", "label": "Utilisateur"},
    {"key": "SMTP_PASSWORD", "group": "email", "kind": "secret", "label": "Mot de passe (d’application)"},
    {"key": "SMTP_FROM", "group": "email", "kind": "text", "label": "Expéditeur", "placeholder": "Ilmova <vous@exemple.org>"},
    {"key": "SMTP_SSL", "group": "email", "kind": "bool", "label": "SSL direct (port 465) au lieu de STARTTLS"},
    # ---- TURN
    {"key": "TURN_URLS", "group": "calls", "kind": "list", "label": "Adresses TURN",
     "placeholder": "turn:turn.exemple.org:3478,turns:turn.exemple.org:5349"},
    {"key": "TURN_SECRET", "group": "calls", "kind": "secret", "label": "Secret partagé (use-auth-secret)"},
    # ---- site
    {"key": "ALLOW_STUDENT_REGISTRATION", "group": "site", "kind": "bool", "label": "Les élèves peuvent créer leur compte"},
    {"key": "CHAT_RATE_LIMIT_PER_MINUTE", "group": "site", "kind": "int", "min": 1, "max": 1000,
     "label": "Questions à l’assistant par minute (par adresse IP)"},
]
BY_KEY = {f["key"]: f for f in FIELDS}
DEFAULTS = {"GEMINI_API_KEY": "", "GEMINI_MODE": "fallback", "GEMINI_MODELS": ["gemini-3.8-flash", "gemini-2.5-flash"],
            "GEMINI_IMAGE_MODEL": "","AI_EXTRA_MODE": "off", "AI_EXTRA_NAME": "", "AI_EXTRA_BASE_URL": "", "AI_EXTRA_API_KEY": "",
            "AI_EXTRA_MODELS": [], "AI_EXTRA_VISION": False}

# Ready-made values for the "extra provider" form (the admin still pastes their own key).
PRESETS = [
    {"id": "groq", "name": "Groq", "base_url": "https://api.groq.com/openai/v1", "models": "llama-3.3-70b-versatile",
     "keys_url": "https://console.groq.com/keys", "note": "Offre gratuite avec limites par minute."},
    {"id": "mistral", "name": "Mistral", "base_url": "https://api.mistral.ai/v1", "models": "mistral-small-latest",
     "keys_url": "https://console.mistral.ai/api-keys", "note": "Offre « Experiment » gratuite."},
    {"id": "ollama", "name": "Ollama (sur ce serveur)", "base_url": "http://localhost:11434/v1", "models": "llama3.2",
     "keys_url": "https://ollama.com", "note": "Modèle installé sur votre propre machine : aucune clé nécessaire."},
]


class SettingsError(ValueError):
    pass


# --------------------------------------------------------------------------- encryption
def _fernet(secret_key: str) -> Fernet:
    raw = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"svt-ai/settings", info=b"v1").derive(secret_key.encode())
    return Fernet(base64.urlsafe_b64encode(raw))


def encrypt(value: str, secret_key: str) -> str:
    return ENC_PREFIX + _fernet(secret_key).encrypt(value.encode()).decode()


def decrypt(stored: str, secret_key: str) -> str:
    if not stored.startswith(ENC_PREFIX):
        raise InvalidToken
    return _fernet(secret_key).decrypt(stored[len(ENC_PREFIX):].encode()).decode()


# --------------------------------------------------------------------------- parsing
def _as_list(value) -> list[str]:
    if isinstance(value, list):
        items = value
    else:
        items = str(value or "").replace("\n", ",").split(",")
    return [str(x).strip().strip('"').strip("'") for x in items if str(x).strip()]


def _local_host(host: str) -> bool:
    if host in ("localhost", "host.docker.internal"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _check_url(value: str) -> str:
    parts = urlsplit(value)
    host = (parts.hostname or "").lower()
    if not host or parts.username or parts.password:
        raise SettingsError("Adresse invalide (ex. https://api.exemple.com/v1).")
    if parts.scheme == "http" and not _local_host(host):
        raise SettingsError("Utilisez une adresse en https:// (http:// seulement pour localhost).")
    if parts.scheme not in ("http", "https"):
        raise SettingsError("Adresse invalide : elle doit commencer par https://.")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if ip is not None and (ip.is_link_local or ip.is_multicast or ip.is_unspecified):
        raise SettingsError("Cette adresse n’est pas autorisée.")
    return value.rstrip("/")


def parse(field: dict, value):
    """Validate a value typed in the admin page and return its config form."""
    kind = field["kind"]
    if kind == "bool":
        if isinstance(value, bool):
            return value
        return str(value).strip().lower() in ("1", "true", "on", "oui", "yes")
    if kind == "int":
        try:
            n = int(str(value).strip())
        except ValueError:
            raise SettingsError(f"« {field['label']} » doit être un nombre entier.")
        if not field.get("min", -10**9) <= n <= field.get("max", 10**9):
            raise SettingsError(f"« {field['label']} » doit être entre {field.get('min')} et {field.get('max')}.")
        return n
    if kind == "list":
        items = _as_list(value)
        if any(len(x) > 200 for x in items) or len(items) > 30:
            raise SettingsError(f"« {field['label']} » : liste trop longue.")
        return items
    if kind == "select":
        allowed = [o[0] for o in field["options"]]
        if value not in allowed:
            raise SettingsError(f"« {field['label']} » : valeur inconnue.")
        return value
    text = str(value or "").strip().strip('"').strip("'").strip()
    if len(text) > 4000 or "\n" in text:
        raise SettingsError(f"« {field['label']} » : valeur invalide.")
    if kind == "url" and text:
        text = _check_url(text)
    return text


def _serialize(field: dict, value) -> str:
    return json.dumps(value, ensure_ascii=False)


def _deserialize(field: dict, raw: str):
    return json.loads(raw)


# --------------------------------------------------------------------------- state per process
_state = {"version": None, "checked": 0.0, "lock": threading.Lock()}


def _base(app) -> dict:
    """The values coming from .env / defaults, captured once before any override."""
    store = app.extensions.setdefault("svt_settings_base", {})
    if not store:
        for f in FIELDS:
            store[f["key"]] = app.config.get(f["key"], DEFAULTS.get(f["key"]))
    return store


def _overrides(app) -> tuple[dict, set[str]]:
    """Decrypted overrides from the database, and keys whose secret cannot be decrypted."""
    rows = Setting.query.filter(Setting.key.like(f"{PREFIX}%")).all()
    out, broken = {}, set()
    for row in rows:
        key = row.key[len(PREFIX):]
        field = BY_KEY.get(key)
        if not field:
            continue
        try:
            if field["kind"] == "secret":
                out[key] = decrypt(row.value, app.config["SECRET_KEY"])
            else:
                out[key] = _deserialize(field, row.value)
        except (InvalidToken, ValueError, TypeError):
            broken.add(key)
    return out, broken


def apply(app) -> None:
    """Put .env values + admin overrides into app.config (this process)."""
    base = _base(app)
    try:
        overrides, broken = _overrides(app)
    except Exception:   # table missing during first start, etc.
        log.exception("Could not read admin settings")
        return
    for f in FIELDS:
        key = f["key"]
        app.config[key] = overrides[key] if key in overrides else base.get(key)
    if broken:
        log.warning("Admin settings %s cannot be decrypted (SECRET_KEY changed?): enter them again.", sorted(broken))
    _state["version"] = Setting.get(VERSION_KEY, "0")
    _state["checked"] = time.monotonic()


def refresh_if_changed(app) -> None:
    """Cheap check, at most every CHECK_EVERY_SECONDS: another process may have saved settings."""
    now = time.monotonic()
    if now - _state["checked"] < CHECK_EVERY_SECONDS and _state["version"] is not None:
        return
    with _state["lock"]:
        _state["checked"] = now
        try:
            version = Setting.get(VERSION_KEY, "0")
        except Exception:
            return
        if version != _state["version"]:
            apply(app)


def _bump() -> None:
    Setting.put(VERSION_KEY, str(int(Setting.get(VERSION_KEY, "0") or 0) + 1))


# --------------------------------------------------------------------------- admin API helpers
def _mask(value: str) -> str:
    value = str(value or "")
    if not value:
        return ""
    return "••••" + (value[-4:] if len(value) >= 12 else "")


def describe(app) -> dict:
    base = _base(app)
    overrides, broken = _overrides(app)
    fields = []
    for f in FIELDS:
        key = f["key"]
        has_env = base.get(key) not in (None, "", [])
        source = "admin" if key in overrides else ("broken" if key in broken else ("env" if has_env else "default"))
        current = app.config.get(key)
        item = {k: v for k, v in f.items() if k != "group"}
        item.update(group=f["group"], source=source, overridden=key in overrides or key in broken)
        if f["kind"] == "secret":
            item.update(is_set=bool(current), preview=_mask(current))
        else:
            item.update(value=current if current is not None else DEFAULTS.get(key), env_value=base.get(key))
        fields.append(item)
    return {"groups": GROUPS, "fields": fields, "presets": PRESETS,
            "broken": sorted(broken), "version": Setting.get(VERSION_KEY, "0")}


def update(app, changes: dict) -> list[str]:
    """changes: {KEY: value} to override, {KEY: None} to go back to .env. Returns changed keys.
    Values are validated BEFORE anything is written: one bad value = nothing saved."""
    if not isinstance(changes, dict) or not changes:
        raise SettingsError("Aucune modification reçue.")
    prepared = []
    for key, value in changes.items():
        field = BY_KEY.get(key)
        if not field:
            raise SettingsError(f"Réglage inconnu : {key}")
        if value is None:
            prepared.append((key, None))
            continue
        parsed = parse(field, value)
        stored = encrypt(parsed, app.config["SECRET_KEY"]) if field["kind"] == "secret" else _serialize(field, parsed)
        prepared.append((key, stored))
    for key, stored in prepared:
        if stored is None:
            row = db.session.get(Setting, PREFIX + key)
            if row:
                db.session.delete(row)
        else:
            Setting.put(PREFIX + key, stored)
    _bump()
    db.session.flush()
    return [k for k, _ in prepared]


def secret_keys(keys) -> list[str]:
    return [k for k in keys if BY_KEY.get(k, {}).get("kind") == "secret"]
