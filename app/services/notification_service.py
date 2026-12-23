"""Notification service backed by MongoDB (architecture ready for future FCM push)."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from bson import ObjectId

from app.config import BaseConfig
from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.utils.security import to_object_id, utc_now


class NotificationService:
    def __init__(self, config: BaseConfig, repos: Repositories):
        self.config = config
        self.repos = repos

    def create_notification(
        self,
        *,
        user_id: ObjectId,
        title: str,
        body: str,
        notification_type: str = "system",
        metadata: Optional[dict] = None,
    ) -> dict:
        doc = {
            "user_id": user_id,
            "title": title,
            "body": body,
            "type": notification_type,
            "metadata": metadata or {},
            "is_read": False,
            "push_delivery_status": "fcm_not_configured" if not self.config.FCM_ENABLED else "pending",
            "created_at": utc_now(),
            "read_at": None,
        }
        nid = self.repos.notifications.insert_one(doc)
        doc["_id"] = nid
        return doc

    def list_notifications(
        self, user_id: ObjectId, *, unread_only: bool = False, skip: int = 0, limit: int = 20
    ) -> Dict[str, Any]:
        query: dict = {"user_id": user_id}
        if unread_only:
            query["is_read"] = False
        total = self.repos.notifications.count(query)
        items = self.repos.notifications.find_many(
            query, sort=[("created_at", -1)], skip=skip, limit=limit
        )
        return {"items": items, "total": total}

    def unread_count(self, user_id: ObjectId) -> int:
        return self.repos.notifications.count({"user_id": user_id, "is_read": False})

    def mark_read(self, user_id: ObjectId, notification_id_str: str) -> dict:
        nid = to_object_id(notification_id_str)
        if nid is None:
            raise AppError("Invalid notification ID.", "INVALID_ID", 400)
        existing = self.repos.notifications.find_one({"_id": nid, "user_id": user_id})
        if not existing:
            raise AppError("Notification not found.", "NOT_FOUND", 404)
        now = utc_now()
        self.repos.notifications.update_one(
            {"_id": nid, "user_id": user_id}, {"$set": {"is_read": True, "read_at": now}}
        )
        existing["is_read"] = True
        existing["read_at"] = now
        return existing

    def mark_all_read(self, user_id: ObjectId) -> int:
        return self.repos.notifications.update_many(
            {"user_id": user_id, "is_read": False},
            {"$set": {"is_read": True, "read_at": utc_now()}},
        )

    def delete_notification(self, user_id: ObjectId, notification_id_str: str) -> None:
        nid = to_object_id(notification_id_str)
        if nid is None:
            raise AppError("Invalid notification ID.", "INVALID_ID", 400)
        deleted = self.repos.notifications.delete_one({"_id": nid, "user_id": user_id})
        if deleted == 0:
            raise AppError("Notification not found.", "NOT_FOUND", 404)
