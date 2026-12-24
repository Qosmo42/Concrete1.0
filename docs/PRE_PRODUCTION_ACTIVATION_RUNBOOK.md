# Pre-Production Registration Activation Runbook

Status: **Draft — not executed; updated for Phase 9.3.6 on 2026-12-10.** Registration remains disabled. This document is a gated procedure for an explicitly approved future activation; it is not authorization to deploy, migrate, or open registration. Phase 9.3.6 again passed the 154-test/917-assertion baseline, but did not verify a production-equivalent runtime or repeat high-load benchmarks. See the phase report and evidence before using these gates.

## Approval gates

The release owner must record the selected event/competition, approver names, approval time, rollback owner, maintenance window, and support contact before proceeding. Do not activate if any required organizer decision in [Registration Activation Checklist](REGISTRATION_ACTIVATION_CHECKLIST.md) remains open.

Required separate approvals:

- Organizer: official dates, roster interpretations, eligibility/duplicate policy, document templates and submission instructions.
- Organizer/privacy owner: privacy notice, guardian-consent decision, purpose, retention/deletion, access responsibilities, incident response, and backup retention.
- Document-security owner: proposed acceptance policy in `docs/DOCUMENT_ACCEPTANCE_POLICY.md`, including PDF restrictions and residual limitations. It remains draft until explicitly approved; do not treat it as an organizer-approved rule.
- Operations owner: infrastructure/capacity plan, monitoring, backup/restore evidence, production migration plan, and production change window.
- Release owner: explicit activation of the selected competition after all gates are evidenced.

## 0. Maintain the hold

Keep the application and every competition's `registration_enabled` false. Publishing event or competition information does not activate registration. Do not change feature flags, registration configuration, or public routes while validating prerequisites. Do not run any step below against production until the release owner has approved that specific change.

## 1. Verify environment identity

Use a sanitized environment diagnostic that reports only environment name, database driver/name/host/port, application URL, and runtime SAPI. Never print `.env`, passwords, `DB_URL`, tokens, or full process environments.

Before each database operation, independently verify `current_database()` and the effective connection role. Confirm the environment is the intended production cluster using the approved operations inventory, not only a database name. Verify that test commands still target `plai_collectiva_test` and that production secrets are unavailable to test processes. Record the production identity in the protected change record, not in public logs.

## 2. Confirm infrastructure prerequisites

### Reverse proxy and PHP-FPM

- Identify the project-specific proxy virtual host, upstream, PHP-FPM pool/socket, runtime image, and deployment revision. Do not infer them from unrelated host/container processes.
- Verify effective FPM values from an authenticated, temporary diagnostics endpoint served by the actual FPM pool: `upload_max_filesize`, `post_max_size`, `memory_limit`, `max_execution_time`, `max_input_time`, `request_terminate_timeout`, and worker capacity. Remove the endpoint after verification; never expose `phpinfo()` publicly.
- Verify proxy request-body limit, request buffering, body temporary directory and free capacity, client body timeout, upstream connect/read/send timeouts, and the behavior at the exact chunk size. Test the assembled 500 MiB limit through the ingress using a synthetic file in a pre-production environment.
- Keep individual request limits sized for the configured chunk plus multipart overhead. A resumable session's total file size is separately constrained by application validation and storage capacity; do not set every request limit to 500 MiB.
- Do not alter global host values. Deploy project-scoped settings with reviewed change control and a rollback artifact.

### Application, queue and scheduler

- Record the deployed commit/build identifier without using Git as a required workflow for this repository; use the approved artifact/release identifier.
- Confirm `APP_DEBUG=false`, HTTPS, trusted-proxy configuration, PostgreSQL-only runtime, private document disk, session/cookie settings, scanner endpoint, and per-competition registration switch.
- Finalization and scanning are synchronous in the verified implementation. Do not assume a queue worker processes upload scans. If the architecture later changes to queued scans, require a separate fail-closed lifecycle and worker verification before activation.
- Verify the Laravel scheduler actually invokes expired upload cleanup at the configured interval. Run cleanup dry-run first, inspect only aggregate/session IDs, then execute only expired temporary upload cleanup. Never delete accepted participant documents through the upload cleanup command.

### ClamAV

- Verify the production scanner is project-dedicated, reachable only on a private network, not publicly published, healthy, and protected by CPU/memory/PID limits.
- Verify signatures have a recent successful update and application freshness is within the configured 48-hour maximum. Alert on failed updates and unhealthy service.
- Verify stream/file/scan size limits exceed the approved supported maximum with headroom, scan timeout, read timeout, archive recursion/file limits, encrypted-file alerts, PDF scanning, and limit-exhaustion alerts. Confirm incomplete, unsupported, timeout, malformed response, and unavailable results remain non-clean.
- Run harmless synthetic clean and EICAR tests in the isolated release environment. Never scan real participant data for a release smoke test and never bypass scanning.

### Private storage and capacity

- Verify the configured disk is local/private or an approved private object store, is not under `public/`, has no public-serving mode, and is authorized through registration/document ownership checks.
- Confirm backup encryption, restore procedure, retention and deletion ownership. Do not infer storage durability from free space on a developer workstation.
- Calculate temporary capacity for concurrent chunk sets plus per-upload assembly copies, permanent document growth, scanner working space, and recovery margin. Set technical per-account session/reservation and rate limits according to measured capacity; unlimited competition quota does not mean unlimited infrastructure.
- Record current free bytes, projected reserve, alert threshold, and who responds to capacity alerts. Stop new uploads safely when storage is exhausted; incomplete scans/files must remain quarantined or fail closed.

