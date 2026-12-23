"""Captain-only routes under /api/v1/captain (dashboard, ground search, engine analysis, plans)."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import get_current_user_doc
from app.middleware.authorization import captain_required
from app.utils.responses import error_response, success_response
from app.utils.security import safe_user_dict
from app.utils.validators import (
    AnalyzeRequestSchema,
    CreatePracticePlanSchema,
    SelectGroundSchema,
    SharePracticePlanSchema,
    UpdatePracticePlanSchema,
    validate_payload,
)

captain_bp = Blueprint("captain", __name__, url_prefix="/captain")


@captain_bp.route("/dashboard", methods=["GET"])
@captain_required
def dashboard():
    user = get_current_user_doc()
    services = current_app.config["SERVICES"]
    repos = current_app.config["REPOS"]
    teams = services["teams"].list_user_teams(user)
    plans = services["practice_plans"].list_captain_plans(user, limit=5)
    recent_runs = repos.analysis_runs.find_many(
        {"requested_by": user["_id"]}, sort=[("created_at", -1)], limit=5
    )
    unread = services["notifications"].unread_count(user["_id"])
    return success_response(
        "Captain dashboard retrieved.",
        {
            "profile": safe_user_dict(user),
            "teams": teams,
            "recent_practice_plans": plans,
            "recent_analyses": recent_runs,
            "unread_notifications_count": unread,
        },
    )


@captain_bp.route("/grounds", methods=["GET"])
@captain_required
def search_grounds():
    lat = request.args.get("latitude", type=float)
    lon = request.args.get("longitude", type=float)
    radius_km = request.args.get("radius_km", default=50.0, type=float)
    grounds = current_app.config["SERVICES"]["intelligence"].list_registered_grounds(
        latitude=lat, longitude=lon, max_radius_km=radius_km, active_only=True
    )
    return success_response(
        "Cricket grounds retrieved.",
        {"count": len(grounds), "grounds": grounds},
    )


@captain_bp.route("/analyze", methods=["POST"])
@captain_required
def analyze():
    data, errors = validate_payload(AnalyzeRequestSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    result = current_app.config["SERVICES"]["intelligence"].run_analysis(user, data)
    return success_response("Analysis completed.", result, status_code=200)


@captain_bp.route("/analyses/<analysis_id>", methods=["GET"])
@captain_required
def get_analysis(analysis_id: str):
    user = get_current_user_doc()
    run = current_app.config["SERVICES"]["intelligence"].get_analysis_for_captain(analysis_id, user)
    return success_response("Analysis retrieved.", run)


@captain_bp.route("/recommendations/<analysis_id>", methods=["GET"])
@captain_required
def get_recommendations(analysis_id: str):
    user = get_current_user_doc()
    run = current_app.config["SERVICES"]["intelligence"].get_analysis_for_captain(analysis_id, user)
    return success_response(
        "Recommendations retrieved.",
        {
            "analysis_run_id": analysis_id,
            "data_mode": run.get("data_mode"),
            "recommendations": run.get("recommendations", []),
            "forecast_summary": run.get("forecast_summary"),
            "warnings": run.get("warnings", []),
        },
    )


@captain_bp.route("/select-ground", methods=["POST"])
@captain_required
def select_ground():
    data, errors = validate_payload(SelectGroundSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    result = current_app.config["SERVICES"]["practice_plans"].select_ground(
        user, data["analysis_run_id"], data["ground_id"]
    )
    return success_response("Ground selected.", result)


@captain_bp.route("/practice-plans", methods=["POST"])
@captain_required
def create_practice_plan():
    data, errors = validate_payload(CreatePracticePlanSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    plan = current_app.config["SERVICES"]["practice_plans"].create_plan(user, data)
    return success_response("Practice plan created.", plan, status_code=201)


@captain_bp.route("/practice-plans/<plan_id>", methods=["PUT"])
@captain_required
def update_practice_plan(plan_id: str):
    data, errors = validate_payload(UpdatePracticePlanSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    plan = current_app.config["SERVICES"]["practice_plans"].update_plan(plan_id, user, data)
    return success_response("Practice plan updated.", plan)


@captain_bp.route("/practice-plans/<plan_id>", methods=["DELETE"])
@captain_required
def delete_practice_plan(plan_id: str):
    user = get_current_user_doc()
    plan = current_app.config["SERVICES"]["practice_plans"].cancel_plan(plan_id, user)
    return success_response("Practice plan cancelled.", plan)


@captain_bp.route("/practice-plans/<plan_id>/share", methods=["POST"])
@captain_required
def share_practice_plan(plan_id: str):
    data, errors = validate_payload(SharePracticePlanSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)

    user = get_current_user_doc()
    result = current_app.config["SERVICES"]["practice_plans"].share_plan_to_team(
        plan_id, user, data["team_id"], data.get("captain_message", "")
    )
    return success_response("Practice plan shared with team.", result)
