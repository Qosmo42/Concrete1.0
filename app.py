from flask import Flask, jsonify, render_template
from sqlalchemy import event

from config import get_config, validate_config
from extensions import db, login_manager, csrf, limiter
from models import User
from cli import register_commands


@login_manager.user_loader
def load_user(session_id):
    try:
        user_id, version = map(
            int, session_id.split(":")
        )
    except (ValueError, AttributeError):
        return None

    user = db.session.get(User, user_id)

    if (
        user is None
        or not user.is_active
        or user.session_version != version
    ):
        return None

    return user


def create_app(config_override=None):
    app = Flask(__name__)
    app.config.update(get_config())

    if config_override is not None:
        app.config.update(config_override)

        if app.config["SQLALCHEMY_DATABASE_URI"].startswith(
            "sqlite"
        ):
            app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {}

    validate_config(app.config)

    db.init_app(app)
    login_manager.init_app(app)
    csrf.init_app(app)
    limiter.init_app(app)

    with app.app_context():
        if db.engine.dialect.name == "sqlite":
            @event.listens_for(db.engine, "connect")
            def enable_foreign_keys(connection, record):
                cursor = connection.cursor()
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.close()

    register_commands(app)

    @app.get("/healthz")
    def healthz():
        return jsonify(status="ok")

    from routes.auth import bp as auth_bp
    from routes.items import bp as items_bp
    from routes.dashboard import bp as dashboard_bp
    from routes.admin import bp as admin_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(items_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(admin_bp)

    from routes.borrowing import bp as borrowing_bp
    app.register_blueprint(borrowing_bp)

    @app.errorhandler(403)
    def forbidden(error):
        return render_template(
            "errors/error.html",
            code=403,
            heading="Access restricted.",
            message="You do not have permission to access this page.",
        ), 403

    @app.errorhandler(404)
    def not_found(error):
        return render_template(
            "errors/error.html",
            code=404,
            heading="This shelf is empty.",
            message="The page you requested could not be found.",
        ), 404

    @app.errorhandler(500)
    def internal_error(error):
        db.session.rollback()
        return render_template(
            "errors/error.html",
            code=500,
            heading="Something went wrong.",
            message="Please try again later.",
        ), 500

    return app


app = create_app()
