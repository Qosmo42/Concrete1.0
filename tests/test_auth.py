"""Authentication, JWT lifecycle, email verification, and password reset tests."""

from datetime import timedelta

from flask_jwt_extended import create_access_token


def test_register_login_and_me(client):
    r_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Sanjay Captain",
            "email": "sanjay@example.com",
            "phone": "9876543210",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "role": "captain",
        },
    )
    assert r_reg.status_code == 201
    reg_data = r_reg.get_json()
    assert reg_data["success"] is True
    assert "password_hash" not in reg_data["data"]["user"]

    # Duplicate email rejected
    r_dup = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Sanjay Dup",
            "email": "sanjay@example.com",
            "phone": "9876543210",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "role": "player",
        },
    )
    assert r_dup.status_code == 409
    assert r_dup.get_json()["error_code"] == "EMAIL_ALREADY_EXISTS"

    # Invalid login rejected
    r_bad = client.post("/api/v1/auth/login", json={"email": "sanjay@example.com", "password": "wrong"})
    assert r_bad.status_code == 401
    assert r_bad.get_json()["error_code"] == "INVALID_CREDENTIALS"

    # Successful login + /me
    r_login = client.post("/api/v1/auth/login", json={"email": "sanjay@example.com", "password": "Password123!"})
    assert r_login.status_code == 200
    tokens = r_login.get_json()["data"]
    r_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert r_me.status_code == 200
    assert r_me.get_json()["data"]["user"]["email"] == "sanjay@example.com"


def test_public_registration_blocks_admin_role(client):
    r = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Evil Admin",
            "email": "evil@example.com",
            "phone": "9876543210",
            "password": "Password123!",
            "confirm_password": "Password123!",
            "role": "admin",
        },
    )
    assert r.status_code == 403
    assert r.get_json()["error_code"] == "FORBIDDEN_ROLE"


def test_refresh_rotation_and_logout_revocation(client, captain_auth):
    # Refresh rotates old refresh token
    r_ref = client.post("/api/v1/auth/refresh", headers=captain_auth["refresh_headers"])
    assert r_ref.status_code == 200
    new_access = r_ref.get_json()["data"]["access_token"]

    # Old refresh token is now revoked
    r_ref_old = client.post("/api/v1/auth/refresh", headers=captain_auth["refresh_headers"])
    assert r_ref_old.status_code == 401

    # Logout revokes access token
    headers_new = {"Authorization": f"Bearer {new_access}"}
    r_out = client.post("/api/v1/auth/logout", headers=headers_new)
    assert r_out.status_code == 200
    r_me = client.get("/api/v1/auth/me", headers=headers_new)
    assert r_me.status_code == 401


def test_expired_jwt_and_unauthorized_access(app, client, captain_auth):
    assert client.get("/api/v1/auth/me").status_code == 401
    with app.app_context():
        expired = create_access_token(
            identity=captain_auth["user"]["id"],
            additional_claims={"role": "captain"},
            expires_delta=timedelta(seconds=-10),
        )
    r_exp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert r_exp.status_code == 401
    assert r_exp.get_json()["error_code"] == "TOKEN_EXPIRED"


def test_email_verification_and_password_reset_flow(client):
    r_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Verify User",
            "email": "verify@example.com",
            "phone": "9876543210",
            "password": "OldPassword1!",
            "confirm_password": "OldPassword1!",
            "role": "player",
        },
    )
    v_token = r_reg.get_json()["data"]["debug_verification_token"]
    r_ver = client.post("/api/v1/auth/verify-email", json={"token": v_token})
    assert r_ver.status_code == 200
    assert r_ver.get_json()["data"]["user"]["email_verified"] is True

    # Forgot + reset password
    r_fg = client.post("/api/v1/auth/forgot-password", json={"email": "verify@example.com"})
    assert r_fg.status_code == 200
    reset_token = r_fg.get_json()["data"]["debug_reset_token"]
    r_rs = client.post(
        "/api/v1/auth/reset-password",
        json={
            "token": reset_token,
            "new_password": "NewPassword2!",
            "confirm_password": "NewPassword2!",
        },
    )
    assert r_rs.status_code == 200

    # Old password fails, new password succeeds
    assert client.post("/api/v1/auth/login", json={"email": "verify@example.com", "password": "OldPassword1!"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "verify@example.com", "password": "NewPassword2!"}).status_code == 200
