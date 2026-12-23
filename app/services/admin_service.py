"""Admin portal analytics, user/team/ground management, engine monitoring, and audit logging."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.services.intelligence_service import IntelligenceService
from app.utils.security import generate_short_code, safe_user_dict, to_object_id, utc_now


class AdminService:
    def __init__(self, repos: Repositories, intelligence_service: IntelligenceService):
        self.repos = repos
        self.intelligence_service = intelligence_service

    def _audit(self, admin_doc: dict, action: str, target_type: str, target_id: str, details: dict) -> None:
        self.repos.admin_audit_logs.insert_one(
            {
                "admin_id": admin_doc["_id"],
                "admin_email": admin_doc.get("email"),
                "action": action,
                "target_type": target_type,
                "target_id": target_id,
                "details": details,
                "created_at": utc_now(),
            }
        )

    def dashboard_stats(self) -> Dict[str, Any]:
        return {
            "users": {
                "total": self.repos.users.count(),
                "captains": self.repos.users.count({"role": "captain"}),
                "players": self.repos.users.count({"role": "player"}),
                "coaches": self.repos.users.count({"role": "coach"}),
                "admins": self.repos.users.count({"role": "admin"}),
                "active": self.repos.users.count({"status": "active"}),
                "inactive": self.repos.users.count({"status": "inactive"}),
                "suspended": self.repos.users.count({"status": "suspended"}),
                "pending": self.repos.users.count({"status": "pending"}),
            },
            "teams_total": self.repos.teams.count(),
            "grounds_total": self.repos.grounds.count(),
            "monitoring_stations_total": self.repos.monitoring_stations.count(),
            "practice_plans_total": self.repos.practice_plans.count(),
            "analysis_runs_total": self.repos.analysis_runs.count(),
            "recent_analysis_runs": self.repos.analysis_runs.find_many(
                sort=[("created_at", -1)], limit=5
            ),
            "engine_health": self.intelligence_service.health(),
            "database_status": self.repos.db.status,
        }

    def list_users(
        self, *, role: Optional[str] = None, search: Optional[str] = None, skip: int = 0, limit: int = 20
    ) -> Dict[str, Any]:
        query: dict = {}
        if role:
            query["role"] = role.strip().lower()
        if search:
            pat = search.strip()
            query["$or"] = [
                {"full_name": {"$regex": pat, "$options": "i"}},
                {"email": {"$regex": pat, "$options": "i"}},
            ]
        total = self.repos.users.count(query)
        docs = self.repos.users.find_many(query, sort=[("created_at", -1)], skip=skip, limit=limit)
        return {"items": [safe_user_dict(d) for d in docs], "total": total}

    def get_user(self, user_id_str: str) -> dict:
        uid = to_object_id(user_id_str)
        if uid is None:
            raise AppError("Invalid user ID.", "INVALID_ID", 400)
        doc = self.repos.users.find_one({"_id": uid})
        if not doc:
            raise AppError("User not found.", "NOT_FOUND", 404)
        return safe_user_dict(doc)

    def update_user_status(self, admin_doc: dict, user_id_str: str, status: str, reason: str = "") -> dict:
        uid = to_object_id(user_id_str)
        if uid is None:
            raise AppError("Invalid user ID.", "INVALID_ID", 400)
        if uid == admin_doc["_id"] and status != "active":
            raise AppError("Admin cannot deactivate or suspend their own account.", "INVALID_OPERATION", 400)
        user = self.repos.users.find_one({"_id": uid})
        if not user:
            raise AppError("User not found.", "NOT_FOUND", 404)
        old_status = user.get("status")
        self.repos.users.update_one(
            {"_id": uid},
            {"$set": {"status": status, "updated_at": utc_now()}},
        )
        self._audit(
            admin_doc,
            "user_status_updated",
            "user",
            str(uid),
            {"from_status": old_status, "to_status": status, "reason": reason},
        )
        user["status"] = status
        return safe_user_dict(user)

    def list_teams(self, *, search: Optional[str] = None, skip: int = 0, limit: int = 20) -> Dict[str, Any]:
        query: dict = {}
        if search:
            query["name"] = {"$regex": search.strip(), "$options": "i"}
        total = self.repos.teams.count(query)
        teams = self.repos.teams.find_many(query, sort=[("created_at", -1)], skip=skip, limit=limit)
        for t in teams:
            t["member_count"] = self.repos.team_members.count({"team_id": t["_id"], "status": "active"})
        return {"items": teams, "total": total}

    def get_team(self, team_id_str: str) -> dict:
        tid = to_object_id(team_id_str)
        if tid is None:
            raise AppError("Invalid team ID.", "INVALID_ID", 400)
        team = self.repos.teams.find_one({"_id": tid})
        if not team:
            raise AppError("Team not found.", "NOT_FOUND", 404)
        team["member_count"] = self.repos.team_members.count({"team_id": tid, "status": "active"})
        return team

    def list_grounds(self, *, skip: int = 0, limit: int = 50) -> Dict[str, Any]:
        total = self.repos.grounds.count()
        items = self.repos.grounds.find_many(sort=[("name", 1)], skip=skip, limit=limit)
        return {"items": items, "total": total}

    def create_ground(self, admin_doc: dict, data: dict) -> dict:
        gid = (data.get("ground_id") or f"GRD_{generate_short_code(6)}").strip().upper()
        if self.repos.grounds.find_one({"ground_id": gid}):
            raise AppError(f"Ground ID '{gid}' already exists.", "DUPLICATE_GROUND", 409)
        now = utc_now()
        doc = {
            "ground_id": gid,
            "name": data["name"].strip(),
            "city": data["city"].strip(),
            "latitude": float(data["latitude"]),
            "longitude": float(data["longitude"]),
            "location": {"type": "Point", "coordinates": [float(data["longitude"]), float(data["latitude"])]},
            "surface_type": data.get("surface_type", "turf"),
            "ground_type": data.get("ground_type", "urban_institutional"),
            "land_use_profile": data.get("land_use_profile"),
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        oid = self.repos.grounds.insert_one(doc)
        doc["_id"] = oid
        self._audit(admin_doc, "ground_created", "ground", gid, {"name": doc["name"]})
        return doc

    def update_ground(self, admin_doc: dict, ground_id: str, data: dict) -> dict:
        existing = self.repos.grounds.find_one({"ground_id": ground_id})
        if not existing:
            raise AppError("Ground not found.", "NOT_FOUND", 404)
        updates = dict(data)
        if "latitude" in updates or "longitude" in updates:
            lat = float(updates.get("latitude", existing["latitude"]))
            lon = float(updates.get("longitude", existing["longitude"]))
            updates["location"] = {"type": "Point", "coordinates": [lon, lat]}
        updates["updated_at"] = utc_now()
        self.repos.grounds.update_one({"_id": existing["_id"]}, {"$set": updates})
        existing.update(updates)
        self._audit(admin_doc, "ground_updated", "ground", ground_id, {"fields": list(data.keys())})
        return existing

    def update_ground_status(self, admin_doc: dict, ground_id: str, is_active: bool) -> dict:
        existing = self.repos.grounds.find_one({"ground_id": ground_id})
        if not existing:
            raise AppError("Ground not found.", "NOT_FOUND", 404)
        self.repos.grounds.update_one(
            {"_id": existing["_id"]},
            {"$set": {"is_active": bool(is_active), "updated_at": utc_now()}},
        )
        existing["is_active"] = bool(is_active)
        self._audit(admin_doc, "ground_status_updated", "ground", ground_id, {"is_active": bool(is_active)})
        return existing

    def list_stations(self, *, skip: int = 0, limit: int = 50) -> Dict[str, Any]:
        total = self.repos.monitoring_stations.count()
        items = self.repos.monitoring_stations.find_many(skip=skip, limit=limit)
        return {"items": items, "total": total}

    def list_engine_analyses(self, *, skip: int = 0, limit: int = 20) -> Dict[str, Any]:
        total = self.repos.analysis_runs.count()
        items = self.repos.analysis_runs.find_many(sort=[("created_at", -1)], skip=skip, limit=limit)
        return {"items": items, "total": total}

    def list_audit_logs(self, *, skip: int = 0, limit: int = 50) -> Dict[str, Any]:
        total = self.repos.admin_audit_logs.count()
        items = self.repos.admin_audit_logs.find_many(sort=[("created_at", -1)], skip=skip, limit=limit)
        return {"items": items, "total": total}
