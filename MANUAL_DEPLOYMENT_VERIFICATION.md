# Manual deployment local verification — 17 December 2026

Status: **not ready for production**. Branch `chore/manual-production-deployment`; source commit `6aa0e0e`, including Guzzle hotfix `4ab659a`. No VPS access, deployment, production database access, merge, or push to main was performed.

## Test database and Pest

The existing host PostgreSQL listener on `127.0.0.1:5432` has no `collectiva_test` role; the prior identity check could not connect. No host cluster was modified. A new PostgreSQL cluster was initialized in a temporary user and network namespace with an isolated loopback listener and nonprivileged `collectiva_test` role. The unmodified `infra/ci/assert-test-db.py` passed against its marked `plai_collectiva_test` database. The isolated server was stopped after testing.

The synchronization authorization now accepts the isolated `collectiva_test` role only after checking the test database marker, restricted privileges, role membership, and access to other databases. The eight previously failing tests passed: **8 tests, 65 assertions**. The complete Pest suite passed with PHP 8.5 and `memory_limit=512M`: **430 tests, 3,516 assertions**, including live-scanner tests and a test that rejects a missing isolation marker. Each run used a newly initialized isolated PostgreSQL cluster and the unchanged identity guard. The scanner ran locally in the same isolated network namespace with UTC timezone and current signatures; no shared service was changed.

An earlier full run failed eight synchronization tests because the identity guard required `collectiva_test` while synchronization accepted `collectiva`. After the fix, one full run failed a live-scanner readiness check because the local scanner emitted its signature timestamp in the local timezone. Running the isolated scanner in UTC resolved that test setup issue without altering application security checks.

## Isolated Compose upgrade and rollback

An isolated Compose project used disposable paths under `/tmp/collectiva-upgrade-rehearsal-20261217`, synthetic credentials and data, and no host-published ports. Seven services became healthy using local image `collectiva-app:uat-choose-fix-20261215` (`sha256:c922ffe37f31e27d1a1d9f9dde6504f11526507caf64dc1efaf37cd5a44ee72c`). This local image is not verified as the image on the campus VPS.

After applying initial migrations to the empty disposable database, database and private-file markers were created. Web, worker, scheduler and app were stopped before `pg_dump` and the private-file archive. Both checksum validation and restoration to a separate disposable database and a separate directory passed; both restored markers matched. These local checks do not verify an institutional backup, its independent manifest, or restoration on the production host.

The new image `collectiva-app:manual-review` (`sha256:0c94f6e836610ba07c535ee9d6da9e841f177eee423cc0a1c6a7185d6ff30e47`) applied seven subsequent migrations. All seven services became healthy; `/up` and `/` returned success and both markers persisted. The local old image was then reinstated against the migrated test database; its services, `/up`, `/`, and the markers passed. This is a limited smoke test, not proof that all old-version features or real production data are compatible with the migrated schema. No database rollback was attempted. The disposable Compose containers and networks were stopped and removed without volume deletion; the temporary backup and storage paths remain for review.

## Image security

A fresh Trivy 0.67.2 scan of the new image with HIGH and CRITICAL severity and exit code 1 returned **FAIL: 1 CRITICAL, 79 HIGH**. Critical CVE-2026-6653 affects libxml2 `2.12.7+dfsg+really2.9.14-2.1+deb13u3`; the report lists no fixed version. The prior full report is in `docs/evidence/manual-transition-20261217/trivy-manual-image.json.gz`; the recheck is `/tmp/collectiva-trivy-recheck-20261217.json`. No exceptions were approved.

## Compose comparison and unresolved target evidence

The exact repository change from hotfix parent `4ab659a` to transition `6aa0e0e` changes the app image tag from `collectiva-app:unreleased` to `collectiva-app:manual` and updates its comment; service topology, host bind paths and networks are unchanged in this particular diff. Historical source before the earlier Docker refactor used `compose.production.yaml`, a separate web image, operator-supplied environment/storage/cache paths, runtime IDs and network address; the source at that transition used fixed `/srv/collectiva` paths, one app image, separate official Nginx, and fixed `172.30.10.0/24` and `172.30.20.0/24` networks. Repository history does not establish which configuration, image, directories, networks or schema are actually deployed at the campus. DevOps must obtain and compare actual target evidence before any change.

Production readiness remains blocked by unresolved image findings, and missing target-specific identity, existing Compose/environment/mount/network inventory, consistent production backup plus isolated restore, migration compatibility, rollback and authorized smoke-test evidence. No automatic exception or activation is implied.
