# Deployment guide

## Current maturity

MITMA LAB DZ is a defensive research prototype. The public dashboard and API
accept synthetic feature summaries only. The repository does not provide live
network monitoring or operationally validated MITM detection. Administrator
OIDC services are implemented as route-free building blocks; no administrator
HTTP routes are enabled. Do not expose this prototype as a production security
control.

## Build the container

From the repository root:

```bash
docker build -t mitma-lab-dz:local .
```

The image runs as a non-root user and serves the FastAPI API and static research
dashboard on port 8000 (or the platform-provided `PORT`).

## Required runtime settings

Set `APP_ENV=production` and provide `DATABASE_URL` through the hosting
platform's secret/environment settings. For PostgreSQL, use the SQLAlchemy
driver URL:

```text
postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE
```

Never commit real credentials or place them in an image layer.

The API health endpoint is `/health`; the public research dashboard is `/`.
Keep dashboard and API same-origin, and terminate TLS at the hosting platform
or trusted reverse proxy.

## Database migrations

Migrations are intentionally not run automatically when the web process
starts. Run the reviewed migration as a separate release/deployment step after
a backup and before deploying code that depends on the new schema:

```bash
alembic -c alembic.ini upgrade head
alembic -c alembic.ini current
```

The current revision chain ends at `0014_research_audit_tenant_scope`.
Review migration output and confirm the reported head before routing traffic.
Do not downgrade a production database as a routine rollback strategy; restore
from a verified backup or use a separately reviewed forward migration.

## OIDC configuration (not yet live)

The route-free administrator authentication components require these settings
before they can be wired to HTTP routes:

- `MITMA_OIDC_ISSUER`
- `MITMA_OIDC_CLIENT_ID`
- `MITMA_OIDC_CLIENT_SECRET`
- `MITMA_OIDC_REDIRECT_URI`
- `MITMA_ADMIN_ALLOWED_REDIRECTS`
- `MITMA_ADMIN_ALLOWED_ORIGINS`
- `MITMA_OIDC_PKCE_ENCRYPTION_KEY`

See `.env.example`. Use a confidential client at a trusted identity provider,
exact HTTPS callback/redirect/origin values, and a secret manager. Do not invent
or reuse secrets from development. Configuration loading alone does not enable
admin routes; route integration still requires security review and end-to-end
tests for cookies, logout, CSRF, Origin, RBAC, and tenant isolation.

## Post-deployment verification

1. Confirm `GET /health` returns a healthy status.
2. Confirm `GET /` serves the dashboard and its CSS/JavaScript assets.
3. Confirm `GET /api/v1/ai/evaluation-synthetic` identifies its dataset as
   `synthetic_only`.
4. Submit only synthetic test values to `POST /api/v1/ai/analyze-synthetic`.
5. Confirm no administrator HTTP routes are exposed.
6. Review application logs for errors without logging secrets, tokens, or
   sensitive user/network data.
7. Verify database backups and restore procedures independently.
