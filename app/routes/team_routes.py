"""Team management & invitation routes under /api/v1/teams."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import get_current_user_doc
from app.middleware.authorization import active_user_required, captain_required, mobile_user_required
from app.utils.responses import error_response, success_response
from app.utils.validators import (
    CreateInvitationSchema,
    CreateTeamSchema,
    JoinTeamSchema,
    validate_payload,
)

team_bp = Blueprint("teams", __name__, url_prefix="/teams")


@team_bp.route("", methods=["POST"])
@captain_required
def create_team():
    data, errors = validate_payload(CreateTeamSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    user = get_current_user_doc()
    team = current_app.config["SERVICES"]["teams"].create_team(user, data)
    return success_response("Team created successfully.", team, status_code=201)


@team_bp.route("", methods=["GET"])
@active_user_required
def list_teams():
    user = get_current_user_doc()
    teams = current_app.config["SERVICES"]["teams"].list_user_teams(user)
    return success_response("Teams retrieved.", {"count": len(teams), "teams": teams})


@team_bp.route("/invitations", methods=["POST"])
@captain_required
def create_invitation():
    data, errors = validate_payload(CreateInvitationSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    user = get_current_user_doc()
    inv = current_app.config["SERVICES"]["invitations"].create_invitation(user, data)
    return success_response("Invitation generated.", inv, status_code=201)


@team_bp.route("/invitations/<code>/validate", methods=["GET"])
def validate_invitation(code: str):
    result = current_app.config["SERVICES"]["invitations"].validate_code(code)
    return success_response("Invitation is valid.", result)


@team_bp.route("/join", methods=["POST"])
@mobile_user_required
def join_team():
    data, errors = validate_payload(JoinTeamSchema(), request.get_json(silent=True))
    if errors:
        return error_response("Validation failed.", "VALIDATION_ERROR", 400, errors)
    user = get_current_user_doc()
    result = current_app.config["SERVICES"]["invitations"].join_team(
        user, code=data.get("code"), token=data.get("token")
    )
    return success_response("Joined team successfully.", result, status_code=200)


@team_bp.route("/<team_id>", methods=["GET"])
@active_user_required
def get_team(team_id: str):
    user = get_current_user_doc()
    team = current_app.config["SERVICES"]["teams"].get_team_details(team_id, user)
    return success_response("Team retrieved.", team)


@team_bp.route("/<team_id>/members", methods=["GET"])
@active_user_required
def get_team_members(team_id: str):
    user = get_current_user_doc()
    members = current_app.config["SERVICES"]["teams"].get_team_members(team_id, user)
    return success_response("Team members retrieved.", {"count": len(members), "members": members})


@team_bp.route("/<team_id>/members/<user_id>", methods=["DELETE"])
@captain_required
def remove_member(team_id: str, user_id: str):
    user = get_current_user_doc()
    current_app.config["SERVICES"]["teams"].remove_member(team_id, user_id, user)
    return success_response("Member removed from team.", {})


@team_bp.route("/<team_id>/invitations/<invitation_id>", methods=["DELETE"])
@captain_required
def revoke_invitation(team_id: str, invitation_id: str):
    user = get_current_user_doc()
    current_app.config["SERVICES"]["invitations"].revoke_invitation(team_id, invitation_id, user)
    return success_response("Invitation revoked.", {})


@team_bp.route("/<team_id>/leave", methods=["POST"])
@mobile_user_required
def leave_team(team_id: str):
    user = get_current_user_doc()
    current_app.config["SERVICES"]["teams"].leave_team(team_id, user)
    return success_response("You have left the team.", {})
