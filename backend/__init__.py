"""Ilmova backend (formerly SVT AI) — Flask application factory."""
import logging
from pathlib import Path

from flask import Flask, jsonify, send_from_directory
from werkzeug.exceptions import HTTPException

from .config import BASE_DIR, Config

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"


class _RealIp:
    """Use the load balancer's client-IP header as REMOTE_ADDR (rate limits, security events)."""
    def __init__(self, wsgi_app, header: str):
        self.wsgi_app, self.key = wsgi_app, "HTTP_" + header.upper().replace("-", "_")

    def __call__(self, environ, start_response):
        ip = (environ.get(self.key) or "").split(",")[0].strip()
        if ip and len(ip) <= 64:
            environ["REMOTE_ADDR"] = ip
        return self.wsgi_app(environ, start_response)


def _ensure_secret_key(app: Flask) -> None:
    """A known or empty SECRET_KEY lets anyone forge a session cookie for any account.
    Production refuses to start with one; local/dev mode generates a random key once and keeps
    it in database/.secret_key (never in the code, never sent to the browser)."""
    from .config import WEAK_SECRET_KEYS
    key = app.config.get("SECRET_KEY") or ""
    if app.config.get("TESTING") or (key not in WEAK_SECRET_KEYS and len(key) >= 32):
        return
    if app.config.get("SESSION_COOKIE_SECURE"):   # FLASK_ENV=production
        raise RuntimeError("SECRET_KEY is missing, too short (< 32 characters) or a known example value. "
                           "Set a new random one in .env: python -c \"import secrets; print(secrets.token_hex(32))\"")
    import os
    import secrets
    path = BASE_DIR / "database" / ".secret_key"
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or len(path.read_text().strip()) < 32:
        path.write_text(secrets.token_hex(32))
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
    app.config["SECRET_KEY"] = path.read_text().strip()
    app.logger.warning("SECRET_KEY missing or weak in .env: using the generated key in database/.secret_key.")


def create_app(config_object=None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_object(config_object or Config)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    _ensure_secret_key(app)
    if app.config.get("TRUST_PROXY_HOPS", 0) > 0:
        from werkzeug.middleware.proxy_fix import ProxyFix
        n = app.config["TRUST_PROXY_HOPS"]
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=n, x_proto=n, x_host=n)
    if app.config.get("REAL_IP_HEADER"):
        app.wsgi_app = _RealIp(app.wsgi_app, app.config["REAL_IP_HEADER"])
    # Bodies other than file uploads (JSON, forms) are capped well below MAX_CONTENT_LENGTH.
    app.config.setdefault("MAX_FORM_MEMORY_SIZE", app.config["MAX_JSON_KB"] * 1024)

    from .extensions import db
    db.init_app(app)

    from .api import (admin, admin_system, admin_tools, atelier, auth, calls, chat, classes, docs, learn, boards, live_class, live_quiz, messages, notifications,
                      dashboards, me, points, public, profiles, reasoning, sciences, security_admin, study, support, teaching, users, videos, workspace, admin_plus, insights, subjects,
                      library, control, structure, exam_papers, lesson_gen, philo)
    for module in (auth, public, learn, chat, admin, users, study, docs, messages, classes, calls, live_quiz, atelier,
                   workspace, security_admin, profiles, notifications, boards, live_class, videos, points, dashboards, sciences,
                   admin_tools, admin_system, reasoning, me, teaching, support, admin_plus, insights, subjects,
                   library, control, structure, exam_papers, lesson_gen, philo):   # v13
        app.register_blueprint(module.bp)

    from . import cli, security
    cli.register(app)
    cli.register_security(app)
    cli.register_reminders(app)
    security.install(app)
    from .services import modules as _modules
    _modules.install(app)

    with app.app_context():
        Path(app.config["UPLOAD_DIR"]).mkdir(parents=True, exist_ok=True)
        from . import migrations
        db_url = app.config["SQLALCHEMY_DATABASE_URI"]
        db_file = db_url[len("sqlite:///"):] if db_url.startswith("sqlite:///") and ":memory:" not in db_url else None
        backup = migrations.backup_if_needed(db_file, BASE_DIR / "database" / "backups")
        db.create_all()                      # adds NEW tables only, never alters existing ones
        applied = migrations.run()           # additive ALTERs + data moves
        if applied:
            app.logger.info("Applied migrations %s (backup: %s)", applied, backup)
        from .services.retrieval import ensure_fts
        ensure_fts()
        from .services import runtime_settings
        runtime_settings.apply(app)          # v9.2: API keys saved in the admin page override .env
        from .services.security_events import prune
        prune()
        from .services import notify as _notify
        _notify.prune()
        if app.config.get("AUTO_SEED_LIBRARY"):
            from .seed import upgrade_library
            if (created := upgrade_library()) is not None:
                app.logger.info("Built-in library loaded: %s", created)
    from .services import scheduler
    scheduler.start(app)

    @app.before_request
    def _settings_sync():
        # Another server process may have saved new API keys: pick them up (cheap, throttled).
        from .services import runtime_settings
        runtime_settings.refresh_if_changed(app)

    @app.before_request
    def _maintenance():
        from .api.admin_system import maintenance_gate
        return maintenance_gate()

    @app.before_request
    def _json_size_guard():
        from flask import request
        if request.is_json and (request.content_length or 0) > app.config["MAX_JSON_KB"] * 1024:
            return jsonify(error="Requête trop volumineuse."), 413
        return None

    @app.errorhandler(HTTPException)
    def http_error(exc):
        messages = {404: "Ressource introuvable.", 405: "Méthode non autorisée.",
                    413: "Fichier trop volumineux."}
        return jsonify(error=messages.get(exc.code, exc.description)), exc.code

    @app.errorhandler(Exception)
    def unhandled(exc):
        from flask import request
        from sqlalchemy.exc import IntegrityError, StatementError
        db.session.rollback()
        # Malformed input (a list where a number was expected, a 10^20 id...) must be a clean
        # 400, never a 500 that leaks timing/stack details. Still logged for the developers.
        if request.path.startswith("/api/") and isinstance(
                exc, (TypeError, ValueError, OverflowError, AttributeError, KeyError, StatementError)) \
                and not isinstance(exc, IntegrityError):
            app.logger.warning("Invalid input on %s %s: %r", request.method, request.path, exc)
            return jsonify(error="Données invalides."), 400
        if isinstance(exc, IntegrityError):
            app.logger.warning("Integrity error on %s %s: %s", request.method, request.path, exc.orig)
            return jsonify(error="Conflit avec des données existantes."), 409
        app.logger.exception("Unhandled error")
        return jsonify(error="Erreur interne du serveur."), 500

    # Serve the built React app in production (single origin = no CORS, cookies just work).
    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path):
        if path.startswith("api/"):
            return jsonify(error="Ressource introuvable."), 404
        if not FRONTEND_DIST.exists():
            return jsonify(error="Frontend non compilé. Lancez `npm run build` dans frontend/."), 404
        target = FRONTEND_DIST / path
        if path and target.is_file():
            if path == "sw.js":          # the service worker must always be fresh so updates reach users
                return send_from_directory(FRONTEND_DIST, path, max_age=0, mimetype="text/javascript")
            if path.endswith(".webmanifest"):
                return send_from_directory(FRONTEND_DIST, path, mimetype="application/manifest+json")
            return send_from_directory(FRONTEND_DIST, path)
        return send_from_directory(FRONTEND_DIST, "index.html")

    return app
