# Database migrations

Migrations are explicit, reviewed schema changes. They are never run
automatically when the API starts.

## Configure

Set `DATABASE_URL` in the shell or deployment environment. For PostgreSQL,
use the SQLAlchemy driver form:

```text
postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE
```

## Commands from repository root

```bash
alembic -c alembic.ini upgrade head
alembic -c alembic.ini current
alembic -c alembic.ini history
```

Generate a candidate revision only after reviewing model changes:

```bash
alembic -c alembic.ini revision --autogenerate -m "describe schema change"
```

Inspect every generated revision before applying it, especially constraints,
indexes, data transformations, and downgrade behavior. Back up production
data before a production migration.

The initial revision is a reviewed schema baseline. It has not been applied to
a production database as part of repository setup.

## Revision chain

The active linear chain is:

- `0001_initial_schema`
- `0002_sensor_credentials`
- `0003_sensor_scope_grants`
- `0004_admin_rbac`
- `0005_admin_external_identity`
- `0006_admin_sessions`
- `0007_admin_session_csrf`
- `0008_admin_oidc_transactions`
- `0009_oidc_pkce_verifier`
- `0010_oidc_browser_binding`
- `0011_oidc_nonce_ciphertext`
- `0012_ai_research_experiments`
- `0013_ai_research_experiment_audit`
- `0014_research_audit_tenant_scope`

Keep exactly one root revision and one head unless a deliberate Alembic merge
revision is added. A duplicate initial schema revision creates multiple heads
and prevents `upgrade head` from running.


- `0007_admin_session_csrf.py` — adds a nullable SHA-256 digest for a synchronizer token bound to each administrator session. Existing sessions without a digest fail closed for CSRF validation.

- `0008_admin_oidc_transactions.py` — creates short-lived, one-time OIDC transaction records with state/nonce digests and a PKCE S256 challenge.
- `0009_oidc_pkce_verifier.py` — adds nullable encrypted PKCE verifier storage; legacy rows without a verifier fail closed.
- `0010_oidc_browser_binding.py` — adds a nullable browser-binding digest; legacy rows without a binding fail closed.
- `0011_oidc_nonce_ciphertext.py` — adds nullable encrypted nonce storage so Authlib can validate the ID-token nonce without persisting plaintext; legacy rows without it fail closed.


- `0012_ai_research_experiments.py` — stores verified aggregate research
  report snapshots and their digests; update/delete are blocked by database
  triggers.
- `0013_ai_research_experiment_audit.py` — records append-only experiment
  creation events in the same transaction as the experiment row.
- `0014_research_audit_tenant_scope.py` — adds nullable tenant attribution to
  audit events. Historical rows stay unscoped and are excluded from tenant
  administrator views rather than assigned by guesswork.
