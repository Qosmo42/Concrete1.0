# Production Upload Configuration — Phase 9.3.6

This is a configuration review plan, not a verified production configuration. No production runtime was accessed or modified.

## Application behavior established from source

- Total assembled file maximum: 512,000 KiB (500 MiB), further bounded by the competition requirement's `maximum_file_size_kb`.
- Sessions expire after 24 hours; maximum three active sessions and 500 MiB aggregate reserved per user.
- Maximum 400 chunks. Configured chunk is 5,120 KiB, but the controller negotiates at most 80% of effective PHP `upload_max_filesize`/`post_max_size`, with a 256 KiB minimum. Each HTTP request carries one chunk plus multipart overhead; this is separate from total assembled file size.
- Session operations/finalization use a separate 10/minute limiter; chunk endpoint is 120/minute per authenticated account. Client honors bounded Retry-After behavior from prior phase evidence.
- Chunk persistence, assembly, hash computation and scanner input stream through files/socket. Finalization and scanner work are synchronous and occur in a database transaction.
- Upload staging and accepted files use a local private disk root validated to be outside public storage. Cleanup command defaults to dry-run and the scheduler invokes expiry cleanup hourly. It retains accepted document rows/files; it also detects old orphan files after a 24-hour age. Review dry-run output before any explicit cleanup.
- ClamAV limits in local project configuration: 600 MiB MaxFileSize/StreamMaxLength, 750 MiB MaxScanSize, 600,000 ms scan time, recursion depth 20, 10,000 files, encrypted/limit-exhaustion alerts enabled. Container has private network, loopback-only host port, signature volume, four daily update checks, health check and resource limits. These are development settings, not production evidence.

## Verified current host vs. missing runtime

`php artisan about` reports the development application uses local environment, PHP 8.5.13 CLI, PostgreSQL, database queue/session/cache, and debug enabled. This is not proof of the HTTP-serving PHP SAPI. Phase 9.3.5 HTTP tests used `artisan serve` and explicitly reported PHP CLI values 2 MiB upload, 8 MiB POST, 128 MiB memory; these do not establish FPM settings. No authorized PLAI-specific isolated PHP-FPM pool and reverse proxy was available to inspect. Host-wide FPM/Nginx processes belong to an unverified context and were not queried or changed.

Production-equivalent status: **BLOCKED** until an isolated, private deployment-like stack is provided/approved. Verify effective FPM `upload_max_filesize`, `post_max_size`, `memory_limit`, execution/input/request termination limits and worker capacity; proxy body size, buffering, body/upstream timeouts and temp path; actual Laravel storage and queue/scheduler; and scanner configuration/health. Keep ingress request limits sized for the chunk plus multipart overhead rather than setting every layer to 500 MiB. Confirm temp storage can hold active chunks plus an assembled copy and scanner working needs.

## No proposed values silently applied

No FPM, proxy, application upload maximum, competition requirement size, scanner concurrency, or global host setting was changed in Phase 9.3.6. The suggested identity/declaration 5 MiB, admin evidence 10 MiB, proposals 25 MiB, portfolios 50 MiB, and special documents 100 MiB remain engineering proposals; no official organizer requirement was found approving those per-type limits. Existing configured competition limits and 500 MiB technical capability remain intact.

Use `docs/PRE_PRODUCTION_ACTIVATION_RUNBOOK.md` for the isolated runtime verification gates. Never use the production environment for this verification phase.
