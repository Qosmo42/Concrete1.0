"""Admin portal routes under /api/v1/admin (strictly Admin-role protected)."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import get_current_user_doc
from app.middleware.authorization import admin_required
from app.utils.pagination import pagination_meta, parse_pagination
from app.utils.responses import error_response, success_response
from app.utils.validators import (
    AdminUserStatusSchema,
    GroundCreateSchema,
    GroundStatusSchema,
    GroundUpdateSchema,
    validate_payload,
)

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")


@admin_bp.route("/dashboard", methods=["GET"])
@admin_required
def dashboard():
    stats = current_app.config["SERVICES"]["admin"].dashboard_stats()
    return success_response("Admin dashboard retrieved.", stats)


@admin_bp.route("/users", methods=["GET"])
@admin_required
def list_users():
    page, limit, skip = parse_pagination(request)
    role = request.args.get("role")
    search = request.args.get("search")
    res = current_app.config["SERVICES"]["admin"].list_users(
        role=role, search=search, skip=skip, limit=limit
    )
    return success_response(
        "Users retrieved.",
        {"users": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@admin_bp.route("/users/<user_id>", methods=["GET"])
@admin_required
def get_user(user_id: str):
    user = current_app.config["SERVICES"]["admin"].get_user(user_id)
    return success_response("User retrieved.", {"user": user})


@admin_bp.route("/users/<user_id>/status", methods=["PATCH"])
@admin_required
def update_user_status(user_id: str):
    data, errors = validate_payload(AdminUserStatusSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    admin = get_current_user_doc()
    updated = current_app.config["SERVICES"]["admin"].update_user_status(
        admin, user_id, data["status"], data.get("reason", "")
    )
    return success_response("User status updated.", {"user": updated})


@admin_bp.route("/teams", methods=["GET"])
@admin_required
def list_teams():
    page, limit, skip = parse_pagination(request)
    search = request.args.get("search")
    res = current_app.config["SERVICES"]["admin"].list_teams(search=search, skip=skip, limit=limit)
    return success_response(
        "Teams retrieved.",
        {"teams": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@admin_bp.route("/teams/<team_id>", methods=["GET"])
@admin_required
def get_team(team_id: str):
    team = current_app.config["SERVICES"]["admin"].get_team(team_id)
    return success_response("Team retrieved.", team)


@admin_bp.route("/grounds", methods=["GET"])
@admin_required
def list_grounds():
    page, limit, skip = parse_pagination(request, default_limit=50)
    res = current_app.config["SERVICES"]["admin"].list_grounds(skip=skip, limit=limit)
    return success_response(
        "Grounds retrieved.",
        {"grounds": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@admin_bp.route("/grounds", methods=["POST"])
@admin_required
def create_ground():
    data, errors = validate_payload(GroundCreateSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    admin = get_current_user_doc()
    ground = current_app.config["SERVICES"]["admin"].create_ground(admin, data)
    return success_response("Ground created.", ground, status_code=201)


@admin_bp.route("/grounds/<ground_id>", methods=["PUT"])
@admin_required
def update_ground(ground_id: str):
    data, errors = validate_payload(GroundUpdateSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    admin = get_current_user_doc()
    ground = current_app.config["SERVICES"]["admin"].update_ground(admin, ground_id, data)
    return success_response("Ground updated.", ground)


@admin_bp.route("/grounds/<ground_id>/status", methods=["PATCH"])
@admin_required
def update_ground_status(ground_id: str):
    data, errors = validate_payload(GroundStatusSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    admin = get_current_user_doc()
    ground = current_app.config["SERVICES"]["admin"].update_ground_status(
        admin, ground_id, data["is_active"]
    )
    return success_response("Ground status updated.", ground)


@admin_bp.route("/stations", methods=["GET"])
@admin_required
def list_stations():
    page, limit, skip = parse_pagination(request, default_limit=50)
    res = current_app.config["SERVICES"]["admin"].list_stations(skip=skip, limit=limit)
    return success_response(
        "Monitoring stations retrieved.",
        {"stations": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@admin_bp.route("/engine/analyses", methods=["GET"])
@admin_required
def list_engine_analyses():
    page, limit, skip = parse_pagination(request)
    res = current_app.config["SERVICES"]["admin"].list_engine_analyses(skip=skip, limit=limit)
    return success_response(
        "Analysis runs retrieved.",
        {"analyses": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@admin_bp.route("/engine/health", methods=["GET"])
@admin_required
def engine_health():
    info = current_app.config["SERVICES"]["intelligence"].health()
    return success_response("Engine health retrieved.", info)


@admin_bp.route("/system/health", methods=["GET"])
@admin_required
def system_health():
    db = current_app.config["DB"]
    intel = current_app.config["SERVICES"]["intelligence"]
    return success_response(
        "System health retrieved.",
        {
            "database": db.status,
            "engine": intel.health(),
            "mail_configured": bool(current_app.config.get("MAIL_SERVER") and current_app.config.get("MAIL_USERNAME")),
            "fcm_enabled": bool(current_app.config.get("FCM_ENABLED", False)),
        },
    )


@admin_bp.route("/audit-logs", methods=["GET"])
@admin_required
def list_audit_logs():
    page, limit, skip = parse_pagination(request, default_limit=50)
    res = current_app.config["SERVICES"]["admin"].list_audit_logs(skip=skip, limit=limit)
    return success_response(
        "Audit logs retrieved.",
        {"logs": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )
