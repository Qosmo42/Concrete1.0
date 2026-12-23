import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Load .env before the Config class reads os.environ (class attributes evaluate at import).
load_dotenv(BASE_DIR / ".env")


def _abs_sqlite(url: str) -> str:
    """Resolve relative sqlite paths against the project root, not the CWD."""
    prefix = "sqlite:///"
    if url.startswith(prefix) and not url.startswith(prefix + "/") and url != "sqlite:///:memory:":
        return prefix + str(BASE_DIR / url[len(prefix):])
    return url


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _list(name: str) -> list[str]:
    return [x.strip() for x in os.environ.get(name, "").split(",") if x.strip()]


# Values that must never be used as SECRET_KEY (defaults, examples).
WEAK_SECRET_KEYS = {"", "dev-insecure-key", "change-me-to-a-long-random-string", "change-me", "secret",
                    "changeme", "your-secret-key", "LCOPY_HNA"}


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-insecure-key")
    SQLALCHEMY_DATABASE_URI = _abs_sqlite(os.environ.get("DATABASE_URL", "sqlite:///database/svt_ai.db"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    UPLOAD_DIR = str(BASE_DIR / os.environ.get("UPLOAD_DIR", "uploads"))
    MAX_CONTENT_LENGTH = int(os.environ.get("MAX_UPLOAD_MB", "25")) * 1024 * 1024

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = os.environ.get("FLASK_ENV") == "production"
    # "__Host-" cookies are only accepted over HTTPS, for this exact host, path "/": no subdomain
    # or plain-http page can overwrite them.
    SESSION_COOKIE_NAME = "__Host-svt_session" if SESSION_COOKIE_SECURE else "svt_session"
    SESSION_ABSOLUTE_DAYS = _int("SESSION_ABSOLUTE_DAYS", 30)                  # "rester connecté"
    PERMANENT_SESSION_LIFETIME = 60 * 60 * 24 * SESSION_ABSOLUTE_DAYS
    SESSION_IDLE_MINUTES = _int("SESSION_IDLE_MINUTES", 120)                   # without "rester connecté"
    SESSION_IDLE_MINUTES_REMEMBER = _int("SESSION_IDLE_MINUTES_REMEMBER", 60 * 24 * 7)
    ADMIN_SESSION_IDLE_MINUTES = _int("ADMIN_SESSION_IDLE_MINUTES", 60)        # admins / super admins
    LOGIN_MAX_FAILURES = _int("LOGIN_MAX_FAILURES", 5)         # then the account is paused...
    LOGIN_LOCK_MINUTES = _int("LOGIN_LOCK_MINUTES", 15)        # ...for this long (doubles each time, max 24 h)
    SECURITY_EVENT_RETENTION_DAYS = _int("SECURITY_EVENT_RETENTION_DAYS", 90)
    # Reverse proxies in front of the app (PythonAnywhere, Hugging Face, Fly, Caddy: 1). 0 = none.
    TRUST_PROXY_HOPS = _int("TRUST_PROXY_HOPS", 0)
    # Header holding the real client IP, set by the host's load balancer (PythonAnywhere: X-Real-IP).
    # Only set this on such a host: elsewhere a visitor could fake the header.
    REAL_IP_HEADER = os.environ.get("REAL_IP_HEADER", "")
    # Other sites allowed to call the API with cookies (normally none: the app is single-origin).
    CORS_ALLOWED_ORIGINS = _list("CORS_ALLOWED_ORIGINS")
    # Extra sources allowed by the Content-Security-Policy (video players, thumbnails).
    CSP_FRAME_SOURCES = _list("CSP_FRAME_SOURCES") or ["https://www.youtube-nocookie.com", "https://www.youtube.com",
                                                       "https://player.vimeo.com"]
    CSP_IMG_SOURCES = _list("CSP_IMG_SOURCES") or ["https://i.ytimg.com", "https://i.vimeocdn.com"]
    CSP_CONNECT_SOURCES = _list("CSP_CONNECT_SOURCES")
    MAX_JSON_KB = _int("MAX_JSON_KB", 2048)
    # Who may a student message? "profile": classmates with the same class + school in the profile, or
    # by a teacher's class; "classes": only members of a teacher's class (strictest). Staff: anyone.
    STUDENT_CONTACT_POLICY = os.environ.get("STUDENT_CONTACT_POLICY", "profile")
    # Live updates (messages, calls, live quiz): "sse" keeps connections open (instant), "poll"
    # answers at once and the browser comes back every REALTIME_POLL_MS (PythonAnywhere WSGI).
    REALTIME_MODE = os.environ.get("REALTIME_MODE", "sse") if os.environ.get("REALTIME_MODE", "sse") in ("sse", "poll") else "sse"
    REALTIME_POLL_MS = _int("REALTIME_POLL_MS", 3000)
    # Web Push (browser notifications even when the site is closed). Free and standard: the
    # browser's own push service (Google, Mozilla, Apple, Microsoft) relays an ENCRYPTED message.
    # Keys: leave empty and the server generates a VAPID key pair once in database/.vapid_private.pem.
    WEB_PUSH_ENABLED = os.environ.get("WEB_PUSH_ENABLED", "1") == "1"
    # v9.1 free science services, called by the server only (the browser never talks to them).
    # Wikipedia summaries, USGS earthquakes and RCSB protein structures need no key.
    SCIENCE_APIS_ENABLED = os.environ.get("SCIENCE_APIS_ENABLED", "1") == "1"
    # AI image creator. "auto": Cloudflare Workers AI if both values below are set (free daily
    # allowance), otherwise Pollinations (free, no account; slower). "off" hides the tool.
    IMAGE_GEN_PROVIDER = os.environ.get("IMAGE_GEN_PROVIDER", "auto")
    CLOUDFLARE_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    CLOUDFLARE_API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    POLLINATIONS_TOKEN = os.environ.get("POLLINATIONS_TOKEN", "")      # optional: removes the free-tier wait
    IMAGE_GEN_DAILY_LIMIT = _int("IMAGE_GEN_DAILY_LIMIT", 15)           # pictures per user per day
    VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")      # PEM text or path to a .pem file
    VAPID_SUBJECT = os.environ.get("VAPID_SUBJECT", "")              # mailto:you@example.org or https://your-site
    # Only these push services may receive requests from the server (protects against SSRF).
    PUSH_ENDPOINT_HOSTS = _list("PUSH_ENDPOINT_HOSTS") or [
        "fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com",
        "web.push.apple.com", ".push.apple.com", ".notify.windows.com"]
    # Quiet hours and "today" are computed in this time zone.
    APP_TIMEZONE = os.environ.get("APP_TIMEZONE", "Africa/Casablanca")
    NOTIFICATION_RETENTION_DAYS = _int("NOTIFICATION_RETENTION_DAYS", 120)
    # Automatic reminders + scheduled notifications run in a background thread of the server.
    # Set 0 where threads are not allowed and run `flask reminders` from a scheduled task instead.
    SCHEDULER_ENABLED = os.environ.get("SCHEDULER_ENABLED", "1") == "1"

    # v9.2 Google Gemini (OpenAI-compatible endpoint). Also editable in Admin → Intégrations & API.
    GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
    GEMINI_MODE = os.environ.get("GEMINI_MODE", "fallback")          # fallback | first | off
    GEMINI_MODELS = _list("GEMINI_MODELS") or ["gemini-3.8-flash", "gemini-2.5-flash"]
    GEMINI_IMAGE_MODEL = os.environ.get("GEMINI_IMAGE_MODEL", "")
    GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"
    OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
    OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
    OPENROUTER_MODELS = [m.strip() for m in os.environ.get("OPENROUTER_MODELS", "").split(",") if m.strip()]
    # Max silence between two bytes from OpenRouter (keepalives count as bytes).
    OPENROUTER_TIMEOUT_SECONDS = int(os.environ.get("OPENROUTER_TIMEOUT_SECONDS", "90"))
    # Free models can be slow to start. If no token arrives in this window, try the next model.
    OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS = int(os.environ.get("OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS", "45"))
    # v11: longest answer the tutor may write (tokens). Detailed math/physics solutions need room.
    AI_MAX_TOKENS = int(os.environ.get("AI_MAX_TOKENS", "3500"))
    OPENROUTER_APP_URL = os.environ.get("OPENROUTER_APP_URL", "http://localhost:5173")
    OPENROUTER_APP_NAME = os.environ.get("OPENROUTER_APP_NAME", "Ilmova")

    # Public URL of the site, used in emailed links (reset password, invitations).
    APP_BASE_URL = os.environ.get("APP_BASE_URL", "http://localhost:5173")
    ALLOW_STUDENT_REGISTRATION = os.environ.get("ALLOW_STUDENT_REGISTRATION", "1") == "1"

    # Optional SMTP. Without it, admins get copyable links instead of emails.
    SMTP_HOST = os.environ.get("SMTP_HOST", "")
    SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
    SMTP_USER = os.environ.get("SMTP_USER", "")
    SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
    SMTP_FROM = os.environ.get("SMTP_FROM", "")
    SMTP_SSL = os.environ.get("SMTP_SSL", "0") == "1"   # 1 for port 465, else STARTTLS
    # Load the built-in AI-written library (labelled "non vérifié") on first start.
    AUTO_SEED_LIBRARY = os.environ.get("AUTO_SEED_LIBRARY", "1") == "1"
    # Domains whose exam files may be labelled "official" in the BAC archive (comma-separated).
    BAC_OFFICIAL_DOMAINS = [d.strip().lower() for d in os.environ.get("BAC_OFFICIAL_DOMAINS", "men.gov.ma").split(",") if d.strip()]

    CHAT_RATE_LIMIT_PER_MINUTE = int(os.environ.get("CHAT_RATE_LIMIT_PER_MINUTE", "12"))
    # Group calls (WebRTC). Optional JSON list of ICE servers, e.g. a free self-hosted TURN server.
    CALL_ICE_SERVERS = os.environ.get("CALL_ICE_SERVERS", "")
    # Optional TURN relay (e.g. your own coturn with use-auth-secret): short-lived credentials are
    # made per user and per call by the server, so the shared secret never reaches the browser.
    TURN_URLS = _list("TURN_URLS")                     # turn:turn.example.org:3478,turns:turn.example.org:5349
    TURN_SECRET = os.environ.get("TURN_SECRET", "")
    TURN_TTL_SECONDS = _int("TURN_TTL_SECONDS", 6 * 3600)
    CALL_MAX_PARTICIPANTS = _int("CALL_MAX_PARTICIPANTS", 8)
    CALL_RING_SECONDS = _int("CALL_RING_SECONDS", 45)
    # live classroom on the class call (peer-to-peer: every extra person costs each browser one stream)
    LIVE_MAX_PARTICIPANTS = _int("LIVE_MAX_PARTICIPANTS", 16)
    # lesson videos uploaded by teachers (MP4 / WebM), streamed with HTTP Range
    VIDEO_MAX_MB = _int("VIDEO_MAX_MB", 500)
    PDF_MAX_MB = _int("PDF_MAX_MB", 100)                 # v13: course books and scanned PDFs
    # v9.3 backups (Admin → Sauvegardes). Folder for the .zip archives; max size of an imported backup.
    BACKUP_DIR = os.environ.get("BACKUP_DIR", "")
    BACKUP_MAX_UPLOAD_MB = _int("BACKUP_MAX_UPLOAD_MB", 2048)
    RETRIEVAL_TOP_K = 6
    DEBUG = os.environ.get("FLASK_ENV") == "development"


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    OPENROUTER_API_KEY = "test-key"
    AUTO_SEED_LIBRARY = False
    # Public URL of the site, used in emailed links (reset password, invitations).
    APP_BASE_URL = os.environ.get("APP_BASE_URL", "http://localhost:5173")
    ALLOW_STUDENT_REGISTRATION = os.environ.get("ALLOW_STUDENT_REGISTRATION", "1") == "1"

    # Optional SMTP. Without it, admins get copyable links instead of emails.
    SMTP_HOST = os.environ.get("SMTP_HOST", "")
    SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
    SMTP_USER = os.environ.get("SMTP_USER", "")
    SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
    SMTP_FROM = os.environ.get("SMTP_FROM", "")
    SMTP_SSL = os.environ.get("SMTP_SSL", "0") == "1"   # 1 for port 465, else STARTTLS

    CHAT_RATE_LIMIT_PER_MINUTE = 1000
    SECRET_KEY = "test-secret-key-not-for-production-0123456789"
