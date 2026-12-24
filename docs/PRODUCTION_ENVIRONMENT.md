# Production Environment

`infra/deploy/production.env.example` is a secret-free template. Copy it to the protected shared production environment only after the database, approved hostname, private storage, scanner path, and SMTP are provisioned. It must not be used as-is: replace all `__...__` placeholders locally, create a new APP_KEY once, and preserve that key for every subsequent release. Never copy the developer `.env` or test data.

## Identity and checks

Before each production Artisan command, verify environment identity without printing the environment file. Confirm `APP_ENV=production`, approved `APP_URL`, PostgreSQL driver and the production database/role, private storage root, and scanner endpoint. Confirm the database is not `plai_collectiva` or `plai_collectiva_test`. `APP_DEBUG` must be false. Session cookies are configured Secure, HttpOnly, SameSite=Lax and encrypted. Do not cache config until all placeholders have been replaced and validated.

The template uses a database queue and scheduler because the application uses database-backed queue/cache/session and hourly expired-upload cleanup. SMTP is required for verification/reset mail. These dependencies are not configured on the host yet.

`TRUSTED_PROXIES` is empty by default in application configuration. Set it only to `127.0.0.1` after Nginx is confirmed loopback-only and receives traffic solely from the approved Cloudflare Tunnel. The app then trusts only forwarded client IP, scheme, and port headers from that origin; it does not trust forwarded host or prefix. Never set `*` or public client ranges. The Nginx example passes Cloudflare's connecting-IP header into the forwarded-for field. This has not been exercised against the live tunnel yet.

The template must be installed with root-only read permissions (for example `0640`, service group only) outside the document root. Keep private documents and backups outside `public/` and out of Cloudflare cache.
