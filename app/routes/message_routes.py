"""Team messaging routes under /api/v1/teams/<team_id>/messages."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import get_current_user_doc
from app.middleware.authorization import active_user_required
from app.utils.pagination import pagination_meta, parse_pagination
from app.utils.responses import error_response, success_response
from app.utils.validators import SendMessageSchema, validate_payload

message_bp = Blueprint("messages", __name__, url_prefix="/teams")


@message_bp.route("/<team_id>/messages", methods=["POST"])
@active_user_required
def send_message(team_id: str):
    data, errors = validate_payload(SendMessageSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    user = get_current_user_doc()
    msg = current_app.config["SERVICES"]["messages"].send_message(
        team_id_str=team_id,
        sender_doc=user,
        content=data["content"],
        message_type=data.get("message_type", "general"),
    )
    return success_response("Message sent.", msg, status_code=201)


@message_bp.route("/<team_id>/messages", methods=["GET"])
@active_user_required
def list_messages(team_id: str):
    user = get_current_user_doc()
    page, limit, skip = parse_pagination(request)
    res = current_app.config["SERVICES"]["messages"].list_messages(
        team_id, user, skip=skip, limit=limit
    )
    return success_response(
        "Messages retrieved.",
        {"messages": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )
