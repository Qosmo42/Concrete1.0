"""
config.py - every security-relevant setting lives here as a named constant,
so each one can be defended in the design note (choice -> alternative -> trade-off).
"""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(DATA_DIR, exist_ok=True)

DB_PATH            = os.path.join(DATA_DIR, "vault.db")
AES_KEY_PATH       = os.path.join(DATA_DIR, "aes256.key")        # data-at-rest key (chmod 600)
RSA_PRIV_PATH      = os.path.join(DATA_DIR, "signing_private.pem")
RSA_PUB_PATH       = os.path.join(DATA_DIR, "signing_public.pem")
COOKIE_SECRET_PATH = os.path.join(DATA_DIR, "cookie_hmac.key")   # HMAC key for session tokens
AUDIT_ANCHOR_PATH  = os.path.join(DATA_DIR, "audit_anchor.txt")  # last audit hash, stored separately

CERT_PATH = os.path.join(BASE_DIR, "certs", "cert.pem")
KEY_PATH  = os.path.join(BASE_DIR, "certs", "key.pem")

# --- Authentication policy -------------------------------------------------
MAX_FAILED_LOGINS = 5          # brute-force defence
LOCKOUT_SECONDS   = 300        # 5 min: stops guessing, but a typo-prone officer recovers quickly
MIN_PASSWORD_LEN  = 10
SESSION_MAX_AGE   = 15 * 60    # 15 min idle-ish lifetime: shift-friendly yet limits stolen-cookie use

# Argon2id parameters = OWASP minimum profile (19 MiB, t=2, p=1): ~tens of ms on a modest VM.
ARGON2_TIME_COST   = 2
ARGON2_MEMORY_KIB  = 19456
ARGON2_PARALLELISM = 1
