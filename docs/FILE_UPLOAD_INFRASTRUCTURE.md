# File Upload Infrastructure

## Application path

Ordinary uploads and resumable uploads share server-side file inspection, SHA-256 calculation, private storage, scanner state, and document lifecycle handling. Resumable sessions bind participant, registration, competition, requirement, and optional member. The configured chunk target is 5 MiB, negotiated downward against PHP upload/POST limits; at most 400 chunks, three active sessions, and 500 MiB of active reservations per account are enforced. Session expiry is 24 hours. Assembly uses streams and remains in private storage.

The upload endpoints have rate limits. Chunk retries with the same length/hash are idempotent; conflicting retries are rejected. Cleanup is dry-run by default; `--execute` deletes expired temporary chunks only. Review [Large File Upload Architecture](LARGE_FILE_UPLOAD_ARCHITECTURE.md) and [Document Storage](DOCUMENT_STORAGE.md) for lifecycle and access details.

## Current runtime evidence and gaps

The normal local HTTP development process is `php artisan serve` on port 8000; the isolated verification process used loopback port 8015 with two PHP CLI workers. Neither path uses a PLAI PHP-FPM pool or project reverse proxy. The effective HTTP CLI limits were `upload_max_filesize=2M`, `post_max_size=8M`, `memory_limit=128M`, `max_execution_time=0`, and `max_input_time=-1`; 1.6 MiB chunks were negotiated. Functional clean uploads were verified through 500 MiB, with a 100 MiB measurement repeated in Phase 9.3.5. This does not certify a production FPM/proxy path. The private ClamAV container accepts 600 MiB streams, scans up to 750 MiB, and has a 600 s scan timeout. `/usr/bin/ffprobe` works on synthetic examples, but the application does not invoke it; approved requirements do not require metadata inspection. Metadata inspection does not establish malware clearance.

## Acceptance before large-file claims

The Phase 9.3.3 report records browser upload results for 5, 10, 25 and 50 MiB. Larger tests stopped before a verified completion; do not claim 100–500 MiB end-to-end support. Browser viewport checks at 320, 375, 768, 1024 and 1440 pixels found no horizontal overflow on the tested document wizard page.

Use bounded chunking and stream assembly. Never read the full file into PHP memory. Keep error responses generic and avoid exposing file paths. Preserve ownership checks on every session/chunk/finalization and every document read.
