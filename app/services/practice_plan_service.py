"""Practice plan creation, ground selection, updates, cancellation, and Share-to-Team."""

from __future__ import annotations

from typing import Any, Dict, List

from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.services.intelligence_service import IntelligenceService
from app.services.message_service import MessageService
from app.services.notification_service import NotificationService
from app.services.team_service import TeamService
from app.utils.security import to_object_id, utc_now


class PracticePlanService:
    def __init__(
        self,
        repos: Repositories,
        intelligence_service: IntelligenceService,
        team_service: TeamService,
        message_service: MessageService,
        notification_service: NotificationService,
    ):
        self.repos = repos
        self.intelligence_service = intelligence_service
        self.team_service = team_service
        self.message_service = message_service
        self.notification_service = notification_service

    def _find_ground_in_analysis(self, run: dict, ground_id: str) -> dict:
        for ga in run.get("ground_analysis", []):
            if str(ga.get("ground_id")) == str(ground_id):
                return ga
        raise AppError(
            f"Ground '{ground_id}' was not part of analysis run '{run.get('analysis_run_id')}'.",
            "GROUND_NOT_IN_ANALYSIS",
            404,
        )

    def select_ground(self, captain_doc: dict, analysis_run_id: str, ground_id: str) -> Dict[str, Any]:
        run = self.intelligence_service.get_analysis_for_captain(analysis_run_id, captain_doc)
        ga = self._find_ground_in_analysis(run, ground_id)
        now = utc_now()
        self.repos.analysis_runs.update_one(
            {"analysis_run_id": analysis_run_id},
            {"$set": {"selected_ground_id": ground_id, "selected_at": now}},
        )
        return {
            "analysis_run_id": analysis_run_id,
            "selected_ground_id": ground_id,
            "ground_name": ga.get("name"),
            "risk_and_uncertainty": ga.get("risk_and_uncertainty"),
            "decision": ga.get("decision"),
            "selected_at": now.isoformat(),
        }

    def create_plan(self, captain_doc: dict, data: dict) -> dict:
        run = self.intelligence_service.get_analysis_for_captain(data["analysis_run_id"], captain_doc)
        ga = self._find_ground_in_analysis(run, data["ground_id"])
        ru = ga.get("risk_and_uncertainty") or {}

        team_id = None
        if data.get("team_id"):
            team = self.team_service.require_team_captain(data["team_id"], captain_doc)
            team_id = team["_id"]

        now = utc_now()
        plan_doc = {
            "captain_id": captain_doc["_id"],
            "team_id": team_id,
            "analysis_run_id": data["analysis_run_id"],
            "ground_id": data["ground_id"],
            "ground_name": ga.get("name"),
            "ground_location": {
                "latitude": ga.get("latitude"),
                "longitude": ga.get("longitude"),
                "city": (run.get("location") or {}).get("city"),
            },
            "practice_date": data["practice_date"],
            "start_time": data["start_time"],
            "end_time": data["end_time"],
            "air_quality_summary": {
                "data_mode": run.get("data_mode"),
                "AQI": ru.get("AQI"),
                "AQI_category": ru.get("AQI_category"),
                "aqi_calculation_status": ru.get("aqi_calculation_status"),
                "pollutant_values": ru.get("pollutant_values"),
                "forecast_summary": run.get("forecast_summary"),
            },
            "risk_level": ru.get("risk_level"),
            "confidence_level": ru.get("confidence_level"),
            "explanation": (ga.get("decision") or {}).get("explanation"),
            "captain_message": str(data.get("captain_message", "")).strip(),
            "status": "scheduled",
            "shared_at": None,
            "created_at": now,
            "updated_at": now,
        }
        pid = self.repos.practice_plans.insert_one(plan_doc)
        plan_doc["_id"] = pid
        return plan_doc

    def _require_owner_plan(self, plan_id_str: str, captain_doc: dict) -> dict:
        pid = to_object_id(plan_id_str)
        if pid is None:
            raise AppError("Invalid practice plan ID.", "INVALID_ID", 400)
        plan = self.repos.practice_plans.find_one({"_id": pid})
        if not plan:
            raise AppError("Practice plan not found.", "NOT_FOUND", 404)
        if plan.get("captain_id") != captain_doc["_id"]:
            raise AppError("Only the captain who owns this practice plan can modify it.", "FORBIDDEN", 403)
        return plan

    def update_plan(self, plan_id_str: str, captain_doc: dict, data: dict) -> dict:
        plan = self._require_owner_plan(plan_id_str, captain_doc)
        updates: dict[str, Any] = {}
        for k in ("practice_date", "start_time", "end_time", "captain_message", "status"):
            if k in data:
                updates[k] = data[k]
        if not updates:
            raise AppError("No updatable fields provided.", "EMPTY_UPDATE", 400)
        updates["updated_at"] = utc_now()
        self.repos.practice_plans.update_one({"_id": plan["_id"]}, {"$set": updates})
        plan.update(updates)
        return plan

    def cancel_plan(self, plan_id_str: str, captain_doc: dict) -> dict:
        plan = self._require_owner_plan(plan_id_str, captain_doc)
        now = utc_now()
        self.repos.practice_plans.update_one(
            {"_id": plan["_id"]},
            {"$set": {"status": "cancelled", "updated_at": now, "cancelled_at": now}},
        )
        plan["status"] = "cancelled"
        plan["updated_at"] = now
        return plan

    def share_plan_to_team(
        self, plan_id_str: str, captain_doc: dict, team_id_str: str, captain_message: str = ""
    ) -> Dict[str, Any]:
        plan = self._require_owner_plan(plan_id_str, captain_doc)
        team = self.team_service.require_team_captain(team_id_str, captain_doc)
        now = utc_now()

        msg_note = captain_message.strip() or plan.get("captain_message", "")
        self.repos.practice_plans.update_one(
            {"_id": plan["_id"]},
            {
                "$set": {
                    "team_id": team["_id"],
                    "captain_message": msg_note,
                    "status": "shared",
                    "shared_at": now,
                    "updated_at": now,
                }
            },
        )

        # Create team announcement message
        summary_text = (
            f"Practice Plan: {plan.get('ground_name')} on {plan.get('practice_date')} "
            f"({plan.get('start_time')}–{plan.get('end_time')}). "
            f"Risk: {plan.get('risk_level')}, Evidence Confidence: {plan.get('confidence_level')}."
        )
        if msg_note:
            summary_text += f" Message from Captain: {msg_note}"

        team_msg = self.message_service.create_system_or_plan_message(
            team_id=team["_id"],
            sender_doc=captain_doc,
            content=summary_text,
            message_type="practice_plan",
            metadata={"practice_plan_id": str(plan["_id"]), "ground_id": plan.get("ground_id")},
        )

        # Create MongoDB notifications for all active team members (except captain sender)
        member_ids = self.team_service.get_active_member_ids(team["_id"])
        notified_count = 0
        for uid in member_ids:
            if uid == captain_doc["_id"]:
                continue
            self.notification_service.create_notification(
                user_id=uid,
                title=f"New Practice Plan — {team.get('name')}",
                body=summary_text,
                notification_type="practice_plan",
                metadata={
                    "team_id": str(team["_id"]),
                    "practice_plan_id": str(plan["_id"]),
                    "ground_name": plan.get("ground_name"),
                },
            )
            notified_count += 1

        return {
            "practice_plan_id": str(plan["_id"]),
            "team_id": str(team["_id"]),
            "team_name": team.get("name"),
            "team_message_id": str(team_msg["_id"]),
            "notifications_created": notified_count,
            "push_delivery_status": "fcm_not_configured",
            "shared_at": now.isoformat(),
        }

    def list_captain_plans(self, captain_doc: dict, limit: int = 10) -> List[dict]:
        return self.repos.practice_plans.find_many(
            {"captain_id": captain_doc["_id"]}, sort=[("created_at", -1)], limit=limit
        )
