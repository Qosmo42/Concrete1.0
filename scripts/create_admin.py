"""
Secure Admin bootstrap script.

Admin accounts CANNOT be created via public registration.
Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD, and
optional BOOTSTRAP_ADMIN_PHONE in Backend/.env (or environment), then run:

    python scripts/create_admin.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import create_app
from app.utils.security import hash_password, utc_now


def main() -> None:
    name = os.getenv("BOOTSTRAP_ADMIN_NAME", "").strip()
    email = os.getenv("BOOTSTRAP_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
    phone = os.getenv("BOOTSTRAP_ADMIN_PHONE", "+910000000000").strip()

    if not name or not email or not password:
        print(
            "ERROR: BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and "
            "BOOTSTRAP_ADMIN_PASSWORD must be set in the environment.",
            file=sys.stderr,
        )
        sys.exit(1)
    if len(password) < 8:
        print("ERROR: BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters.", file=sys.stderr)
        sys.exit(1)

    app = create_app()
    with app.app_context():
        db = app.config["DB"]
        if not db.is_connected:
            print(f"ERROR: MongoDB is not connected: {db.last_error}", file=sys.stderr)
            sys.exit(1)
        repos = app.config["REPOS"]
        existing = repos.users.find_one({"email": email})
        if existing:
            print(f"Admin account already exists for '{email}' (role={existing.get('role')}).")
            return
        now = utc_now()
        oid = repos.users.insert_one(
            {
                "full_name": name,
                "email": email,
                "phone": phone,
                "password_hash": hash_password(password),
                "role": "admin",
                "status": "active",
                "email_verified": True,
                "profile_image_url": None,
                "created_at": now,
                "updated_at": now,
                "last_login_at": None,
            }
        )
        print(f"Created admin account '{email}' with id={oid}.")


if __name__ == "__main__":
    main()
