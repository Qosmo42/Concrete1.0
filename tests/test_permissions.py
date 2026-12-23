"""RBAC & permission enforcement tests across Captain, Player, Coach, and Admin roles."""


def test_player_and_coach_restrictions(client, captain_auth, player_auth, coach_auth):
    # Players and coaches cannot create teams or invite members
    assert client.post("/api/v1/teams", headers=player_auth["headers"], json={"name": "Hack"}).status_code == 403
    assert client.post("/api/v1/teams", headers=coach_auth["headers"], json={"name": "Hack"}).status_code == 403

    # Players and coaches cannot access captain endpoints
    assert client.get("/api/v1/captain/dashboard", headers=player_auth["headers"]).status_code == 403
    assert client.get("/api/v1/captain/grounds", headers=coach_auth["headers"]).status_code == 403
    assert client.post("/api/v1/captain/analyze", headers=player_auth["headers"], json={}).status_code == 403

    # Non-admins cannot access admin endpoints
    assert client.get("/api/v1/admin/dashboard", headers=captain_auth["headers"]).status_code == 403
    assert client.get("/api/v1/admin/users", headers=player_auth["headers"]).status_code == 403
    assert client.post("/api/v1/admin/grounds", headers=coach_auth["headers"], json={}).status_code == 403
