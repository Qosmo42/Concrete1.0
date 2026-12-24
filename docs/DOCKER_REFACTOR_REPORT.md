# Docker infrastructure refactor report — 2026-12-14

Current project-relative deployment and migration instructions: [directory migration](DOCKER_DIRECTORY_MIGRATION.md). The paths below describe the historical refactor.

## 15 December 2026 correction

The historical `172.28.10/20` topology below is superseded by canonical `172.30.10.0/24` and `172.30.20.0/24`, with Nginx and the sole trusted proxy at `172.30.10.10`. An isolated PHANTOM rehearsal subsequently reached seven healthy services with no published ports or production mounts; live ClamAV, web health, and PostgreSQL/Redis/storage persistence passed. See [Docker infrastructure](DOCKER_INFRASTRUCTURE.md) and [Filament migration status](FILAMENT_MIGRATION_STATUS.md) for the corrected health, secret, storage, and Nginx findings. Campus target validation remains open.

Scope: repository source and local PHANTOM checks only. The campus VPS, production credentials, databases, backups, Docker volumes, and participant data were not accessed or changed. Production deployment and real registration remain disabled.

## 1. Existing infrastructure audit

Before the refactor, `compose.production.yaml` provided PHP-FPM, a separately built custom Nginx image, Redis, and optional PostgreSQL. It required 11 Docker-specific operator variables and did not include ClamAV. `docker-compose.clamav.yml` separately ran ClamAV and published its port to host loopback. The Dockerfile had app and web targets. Native NETISH Nginx, PHP-FPM, systemd, tunnel, and environment examples coexisted with the container path. `infra/ci/prepare-release.py` and `infra/deploy/check-release-artifact.php` packaged and checked a source tree; Delivery rehearsed `php artisan serve` rather than Compose. These were actively referenced by their previous workflows and documentation, so they were replaced before removal. Historical NETISH and production readiness evidence was retained.

The repository contains no standalone production backup/restore script to remove. Production synchronization guards use `pg_restore` and remain untouched. No existing `.env` was read or modified. Existing database and participant files remain untouched. The audit found one local ClamAV host port mapping, no other published internal service port. The old `COLLECTIVA_RELEASE_REVISION` check was coupled to the old Compose file and runtime preflight; the separate `PRODUCTION_SYNC_RELEASE_REVISION` is an application safety control and remains in `config/collectiva.php`.

## 2–9. Final architecture and data

The source of truth is [`compose.yaml`](../compose.yaml). It defines ClamAV → PostgreSQL → Redis → PHP-FPM → queue/scheduler → Nginx using health conditions, bounded healthcheck retries, and restart policies. Queue and scheduler reuse the PHP image. The app image is built once with locked Composer and npm dependencies; official ClamAV, PostgreSQL, Redis, and Nginx images are pinned by version and digest. Nginx runs on port 80 inside `frontend` and publishes no host port. PostgreSQL, Redis, ClamAV, and FPM publish none. There is no Cloudflared or other ingress container.

`frontend=172.28.10.0/24`; `backend=172.28.20.0/24` is internal. Nginx's private `172.28.10.10` address is the only trusted proxy address. All other connections use Docker DNS. `119.0.1.0` is the separately allocated campus external address, not a Docker subnet or service address. DevOps owns future external ingress and TLS design. `config/infra/` contains Nginx, PHP, ClamAV, and PostgreSQL first-initialization role configuration. Laravel's application configuration remains under the same top-level `config/` directory without moving its files.

Persistent host binds outside releases are `/srv/collectiva/data/{postgres,redis,clamav,storage}`. A named `public-assets` volume carries only generated `public/` files from the same application image to official Nginx. The web container cannot mount private documents. Protected `/srv/collectiva/shared/.env` and two password files are external to the release. PostgreSQL first initialization creates `collectiva_app` as a non-superuser database owner; existing databases require separately verified roles and restoration. No automatic migrations run at container startup. Volume recreation or data deletion is not part of this refactor.

## 10–13. Environment and cleanup

