# Database configuration

The backend now has an explicit SQLAlchemy engine factory in
`backend/app/database.py`.

## Supported databases

- PostgreSQL using the `psycopg` driver for centralized deployments.
- SQLite for local/offline development and isolated tests.

Set `DATABASE_URL` in the process environment. Never commit a real URL,
password, certificate, or production secret. The repository's `.env.example`
contains no credentials. A deployment platform should inject secrets through
its protected environment-variable facility.

Examples (replace placeholders locally; do not commit real values):

```text
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE
DATABASE_URL=sqlite+pysqlite:///./mitma_local.db
```

## Deliberate lifecycle

- Importing the database module does not connect to a database.
- Calling `create_database_engine` constructs an engine; it does not create
  tables or run migrations.
- Callers own session and transaction boundaries.
- Production schema changes must use reviewed Alembic migrations.
- Do not call `Base.metadata.create_all()` during production application
  startup.

## Still not implemented

This configuration layer does not provide sensor authentication, a live event
ingestion route, automatic migration execution, tenant authorization, backup
management, or production deployment hardening. Do not expose a database
service publicly. Restrict network access to the application and authorized
administrators, and use TLS where supported.
