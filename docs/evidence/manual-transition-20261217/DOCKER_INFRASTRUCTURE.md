# COLLECTIVA container architecture and handoff

Status: source refactor only. No campus VPS change, production deployment, production migration, registration activation, or ingress installation is authorized by this document.

## 15 December 2026 rehearsal findings

The canonical frontend/backend subnets are now `172.30.10.0/24` and `172.30.20.0/24` after the previous `172.28.10/20` plan overlapped another PHANTOM Docker network. Nginx is fixed at `172.30.10.10`; the app trusts exactly that private address and preflight rejects wildcard or mismatched proxy settings. The campus VPS still needs its own network and route conflict check.

In the isolated rehearsal, PostgreSQL's non-root init process could not read a mode-0600 bind-mounted secret. It created an application role without a password because the previous script continued after `cat` failed. Initialization now stops on unreadable or empty secrets, and PostgreSQL health uses authenticated access over the service network instead of local `trust`. The operator must provision the host secret so the container's PostgreSQL user can read it while host access remains restricted, then verify a real authenticated application query. CI places its synthetic readable secret inside a mode-0700 temporary root.

The application now initializes directories inside a fresh private storage bind mount; public assets in the image are readable by the PHP user. Nginx runs as UID/GID 101 with writable tmpfs owned by that user, a read-only root filesystem, and the existing capability restrictions. All seven isolated services reached healthy state; `/up`, live ClamAV clean/EICAR/fail-closed checks, and PostgreSQL/Redis/storage persistence passed. No host port or production mount was used.

## Architecture

The only canonical source is `compose.yaml`. Delivery renders exactly one `compose.yaml` per release with the approved GHCR application image digest; the deployable package contains no Dockerfile and never builds on the VPS. ClamAV, PostgreSQL, Redis, and Nginx use official versioned images. PHP-FPM, queue, and scheduler reuse one multi-stage Laravel image. Node and Composer run only in the image build. No production Node development server exists.

The startup graph is ClamAV healthy → PostgreSQL healthy → Redis healthy → PHP-FPM healthy → queue and scheduler healthy → Nginx healthy. Compose conditions only order initial startup. Restart policies handle process exits; they do not replay dependency checks after runtime failures. Operators must observe health and application behavior after replacement. Production migrations are separate approved operations.

| Service    | Networks          | Published host port                | Persistent state                    |
| ---------- | ----------------- | ---------------------------------- | ----------------------------------- |
| ClamAV     | frontend, backend | none                               | `/srv/collectiva/data/clamav`       |
| PostgreSQL | backend           | none                               | `/srv/collectiva/data/postgres`     |
| Redis      | backend           | none                               | `/srv/collectiva/data/redis`        |
| PHP-FPM    | frontend, backend | none                               | `/srv/collectiva/data/storage`      |
| Queue      | frontend, backend | none                               | same application storage            |
| Scheduler  | frontend, backend | none                               | same application storage            |
| Nginx      | frontend          | none; listens on container port 80 | generated public assets volume only |

The frontend subnet is `172.30.10.0/24`; the backend subnet is `172.30.20.0/24` and is internal. Nginx has `172.30.10.10` solely so PHP can trust one proxy. Other connections use Docker DNS service names. The campus external allocation `119.0.1.0` is separate and is not assigned to any Docker service. Nginx publishes no port. DevOps must choose and validate a campus ingress path to its private Docker address; install and TLS configuration are outside this package. The ingress must supply the reviewed Host, client address, HTTPS scheme, and port semantics before public exposure. Do not expose the Docker bridge to an untrusted network.

Nginx mounts only `/srv/collectiva/public` from a Docker volume. On PHP-FPM startup, that exact application image copies its `public/` files into the volume. Nginx cannot mount Laravel source, `.env`, logs, or participant documents. A controlled release must check that volume asset hashes match the approved image, and must prevent mixed old/new assets during replacement. Private documents stay under the host storage bind mount and are served only by authorized Laravel responses.

## Target layout and provisioning

Source: `compose.yaml`, `Dockerfile`, `.dockerignore`, `config/infra/{nginx,php,clamav,postgres}`, `infra/docker/{entrypoint.sh,preflight.php}`, and `infra/ci`. Laravel's own `config/` remains unchanged. Redis command options are short enough to live in Compose; no empty Redis configuration file is needed.

