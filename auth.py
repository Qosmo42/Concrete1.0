"""
auth.py - password hashing (Argon2id), TOTP multi-factor, and brute-force lockout.
"""
import time
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError
import pyotp
import config
from db import get_db

# Argon2id is memory-hard: GPU/ASIC cracking is expensive. Salt is random and embedded in the hash.
ph = PasswordHasher(time_cost=config.ARGON2_TIME_COST,
                    memory_cost=config.ARGON2_MEMORY_KIB,
                    parallelism=config.ARGON2_PARALLELISM)
# Used when the username does not exist, so "unknown user" takes as long as "wrong password"
# (prevents username enumeration through response timing).
DUMMY_HASH = ph.hash("dummy-password-for-timing-equalisation")


def hash_password(pw: str) -> str:
    return ph.hash(pw)


def verify_password(stored_hash: str, pw: str) -> bool:
    try:
        return ph.verify(stored_hash, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def password_policy_error(pw: str):
    if len(pw) < config.MIN_PASSWORD_LEN:
        return f"Password must be at least {config.MIN_PASSWORD_LEN} characters."
    if pw.lower() == pw or pw.upper() == pw or not any(c.isdigit() for c in pw):
        return "Use upper and lower case letters and at least one digit."
    return None


# ------------------------------------------------------------------ TOTP (RFC 6238)
def new_totp_secret() -> str:
    return pyotp.random_base32()


def totp_uri(username: str, secret: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name="SecureVault")


def verify_totp(secret: str, code: str) -> bool:
    # valid_window=1 tolerates +-30 s clock drift between phone and server
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)


# ------------------------------------------------------------------ lockout
def is_locked(user) -> bool:
    return user["locked_until"] > time.time()


def register_failure(user_id: int) -> bool:
    """Count a failed attempt. Returns True if this failure triggered a lockout."""
    conn = get_db()
    row = conn.execute("SELECT failed_attempts FROM users WHERE id=?", (user_id,)).fetchone()
    attempts = row["failed_attempts"] + 1
    locked = attempts >= config.MAX_FAILED_LOGINS
    if locked:
        conn.execute("UPDATE users SET failed_attempts=0, locked_until=? WHERE id=?",
                     (time.time() + config.LOCKOUT_SECONDS, user_id))
    else:
        conn.execute("UPDATE users SET failed_attempts=? WHERE id=?", (attempts, user_id))
    conn.commit(); conn.close()
    return locked


def reset_failures(user_id: int):
    conn = get_db()
    conn.execute("UPDATE users SET failed_attempts=0, locked_until=0 WHERE id=?", (user_id,))
    conn.commit(); conn.close()
