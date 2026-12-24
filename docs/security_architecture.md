# Security Architecture

1. **Server-Side Authentication (`auth/service.py`):**
   - Demo mode (`DEMO_AUTH_ENABLED=true`, forbidden when `APP_ENV=production`) maps `X-Demo-User` against active `users_roles` rows.
   - Production OIDC/JWT mode (`Authorization: Bearer <JWT>`) verifies RS256/ES256 JWKS signatures and required claims (`exp`, `iat`, `sub`, `iss`, `aud`), mapping `sub` to `users_roles.user_id`.
   - `reject_client_identity_overrides()` rejects `role`, `employee_id`, `user_id`, or `access_tier` in request payloads (`403`).
2. **Authorization Preflight (`security/preflight.py`):**
   - Runs before `HRCrewOrchestrator`, tool construction, SQLite queries, ChromaDB queries, or LLM calls.
   - Blocks prompt-injection overrides, SQL injection keywords, restricted policy IDs, cross-employee queries, manager team payroll, HR Admin cross-employee payroll, and unsupported schema categories.
3. **Database Security (`database/connection.py`, `database/repository.py`):**
   - Business queries open SQLite with `?mode=ro` URI mode (`PRAGMA foreign_keys=ON`).
   - All queries are fixed, parameterized (`?`), and column-allowlisted from `access_rules`.
   - `Authorizer.require_payroll_access()` restricts payroll reads strictly to `identity.employee_id` across all four roles (`EMPLOYEE`, `MANAGER`, `HR_ADMIN`, `PAYROLL_ADMIN`).
4. **RAG Access-Tier Filtering (`rag/retriever.py`, `security/evidence.py`):**
   - `Authorizer.handbook_tiers(identity)` derives allowed tiers (`ALL`, `MGR`, `HR`) from SQLite.
   - Filtering is applied inside ChromaDB `collection.query(..., where=...)` and `collection.get(..., where=...)` before results leave ChromaDB.
5. **Post-Validation & Safe Logging (`crews/hr_crew.py`, `config/logging.py`):**
   - Deterministic `validate_orchestration_outputs()` checks all citations and records before returning HTTP 200.
   - `SecretRedactingFilter` masks API keys, bearer tokens, emails, and payroll fields; `audit_log` stores `question=None` and redacted operational reasons only.
