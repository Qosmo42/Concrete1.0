"""Health check routes for Clear Air Window Backend."""

from __future__ import annotations

from flask import Blueprint, current_app

from app.utils.responses import success_response

health_bp = Blueprint("health", __name__)


@health_bp.route("/health", methods=["GET"])
def health():
    db = current_app.config["DB"]
    intel = current_app.config["SERVICES"]["intelligence"]
    return success_response(
        "Service is healthy",
        {
            "service": "clear-air-window-backend",
            "api_version": "v1",
            "database_connected": db.is_connected,
            "engine_available": intel.is_available,
        },
    )


@health_bp.route("/health/database", methods=["GET"])
def health_database():
    db = current_app.config["DB"]
    status = db.status
    code = 200 if status["connected"] else 503
    return success_response(
        "Database healthy" if status["connected"] else "Database unavailable",
        status,
        status_code=code,
    )


@health_bp.route("/health/engine", methods=["GET"])
def health_engine():
    intel = current_app.config["SERVICES"]["intelligence"]
    info = intel.health()
    code = 200 if info.get("available") else 503
    return success_response(
        "Intelligence engine healthy" if info.get("available") else "Intelligence engine unavailable",
        info,
        status_code=code,
    )