The previous `infra/docker/compose.env.example` required `COLLECTIVA_RELEASE_REVISION`, `COLLECTIVA_ENV_FILE`, `COLLECTIVA_STORAGE_DIR`, `COLLECTIVA_CACHE_DIR`, `COLLECTIVA_RUNTIME_UID`, `COLLECTIVA_RUNTIME_GID`, `COLLECTIVA_NETWORK_SUBNET`, `COLLECTIVA_NGINX_IP`, `COLLECTIVA_REDIS_VOLUME`, `COLLECTIVA_POSTGRES_VOLUME`, and `COLLECTIVA_POSTGRES_PASSWORD_FILE`. The new Compose file requires zero operator-supplied interpolation variables. Stable service addresses, paths, subnets, runtime UID/GID, health settings, and image choices are in Compose or service configuration. Release SHA and digest are in generated metadata. The protected Laravel `.env` still needs APP_KEY, APP_ENV, APP_DEBUG, APP_URL, database credentials, mail/OAuth settings as applicable, session/queue/cache settings, and feature and registration safety flags. The `.env.example` remains a secret-free application template; only unused optional Memcached and AWS example entries and commented defaults were removed, without removing Laravel support.

The 20 deleted files are: `compose.production.yaml`, `docker-compose.clamav.yml`, `infra/docker/Dockerfile`, `infra/docker/compose.env.example`, `infra/docker/fpm.conf`, `infra/docker/nginx.conf`, `infra/docker/php.ini`, `infra/docker/prepare.sh`, `infra/clamav/clamd.conf`, `infra/deploy/nginx/collectiva.conf.example`, `infra/deploy/php-fpm/collectiva.conf.example`, `infra/deploy/production.env.example`, `infra/deploy/production.native.env.example`, `infra/deploy/start-temporary-tunnel.sh`, four `infra/deploy/systemd/*.example` files, `infra/ci/prepare-release.py`, and `infra/deploy/check-release-artifact.php`. Their replacements are the single Compose source, one Dockerfile, `config/infra/`, runtime preflight, digest-bound release renderer, and Compose validation/rehearsal. `infra/deploy/check-vite-assets.php` is retained because `npm run build` still invokes it. `docs/NETISH_INFRASTRUCTURE.md`, `docs/PRODUCTION_READINESS_AUDIT.md`, and `docs/PRODUCTION_SYNC_REHEARSAL.md` are retained as historical evidence, not runnable deployment instructions. Application sync guards and audit records remain for safety.

| Complexity measure                             | Before | After | Counting basis                                                                             |
| ---------------------------------------------- | -----: | ----: | ------------------------------------------------------------------------------------------ |
| Compose source files                           |      2 |     1 | repository root Compose files                                                              |
| Dockerfiles                                    |      1 |     1 | custom multi-stage Dockerfile                                                              |
| Custom application/web image targets           |      2 |     1 | previous app + web; now app only                                                           |
| Required Docker-specific environment variables |     11 |     0 | old Compose interpolation template                                                         |
| Infrastructure service configuration files     |     10 |     5 | ClamAV, PHP, Nginx, native Nginx/FPM, 4 systemd; now Nginx, 2 PHP, ClamAV, PostgreSQL init |
| Deployment scripts                             |      3 |     2 | old `infra/deploy` checkers+tunnel; now asset checker+network preflight                    |
| Published internal service ports               |      1 |     0 | old local ClamAV mapping                                                                   |
| Obsolete files removed                         |      0 |    20 | listed above                                                                               |

## 14–15. CI/CD and approval criteria

CI keeps PHPStan, Pint, TypeScript, frontend lint/format, isolated PostgreSQL Pest, dependency and secret scans, and production assets. It now also validates canonical Compose topology and performs a production Docker image build. Delivery verifies the exact CI SHA, pushes one app image, verifies its registry digest, scans high/critical image vulnerabilities, generates a release package with one digest-bound Compose file, starts an isolated synthetic Compose rehearsal, and validates SBOM, checksum, manifest, and rollback assessment. Every mandatory check is fail closed. The deployment dry run now includes `network_conflicts` and `container_runtime` pending checks. The network preflight script is packaged at `scripts/deployment/check-network-conflicts.py` for authorized target use. No workflow deploys to the campus VPS.

