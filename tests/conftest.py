"""Shared pytest fixtures for Clear Air Window Backend tests (uses isolated in-memory DB)."""

from __future__ import annotations

import pytest

from app import create_app
from app.config import TestingConfig
from app.utils.security import hash_password, utc_now


@pytest.fixture
def app():
    cfg = TestingConfig()
    application = create_app(config=cfg, connect_db=True)
    return application


@pytest.fixture
def client(app):
    with app.test_client() as c:
        yield c


def register_and_login(client, full_name: str, email: str, password: str, role: str, phone: str = "9876543210"):
    r_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "phone": phone,
            "password": password,
            "confirm_password": password,
            "role": role,
        },
    )
    assert r_reg.status_code == 201, r_reg.get_json()
    r_login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r_login.status_code == 200, r_login.get_json()
    data = r_login.get_json()["data"]
    return {
        "user": data["user"],
        "access_token": data["access_token"],
        "refresh_token": data["refresh_token"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
        "refresh_headers": {"Authorization": f"Bearer {data['refresh_token']}"},
    }


@pytest.fixture
def captain_auth(client):
    return register_and_login(client, "Captain Virat", "captain@example.com", "StrongPass1!", "captain")


@pytest.fixture
def second_captain_auth(client):
    return register_and_login(client, "Captain Rohit", "captain2@example.com", "StrongPass1!", "captain")


@pytest.fixture
def player_auth(client):
    return register_and_login(client, "Player Gill", "player@example.com", "StrongPass1!", "player")


@pytest.fixture
def coach_auth(client):
    return register_and_login(client, "Coach Dravid", "coach@example.com", "StrongPass1!", "coach")


@pytest.fixture
def admin_auth(app, client):
    with app.app_context():
        repos = app.config["REPOS"]
        now = utc_now()
        repos.users.insert_one(
            {
                "full_name": "Platform Admin",
                "email": "admin@example.com",
                "phone": "9999999999",
                "password_hash": hash_password("AdminPass123!"),
                "role": "admin",
                "status": "active",
                "email_verified": True,
                "profile_image_url": None,
                "created_at": now,
                "updated_at": now,
                "last_login_at": None,
            }
        )
    r_login = client.post("/api/v1/auth/login", json={"email": "admin@example.com", "password": "AdminPass123!"})
    assert r_login.status_code == 200
    data = r_login.get_json()["data"]
    return {
        "user": data["user"],
        "access_token": data["access_token"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
    }
