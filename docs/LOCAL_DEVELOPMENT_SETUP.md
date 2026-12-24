# Local Development Setup

## Existing environment

The current machine already has a PostgreSQL system service and local `plai_collectiva` database. Do not initialize a cluster or provision another database. The `.env` file is developer-owned: do not print, replace, or copy it over. The Laravel HTTP server is on port 8000; PHP CLI is 8.5.13 with `pdo_pgsql` and `pgsql`.

## Safe checks

```bash
pg_isready -h 127.0.0.1 -p 5432
php -m | rg 'PDO|pgsql|fileinfo'
php artisan about
php artisan route:list --except-vendor
php artisan migrate:status
```

If PostgreSQL is unavailable, inspect the existing service and cluster before starting or repairing it. Never run `initdb`, overwrite a data directory, or create a duplicate container to work around a stopped service. The 2026-12-10 recovery found the existing local PostgreSQL 18.7 service active on loopback; do not modify unrelated PostgreSQL containers.

## Test database

`phpunit.xml` fixes `APP_ENV=testing`, `DB_CONNECTION=pgsql`, host `127.0.0.1`, port `5432`, database `plai_collectiva_test`, role `collectiva`, and blank `DB_URL`. Before tests that refresh schema, confirm the target and ensure the database contains no participant data. Run tests with explicit process-level DB values when environment inheritance is uncertain:

```bash
env APP_ENV=testing DB_CONNECTION=pgsql DB_HOST=127.0.0.1 DB_PORT=5432 \
  DB_DATABASE=plai_collectiva_test DB_USERNAME=collectiva DB_PASSWORD='' DB_URL='' \
  php artisan test
```

Do not use `migrate:fresh`, `migrate:reset`, `db:wipe`, or destructive SQL on development/production databases. The authorized Phase 9.3.2 additive migration was applied to `plai_collectiva` after a validated private backup. Verify `php artisan migrate:status` before future changes. Persistent migrations require separate approval.

## Upload and scanner behavior

Private uploads remain unavailable for review/submission until a scanner reports clean. To run the approved private local scanner, start only `docker compose -f docker-compose.clamav.yml up -d`; then set the documented secret-free `DOCUMENT_SCANNER=clamd` variables for the app runtime. The scanner is opt-in and unavailable remains fail-closed. Current `artisan serve` runtime limits are 2M upload, 8M POST, 128M memory; there is no project-specific FPM/proxy in that request path. No global PHP or web-server settings were changed. Functional synthetic uploads through 500 MiB and a 500 MiB browser download were verified locally, but production FPM/proxy limits, 5/10-user concurrency, and latency acceptance remain open.

See [Database Recovery Runbook](DATABASE_RECOVERY_RUNBOOK.md), [Malware Scanner Setup](MALWARE_SCANNER_SETUP.md), and [File Upload Infrastructure](FILE_UPLOAD_INFRASTRUCTURE.md).
