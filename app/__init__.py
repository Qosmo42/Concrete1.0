"""Flask application factory for Clear Air Window Backend."""

from __future__ import annotations

import logging
from typing import Optional

from flask import Blueprint, Flask

from app.config import BaseConfig, get_config
from app.database import DatabaseManager
from app.extensions import bcrypt, cors, jwt, mail
from app.middleware.authentication import is_token_revoked
from app.middleware.error_handler import register_error_handlers
from app.repositories.repos import Repositories
from app.routes.admin_routes import admin_bp
from app.routes.auth_routes import auth_bp
from app.routes.captain_routes import captain_bp
from app.routes.health_routes import health_bp
from app.routes.message_routes import message_bp
from app.routes.notification_routes import notification_bp
from app.routes.team_routes import team_bp
from app.routes.user_routes import user_bp
from app.services.admin_service import AdminService
from app.services.auth_service import AuthService
from app.services.email_service import EmailService
from app.services.intelligence_service import IntelligenceService
from app.services.invitation_service import InvitationService
from app.services.message_service import MessageService
from app.services.notification_service import NotificationService
from app.services.practice_plan_service import PracticePlanService
from app.services.team_service import TeamService
from app.services.user_service import UserService
from app.utils.responses import error_response


def create_app(config: Optional[BaseConfig] = None, connect_db: bool = True) -> Flask:
    cfg = config or get_config()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )

    app = Flask(__name__)
    app.config.from_object(cfg)
    app.config["APP_CONFIG"] = cfg

    # Initialize Flask extensions
    jwt.init_app(app)
    bcrypt.init_app(app)
    mail.init_app(app)
    allow_all_origins = cfg.FRONTEND_ORIGINS == ["*"]
    cors.init_app(
        app,
        resources={
            r"/api/*": {
                "origins": "*" if allow_all_origins else cfg.FRONTEND_ORIGINS,
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": ["Content-Type", "Authorization", "Accept", "X-Requested-With"],
                "expose_headers": ["Content-Type", "Authorization"],
                "max_age": 600,
            }
        },
        supports_credentials=not allow_all_origins,
    )

    # JWT callbacks (revocation + standardized JSON error envelopes)
    @jwt.token_in_blocklist_loader
    def check_if_token_revoked(_jwt_header: dict, jwt_payload: dict) -> bool:
        return is_token_revoked(jwt_payload)

    @jwt.expired_token_loader
    def handle_expired_token(_jwt_header: dict, _jwt_payload: dict):
        return error_response("Token has expired.", "TOKEN_EXPIRED", 401)

    @jwt.invalid_token_loader
    def handle_invalid_token(reason: str):
        return error_response(f"Invalid token: {reason}", "INVALID_TOKEN", 401)

    @jwt.unauthorized_loader
    def handle_missing_token(reason: str):
        return error_response(f"Authentication required: {reason}", "UNAUTHORIZED", 401)

    @jwt.revoked_token_loader
    def handle_revoked_token(_jwt_header: dict, _jwt_payload: dict):
        return error_response("Token has been revoked.", "TOKEN_REVOKED", 401)

    # Database & repositories
    db = DatabaseManager(cfg)
    if connect_db:
        db.connect()
    repos = Repositories(db)
    app.config["DB"] = db
    app.config["REPOS"] = repos

    # Services wired with explicit dependencies
    email_service = EmailService(cfg)
    auth_service = AuthService(cfg, repos, email_service)
    user_service = UserService(repos)
    team_service = TeamService(repos)
    invitation_service = InvitationService(repos, team_service)
    message_service = MessageService(repos, team_service)
    notification_service = NotificationService(cfg, repos)
    intelligence_service = IntelligenceService(cfg, repos)
    practice_plan_service = PracticePlanService(
        repos, intelligence_service, team_service, message_service, notification_service
    )
    admin_service = AdminService(repos, intelligence_service)

    app.config["SERVICES"] = {
        "email": email_service,
        "auth": auth_service,
        "users": user_service,
        "teams": team_service,
        "invitations": invitation_service,
        "messages": message_service,
        "notifications": notification_service,
        "intelligence": intelligence_service,
        "practice_plans": practice_plan_service,
        "admin": admin_service,
    }

    # Register versioned API blueprints under /api/v1
    api_v1 = Blueprint("api_v1", __name__, url_prefix="/api/v1")
    api_v1.register_blueprint(health_bp)
    api_v1.register_blueprint(auth_bp)
    api_v1.register_blueprint(user_bp)
    api_v1.register_blueprint(captain_bp)
    api_v1.register_blueprint(team_bp)
    api_v1.register_blueprint(message_bp)
    api_v1.register_blueprint(notification_bp)
    api_v1.register_blueprint(admin_bp)
    app.register_blueprint(api_v1)

    register_error_handlers(app)
    return app
