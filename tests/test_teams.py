"""Team creation, invitation lifecycle, expiry, joining, duplicate prevention, and messaging tests."""

from datetime import timedelta

from app.utils.security import to_object_id, utc_now


def test_team_invitation_join_and_messaging_flow(app, client, captain_auth, player_auth, coach_auth):
    # Create team
    r_team = client.post(
        "/api/v1/teams",
        headers=captain_auth["headers"],
        json={"name": "Coimbatore Strikers", "description": "Morning practice squad"},
    )
    assert r_team.status_code == 201
    team_id = r_team.get_json()["data"]["id"]

    # Generate invitation
    r_inv = client.post(
        "/api/v1/teams/invitations",
        headers=captain_auth["headers"],
        json={"team_id": team_id, "expires_in_hours": 24, "max_uses": 2},
    )
    assert r_inv.status_code == 201
    inv_code = r_inv.get_json()["data"]["invitation_code"]

    # Validate invitation
    assert client.get(f"/api/v1/teams/invitations/{inv_code}/validate").status_code == 200

    # Player joins
    r_join = client.post("/api/v1/teams/join", headers=player_auth["headers"], json={"code": inv_code})
    assert r_join.status_code == 200

    # Duplicate join rejected
    r_dup = client.post("/api/v1/teams/join", headers=player_auth["headers"], json={"code": inv_code})
    assert r_dup.status_code == 409

    # Coach cannot access team messages before joining
    assert client.get(f"/api/v1/teams/{team_id}/messages", headers=coach_auth["headers"]).status_code == 403

    # Messaging works for member
    r_msg = client.post(
        f"/api/v1/teams/{team_id}/messages",
        headers=player_auth["headers"],
        json={"content": "Ready for net practice!"},
    )
    assert r_msg.status_code == 201
    r_list = client.get(f"/api/v1/teams/{team_id}/messages?page=1&limit=10", headers=captain_auth["headers"])
    assert r_list.status_code == 200
    assert r_list.get_json()["meta"]["total"] == 1

    # Expired invitation rejected
    with app.app_context():
        inv_oid = to_object_id(r_inv.get_json()["data"]["invitation_id"])
        app.config["REPOS"].team_invitations.update_one(
            {"_id": inv_oid},
            {"$set": {"expires_at": utc_now() - timedelta(minutes=5)}},
        )
    r_exp = client.post("/api/v1/teams/join", headers=coach_auth["headers"], json={"code": inv_code})
    assert r_exp.status_code == 400
    assert r_exp.get_json()["error_code"] == "INVITATION_EXPIRED"
