"""Notification routes under /api/v1/notifications."""

from __future__ import annotations

from flask import Blueprint, current_app, request

from app.middleware.authentication import get_current_user_doc
from app.middleware.authorization import active_user_required
from app.utils.pagination import pagination_meta, parse_pagination
from app.utils.responses import success_response

notification_bp = Blueprint("notifications", __name__, url_prefix="/notifications")


@notification_bp.route("", methods=["GET"])
@active_user_required
def list_notifications():
    user = get_current_user_doc()
    page, limit, skip = parse_pagination(request)
    res = current_app.config["SERVICES"]["notifications"].list_notifications(
        user["_id"], unread_only=False, skip=skip, limit=limit
    )
    return success_response(
        "Notifications retrieved.",
        {"notifications": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@notification_bp.route("/unread", methods=["GET"])
@active_user_required
def list_unread_notifications():
    user = get_current_user_doc()
    page, limit, skip = parse_pagination(request)
    res = current_app.config["SERVICES"]["notifications"].list_notifications(
        user["_id"], unread_only=True, skip=skip, limit=limit
    )
    return success_response(
        "Unread notifications retrieved.",
        {"notifications": res["items"]},
        meta=pagination_meta(page, limit, res["total"]),
    )


@notification_bp.route("/<notification_id>/read", methods=["PATCH"])
@active_user_required
def mark_read(notification_id: str):
    user = get_current_user_doc()
    notif = current_app.config["SERVICES"]["notifications"].mark_read(user["_id"], notification_id)
    return success_response("Notification marked as read.", notif)


@notification_bp.route("/read-all", methods=["PATCH"])
@active_user_required
def mark_all_read():
    user = get_current_user_doc()
    updated = current_app.config["SERVICES"]["notifications"].mark_all_read(user["_id"])
    return success_response("All notifications marked as read.", {"updated_count": updated})


@notification_bp.route("/<notification_id>", methods=["DELETE"])
@active_user_required
def delete_notification(notification_id: str):
    user = get_current_user_doc()
    current_app.config["SERVICES"]["notifications"].delete_notification(user["_id"], notification_id)
    return success_response("Notification deleted.", {})
