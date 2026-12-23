"""End-to-end Five-Engine integration, ground selection, practice plan, and Share-to-Team tests."""

from datetime import datetime, timedelta, timezone


def test_engine_integration_and_share_to_team(client, captain_auth, second_captain_auth, player_auth):
    # Health checks
    assert client.get("/api/v1/health").status_code == 200
    assert client.get("/api/v1/health/database").status_code == 200
    r_eng = client.get("/api/v1/health/engine")
    assert r_eng.status_code == 200
    assert r_eng.get_json()["data"]["available"] is True

    # Create team & join player
    team_id = client.post(
        "/api/v1/teams",
        headers=captain_auth["headers"],
        json={"name": "Morning XI"},
    ).get_json()["data"]["id"]
    inv_code = client.post(
        "/api/v1/teams/invitations",
        headers=captain_auth["headers"],
        json={"team_id": team_id},
    ).get_json()["data"]["invitation_code"]
    assert client.post("/api/v1/teams/join", headers=player_auth["headers"], json={"code": inv_code}).status_code == 200

    # Run Five-Engine analysis (simulation mode)
    tomorrow_date = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    r_an = client.post(
        "/api/v1/captain/analyze",
        headers=captain_auth["headers"],
        json={
            "city": "Coimbatore",
            "latitude": 11.0168,
            "longitude": 76.9558,
            "practice_date": tomorrow_date,
            "start_time": "06:00",
            "end_time": "08:00",
            "data_mode": "simulation",
        },
    )
    assert r_an.status_code == 200, r_an.get_json()
    an_data = r_an.get_json()["data"]
    run_id = an_data["analysis_run_id"]
    assert len(an_data["recommendations"]) >= 1
    ground_id = an_data["recommendations"][0]["ground_id"]

    # Select ground & create practice plan
    assert client.post(
        "/api/v1/captain/select-ground",
        headers=captain_auth["headers"],
        json={"analysis_run_id": run_id, "ground_id": ground_id},
    ).status_code == 200

    r_plan = client.post(
        "/api/v1/captain/practice-plans",
        headers=captain_auth["headers"],
        json={
            "team_id": team_id,
            "analysis_run_id": run_id,
            "ground_id": ground_id,
            "practice_date": tomorrow_date,
            "start_time": "06:00",
            "end_time": "08:00",
            "captain_message": "Bring match balls.",
        },
    )
    assert r_plan.status_code == 201
    plan_id = r_plan.get_json()["data"]["id"]

    # Second captain CANNOT modify first captain's practice plan
    assert client.put(
        f"/api/v1/captain/practice-plans/{plan_id}",
        headers=second_captain_auth["headers"],
        json={"captain_message": "Hijacked"},
    ).status_code == 403

    # Share to team -> creates team message & player notification
    r_share = client.post(
        f"/api/v1/captain/practice-plans/{plan_id}/share",
        headers=captain_auth["headers"],
        json={"team_id": team_id, "captain_message": "Meet at gate 2."},
    )
    assert r_share.status_code == 200
    assert r_share.get_json()["data"]["notifications_created"] == 1

    # Player sees notification & marks read
    r_notifs = client.get("/api/v1/notifications/unread", headers=player_auth["headers"])
    assert r_notifs.status_code == 200
    notifs = r_notifs.get_json()["data"]["notifications"]
    assert len(notifs) == 1
    assert client.patch(f"/api/v1/notifications/{notifs[0]['id']}/read", headers=player_auth["headers"]).status_code == 200
    assert client.get("/api/v1/notifications/unread", headers=player_auth["headers"]).get_json()["meta"]["total"] == 0
