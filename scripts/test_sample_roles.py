"""
Realistic end-to-end sample-data test across all 4 roles:
  1. Admin   — adds Coimbatore grounds, views dashboard, inspects users/audit logs
  2. Captain — registers, creates team, generates invite, runs 5-stage AI engine,
               selects ground, creates practice plan, shares to team
  3. Player  — joins via invite, views team, sends message, reads notification
  4. Coach   — joins via invite, views team & practice announcement, verifies restrictions

Uses TestingConfig (isolated in-memory DB) — never modifies production MongoDB.
Run with:
    python scripts/test_sample_roles.py
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app import create_app
from app.config import TestingConfig
from app.utils.security import hash_password, utc_now


def show(title: str, status: int, data: dict) -> None:
    print(f"\n[{status}] {title}")
    print(json.dumps(data, indent=2, default=str)[:900])


def main() -> None:
    app = create_app(config=TestingConfig(), connect_db=True)
    client = app.test_client()

    # Bootstrap Admin
    with app.app_context():
        now = utc_now()
        app.config["REPOS"].users.insert_one(
            {
                "full_name": "Karthik Subramanian",
                "email": "admin@clearairwindow.in",
                "phone": "9000000001",
                "password_hash": hash_password("Admin@12345"),
                "role": "admin",
                "status": "active",
                "email_verified": True,
                "profile_image_url": None,
                "created_at": now,
                "updated_at": now,
                "last_login_at": None,
            }
        )

    print("=" * 72)
    print("CLEAR AIR WINDOW — SAMPLE DATA TEST (CAPTAIN, PLAYER, COACH, ADMIN)")
    print("=" * 72)

    # ---- 1. REGISTER & LOGIN ALL ROLES ----
    cap_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Arjun Nair",
            "email": "arjun.captain@coimbatorexi.in",
            "phone": "9842211001",
            "password": "Captain@123",
            "confirm_password": "Captain@123",
            "role": "captain",
        },
    )
    cap_login = client.post(
        "/api/v1/auth/login",
        json={"email": "arjun.captain@coimbatorexi.in", "password": "Captain@123"},
    ).get_json()["data"]
    cap_h = {"Authorization": f"Bearer {cap_login['access_token']}"}

    pl_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Vikram Raj",
            "email": "vikram.player@coimbatorexi.in",
            "phone": "9842211002",
            "password": "Player@123",
            "confirm_password": "Player@123",
            "role": "player",
        },
    )
    pl_login = client.post(
        "/api/v1/auth/login",
        json={"email": "vikram.player@coimbatorexi.in", "password": "Player@123"},
    ).get_json()["data"]
    pl_h = {"Authorization": f"Bearer {pl_login['access_token']}"}

    co_reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Suresh Menon",
            "email": "suresh.coach@coimbatorexi.in",
            "phone": "9842211003",
            "password": "Coach@123",
            "confirm_password": "Coach@123",
            "role": "coach",
        },
    )
    co_login = client.post(
        "/api/v1/auth/login",
        json={"email": "suresh.coach@coimbatorexi.in", "password": "Coach@123"},
    ).get_json()["data"]
    co_h = {"Authorization": f"Bearer {co_login['access_token']}"}

    adm_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@clearairwindow.in", "password": "Admin@12345"},
    ).get_json()["data"]
    adm_h = {"Authorization": f"Bearer {adm_login['access_token']}"}

    assert cap_reg.status_code == 201 and pl_reg.status_code == 201 and co_reg.status_code == 201

    # ---- 2. ADMIN ADDS A NEW COIMBATORE GROUND ----
    r_add_grd = client.post(
        "/api/v1/admin/grounds",
        headers=adm_h,
        json={
            "ground_id": "CBE_GRD_NEW",
            "name": "CIT Cricket Ground Coimbatore",
            "city": "Coimbatore",
            "latitude": 11.0283,
            "longitude": 77.0273,
            "surface_type": "turf",
            "ground_type": "urban_institutional",
        },
    )
    show("ADMIN — Add Ground", r_add_grd.status_code, r_add_grd.get_json())

    # ---- 3. CAPTAIN CREATES TEAM & INVITATION ----
    r_team = client.post(
        "/api/v1/teams",
        headers=cap_h,
        json={
            "name": "Coimbatore Eagles XI",
            "description": "Division 1 morning net practice squad",
        },
    )
    team_id = r_team.get_json()["data"]["id"]
    show("CAPTAIN — Create Team", r_team.status_code, r_team.get_json())

    r_inv = client.post(
        "/api/v1/teams/invitations",
        headers=cap_h,
        json={"team_id": team_id, "expires_in_hours": 48, "max_uses": 15},
    )
    inv_code = r_inv.get_json()["data"]["invitation_code"]
    show("CAPTAIN — Generate Invitation", r_inv.status_code, r_inv.get_json())

    # ---- 4. PLAYER & COACH JOIN TEAM ----
    r_pl_join = client.post("/api/v1/teams/join", headers=pl_h, json={"code": inv_code})
    r_co_join = client.post("/api/v1/teams/join", headers=co_h, json={"code": inv_code})
    show("PLAYER — Join Team", r_pl_join.status_code, r_pl_join.get_json())
    show("COACH — Join Team", r_co_join.status_code, r_co_join.get_json())

    # ---- 5. CAPTAIN RUNS 5-STAGE INTELLIGENCE ENGINE ----
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    r_an = client.post(
        "/api/v1/captain/analyze",
        headers=cap_h,
        json={
            "city": "Coimbatore",
            "latitude": 11.0168,
            "longitude": 76.9558,
            "practice_date": tomorrow,
            "start_time": "06:00",
            "end_time": "08:00",
            "data_mode": "simulation",
        },
    )
    an_data = r_an.get_json()["data"]
    run_id = an_data["analysis_run_id"]
    recs = an_data["recommendations"]
    show(
        "CAPTAIN — Five-Engine Recommendations (Top 1 shown)",
        r_an.status_code,
        {
            "analysis_run_id": run_id,
            "data_mode": an_data["data_mode"],
            "recommendations_count": len(recs),
            "top_recommendation": {
                "rank": recs[0]["recommendation_rank"],
                "ground_id": recs[0]["ground_id"],
                "ground_name": recs[0]["ground_name"],
                "status": recs[0]["recommendation_status"],
                "risk_level": recs[0]["risk_level"],
                "confidence_level": recs[0]["confidence_level"],
                "ranking_score": recs[0]["ranking_score"],
                "explanation": recs[0]["explanation"],
            } if recs else None,
        },
    )

    # ---- 6. CAPTAIN SELECTS GROUND, CREATES PLAN & SHARES TO TEAM ----
    chosen_ground_id = recs[0]["ground_id"]
    r_sel = client.post(
        "/api/v1/captain/select-ground",
        headers=cap_h,
        json={"analysis_run_id": run_id, "ground_id": chosen_ground_id},
    )
    assert r_sel.status_code == 200

    r_plan = client.post(
        "/api/v1/captain/practice-plans",
        headers=cap_h,
        json={
            "team_id": team_id,
            "analysis_run_id": run_id,
            "ground_id": chosen_ground_id,
            "practice_date": tomorrow,
            "start_time": "06:00",
            "end_time": "08:00",
            "captain_message": "Wear white kit and bring extra hydration.",
        },
    )
    plan_id = r_plan.get_json()["data"]["id"]

    r_share = client.post(
        f"/api/v1/captain/practice-plans/{plan_id}/share",
        headers=cap_h,
        json={"team_id": team_id, "captain_message": "Report by 5:50 AM sharp!"},
    )
    show("CAPTAIN — Share Practice Plan to Team", r_share.status_code, r_share.get_json())

    # ---- 7. PLAYER VIEWS NOTIFICATION & SENDS MESSAGE ----
    r_pl_notifs = client.get("/api/v1/notifications/unread", headers=pl_h)
    show("PLAYER — Unread Notifications", r_pl_notifs.status_code, r_pl_notifs.get_json())

    r_pl_msg = client.post(
        f"/api/v1/teams/{team_id}/messages",
        headers=pl_h,
        json={"content": "Copy that Captain! Will reach by 5:45 AM."},
    )
    assert r_pl_msg.status_code == 201

    # ---- 8. COACH VIEWS MESSAGES & CHECKS RBAC RESTRICTIONS ----
    r_co_msgs = client.get(f"/api/v1/teams/{team_id}/messages?page=1&limit=10", headers=co_h)
    show("COACH — Team Messages", r_co_msgs.status_code, r_co_msgs.get_json())

    r_co_blocked = client.post("/api/v1/captain/analyze", headers=co_h, json={})
    r_pl_blocked = client.get("/api/v1/admin/dashboard", headers=pl_h)
    print(f"\n[RBAC CHECK] Coach calling /captain/analyze -> HTTP {r_co_blocked.status_code} (expected 403)")
    print(f"[RBAC CHECK] Player calling /admin/dashboard -> HTTP {r_pl_blocked.status_code} (expected 403)")
    assert r_co_blocked.status_code == 403 and r_pl_blocked.status_code == 403

    # ---- 9. ADMIN DASHBOARD OVERVIEW ----
    r_adm_dash = client.get("/api/v1/admin/dashboard", headers=adm_h)
    dash = r_adm_dash.get_json()["data"]
    show(
        "ADMIN — Dashboard Summary",
        r_adm_dash.status_code,
        {
            "users": dash["users"],
            "teams_total": dash["teams_total"],
            "grounds_total": dash["grounds_total"],
            "practice_plans_total": dash["practice_plans_total"],
            "analysis_runs_total": dash["analysis_runs_total"],
        },
    )

    print("\n" + "=" * 72)
    print("ALL 4 ROLE SAMPLE-DATA SCENARIOS PASSED!")
    print("=" * 72)


if __name__ == "__main__":
    main()
