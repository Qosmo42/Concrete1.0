"""Secure team invitation service with hashed codes/tokens, expiry, max uses, and revocation."""

from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, Optional

from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.services.team_service import TeamService
from app.utils.security import (
    ensure_utc,
    generate_secure_token,
    generate_short_code,
    hash_token,
    to_object_id,
    utc_now,
)


class InvitationService:
    def __init__(self, repos: Repositories, team_service: TeamService):
        self.repos = repos
        self.team_service = team_service

    def create_invitation(self, captain_doc: dict, data: dict) -> Dict[str, Any]:
        team = self.team_service.require_team_captain(data["team_id"], captain_doc)
        expires_hours = int(data.get("expires_in_hours", 72))
        max_uses = int(data.get("max_uses", 10))
        now = utc_now()

        raw_code = generate_short_code(8)
        raw_token = generate_secure_token(24)

        inv_doc = {
            "team_id": team["_id"],
            "created_by": captain_doc["_id"],
            "invitation_code_hash": hash_token(raw_code),
            "invitation_token_hash": hash_token(raw_token),
            "code_prefix": raw_code[:3],  # safe non-secret identifier for listing
            "max_uses": max_uses,
            "uses_count": 0,
            "revoked": False,
            "created_at": now,
            "expires_at": now + timedelta(hours=expires_hours),
        }
        inv_id = self.repos.team_invitations.insert_one(inv_doc)

        return {
            "invitation_id": str(inv_id),
            "team_id": str(team["_id"]),
            "team_name": team.get("name"),
            # Raw code/token returned ONCE at creation; only hashes are stored in MongoDB!
            "invitation_code": raw_code,
            "invitation_token": raw_token,
            "expires_at": inv_doc["expires_at"].isoformat(),
            "max_uses": max_uses,
        }

    def _lookup_valid_invitation(
        self, code: Optional[str] = None, token: Optional[str] = None
    ) -> dict:
        inv = None
        if code:
            inv = self.repos.team_invitations.find_one(
                {"invitation_code_hash": hash_token(code.strip().upper())}
            )
        elif token:
            inv = self.repos.team_invitations.find_one(
                {"invitation_token_hash": hash_token(token.strip())}
            )
        if not inv:
            raise AppError("Invitation not found or invalid.", "INVALID_INVITATION", 404)
        if inv.get("revoked"):
            raise AppError("This invitation has been revoked.", "INVITATION_REVOKED", 400)
        if ensure_utc(inv["expires_at"]) < utc_now():
            raise AppError("This invitation has expired.", "INVITATION_EXPIRED", 400)
        if int(inv.get("uses_count", 0)) >= int(inv.get("max_uses", 0)):
            raise AppError(
                "This invitation has reached its maximum usage limit.",
                "INVITATION_EXHAUSTED",
                400,
            )
        return inv

    def validate_code(self, code: str) -> Dict[str, Any]:
        inv = self._lookup_valid_invitation(code=code)
        team = self.repos.teams.find_one({"_id": inv["team_id"]})
        return {
            "valid": True,
            "team_id": str(inv["team_id"]),
            "team_name": team.get("name") if team else None,
            "expires_at": inv["expires_at"].isoformat(),
            "uses_remaining": int(inv["max_uses"]) - int(inv["uses_count"]),
        }

    def join_team(
        self, user_doc: dict, code: Optional[str] = None, token: Optional[str] = None
    ) -> Dict[str, Any]:
        if user_doc.get("role") not in {"player", "coach", "captain"}:
            raise AppError("Role cannot join a team.", "FORBIDDEN", 403)
        inv = self._lookup_valid_invitation(code=code, token=token)
        team = self.repos.teams.find_one({"_id": inv["team_id"]})
        if not team:
            raise AppError("Associated team no longer exists.", "NOT_FOUND", 404)

        existing = self.repos.team_members.find_one(
            {"team_id": team["_id"], "user_id": user_doc["_id"]}
        )
        if existing and existing.get("status") == "active":
            raise AppError("You are already an active member of this team.", "DUPLICATE_MEMBERSHIP", 409)

        now = utc_now()
        if existing:
            self.repos.team_members.update_one(
                {"_id": existing["_id"]},
                {"$set": {"status": "active", "role": user_doc["role"], "joined_at": now}},
            )
            membership_id = existing["_id"]
        else:
            membership_id = self.repos.team_members.insert_one(
                {
                    "team_id": team["_id"],
                    "user_id": user_doc["_id"],
                    "role": user_doc["role"],
                    "status": "active",
                    "joined_at": now,
                }
            )

        self.repos.team_invitations.update_one(
            {"_id": inv["_id"]}, {"$inc": {"uses_count": 1}}
        )
        return {
            "membership_id": str(membership_id),
            "team_id": str(team["_id"]),
            "team_name": team.get("name"),
            "role": user_doc["role"],
            "joined_at": now.isoformat(),
        }

    def revoke_invitation(self, team_id_str: str, invitation_id_str: str, captain_doc: dict) -> None:
        team = self.team_service.require_team_captain(team_id_str, captain_doc)
        inv_id = to_object_id(invitation_id_str)
        if inv_id is None:
            raise AppError("Invalid invitation ID.", "INVALID_ID", 400)
        inv = self.repos.team_invitations.find_one({"_id": inv_id, "team_id": team["_id"]})
        if not inv:
            raise AppError("Invitation not found for this team.", "NOT_FOUND", 404)
        self.repos.team_invitations.update_one(
            {"_id": inv_id}, {"$set": {"revoked": True, "revoked_at": utc_now()}}
        )
