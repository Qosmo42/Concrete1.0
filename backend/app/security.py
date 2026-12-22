from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import User


# ============================================================
# HTTP AUTH
# ============================================================

bearer = HTTPBearer(auto_error=True)


# ============================================================
# PASSWORD FUNCTIONS
# ============================================================

def _password_bytes(password: str) -> bytes:
    """
    Convert password to bcrypt-compatible bytes.

    bcrypt accepts a maximum of 72 bytes.
    """

    if not isinstance(password, str):
        password = str(password)

    data = password.encode("utf-8")

    if len(data) <= 72:
        return data

    # Safely truncate without breaking UTF-8.
    data = data[:72]

    while True:
        try:
            data.decode("utf-8")
            return data
        except UnicodeDecodeError:
            data = data[:-1]


def hash_password(password: str) -> str:
    """
    Create bcrypt password hash.
    """

    data = _password_bytes(password)

    hashed = bcrypt.hashpw(
        data,
        bcrypt.gensalt(rounds=12)
    )

    return hashed.decode("utf-8")


def verify_password(
    password: str,
    password_hash: str
) -> bool:
    """
    Verify bcrypt password.
    """

    try:

        data = _password_bytes(password)

        return bcrypt.checkpw(
            data,
            password_hash.encode("utf-8")
        )

    except Exception:
        return False


# ============================================================
# JWT
# ============================================================

def create_access_token(user: User) -> str:
    """
    Create JWT token.
    """

    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(hours=12),
    }

    return jwt.encode(
        payload,
        settings.secret_key,
        algorithm="HS256",
    )


# ============================================================
# IMPORTANT:
# auth.py imports `token`
#
# from ..security import hash_password, verify_password, token
#
# Therefore this function MUST exist.
# ============================================================

def token(user: User) -> str:
    """
    Compatibility wrapper used by auth.py.
    """

    return create_access_token(user)


# ============================================================
# CURRENT USER
# ============================================================

def current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:

    try:

        payload = jwt.decode(
            credentials.credentials,
            settings.secret_key,
            algorithms=["HS256"],
        )

        user_id = payload.get("sub")

        if user_id is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token",
            )

        try:
            user_id = int(user_id)
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid user ID",
            )

        user = db.get(User, user_id)

        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found",
            )

        return user

    except jwt.ExpiredSignatureError:

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expired",
        )

    except jwt.InvalidTokenError:

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token",
        )


# ============================================================
# ADMIN
# ============================================================

def require_admin(
    user: User = Depends(current_user),
) -> User:

    if user.role != "admin":

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )

    return user