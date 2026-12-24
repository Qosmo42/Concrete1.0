# Document Storage Policy

## Phase 9.3.6 verification clarification (2026-12-10)

Older statements below that ClamAV is unavailable are historical and superseded for the current development environment: the project-specific private daemon is healthy, and the application adapter currently reports fresh signatures. The current application scans fail-closed and stores non-clean results in private quarantine. The local ClamAV setup is not production-equivalent verification.

Size values documented below are technical defaults, not organizer-approved rules. The maximum 500 MiB capability remains gated by each requirement and by infrastructure verification. No new per-document proposals were applied. See `docs/DOCUMENT_ACCEPTANCE_POLICY.md` for the draft policy requiring operator approval; see `docs/PRODUCTION_UPLOAD_CONFIGURATION.md` for the PHP-FPM/proxy gaps.

## Storage and lifecycle

Participant files use the configured `participant-private` local disk. `PrivateDocumentStorage` rejects a public disk, served local disk, or storage root inside the web document root. No public storage URL or direct public symlink targets participant files. New server-generated filenames are random UUIDs; original filenames are sanitized display metadata and are never used as paths.

New uploads are first written to private storage. Files whose scanner result is not `clean` are stored below `.quarantine/registrations/`; no participant or administrator preview/download endpoint serves them. A missing scanner reports `unavailable`; it does not report clean. Documents retain MIME/extension/size checks, a server SHA-256 checksum, upload/security/review statuses, and replacement metadata. Replaced content is removed after the database commit; metadata history is retained. User removal marks the document removed and deletes content while retaining the record.

## Validation and access

The shared file inspector checks non-empty content, configured requirement limits, `fileinfo` MIME, approved extensions, PDF/JPEG/PNG/MP4/MOV signatures, and dangerous/double executable extensions. Storage filenames are never client supplied. Video assembly streams chunks into a temporary private file; PHP does not read a complete video into application memory.

Participant read/write access requires authenticated, verified participant role, registration ownership, and an editable status. Admin access requires verified administrator role and confirmed 2FA, registration/document relationship scope, and an audit row. Preview supports single byte ranges for approved video streaming. Responses use private/no-store, `nosniff`, and safe content disposition headers. Unscanned and removed files are blocked.

## Technical defaults and blockers

Per-requirement MIME and maximum-size values are stored on `CompetitionRequirement`; participant pages use those values instead of duplicating limits. Engineering defaults: portrait 2 MiB, student card 5 MiB, Hackathon proposal 20 MiB, each integrity attachment 10 MiB, and band video 500 MiB. The configured chunk target is 5 MiB, reduced dynamically to 80% of the active PHP upload/post limit where needed, with a 256 KiB floor. Session lifetime is 24 hours; active uploads are limited to three sessions and 500 MiB reserved per account.

That earlier local inspection found no ClamAV service and is superseded by the Phase 9.3.6 verification note above. The current development app uses the project ClamAV adapter; this is not production verification, and a clean result is not a malware-free guarantee. ffprobe presence in the earlier inspection does not establish application-level media validation; the current media validation requirement should be confirmed from approved requirements before implementing it.

At inspection, PHP CLI limits were `upload_max_filesize=2M`, `post_max_size=8M`, and `memory_limit=128M`. Suggested deployment values (32M/40M/256M/120s) were not applied. Before 500 MiB use, verify PHP-FPM (not only CLI), web server, reverse proxy, request timeout, temporary/private storage capacity, backups, and monitoring. No host configuration was changed.

NISN, NIP, phone numbers, game identifiers, student identity cards, and portraits are sensitive. They are not exposed publicly or included in audit metadata. Application-level encryption at rest and malware scanning are not present. Organizer decisions are still required for lawful basis, privacy/guardian consent, retention/deletion, access responsibilities, incident handling, and Google Forms response migration.
