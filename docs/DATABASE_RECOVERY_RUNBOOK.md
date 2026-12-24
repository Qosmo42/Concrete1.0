# Database Recovery Runbook

## Initial diagnosis (2026-12-10)

The earlier sandbox run could not reach loopback PostgreSQL. Host-level inspection showed the existing system PostgreSQL service active, healthy, and listening on `127.0.0.1:5432`; it had an established `collectiva` connection to `plai_collectiva`. The apparent refusal was execution-context isolation, not a stopped database. Docker inspection found several unrelated PostgreSQL containers; none is part of this application and none was changed.

## Read-only checks

```bash
pg_isready -h 127.0.0.1 -p 5432
systemctl status postgresql --no-pager
ss -ltn
php artisan migrate:status
```

Never include `.env` output in logs or reports. Check the effective Laravel database name/host/port/role with a sanitized diagnostic, never the password. Check config cache status before diagnosing stale values; do not clear developer configuration without a reason.

## Test isolation proof

Before schema-refreshing tests, verify `phpunit.xml` pins `plai_collectiva_test` and that process environment/DB URL cannot override it. Confirm it is a distinct database, its owner/role is the dedicated non-superuser `collectiva`, and counts of users, registrations, and documents are zero. A database name alone is insufficient proof. On 2026-12-10, both `plai_collectiva` and `plai_collectiva_test` were distinct local databases owned by `collectiva`; the test DB had zero participant records and 19 existing tables before the Phase 9.3 migration.

## Migration procedure

1. Run tests only against the verified empty test DB.
2. Review migration status and migration source.
3. Apply only the named additive migration to that test DB with explicit `DB_*` process variables.
4. Verify status, schema constraints, tests, then rollback/reapply only in the disposable test DB if required.
5. For a persistent development database, obtain separate approval, take/verify an appropriate backup, confirm local database identity, and apply the migration separately. Production migration is out of scope.

Do not initialize or reset a PostgreSQL cluster. Do not use `migrate:fresh`, `migrate:reset`, `db:wipe`, or destructive SQL outside a confirmed disposable test environment.
