# Operations Runbook

## Current host status

The production beta is not running. Host snapshot: 4 CPUs, 15 GiB RAM, roughly 2.2 GiB available, 13.1 GiB swap in use, 189 GiB disk available. `postgresql` and `cloudflared` systemd units are active; Nginx, PHP-FPM, and `clamav-daemon` units are inactive/absent. The project ClamAV Compose service reports running and publishes only `127.0.0.1:13310`; its process uses about 986 MiB. Port 8080 and 8083 are already occupied. Do not stop or repurpose them without identifying their owners.

## Deployment checks

1. Check `free -h`, `/proc/meminfo` `MemAvailable`, `vmstat 1 5`, and `df -h` before startup or uploads.
2. Maintain at least 2 GiB `MemAvailable`; stop upload/concurrency testing before crossing it. Do not disable swap or kill unrelated processes.
3. Check only the dedicated app services and logs. Do not dump process environments, `.env`, Cloudflared arguments, or secret files.
4. Check Nginx/FPM config tests and the local `/up` endpoint before Cloudflare routing.
5. Verify the private scanner health/signature age without exposing its port or marking incomplete scans clean.
6. Verify mail delivery and admin verified email + confirmed 2FA before beta.

## Routine commands after installation

Use `systemctl start|stop|restart|status collectiva-queue.service` for the dedicated worker once created; use the dedicated app FPM pool and Nginx vhost only. Do not restart shared PostgreSQL, Cloudflared, Docker, or ClamAV without confirming service ownership and impact. Keep daily PostgreSQL and private-storage backups encrypted and outside web roots; test restore into an isolated recovery destination, never over the live database.

See `docs/DEPLOYMENT.md` for release and rollback procedure. Incident response, monitoring/alert thresholds, backup retention, SMTP and tester ownership still require operator decisions.
