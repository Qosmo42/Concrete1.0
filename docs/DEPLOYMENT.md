# Manual Docker deployment

Run from the COLLECTIVA project directory. Compose has six services: `app` runs Nginx and PHP-FPM together; `database`, `redis`, `clamav`, `queue`, and `scheduler` are separate. App, queue, and scheduler use the same built image. There are no published host ports; campus DevOps supplies ingress, DNS, and HTTPS. Minimum recommended capacity is 4 vCPU and 8 GB RAM; 8 vCPU, 16 GB RAM and 100–200 GB SSD/NVMe are preferable. These are starting points, not a concurrency guarantee.

## Configuration and first deployment

- Protect `./shared/.env` and `./shared/secrets/{postgres-password,app-password}`; keep backups in `./backups/`. Copy `.env.production.example` only for a new configuration. Preserve the existing APP_KEY, SMTP/OAuth credentials and database passwords on updates. `DB_DATABASE=collectiva`, `DB_USERNAME=collectiva_app`, and DB_PASSWORD must match `app-password`. The separate `postgres-password` is for bootstrap administration. The role initialization script runs only on a new empty PostgreSQL volume.
- PostgreSQL uses the externally provisioned `collectiva_postgres-data` named volume, so Compose cannot silently create it. Redis, ClamAV signatures and application/private storage remain in `./data/redis`, `./data/clamav`, and `./data/storage`. Give only the relevant service access; app storage must be writable by UID/GID 33. Do not recursively change the repository owner. Preserve the existing storage tree and its permissions.
- Configure campus ingress to reach the app's private port 8080 without publishing host ports. Ingress must strip client-supplied forwarding headers and send its own verified scheme and client address. Nginx forwards to PHP-FPM on loopback; Laravel trusts only that loopback connection. Verify HTTPS detection, secure cookies and the exact Google OAuth callback through the actual ingress before opening service.
- SMTP uses `smtp.gmail.com:587` with STARTTLS and certificate validation. `MAIL_PASSWORD` is the Google App Password; configure Google OAuth client credentials and `GOOGLE_OAUTH_REDIRECT_URI` in the protected environment. Never commit credentials.

For a new empty installation only, create `shared/secrets` and `data/{redis,clamav,storage}`, restrict the environment and secrets to the operator, and grant the respective service users access to their data directories. Prepare `shared/.env` and both secret files before starting. After confirming the database identity and volume target:

```sh
docker compose --env-file /dev/null config -q
docker compose build app
# For a verified new installation only:
docker volume create collectiva_postgres-data
docker compose up -d --wait database redis clamav
docker compose run --rm --no-deps app php artisan migrate --force --no-interaction
docker compose up -d --no-build --wait
docker compose ps
```

Admin and participant dashboards use Filament at `/admin-v2` and `/participant-v2`; the older `/admin` and `/dashboard` URLs redirect there. Create the initial admin interactively with `docker compose exec app php artisan app:create-admin`, verify the email and complete mandatory 2FA. An authorized administrator must review and publish the privacy policy, terms, and school-consent SOP through **Dokumen Legal** before they take effect. Drafts are not automatically approved or published. Account registration defaults open for new installations but still requires published privacy and terms; existing settings remain unchanged. Check event and competition data and configure registration through **Registrasi Akun**. Never use `migrate:fresh` or seed production.

## Existing PostgreSQL bind mount

The previous Compose used `./data/postgres`; the new named volume is a different empty storage target. **Do not start the new database until migration is planned and the actual production source has been verified** with `docker inspect`, including PG version, database identity, tablespaces and mount. Otherwise PostgreSQL may initialize a new empty database. Preserve the old directory and do not delete volumes.

1. Coordinate ingress, app, queue, scheduler and every external writer. Back up PostgreSQL with `pg_dump` and archive private storage in the same quiesced window. Verify checksums and an isolated restore; record account, competition and document counts and database identity.
2. Stop the old PostgreSQL cleanly and ensure no writers remain. For a same-major-version PostgreSQL 17 physical copy with no external tablespaces, create the intended named volume, verify its exact name and that it is empty, and copy the stopped data directory with ownership and permissions preserved. For example, after confirming the Compose project name is `collectiva` and the local volume driver is in use:

   ```sh
   docker volume create collectiva_postgres-data
   docker volume inspect collectiva_postgres-data
   # Confirm the inspected volume is empty and the old source is correct first.
   volume_mount=$(docker volume inspect --format '{{ .Mountpoint }}' collectiva_postgres-data)
   sudo rsync -aHAX --numeric-ids ./data/postgres/ "$volume_mount/"
   ```

   If the source version, tablespaces, ownership, volume driver or data identity is uncertain, use a reviewed logical restore to an isolated target instead; do not run this copy. Do not copy a live PostgreSQL data directory.
3. Preserve APP_KEY, database secrets, SMTP/OAuth settings, Redis, signatures and private storage. Verify data and ownership, then start the new stack and compare the recorded identity, counts, documents and service health. Keep the old directory and backup until the new deployment is verified.

## Manual update and rollback

Fetch and fast-forward the approved main revision, confirm the working tree and running database identity, then quiesce writers and back up the database and private storage. Record the current image for rollback. Build `app`, scan the image for vulnerabilities and resolve findings under campus policy. Run reviewed migrations manually as above, then `docker compose up -d --no-build --wait` and `docker compose ps`. Migrations do not run on container restart. Check app, queue and scheduler logs, login/2FA, OAuth, email, private document authorization, upload and scanner behavior through the campus ingress. Requests are chunked at 5 MiB; Nginx and PHP accept 16 MiB requests and assembled files use private storage. Verify 200 MiB uploads and available temporary/disk space on the target.

For rollback, stop ingress and all writers first. If no writes occurred on the new database, restore the previous image and Compose configuration with the preserved old PostgreSQL bind and validate data and health. If writes occurred, back up the new database and private files and reconcile or restore them together before returning to the old deployment; do not silently switch to stale data. For failures, inspect `docker compose ps` and `docker compose logs app database redis clamav queue scheduler`; do not run `down -v` or prune volumes.

## Moving the project directory

The database uses the external `collectiva_postgres-data` volume, but Redis, ClamAV and application storage use paths relative to this directory. Changing directories without copying those bind mounts would disconnect existing data. For a move, stop ingress, app, worker and scheduler; back up the database and private storage, then stop database, Redis and ClamAV cleanly. Copy `data/` with numeric ownership, permissions, ACLs and extended attributes intact, preserve `shared/` and the backups, and verify the destination. Use the same external database volume only after verifying its identity. Start Compose from the new directory and check data, login and health before reopening ingress; retain the old directory for rollback. Never run `down -v` or create an empty PostgreSQL volume in place of existing data.
