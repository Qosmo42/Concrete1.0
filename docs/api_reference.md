# API Reference

All protected endpoints require either `X-Demo-User: <username>` (when `DEMO_AUTH_ENABLED=true`) or `Authorization: Bearer <JWT>`.

| Method & Path | Auth | Roles Permitted | Description |
|---|---|---|---|
| `GET /health` | No | Public | Liveness check (`status`, `service`, `version`). |
| `GET /auth/status` | No | Public | Returns `app_env`, `demo_auth_enabled`, `oidc_configured`. |
| `GET /auth/demo/personas` | No | Public (demo mode) | Lists active demo personas from `users_roles` (401 if demo mode disabled). |
| `POST /auth/demo` | No | Public (demo mode) | Resolves demo username to server-bound `Identity` summary. |
| `GET /me` | Yes | All 4 | Returns current server-resolved `Identity` and `direct_report_count`. |
| `POST /chat` | Yes | All 4 (preflight-scoped) | Invokes `AssistantService` (preflight → CrewAI → post-validation). Rejects client identity overrides (`403`). |
| `GET /profile` | Yes | All 4 | Own profile using `access_rules` projection. |
| `GET /leave/balances` | Yes | All 4 | Own leave balances (`PAYROLL_ADMIN` limited to 4 EL-encashment columns). |
| `GET /leave/history` | Yes | `EMPLOYEE`, `MANAGER`, `HR_ADMIN` | Own leave applications (`PAYROLL_ADMIN` returns `403`). |
| `GET /payslip` | Yes | All 4 | Authenticated user's own latest payslip only. |
| `GET /directory?q=...` | Yes | All 4 | Safe public directory (`v_employee_directory`). |
| `GET /employees/{employee_id}` | Yes | `HR_ADMIN` (all), `MANAGER` (direct reports only) | Authorized employee profile lookup (`EMPLOYEE`/`PAYROLL_ADMIN`/non-report returns `403`). |
| `GET /manager/direct-reports` | Yes | `MANAGER` | Active direct-report directory. |
| `GET /manager/pending-leave` | Yes | `MANAGER` | Pending leave applications for direct reports. |
| `GET /manager/training` | Yes | `MANAGER` | Direct-report mandatory training status. |
| `GET /manager/leave-balances` | Yes | `MANAGER` | Direct-report leave balances (`employee_id` optional). |
| `GET /hr-admin/training` | Yes | `HR_ADMIN` | Minimal org-wide training-record projection. |
| `GET /hr-admin/performance` | Yes | `HR_ADMIN` | Minimal org-wide performance-rating projection (no `increment_pct`/`rated_by`). |
| `GET /handbook/status` | Yes | All 4 | Reports PDF presence, vector store initialization, active collection, and chunk count. |
| `GET /handbook/catalog` | Yes | All 4 | Tier-filtered list of handbook chapters and sections (`ALL` / `MGR` / `HR`). |
| `GET /handbook/search` | Yes | All 4 | Tier-filtered semantic search (`q`), exact lookup (`policy_id`), or chapter search (`chapter`). Returns `503` if vector store is not ingested. |
