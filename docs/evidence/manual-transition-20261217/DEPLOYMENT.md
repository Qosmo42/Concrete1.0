# Deployment runbook

## Policy and current status

Protected `main` triggers CI and, after all mandatory checks pass, Delivery. Once campus infrastructure integration has been approved and enabled, a successful Delivery run triggers production deployment automatically; no operator approval is required for each release. Registration activation remains a separate gate. Current status is **NOT READY**: no campus runner, host adapter, production preflight, or automated rollback has been installed or verified.

Initial authorization must establish the approved registry, protected branch and required checks, runner ownership, target identity, persistent storage, network topology, capacity, backup/restore, migration policy, and incident ownership. The infrastructure team owns domain, ingress, TLS, SMTP, and Google OAuth configuration. Do not access or alter the VPS or install a runner before that authorization.

Enable registry publication once with `COLLECTIVA_GHCR_PUBLICATION_APPROVED=true`; enable integrated deployment once with `COLLECTIVA_AUTOMATION_ENABLED=true` only after the host adapter passes the requirements below. These repository variables are not per-release approvals. Set the automation variable to anything other than `true` to disable future automatic deployment; also use a host-side disable switch that the adapter checks immediately before mutation. Protect the repository variables and `main` branch against unauthorized changes.

## Release and infrastructure

CI builds and scans the application image once. Delivery verifies that exact image and its evidence before publication, then records its immutable registry digest, SBOM, checksums, migration inventory, rollback assessment, and release-bound gate evidence. The canonical Compose uses the same application digest for PHP-FPM, queue and scheduler; PostgreSQL, Redis, ClamAV and private storage persist outside replaceable releases. Nginx has no private storage mount. Do not publish host ports, expose SSH or the Docker API to the internet, or add a reverse proxy for CI/CD.

Use a dedicated private, outbound-only, narrowly scoped self-hosted runner with label `collectiva-production`. The server must not run `git pull`, `composer install`, `npm install`, frontend builds, or image builds. It may only pull and run a validated immutable release digest.

## Host adapter contract — not yet implemented

The infrastructure team must provide and independently review `/opt/collectiva/bin/deploy-verified-release`, root-owned and mode 0755, with non-writable trusted parent directories. The repository does not install this adapter. The runner workflow checks its presence, ownership and mode; these checks alone do not prove the adapter is safe. Protect the runner and adapter from untrusted pull requests and validate the runner's identity and dedicated host before enabling integration.

The adapter must support `preflight <evidence-dir> <checks-dir>` and `deploy <evidence-dir> <gate.json>`. It must independently revalidate the Delivery run, source SHA, image digest, archive checksum, evidence identity and protected-main provenance immediately before use; untrusted runner-writable files alone are not authoritative. Preflight must produce release-bound gate records for each required check. Missing, stale, failed or unverifiable evidence must fail closed.

The two adapter invocations are separate processes: a `deployment_lock` PASS record must never be treated as proof that a lock is still held. The deploy invocation must acquire and hold the actual host lock before backup and repeat any time-sensitive checks under that lock. If it cannot do so, it must fail without mutation. Protect the adapter's parent directories and all privileged configuration from the runner account; a root-owned executable alone does not establish a safe privilege boundary. A reviewed, least-privilege execution arrangement and protection against untrusted workflow code are prerequisites for enabling the runner.

Before any mutation, the adapter must:

1. Check initial integration authorization, target identity, host-side emergency disable, available capacity and container/network ownership.
2. Acquire an exclusive deployment lock and keep it throughout backup, mutation, health checks and rollback. Reject concurrent deployment.
3. Take and verify a consistent PostgreSQL and private-storage backup in one controlled window; preserve existing backups and participant data. Refuse deployment if the backup or restore readiness fails.
4. Verify migration compatibility against the existing schema and immutable release. Automatically apply only reviewed, forward-compatible, non-destructive migrations; stop for unknown, destructive or incompatible migrations.
5. Verify the previous immutable release and rollback compatibility before changing services.

The adapter must pull only the verified digest, apply the reviewed Compose release, then verify service health, application smoke checks, queue, scheduler, private-document authorization, ClamAV, SMTP and Google OAuth as permitted by the approved operational tests. It must write a durable deployment audit trail without secrets or participant data and report failure as a failed workflow. On failure, automatically restore the previous application image only when database compatibility is verified; otherwise stop safely and report manual intervention. Never automatically restore or roll back the database destructively.

The implementation must explicitly establish the consistency point across PostgreSQL and private files, including coordination of writers, and verify the resulting backup before mutation. A database-only snapshot or a separately timed file copy is insufficient evidence of a consistent pair. Define and test recovery from interruption at each stage, including partial migrations, service updates and rollback. Migration-file diffs and the release manifest's source-only rollback assessment do not prove compatibility with the actual production schema or data.

## Manual rollback and emergency response

Disable automation in GitHub and on the host, acquire the same exclusive lock, and inspect the recorded release, backup and migration compatibility. Restore the previous immutable application digest only if compatible. Do not overwrite PostgreSQL or private files; database recovery requires a separately reviewed recovery plan and a verified backup. Preserve audit evidence and notify the responsible operator through the established incident process.

The manual workflow dispatch is an evidence-only dry run and intentionally fails while production checks are unverified. No current workflow is authorized to connect to a campus VPS, and a passing local test does not prove production readiness.