Deployment acceptance additionally requires authorized target identity, capacity, subnet and ingress verification, protected credentials, database identity or isolated restore, current backup and successful isolated restore, migration authorization, digest verification, controlled COLLECTIVA-only replacement, service health, smoke tests, stability observation, and rollback evidence. Registration activation remains a separate institutional decision. These production checks are pending.

## 16–18. Tests, security, backup, rollback

The first pushed CI run (`49284414123`) failed at TypeScript because its clean checkout lacked ignored Wayfinder generated routes and actions. The CI workflow now runs the same Wayfinder generator that passed in the production Docker build before TypeScript checks, and records it as a required gate. After refreshing ignored local `node_modules` from the lockfile, `npm run types:check`, `npm run check`, and `npm run lint:eslint` pass; formatting covers 149 files. This local result does not replace a new GitHub Actions run.

The next pushed CI run (`49288081236`) passed the TypeScript step and stopped at `npm run check`: Vite+ formatted generated `ci-evidence/checks/*.json` files, and the pushed Docker guide had not been formatted. Generated evidence and release directories are now ignored by source formatting through `.gitignore`, and the guide was formatted with `vp check --fix`. A deliberately unformatted JSON probe inside `ci-evidence/checks` was excluded while `npm run check` still passed on all 149 source files. A new GitHub Actions run is required to verify this correction.

Passed locally: `docker compose --env-file /dev/null -f compose.yaml config -q`; canonical topology validator; negative validator injection of a published port and a mismatched release digest (both correctly rejected); Dockerfile `docker build --check`; Nginx `nginx -t` using the pinned image and a local upstream DNS placeholder; `php -l` on runtime preflight; shell syntax on PostgreSQL init; Python compilation; YAML parsing; five existing CI gate unit tests. The release renderer accepted a synthetic digest for structural validation. The official Nginx and Redis tags were pulled on PHANTOM and their registry digests recorded in Compose.

The first two PHANTOM image builds passed the PHP extension and locked Composer stages but failed at `npm ci` with `ECONNRESET`. A disposable Docker bridge install reproduced the reset, while a fresh host install succeeded. Limiting npm to one download connection succeeded in a disposable container, so the Dockerfile now uses `--maxsockets=1`. A subsequent complete PHANTOM image build passed, including production Vite assets and Composer platform checks. A one-shot runtime image check confirmed the asset manifest and required PHP extensions, and found no embedded `.env` or Node binary. The failing network component on PHANTOM remains unidentified. Compose startup, ClamAV clean/malware test, queue/scheduler behavior, persistent recreation test, and full application regression are still unverified. The full regression rerun and large upload/scanner tests remain constrained by the recorded host/resource gates. CI must perform its own complete build and isolated rehearsal before Delivery can approve a release. Production backup/restore and code rollback compatibility remain unverified on the campus target. The release package preserves persistent paths and prior image digests; it does not make incompatible migrations reversible.

Static security review confirms no published service ports, no privileged or host-network containers, read-only infrastructure mounts, private storage excluded from Nginx, fail-closed scanner dependency, non-superuser application database role on fresh initialization, and exact proxy trust limited to one Docker address. The future ingress must sanitize forwarding headers and prove private origin isolation. No production secret, participant data, or backup was read.

## 19–20. Blockers and DevOps commands

Campus ingress and hostname approval, network conflict preflight on the VPS, capacity, persistent bind ownership, existing DB migration/restore, SMTP, live ClamAV detection, health and workflow rehearsal, backup/restore, and rollback evidence remain open. `docs/DOCKER_INFRASTRUCTURE.md` records the target procedure. No production deployment is authorized.

Only from an extracted approved release package directory, after separate provisioning, backups, migration approval/execution, and authorization (never from the source repository):

```bash
python3 scripts/deployment/check-network-conflicts.py
docker compose pull
docker compose up -d --wait
docker compose ps
```

Do not use the canonical source Compose on production. Do not prune data or remove volumes.
