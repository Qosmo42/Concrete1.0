"""Team creation, listing, membership checks, removal, and leaving service."""

from __future__ import annotations

from typing import Any, Dict, List

from bson import ObjectId

from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.utils.security import generate_short_code, safe_user_dict, to_object_id, utc_now


class TeamService:
    def __init__(self, repos: Repositories):
        self.repos = repos

    def _unique_team_code(self) -> str:
        for _ in range(10):
            code = f"TM-{generate_short_code(6)}"
            if not self.repos.teams.find_one({"team_code": code}):
                return code
        return f"TM-{generate_short_code(10)}"

    def create_team(self, captain_doc: dict, data: dict) -> dict:
        if captain_doc.get("role") != "captain":
            raise AppError("Only captains can create teams.", "FORBIDDEN", 403)
        now = utc_now()
        team_doc = {
            "name": str(data["name"]).strip(),
            "description": str(data.get("description", "")).strip(),
            "team_code": self._unique_team_code(),
            "captain_id": captain_doc["_id"],
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        team_id = self.repos.teams.insert_one(team_doc)
        team_doc["_id"] = team_id

        # Automatically assign creating captain as active team member
        self.repos.team_members.insert_one(
            {
                "team_id": team_id,
                "user_id": captain_doc["_id"],
                "role": "captain",
                "status": "active",
                "joined_at": now,
            }
        )
        team_doc["member_count"] = 1
        return team_doc

    def is_member(self, team_id: ObjectId, user_id: ObjectId) -> bool:
        return (
            self.repos.team_members.find_one(
                {"team_id": team_id, "user_id": user_id, "status": "active"}
            )
            is not None
        )

    def require_team_and_member(self, team_id_str: str, user_doc: dict) -> dict:
        tid = to_object_id(team_id_str)
        if tid is None:
            raise AppError("Invalid team ID.", "INVALID_ID", 400)
        team = self.repos.teams.find_one({"_id": tid})
        if not team:
            raise AppError("Team not found.", "NOT_FOUND", 404)
        if user_doc.get("role") != "admin" and not self.is_member(tid, user_doc["_id"]):
            raise AppError("You are not a member of this team.", "FORBIDDEN", 403)
        return team

    def require_team_captain(self, team_id_str: str, user_doc: dict) -> dict:
        tid = to_object_id(team_id_str)
        if tid is None:
            raise AppError("Invalid team ID.", "INVALID_ID", 400)
        team = self.repos.teams.find_one({"_id": tid})
        if not team:
            raise AppError("Team not found.", "NOT_FOUND", 404)
        if team.get("captain_id") != user_doc["_id"]:
            raise AppError("Only the team's captain can perform this action.", "FORBIDDEN", 403)
        return team

    def list_user_teams(self, user_doc: dict) -> List[dict]:
        memberships = self.repos.team_members.find_many(
            {"user_id": user_doc["_id"], "status": "active"}
        )
        teams: List[dict] = []
        for m in memberships:
            team = self.repos.teams.find_one({"_id": m["team_id"]})
            if team:
                team["member_count"] = self.repos.team_members.count(
                    {"team_id": team["_id"], "status": "active"}
                )
                team["my_role"] = m.get("role")
                teams.append(team)
        return teams

    def get_team_details(self, team_id_str: str, user_doc: dict) -> dict:
        team = self.require_team_and_member(team_id_str, user_doc)
        team["member_count"] = self.repos.team_members.count(
            {"team_id": team["_id"], "status": "active"}
        )
        return team

    def get_team_members(self, team_id_str: str, user_doc: dict) -> List[Dict[str, Any]]:
        team = self.require_team_and_member(team_id_str, user_doc)
        members = self.repos.team_members.find_many(
            {"team_id": team["_id"], "status": "active"}, sort=[("joined_at", 1)]
        )
        enriched: List[Dict[str, Any]] = []
        for m in members:
            u = self.repos.users.find_one({"_id": m["user_id"]})
            enriched.append(
                {
                    "membership_id": str(m["_id"]),
                    "user_id": str(m["user_id"]),
                    "role": m.get("role"),
                    "status": m.get("status"),
                    "joined_at": m.get("joined_at"),
                    "user": safe_user_dict(u) if u else None,
                }
            )
        return enriched

    def get_active_member_ids(self, team_id: ObjectId) -> List[ObjectId]:
        members = self.repos.team_members.find_many({"team_id": team_id, "status": "active"})
        return [m["user_id"] for m in members]

    def remove_member(self, team_id_str: str, target_user_id_str: str, captain_doc: dict) -> None:
        team = self.require_team_captain(team_id_str, captain_doc)
        target_uid = to_object_id(target_user_id_str)
        if target_uid is None:
            raise AppError("Invalid user ID.", "INVALID_ID", 400)
        if target_uid == captain_doc["_id"]:
            raise AppError("Captain cannot remove themselves from their own team.", "INVALID_OPERATION", 400)
        member = self.repos.team_members.find_one(
            {"team_id": team["_id"], "user_id": target_uid, "status": "active"}
        )
        if not member:
            raise AppError("Active team member not found.", "NOT_FOUND", 404)
        self.repos.team_members.update_one(
            {"_id": member["_id"]},
            {"$set": {"status": "removed", "removed_at": utc_now()}},
        )

    def leave_team(self, team_id_str: str, user_doc: dict) -> None:
        team = self.require_team_and_member(team_id_str, user_doc)
        if team.get("captain_id") == user_doc["_id"]:
            raise AppError(
                "Captains cannot leave a team they own. Transfer ownership or deactivate the team.",
                "INVALID_OPERATION",
                400,
            )
        self.repos.team_members.update_one(
            {"team_id": team["_id"], "user_id": user_doc["_id"], "status": "active"},
            {"$set": {"status": "left", "left_at": utc_now()}},
        )
