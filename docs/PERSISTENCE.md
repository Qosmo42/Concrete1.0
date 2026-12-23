# Persistence and Tenant-Scoped Data Model

## Status

SQLAlchemy model definitions, an initial Alembic revision, and SQLite-backed
schema tests are present. The tests explicitly enable SQLite foreign-key
enforcement and cover duplicate event IDs plus cross-tenant sensor and asset
references. CI execution and PostgreSQL integration remain to be verified.
No production database is configured and no live event ingestion endpoint
is enabled.

## Tables

- `tenants`: organization boundary.
- `sensors`: registered sensor identity, scoped to a tenant.
- `assets`: tenant-owned asset references.
- `security_events`: validated event metadata, observation and receipt times.
- `audit_records`: minimal security-relevant actions and outcomes.

## Isolation controls

Composite foreign keys bind each event's sensor and asset to the same tenant.
A unique constraint on (tenant_id, external_event_id) makes repeated event
submissions detectable within a tenant without conflating separate tenants.
Application authorization is still required on every query and mutation.
Database constraints are defense in depth, not a substitute for authorization.

## Privacy

The event table intentionally has no packet body, credentials, cookies,
session tokens, or arbitrary request JSON column. Audit metadata must contain
only allowlisted, sanitized fields. Never store secret material in audit data.

## Evidence limitations

An audit table is not inherently immutable or tamper-proof. A future forensic
design must add access controls, append-only operational controls, provenance,
retention rules, integrity verification, and documented chain-of-custody
procedures. A checksum alone does not prove evidence authenticity.

## Before production

1. Configure PostgreSQL through a protected deployment secret.
2. Review and validate Alembic migrations; establish backup/restore procedures.
3. Test PostgreSQL constraints and tenant-scoped query authorization.
4. Add transaction-safe idempotent ingestion after authentication is complete.
5. Test concurrent duplicate submissions and cross-tenant access.
6. Never run schema creation automatically at application startup.