The campus target needs `/srv/collectiva/shared/.env`, protected `secrets/postgres-password` and `secrets/app-password` under the same shared directory, and `/srv/collectiva/data/{postgres,redis,clamav,storage}` outside replaceable releases. The protected `.env` is read as process environment by PHP containers; it must hold a stable APP_KEY and `DB_USERNAME=collectiva_app` with DB_PASSWORD matching `app-password`. The separate PostgreSQL bootstrap password stays in `postgres-password`. An official PostgreSQL first initialization hook creates the non-superuser application role only for an empty data directory. Provision these paths and least-privilege ownership after verifying actual host identities and mount behavior. Never copy PHANTOM secrets or data. Do not use chmod 777. Do not initialize an existing PostgreSQL data directory: a separate migration and restore plan is required for any existing production DB. Restore proof must use isolated data paths.

Application environment values remain for APP_KEY, APP_ENV, APP_DEBUG, APP_URL, DB credentials, OAuth, SMTP, session and security gates, and registration/consent controls. Compose fixes DB_HOST=database, REDIS_HOST=redis, CLAMAV_HOST=clamav, and the single trusted Nginx address. Release SHA, image digest, subnet, volume names, runtime UID/GID, restart policy, and health intervals are absent from `.env`. The canonical source uses `collectiva-app:unreleased` so it cannot be mistaken for an approved registry release. Delivery replaces it with `ghcr.io/...@sha256:...` and removes `build` from the packaged Compose file. Metadata, source SHA, digest, SBOM, archive checksum, rollback assessment, and gate evidence live outside application environment configuration.

The protected production `.env` must at least set `APP_ENV=production`, `APP_DEBUG=false`, the approved HTTPS `APP_URL`, stable `APP_KEY`, `DB_CONNECTION=pgsql`, `DB_DATABASE=collectiva`, `DB_USERNAME=collectiva_app`, private `DB_PASSWORD`, `QUEUE_CONNECTION=redis`, `CACHE_STORE=redis`, `SESSION_SECURE_COOKIE=true`, `ACCOUNT_REGISTRATION_ENABLED=false`, and `LOCAL_SYNTHETIC_REGISTRATION_ENABLED=false`. Add approved mail/OAuth settings and existing legal/registration controls as required. Do not copy development values. Docker service hostnames and the proxy address are fixed by Compose. The application password must match the protected `app-password` secret file.

## Quality and release procedure

CI must pass PHPStan, Pint, TypeScript, frontend checks, Pest on isolated `plai_collectiva_test`, dependency and secret scans, Compose topology validation, and a production Docker build and image scan. Delivery checks the exact upstream CI run, verifies and publishes the same image, verifies its digest, renders one release Compose file, rehearses an isolated Compose startup using synthetic data, and validates the SBOM and artifact checksum. Failure or missing evidence rejects the gate. The rehearsal has a 2 GiB available-memory floor. It never mounts development or production data and runs no production migrations.

The deployment dry run remains fail closed. Before any production authorization, DevOps must record the exact target identity, Docker version, free capacity, approved ingress design, subnet conflict check (`python3 scripts/deployment/check-network-conflicts.py` on the authorized target), image digest, protected environment, existing database identity or approved restore, isolated backup/restore evidence, migration plan, and rollback compatibility. The current workflow does not connect to the campus VPS and marks these checks pending. It is not a production deployment mechanism.

After all gates and separate authorization, an operator installs one approved release package, verifies its manifest/checksum and digest, provisions approved private paths, and performs any separately authorized migrations. The following commands are **only for the extracted approved release package directory**, which contains the generated digest-bound `compose.yaml` and no project `.env`. Do not run them from the source repository, where Compose may read a developer `.env` and the application image is deliberately named `collectiva-app:unreleased`.

```bash
docker compose pull
docker compose up -d --wait
docker compose ps
```

The release directory contains no `.env`, so these commands have no Compose substitutions to populate. Services read the separate protected application `.env` through `env_file`. To validate the source Compose on PHANTOM without reading the developer `.env`, run `docker compose --env-file /dev/null -f compose.yaml config -q`. That checks syntax and topology only; it does not start or pull containers. Do not run the canonical source Compose on production. Do not run `down -v`, `system prune`, or volume pruning. Rollback means verifying the previous approved package and its database compatibility, then controlled container replacement using the previous digest. A changed schema or participant data may make code rollback unsafe even when the previous image exists.

## Remaining blockers

Campus ingress ownership and protected routing are unverified. Campus target identity, installed Docker behavior, pre-existing Docker networks/routes/VPN overlap, resource headroom, DB migration/restore, file ownership, SMTP, backup/restore, and rollback evidence remain open. The single application image now builds on PHANTOM with one npm download connection; the underlying bridge transfer reset under parallel downloads is not diagnosed. ClamAV signature currency and malware detection, queue jobs, scheduler effects, persistent data across container recreation, browser flows, and all registration/security regression checks must pass in an isolated environment and again as applicable on the authorized target. Real registration remains disabled until its separate institutional gates are satisfied.
