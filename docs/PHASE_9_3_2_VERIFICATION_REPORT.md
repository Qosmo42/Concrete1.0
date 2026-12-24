# Phase 9.3.2 Verification Report

Date: 2026-12-10 (Asia/Jakarta)

## Status

**Implementation verification: PARTIALLY VERIFIED — BLOCKERS REMAIN.**

**Production readiness: NOT READY FOR PRODUCTION ACTIVATION.** Registration remains inactive. No production configuration or database was accessed. The private scanner and development migration were completed, but browser upload acceptance and the requested 5–500 MiB performance matrix are not verified.

## Infrastructure changes and recovery

- PostgreSQL on the local host was already running and listening on `127.0.0.1:5432`; it was recovered by using the existing service. No new database server/container was created.
- Identity checks confirmed the persistent local development database `plai_collectiva`, the `local` Laravel environment, PostgreSQL 18.7, and a non-superuser application role. The test suite was explicitly run against the separate `plai_collectiva_test` database. No production endpoint or credentials were used.
- Before the development migration, a custom-format `pg_dump` backup was written with mode `0600` to `/tmp/plai-collectiva-phase932-db/plai_collectiva-pre-phase932.dump`. `pg_restore --list` succeeded. The backup is retained locally and must be kept private. Restore to a separately verified disposable database before any recovery action; do not restore over this development database without separate authorization.
- Migration status showed exactly one pending migration: `2026_12_11_000001_add_document_management_lifecycle`. That migration alone was applied to `plai_collectiva`. Counts for users, events, competitions, requirements, registrations, members, documents and audits matched before and after. Afterwards, the migration was recorded as batch 5; inspection found the expected lifecycle tables and their foreign keys, check constraints and indexes.
- Test database migration rollback and reapplication had been verified in the prior Phase 9.3.1 work. The persistent development database was not rolled back. Recovery readiness is the retained, validated backup plus the migration's down operation; rollback was not executed on persistent development data.
- PostgreSQL migration commands used neither `migrate:fresh`, `migrate:reset`, `db:wipe`, nor destructive SQL.

## Private malware scanner

