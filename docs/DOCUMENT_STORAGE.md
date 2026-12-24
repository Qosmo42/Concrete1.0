# Participant Document Storage

## Phase 9.3.6 current verification note (2026-12-10)

Earlier statements below describing scanner unavailability or unverified application code are historical and superseded by the Phase 9.3.5/9.3.6 evidence. The project-dedicated ClamAV service is currently healthy; the application adapter reports available with fresh signatures. Upload chunking, assembly, hash computation and scanner transfer use bounded streaming. This does not establish production-equivalent runtime readiness: there is no verified PLAI PHP-FPM/reverse-proxy deployment, and new large-file/concurrency performance tests were withheld for host safety. See `docs/MALWARE_SCANNER_SETUP.md`, `docs/UPLOAD_RESOURCE_OPTIMIZATION.md`, and `docs/UPLOAD_PERFORMANCE_REPORT.md`.

The 500 MiB technical maximum remains in code, subject to each competition requirement. Suggested per-document size limits remain unapproved proposals and have not been applied. Do not treat a clean ClamAV result as a malware-free guarantee. Current PDF checks reject parser failures, encryption and embedded attachments, but do not prove comprehensive active-content or parser-differential detection. The acceptance policy remains draft pending operator approval.

## Storage and access

Participant documents extend existing registration records and use the private, non-served `participant-private` local disk rooted outside the web root. `PrivateDocumentStorage` verifies the configured disk before file operations. No public document URL or public-storage symlink is used. Server-generated UUID paths are separate from sanitized original-name metadata. Participant access is owner-scoped and limited to editable registration states. Admin routes require auth, verified email, admin role, confirmed 2FA, registration/document scoping, and audit logging.

Downloads and admin previews require an uploaded document with scanner status `clean`. Responses are private/no-store and use `nosniff`; media previews support byte ranges. File paths are not serialized. Document review status is independent of registration status.

## Validation and lifecycle

The shared document manager checks non-empty files, detected MIME, extension, basic signatures, safe filename patterns, configured requirement size, and server-calculated SHA-256. A scan result other than `clean` remains in private quarantine and cannot be viewed/downloaded or counted complete for submission. The current local project-dedicated ClamAV adapter is available with fresh signatures (see the Phase 9.3.6 note above); production scanner availability has not been verified. Hash verification and MIME validation are not malware inspection.

Replacement records old checksum/MIME/size/actor/time, updates the current document row, then deletes old content after transaction commit. Removal sets `upload_status=removed`, records a removal time, and deletes content while retaining metadata. No automatic participant record/document retention deletion exists; retention policy remains an organizer decision.

## Upload limits and infrastructure

Requirement records control file types and maximum size. Engineering defaults are portrait 2 MiB, student ID 5 MiB, proposal 20 MiB, each integrity attachment 10 MiB, and band video 500 MiB. The reusable upload manager supports drag/drop, progress, retry, cancel, and resumable uploads. Sessions/chunks expire after 24 hours; cleanup is a dry-run command unless `--execute` is supplied. Large uploads stream to disk and are assembled with stream operations.

The previous PHP CLI snapshot reported 2 MiB `upload_max_filesize`, 8 MiB `post_max_size`, and 128 MiB `memory_limit`; PHP-FPM, web server, reverse proxy, timeouts, temporary storage, and production capacity remain unverified. No host configuration was changed. Production acceptance of 500 MiB video requires end-to-end ingress testing, private storage/backup capacity, and production scanner verification. See `LARGE_FILE_UPLOAD_ARCHITECTURE.md`.
