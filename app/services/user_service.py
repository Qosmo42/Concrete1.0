"""User profile management service."""

from __future__ import annotations

from typing import Dict

from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.utils.security import safe_user_dict, utc_now


class UserService:
    def __init__(self, repos: Repositories):
        self.repos = repos

    def get_profile(self, user_doc: dict) -> Dict:
        return safe_user_dict(user_doc)

    def update_profile(self, user_doc: dict, data: dict) -> Dict:
        # Explicitly prevent role or status tampering via profile update
        allowed = ("full_name", "phone", "profile_image_url")
        updates = {}
        for key in allowed:
            if key in data:
                val = data[key]
                updates[key] = val.strip() if isinstance(val, str) else val

        if not updates:
            raise AppError("No updatable profile fields provided.", "EMPTY_UPDATE", 400)

        updates["updated_at"] = utc_now()
        self.repos.users.update_one({"_id": user_doc["_id"]}, {"$set": updates})
        refreshed = self.repos.users.find_one({"_id": user_doc["_id"]})
        return safe_user_dict(refreshed or user_doc)

    def deactivate_account(self, user_doc: dict) -> Dict:
        now = utc_now()
        self.repos.users.update_one(
            {"_id": user_doc["_id"]},
            {"$set": {"status": "inactive", "updated_at": now, "deactivated_at": now}},
        )
        return {"id": str(user_doc["_id"]), "status": "inactive"}