- Added `docker-compose.clamav.yml` and `infra/clamav/clamd.conf`, pinning `clamav/clamav:1.5.5_base-debian13-slim` by digest. The dedicated network is `plai-collectiva-malware-private`; signature data is persisted in `plai-collectiva-clamav-signatures`.
- Scanner TCP port 3310 is not published on a public interface. A loopback-only host mapping on `127.0.0.1:13310` supports this local application runtime. The container was observed healthy; freshclam initialized and updated the signature databases. Resource controls are 2 CPUs, 4 GiB memory limit, 2 GiB reservation, 6 GiB swap cap and 128 PIDs. Health checks include clamd responsiveness and signature database freshness. The configured signature update schedule is four checks per day.
- ClamD is configured for 600 MiB streamed files, 750 MiB maximum scan size and a 600-second scan timeout; application INSTREAM sends bounded 64 KiB pieces. The application binds to this scanner through `DOCUMENT_SCANNER=clamd` and fails closed on unavailable, stale, timed-out or malformed scanner responses. Only a scanner `OK` result is accepted as clean; `FOUND` maps to quarantine.
- Added six focused scanner tests covering clean input, EICAR pattern response, unavailable daemon, timeout, stale signature state and stream-size rejection. Together with upload feature tests, the focused run passed 13 tests / 77 assertions. A real synthetic clean file was accepted by the running daemon. A standalone EICAR byte-pattern scan was detected. ClamAV did not detect that pattern when embedded inside a minimal PDF wrapper; the application quarantine path was separately exercised using a scanner mock. Do not interpret the wrapper result as EICAR-in-PDF detection.
- No public scanner route, unrelated Docker stack, or host service was changed. ClamAV default resource requirements and scanner protocol configuration should be reviewed against the official [ClamAV Docker guide](https://docs.clamav.net/manual/Installing/Docker.html) before changing image/configuration versions.

## Upload and storage configuration

- The PLAI development HTTP server is `php artisan serve` on port 8000; the additional verification server used the same PHP CLI runtime on loopback port 8012 and an isolated test database/storage root. No PLAI PHP-FPM or reverse proxy was found in this path. PHP-FPM/Nginx processes observed belonged to other stacks and were not modified.
- Actual runtime PHP values were `upload_max_filesize=2M`, `post_max_size=8M`, `memory_limit=128M`, `max_execution_time=0`, `max_input_time=-1`. There is no additional proxy body limit or upstream timeout on the tested artisan server. The CLI and HTTP server are the same SAPI here; these values must not be assumed for a future FPM deployment.
- The client adapts chunk size to 80% of the smaller PHP upload/post body limits; with the present PHP values it is approximately 1.6 MiB, below the per-file cap after multipart overhead. The application requirement remains 500 MiB, but support is not certified end to end with this runtime.
- The project filesystem had about 190 GiB free and `/tmp` about 7 GiB free at inspection. The verification private storage was isolated under `/tmp`. This is a point-in-time capacity observation, not a concurrency guarantee. No production quotas were introduced. Cleanup was inspected with dry-run first; it found no expired sessions or orphaned temporary chunks. An hourly cleanup task is registered in Laravel Scheduler; a host scheduler/worker was not installed or verified.
- `ffprobe` 9.1 was available on the host and accepted/rejected previously generated local synthetic examples. Approved document requirements do not specify application-level media metadata validation. No application FFprobe integration is claimed.

## Resumable upload implementation and tests

- Added `tests/Feature/RegistrationUploadSessionTest.php` coverage for initialization, sequential chunks, session resume, duplicate retry, out-of-order chunks, conflicting retry, scanner-reported quarantine, invalid index/size, missing chunks, registration ownership, requirement size/checksum enforcement, interleaved sessions and expired-session cleanup.
- The test run exposed and fixed route/controller parameter mismatches (`{index}` string handling and `{uploadSession}` binding). Subsequent focused tests passed.
- The application uses streamed chunk storage and assembly; test evidence covers the application behavior, not a measured 500 MiB memory profile.
- The full suite passed after those code changes: **148 tests, 881 assertions, 0 failures/errors/skips, 15.0 seconds**. It ran on `plai_collectiva_test` only.

## Browser verification

- A headless Chromium/Playwright runtime was installed under `/tmp` for isolated verification; repository dependencies and unrelated browser installations were not changed.
- The public home page and participant registration start/edit wizard loaded successfully using synthetic records in `plai_collectiva_test`. At 320, 375, 768, 1024 and 1440 CSS pixels, measured document scroll width matched viewport width on both home and wizard pages.
- A synthetic PDF upload attempt from the browser UI returned to the draft page without creating a document. The browser upload flow is therefore **not verified**; this remains a blocker requiring investigation. No successful browser upload, replacement, cancel, retry or resume is claimed. Server-side feature tests cover several upload lifecycle cases.

## Performance matrix

The requested 5, 20, 100, 250 and 500 MiB end-to-end upload matrix was **not executed**. Therefore upload throughput/duration, scan duration, peak PHP memory, temporary/permanent storage delta, error rates, concurrent upload behavior and resume reliability at those sizes are unknown. Do not claim 500 MiB readiness based on configured scanner caps or chunked implementation alone.

## Quality gates executed

| Gate                                     | Result                                                                                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `php artisan test` on isolated test DB   | Passed: 148 tests, 881 assertions, 15.3 s                                                                                                                         |
| `php artisan route:list --except-vendor` | Passed; 67 application routes listed                                                                                                                              |
| `php artisan about`                      | Passed; local environment, PostgreSQL driver, config cache off                                                                                                    |
| `php artisan migrate:status`             | Passed; all listed migrations including lifecycle migration ran on local development DB                                                                           |
| `npm run check`                          | Passed after formatting the touched infrastructure/report docs                                                                                                    |
| `npm run types:check`                    | Passed                                                                                                                                                            |
| `npm run build`                          | Passed (optional `fontaine` optimization warning only)                                                                                                            |
| `composer validate`                      | Passed                                                                                                                                                            |
| `composer check-platform-reqs`           | Passed                                                                                                                                                            |
| Laravel Pint                             | Initial check found formatting in 3 PHP files; formatted, then `pint --test` passed                                                                               |
| PHPStan                                  | Passed with 0 errors using `--memory-limit=512M`; default process memory (128 MiB) caused worker exhaustion, after which one real nullable-offset issue was fixed |

The full frontend/PHP gate chain was rerun after formatting. Browser E2E is not part of these command-line gates.

## Rollback and recovery procedure

1. Stop the local application from accepting uploads before recovery work. Do not activate registration.
2. Preserve the current database and scanner signature volume. Never remove persistent volumes as a rollback shortcut.
3. For schema rollback, verify the exact database identity and the current migration batch first. The migration's `down()` operation may remove the document lifecycle schema and data; do not run it against persistent development or production without a separately reviewed data-preservation plan and approval.
4. To recover from the pre-migration backup, restore the custom dump into a new, verified disposable PostgreSQL database first and validate table/row integrity there. The retained file is `/tmp/plai-collectiva-phase932-db/plai_collectiva-pre-phase932.dump`; secure it as participant-adjacent infrastructure data even though only the development database was captured.
5. Scanner rollback is limited to stopping the dedicated `plai-collectiva-clamav` container. Keep the private network and signature volume unless separately approved for removal. The application must continue to reject or hold unscanned documents if the scanner is stopped.

## Remaining blockers and readiness

- Browser-originated document upload has no successful end-to-end evidence.
- The full large-file performance matrix, including 500 MiB, has not been run.
- Concurrent HTTP upload behavior and measured memory/disk use have not been profiled.
- Host scheduler execution and deployment-grade PHP-FPM/reverse-proxy limits remain unverified.
- PHPStan passes when run with the documented process memory override; default 128 MiB is insufficient in this environment.
- No production storage, scanner service, backup/restore, proxy or activation has been verified. Registration remains inactive.

**Decision:** implementation is partially verified and is not ready for the next phase until the blockers above are closed. Production activation is not ready and was not performed.
