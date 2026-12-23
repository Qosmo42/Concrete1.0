"""Password hashing: Argon2id (argon2-cffi), with transparent upgrade of older hashes.

Accounts created before v8 carry Werkzeug hashes (scrypt / pbkdf2). They keep working: at the
next successful login the password is re-hashed with Argon2id. If argon2-cffi is missing
(an unusual host), we fall back to Werkzeug's scrypt so the platform never stops working;
the security dashboard reports it.
"""
from werkzeug.security import check_password_hash, generate_password_hash

try:
    from argon2 import PasswordHasher
    from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
    # OWASP 2024 minimum for Argon2id: m=19 MiB, t=2, p=1. We use 19 MiB / t=2 / p=1:
    # ~30-60 ms per login on a small server, cheap enough for a classroom-size platform.
    _ph = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)
except ImportError:   # pragma: no cover
    _ph = None

ARGON_PREFIX = "$argon2"
# A real hash of a random password: verified when the account does not exist, so a wrong
# username takes as long as a wrong password (no timing oracle on usernames).
_DUMMY = None


def argon2_available() -> bool:
    return _ph is not None


def hash_password(password: str) -> str:
    if _ph is not None:
        return _ph.hash(password)
    return generate_password_hash(password, method="scrypt")


def verify_password(stored: str | None, password: str) -> bool:
    if not stored:
        return False
    if stored.startswith(ARGON_PREFIX):
        if _ph is None:
            return False
        try:
            return _ph.verify(stored, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False
    try:
        return check_password_hash(stored, password)
    except (ValueError, TypeError):
        return False


def needs_rehash(stored: str | None) -> bool:
    if not stored or _ph is None:
        return False
    if not stored.startswith(ARGON_PREFIX):
        return True
    try:
        return _ph.check_needs_rehash(stored)
    except InvalidHashError:
        return True


def burn_time(password: str) -> None:
    """Spend the cost of one verification (used when the account does not exist)."""
    global _DUMMY
    if _DUMMY is None:
        _DUMMY = hash_password("dummy-password-for-timing-0")
    verify_password(_DUMMY, password)
