# Clear Air Window — API v1 Documentation

Base URL: `http://127.0.0.1:8000/api/v1`

## Standard Response Envelopes

**Success**
```json
{
  "success": true,
  "message": "Login successful.",
  "data": {}
}
```

**Error**
```json
{
  "success": false,
  "message": "Invalid credentials.",
  "error_code": "INVALID_CREDENTIALS"
}
```

## Authentication (`/auth`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/register` | Public | Register `captain`, `player`, or `coach` (`admin` rejected with `403`) |
| `POST` | `/auth/login` | Public | Login with email/password; returns `access_token` & `refresh_token` |
| `POST` | `/auth/refresh` | Refresh JWT | Rotate refresh token & issue new access/refresh JWT pair |
| `POST` | `/auth/logout` | Access JWT | Revoke current JWT `jti` in `revoked_tokens` |
| `POST` | `/auth/verify-email` | Public | Verify email with token |
| `POST` | `/auth/resend-verification` | Public | Resend email verification token |
| `POST` | `/auth/forgot-password` | Public | Request expiring password reset token |
| `POST` | `/auth/reset-password` | Public | Reset password using valid reset token |
| `POST` | `/auth/change-password` | Access JWT | Change password while authenticated |
| `GET` | `/auth/me` | Access JWT | Get current authenticated user |

## Users (`/users`)
- `GET /users/profile` — Get own profile
- `PUT /users/profile` — Update `full_name`, `phone`, `profile_image_url` (`role`/`status` blocked with `403`)
- `POST /users/deactivate` — Self-deactivate account

## Captain (`/captain`) — **Captain role only**
- `GET /captain/dashboard` — Profile, teams, recent plans, recent analyses, unread notification count
- `GET /captain/grounds?latitude=&longitude=&radius_km=` — Nearby registered grounds
- `POST /captain/analyze` — Run Five-Engine pipeline for `city`, `latitude`, `longitude`, `practice_date`, `start_time`, `end_time`, optional `ground_ids`
- `GET /captain/analyses/:analysis_id` — Full analysis run (owner or admin)
- `GET /captain/recommendations/:analysis_id` — Recommendations summary
- `POST /captain/select-ground` — Select a ground from an analysis run
- `POST /captain/practice-plans` — Create a practice plan
- `PUT /captain/practice-plans/:plan_id` — Update own practice plan
- `DELETE /captain/practice-plans/:plan_id` — Cancel own practice plan
- `POST /captain/practice-plans/:plan_id/share` — Share plan to team (creates message + member notifications)

## Teams (`/teams`)
- `POST /teams` — Create team (**Captain only**)
- `GET /teams` — List current user's active teams
- `GET /teams/:team_id` — Team details (members or admin)
- `GET /teams/:team_id/members` — List active members (members or admin)
- `POST /teams/invitations` — Generate hashed invitation code/token (**Captain only**)
- `GET /teams/invitations/:code/validate` — Validate invitation code
- `POST /teams/join` — Join team via `code` or `token`
- `DELETE /teams/:team_id/members/:user_id` — Remove member (**Team Captain only**)
- `DELETE /teams/:team_id/invitations/:invitation_id` — Revoke invitation (**Team Captain only**)
- `POST /teams/:team_id/leave` — Leave team (non-captain members)

## Messages (`/teams/:team_id/messages`)
- `POST /teams/:team_id/messages` — Send team message (`general`, `practice_plan`, `system`)
- `GET /teams/:team_id/messages?page=1&limit=20` — Paginated team message history

## Notifications (`/notifications`)
- `GET /notifications?page=1&limit=20` — All user notifications
- `GET /notifications/unread?page=1&limit=20` — Unread notifications
- `PATCH /notifications/:notification_id/read` — Mark single notification read
- `PATCH /notifications/read-all` — Mark all read
- `DELETE /notifications/:notification_id` — Delete notification

## Admin (`/admin`) — **Admin role only**
- `GET /admin/dashboard` — Platform statistics, recent runs, DB & engine health
- `GET /admin/users?role=&search=&page=&limit=` — List/filter/search users
- `GET /admin/users/:user_id` — User detail (no password hash)
- `PATCH /admin/users/:user_id/status` — Set `active`, `inactive`, or `suspended` (audited)
- `GET /admin/teams?search=&page=&limit=` — List teams with member counts
- `GET /admin/teams/:team_id` — Team details
- `GET /admin/grounds` / `POST /admin/grounds` / `PUT /admin/grounds/:ground_id` / `PATCH /admin/grounds/:ground_id/status`
- `GET /admin/stations` — Monitoring stations
- `GET /admin/engine/analyses` — Engine execution history
- `GET /admin/engine/health` — Five-Engine health
- `GET /admin/system/health` — Combined DB, engine, SMTP, FCM status
- `GET /admin/audit-logs` — Admin action audit logs

## Health (`/health`)
- `GET /health`
- `GET /health/database`
- `GET /health/engine`
