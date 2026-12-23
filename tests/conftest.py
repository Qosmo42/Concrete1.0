import pytest

from app import create_app
from extensions import db


@pytest.fixture
def app():
    application = create_app({
        "APP_ENV": "testing",
        "TESTING": True,
        "SECRET_KEY": "isolated-test-secret-not-for-production",
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "SQLALCHEMY_ENGINE_OPTIONS": {},
        "WTF_CSRF_ENABLED": False,
        "RATELIMIT_ENABLED": False,
        "SESSION_COOKIE_SECURE": False,
        "SUPABASE_URL": None,
        "SUPABASE_SECRET_KEY": None,
    })

    with application.app_context():
        db.create_all()
        yield application
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    @app.before_request
    def clear_cached_test_user():
        from flask import g
        g.pop("_login_user", None)

    return app.test_client()
