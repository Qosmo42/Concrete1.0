# Infrastructure Architecture

## Current local environment (verified 2026-12-10)

- Laravel 13.46.0 / PHP 8.5.13, using PostgreSQL (`pgsql`) and `pdo_pgsql`.
- The application resolves to local `plai_collectiva` at `127.0.0.1:5432`, role `collectiva`; the password value is not documented. Laravel configuration cache is off.
- PostgreSQL is an existing system service, active and listening on loopback. A dedicated private ClamAV Compose file exists at `docker-compose.clamav.yml`; it is limited to the named PLAI scanner container/network/signature volume. Several unrelated projects have running containers; do not use or modify them for PLAI.
- PHPUnit pins a separate `plai_collectiva_test` database at the same host/port, role `collectiva`, with blank `DB_URL`. Catalog checks found both databases separate, owned by `collectiva`; the test database had zero users, registrations, documents, events, or competitions before test execution.
- Local HTTP development is served on port 8000 by `php artisan serve`, using the CLI SAPI. No PLAI PHP-FPM pool, project reverse proxy, or project web-server configuration is in the tested request path. The host has other PHP-FPM/Nginx processes that were not attributed to PLAI and were not inspected or modified. The actual tested HTTP runtime reports 2 MiB upload, 8 MiB POST, 128 MiB memory, unlimited execution time and no input time limit.
- Private participant storage is `participant-private`, outside `public/`. Queue and session defaults are database-backed; tests override them to sync/array. Expired upload cleanup is registered hourly in Laravel Scheduler, but no host scheduler/worker invocation was installed or verified.
- `/usr/bin/ffprobe` 9.1 and `/usr/bin/ffmpeg` are available. Synthetic 0.2-second MP4 fixtures were parsed; the app has no FFprobe integration and does not rely on it for malware clearance.
- ClamAV runs in the dedicated private container for local verification, configured at 600 MiB stream, 750 MiB scan and 600 s timeout, with a 4 GiB memory cap. The app adapter is opt-in and the default remains fail-closed unavailable. Headless Chromium verified uploads, resume after interruption/reload, rate-limit retry, owner downloads, and responsive page widths with synthetic accounts.
- Phase 9.3.4 verified functional uploads through 500 MiB and a matching 500 MiB browser download. Phase 9.3.5 measured a 100 MiB upload (63 chunks, 4.76 s chunk transfer, 25.50 s finalization, clean scanner result, matching checksum). Two-user 512 KiB PDF uploads completed concurrently. Capacity snapshots remain host-wide, not reserved application capacity or a production guarantee.

## Request and document path

Authenticated participant requests enter Laravel and write to the private local disk. Resumable sessions persist metadata in PostgreSQL and chunks on that private disk; finalization streams chunks into a private assembly file and passes the result through the common file inspector/scanner manager. A non-clean or unavailable scan remains quarantined. Authorized document reads are scoped through registration/document relationships and are private/no-store.

## Required production shape

Use one supported PHP runtime and PostgreSQL, private durable storage with monitoring/backups, an isolated malware scanner reachable only on a private network, and a web server/proxy with explicit body and timeout limits. Set a global storage budget and concurrency policy independently of the competition's unlimited registration quota. Do not activate registration until the activation checklist is complete.

## Open operational gaps

Five- and ten-user full-upload concurrency was not run because available RAM fell below the 2 GiB safety threshold during the 100 MiB measurement. The repeated 250/500 MiB timings, a production-equivalent PHP-FPM/proxy stack, scheduler execution, production scanner operations and approved performance thresholds remain unverified. Do not infer production readiness from successful CLI checks, local scanner results, small-file concurrency, or filesystem free space.
