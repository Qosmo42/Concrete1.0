"""User profile and self-deactivation tests."""


def test_profile_get_update_and_prevent_role_tampering(client, player_auth):
    r_get = client.get("/api/v1/users/profile", headers=player_auth["headers"])
    assert r_get.status_code == 200
    assert r_get.get_json()["data"]["user"]["role"] == "player"

    r_upd = client.put(
        "/api/v1/users/profile",
        headers=player_auth["headers"],
        json={"full_name": "Updated Player", "profile_image_url": "https://example.com/a.png"},
    )
    assert r_upd.status_code == 200
    assert r_upd.get_json()["data"]["user"]["full_name"] == "Updated Player"

    # Attempt privilege escalation via profile update
    r_esc = client.put(
        "/api/v1/users/profile",
        headers=player_auth["headers"],
        json={"role": "admin"},
    )
    assert r_esc.status_code == 403
    assert r_esc.get_json()["error_code"] == "FORBIDDEN_FIELD"
