"""
Exhaustive endpoint smoke-test covering all 58 registered /api/v1 routes in Backend.

Uses TestingConfig (isolated in-memory DB) so it never touches production MongoDB.
Run with:
    python scripts/verify_all_endpoints.py
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import create_app
from app.config import TestingConfig
from app.utils.security import hash_password, utc_now


def main() -> None:
    app = create_app(config=TestingConfig(), connect_db=True)
    client = app.test_client()
    results: list[tuple[str, str, int, bool, str]] = []

    def check(method: str, path: str, expected_status: int | tuple[int, ...], **kwargs):
        resp = client.open(path, method=method, **kwargs)
        ok = resp.status_code in (expected_status if isinstance(expected_status, tuple) else (expected_status,))
        body = resp.get_json(silent=True) or {}
        note = body.get("message", "") if ok else f"EXPECTED {expected_status}, GOT {resp.status_code}: {body}"
        results.append((method, path, resp.status_code, ok, note))
        return resp

    # Bootstrap admin in isolated test DB
    with app.app_context():
        now = utc_now()
        app.config["REPOS"].users.insert_one(
            {
                "full_name": "Admin Smoke",
                "email": "admin_smoke@example.com",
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

    # 1. HEALTH (3 routes)
    check("GET", "/api/v1/health", 200)
    check("GET", "/api/v1/health/database", 200)
    check("GET", "/api/v1/health/engine", 200)

    # 2. AUTH (10 routes)
    r_cap = check(
        "POST", "/api/v1/auth/register", 201,
        json={"full_name": "Cap One", "email": "cap@smoke.test", "phone": "9876543210", "password": "Password1!", "confirm_password": "Password1!", "role": "captain"},
    )
    cap_verify_tok = r_cap.get_json()["data"]["debug_verification_token"]
    check("POST", "/api/v1/auth/verify-email", 200, json={"token": cap_verify_tok})
    check("POST", "/api/v1/auth/resend-verification", 200, json={"email": "cap@smoke.test"})

    r_cap_login = check("POST", "/api/v1/auth/login", 200, json={"email": "cap@smoke.test", "password": "Password1!"})
    cap_data = r_cap_login.get_json()["data"]
    cap_h = {"Authorization": f"Bearer {cap_data['access_token']}"}
    cap_ref_h = {"Authorization": f"Bearer {cap_data['refresh_token']}"}

    check("GET", "/api/v1/auth/me", 200, headers=cap_h)
    r_ref = check("POST", "/api/v1/auth/refresh", 200, headers=cap_ref_h)
    cap_h = {"Authorization": f"Bearer {r_ref.get_json()['data']['access_token']}"}

    r_fg = check("POST", "/api/v1/auth/forgot-password", 200, json={"email": "cap@smoke.test"})
    reset_tok = r_fg.get_json()["data"]["debug_reset_token"]
    check("POST", "/api/v1/auth/reset-password", 200, json={"token": reset_tok, "new_password": "Password2!", "confirm_password": "Password2!"})
    check("POST", "/api/v1/auth/change-password", 200, headers=cap_h, json={"current_password": "Password2!", "new_password": "Password3!", "confirm_password": "Password3!"})

    # Register player & coach (and one temp user to test logout & deactivate)
    r_pl = client.post("/api/v1/auth/register", json={"full_name": "Player One", "email": "pl@smoke.test", "phone": "9876543211", "password": "Password1!", "confirm_password": "Password1!", "role": "player"})
    pl_id = r_pl.get_json()["data"]["user"]["id"]
    pl_tok = client.post("/api/v1/auth/login", json={"email": "pl@smoke.test", "password": "Password1!"}).get_json()["data"]["access_token"]
    pl_h = {"Authorization": f"Bearer {pl_tok}"}

    r_co = client.post("/api/v1/auth/register", json={"full_name": "Coach One", "email": "co@smoke.test", "phone": "9876543212", "password": "Password1!", "confirm_password": "Password1!", "role": "coach"})
    co_id = r_co.get_json()["data"]["user"]["id"]
    co_tok = client.post("/api/v1/auth/login", json={"email": "co@smoke.test", "password": "Password1!"}).get_json()["data"]["access_token"]
    co_h = {"Authorization": f"Bearer {co_tok}"}

    r_tmp = client.post("/api/v1/auth/register", json={"full_name": "Temp User", "email": "tmp@smoke.test", "phone": "9876543213", "password": "Password1!", "confirm_password": "Password1!", "role": "player"})
    tmp_tok = client.post("/api/v1/auth/login", json={"email": "tmp@smoke.test", "password": "Password1!"}).get_json()["data"]["access_token"]
    tmp_h = {"Authorization": f"Bearer {tmp_tok}"}

    # 3. USERS (3 routes)
    check("GET", "/api/v1/users/profile", 200, headers=pl_h)
    check("PUT", "/api/v1/users/profile", 200, headers=pl_h, json={"full_name": "Player One Updated", "profile_image_url": "https://example.com/p.png"})
    check("POST", "/api/v1/users/deactivate", 200, headers=tmp_h)

    # Logout tested on a fresh token for tmp user -> actually use coach then relogin
    check("POST", "/api/v1/auth/logout", 200, headers=co_h)
    co_tok = client.post("/api/v1/auth/login", json={"email": "co@smoke.test", "password": "Password1!"}).get_json()["data"]["access_token"]
    co_h = {"Authorization": f"Bearer {co_tok}"}

    # 4. TEAMS (10 routes)
    r_team = check("POST", "/api/v1/teams", 201, headers=cap_h, json={"name": "Smoke XI", "description": "Testing squad"})
    team_id = r_team.get_json()["data"]["id"]
    check("GET", "/api/v1/teams", 200, headers=cap_h)
    check("GET", f"/api/v1/teams/{team_id}", 200, headers=cap_h)

    r_inv = check("POST", "/api/v1/teams/invitations", 201, headers=cap_h, json={"team_id": team_id, "expires_in_hours": 24, "max_uses": 5})
    inv_code = r_inv.get_json()["data"]["invitation_code"]
    inv_id = r_inv.get_json()["data"]["invitation_id"]
    check("GET", f"/api/v1/teams/invitations/{inv_code}/validate", 200)
    check("POST", "/api/v1/teams/join", 200, headers=pl_h, json={"code": inv_code})
    check("POST", "/api/v1/teams/join", 200, headers=co_h, json={"code": inv_code})
    check("GET", f"/api/v1/teams/{team_id}/members", 200, headers=cap_h)

    # 5. MESSAGES (2 routes)
    check("POST", f"/api/v1/teams/{team_id}/messages", 201, headers=pl_h, json={"content": "Hello team!", "message_type": "general"})
    check("GET", f"/api/v1/teams/{team_id}/messages?page=1&limit=10", 200, headers=cap_h)

    # 6. CAPTAIN & FIVE-ENGINE (10 routes)
    check("GET", "/api/v1/captain/dashboard", 200, headers=cap_h)
    check("GET", "/api/v1/captain/grounds?latitude=11.0168&longitude=76.9558&radius_km=50", 200, headers=cap_h)

    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    r_an = check(
        "POST", "/api/v1/captain/analyze", 200, headers=cap_h,
        json={"city": "Coimbatore", "latitude": 11.0168, "longitude": 76.9558, "practice_date": tomorrow, "start_time": "06:00", "end_time": "08:00", "data_mode": "simulation"},
    )
    an_id = r_an.get_json()["data"]["analysis_run_id"]
    grd_id = r_an.get_json()["data"]["recommendations"][0]["ground_id"]

    check("GET", f"/api/v1/captain/analyses/{an_id}", 200, headers=cap_h)
    check("GET", f"/api/v1/captain/recommendations/{an_id}", 200, headers=cap_h)
    check("POST", "/api/v1/captain/select-ground", 200, headers=cap_h, json={"analysis_run_id": an_id, "ground_id": grd_id})

    r_plan = check(
        "POST", "/api/v1/captain/practice-plans", 201, headers=cap_h,
        json={"team_id": team_id, "analysis_run_id": an_id, "ground_id": grd_id, "practice_date": tomorrow, "start_time": "06:00", "end_time": "08:00", "captain_message": "Morning drills."},
    )
    plan_id = r_plan.get_json()["data"]["id"]
    check("PUT", f"/api/v1/captain/practice-plans/{plan_id}", 200, headers=cap_h, json={"captain_message": "Updated: bring cones."})
    check("POST", f"/api/v1/captain/practice-plans/{plan_id}/share", 200, headers=cap_h, json={"team_id": team_id, "captain_message": "See you at 6 AM!"})

    # 7. NOTIFICATIONS (5 routes)
    r_notifs = check("GET", "/api/v1/notifications", 200, headers=pl_h)
    nid = r_notifs.get_json()["data"]["notifications"][0]["id"]
    check("GET", "/api/v1/notifications/unread", 200, headers=pl_h)
    check("PATCH", f"/api/v1/notifications/{nid}/read", 200, headers=pl_h)
    check("PATCH", "/api/v1/notifications/read-all", 200, headers=co_h)
    check("DELETE", f"/api/v1/notifications/{nid}", 200, headers=pl_h)

    # Cancel plan & remove/leave/revoke (remaining team & captain routes)
    check("DELETE", f"/api/v1/captain/practice-plans/{plan_id}", 200, headers=cap_h)
    check("DELETE", f"/api/v1/teams/{team_id}/members/{co_id}", 200, headers=cap_h)
    check("POST", f"/api/v1/teams/{team_id}/leave", 200, headers=pl_h)
    check("DELETE", f"/api/v1/teams/{team_id}/invitations/{inv_id}", 200, headers=cap_h)

    # 8. ADMIN (15 routes)
    adm_tok = client.post("/api/v1/auth/login", json={"email": "admin_smoke@example.com", "password": "AdminPass123!"}).get_json()["data"]["access_token"]
    adm_h = {"Authorization": f"Bearer {adm_tok}"}

    check("GET", "/api/v1/admin/dashboard", 200, headers=adm_h)
    check("GET", "/api/v1/admin/users?page=1&limit=20", 200, headers=adm_h)
    check("GET", f"/api/v1/admin/users/{pl_id}", 200, headers=adm_h)
    check("PATCH", f"/api/v1/admin/users/{pl_id}/status", 200, headers=adm_h, json={"status": "active", "reason": "smoke check"})
    check("GET", "/api/v1/admin/teams", 200, headers=adm_h)
    check("GET", f"/api/v1/admin/teams/{team_id}", 200, headers=adm_h)
    r_ag = check("POST", "/api/v1/admin/grounds", 201, headers=adm_h, json={"name": "Admin Smoke Ground", "city": "Coimbatore", "latitude": 11.02, "longitude": 76.96})
    ag_id = r_ag.get_json()["data"]["ground_id"]
    check("GET", "/api/v1/admin/grounds", 200, headers=adm_h)
    check("PUT", f"/api/v1/admin/grounds/{ag_id}", 200, headers=adm_h, json={"name": "Admin Smoke Ground V2"})
    check("PATCH", f"/api/v1/admin/grounds/{ag_id}/status", 200, headers=adm_h, json={"is_active": False})
    check("GET", "/api/v1/admin/stations", 200, headers=adm_h)
    check("GET", "/api/v1/admin/engine/analyses", 200, headers=adm_h)
    check("GET", "/api/v1/admin/engine/health", 200, headers=adm_h)
    check("GET", "/api/v1/admin/system/health", 200, headers=adm_h)
    check("GET", "/api/v1/admin/audit-logs", 200, headers=adm_h)

    # Print summary
    passed = sum(1 for r in results if r[3])
    failed = len(results) - passed
    print(f"\n{'METHOD':<7} {'STATUS':<7} {'RESULT':<6} PATH")
    print("-" * 78)
    for method, path, code, ok, note in results:
        tag = "PASS" if ok else "FAIL"
        print(f"{method:<7} {code:<7} {tag:<6} {path}")
        if not ok:
            print(f"        -> {note}")
    print("-" * 78)
    print(f"TOTAL TESTED: {len(results)} | PASSED: {passed} | FAILED: {failed}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
