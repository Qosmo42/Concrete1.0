"""Admin portal APIs: dashboard analytics, user status management, grounds, and audit logs."""


def test_admin_dashboard_users_grounds_and_audit(client, admin_auth, player_auth):
    # Dashboard stats
    r_dash = client.get("/api/v1/admin/dashboard", headers=admin_auth["headers"])
    assert r_dash.status_code == 200
    assert r_dash.get_json()["data"]["users"]["total"] >= 2

    # List & filter users
    r_users = client.get("/api/v1/admin/users?role=player", headers=admin_auth["headers"])
    assert r_users.status_code == 200
    users = r_users.get_json()["data"]["users"]
    assert len(users) == 1
    assert "password_hash" not in users[0]

    # Suspend player and verify blocked access
    pid = player_auth["user"]["id"]
    r_susp = client.patch(
        f"/api/v1/admin/users/{pid}/status",
        headers=admin_auth["headers"],
        json={"status": "suspended", "reason": "policy check"},
    )
    assert r_susp.status_code == 200
    assert client.get("/api/v1/users/profile", headers=player_auth["headers"]).status_code == 403

    # Add & update ground
    r_grd = client.post(
        "/api/v1/admin/grounds",
        headers=admin_auth["headers"],
        json={
            "name": "Test Admin Ground",
            "city": "Coimbatore",
            "latitude": 11.02,
            "longitude": 76.96,
        },
    )
    assert r_grd.status_code == 201
    gid = r_grd.get_json()["data"]["ground_id"]
    assert client.patch(
        f"/api/v1/admin/grounds/{gid}/status",
        headers=admin_auth["headers"],
        json={"is_active": False},
    ).status_code == 200

    # Audit logs recorded
    r_logs = client.get("/api/v1/admin/audit-logs", headers=admin_auth["headers"])
    assert r_logs.status_code == 200
    assert len(r_logs.get_json()["data"]["logs"]) >= 3