## 3. Database backup and migration review

1. Verify the target cluster/database/role and migration status independently. Confirm the selected target is production only after the change approval explicitly names it.
2. Review every pending migration source, expected lock duration, indexes/constraints, rollback implications, and application compatibility. Confirm only the approved additive migrations are in scope.
3. Create a protected custom-format PostgreSQL backup using the organization's credential mechanism (for example a restricted `.pgpass` or secret manager); do not put credentials in command arguments, shell history, logs, or this runbook.
4. Validate that the backup is non-empty, record its SHA-256 and size in the protected change record, and inspect its table-of-contents with `pg_restore --list`.
5. Restore-test into a separate disposable isolated database/cluster under an approved procedure. Verify schema and representative record counts/checksums without printing participant data. Do not use `--clean`, `migrate:fresh`, `migrate:reset`, `db:wipe`, or destructive SQL on development/production.
6. Proceed only if the restore test is successful and the named migration set is approved. Apply using the deployment's reviewed migration mechanism, then run `migrate:status`, schema/index checks, and the application smoke tests. Keep the pre-change backup protected until the retention owner authorizes its expiry.
7. If migration or schema verification fails, stop activation. Use the approved database restore/recovery plan; do not improvise a destructive rollback against persistent data.

## 4. Security and quality gates

- Run the full automated suite only against `plai_collectiva_test`; preserve the current 154-test/917-assertion baseline and report actual results. Phase 9.3.6 last measured 154 passed/917 assertions in 19.896 s.
- Run frontend formatting/lint, TypeScript, production build, Composer validation/platform checks, Pint, PHPStan, route listing, and migration status against the correct environment.
- Verify public participant registration is still closed before the change. Test account creation/ownership, upload validation, malware scan, quarantine, private/no-store owner download, cross-participant denial, admin 2FA authorization, and audit minimization using synthetic data in pre-production.
- Verify PDF acceptance exactly follows the operator-approved policy. Reject encrypted, malformed, attachment-bearing or uninspectable PDFs. Treat ClamAV clean as one control, not a guarantee that every PDF feature is malware-free.
- Check that responses and logs contain no scanner internals, stack traces, storage paths, credentials, or raw participant data.

## 5. Monitoring and alerting readiness

Before any activation, verify dashboards/alerts for:

- Registration create, upload session, chunk, finalization and scanner outcomes; HTTP 4xx/5xx and 429; retry exhaustion; upload duration and bytes by size band (without participant identity in aggregate dashboards).
- Scanner health, signature freshness/update failure, scan timeout/limit exhaustion, quarantine count, and queue depth only if a future version actually queues inspection.
- PHP-FPM busy/max children, memory and request termination; proxy 413/408/499/502/504; request temporary-space usage.
- Temporary/permanent storage free capacity, database availability/connection saturation, backup age/failure, cleanup last-success, and application error rate.
- An on-call owner and escalation channel for failed scans, suspected malware, storage exhaustion, backup failure, and participant upload incidents.

## 6. Activation procedure (do not run without explicit approval)

1. Convene the release, organizer, privacy, security and operations approvers. Confirm all checklist items and the accepted PDF policy are signed off.
2. Re-verify environment identity, backup/restore evidence, migration status, scanner health/signature freshness, storage capacity, proxy/FPM settings, monitoring and release artifact.
3. Confirm the exact event/competition ID and database row using a reviewed read-only query. Confirm its quota representation is explicitly unlimited (`quota_policy=unlimited`, `quota=NULL`) and its dates/configuration are approved.
4. Keep every other competition disabled. Enable the selected competition using the authorized administration/configuration mechanism and an audited change. Do not use direct SQL unless the approved change specifically requires it and records the operator.
5. Immediately run the post-activation smoke tests below. If any fail, execute rollback and notify the release owner.

## 7. Post-activation smoke tests

- Confirm public registration is available only for the selected competition and its approved window; confirm unrelated competitions remain unavailable.
- Use a designated synthetic release account to create a registration, upload a harmless supported document, verify validation and complete malware scanning, then verify the owner-only private download and denial for another synthetic account.
- Confirm validation errors, interrupted upload/resume and retry messages are clear Indonesian and contain no internal details.
- Confirm admin document review requires verified admin plus confirmed 2FA and successful access is audited minimally.
- Verify metrics/alerts, cleanup status, database health, storage delta and scanner state. Remove only the synthetic release records/files according to the approved test-data cleanup procedure; do not touch participant submissions.

## 8. Rollback

1. Disable registration for the selected competition through the same authorized administration mechanism. Do not delete registration, member, audit or document records.
2. Confirm the public start/create endpoints are unavailable and existing participant ownership/private reads behave according to the approved incident plan.
3. If the application release caused the fault, restore the last approved application artifact and its matching configuration. Do not roll back schema destructively; use the database recovery plan if necessary.
4. Preserve scanner quarantine and signatures. Do not mark unscanned files clean or delete participant documents to recover disk space.
5. Notify the designated owners, preserve sanitized logs/metrics, and record the activation/rollback times and outcome.

## 9. Operator record

Before execution, append to the protected change record (not this reusable template): selected event/competition, environment identity, artifact ID, migration list, backup ID/hash/restore result, scanner serial/health, storage reserve, measured ingress/FPM settings, test evidence, approvers, activation time, smoke-test outcomes, and rollback decision. No activation has been performed as part of Phase 9.3.6 verification.
