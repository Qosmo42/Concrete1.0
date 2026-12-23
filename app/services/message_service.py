"""Team messaging service with membership enforcement and pagination."""

from __future__ import annotations

from typing import Any, Dict, Optional

from bson import ObjectId

from app.repositories.repos import Repositories
from app.services.team_service import TeamService
from app.utils.security import safe_user_dict, utc_now


class MessageService:
    def __init__(self, repos: Repositories, team_service: TeamService):
        self.repos = repos
        self.team_service = team_service

    def send_message(
        self,
        *,
        team_id_str: str,
        sender_doc: dict,
        content: str,
        message_type: str = "general",
        metadata: Optional[dict] = None,
    ) -> dict:
        team = self.team_service.require_team_and_member(team_id_str, sender_doc)
        doc = {
            "team_id": team["_id"],
            "sender_id": sender_doc["_id"],
            "sender_name": sender_doc.get("full_name", ""),
            "sender_role": sender_doc.get("role", ""),
            "message_type": message_type,
            "content": content.strip(),
            "metadata": metadata or {},
            "created_at": utc_now(),
        }
        mid = self.repos.team_messages.insert_one(doc)
        doc["_id"] = mid
        return doc

    def create_system_or_plan_message(
        self,
        *,
        team_id: ObjectId,
        sender_doc: dict,
        content: str,
        message_type: str = "practice_plan",
        metadata: Optional[dict] = None,
    ) -> dict:
        doc = {
            "team_id": team_id,
            "sender_id": sender_doc["_id"],
            "sender_name": sender_doc.get("full_name", ""),
            "sender_role": sender_doc.get("role", ""),
            "message_type": message_type,
            "content": content.strip(),
            "metadata": metadata or {},
            "created_at": utc_now(),
        }
        mid = self.repos.team_messages.insert_one(doc)
        doc["_id"] = mid
        return doc

    def list_messages(
        self, team_id_str: str, user_doc: dict, *, skip: int = 0, limit: int = 20
    ) -> Dict[str, Any]:
        team = self.team_service.require_team_and_member(team_id_str, user_doc)
        query = {"team_id": team["_id"]}
        total = self.repos.team_messages.count(query)
        items = self.repos.team_messages.find_many(
            query, sort=[("created_at", -1)], skip=skip, limit=limit
        )
        return {"items": items, "total": total}
