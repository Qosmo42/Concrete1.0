# Cloudflare Tunnel Deployment

## Status

Deployment is prepared but not activated. A Cloudflare token previously shared is considered exposed and must be rotated in Cloudflare before it is used. Do not paste the new token into chat, source, shell history, documentation, or release artifacts. Use Cloudflare's locally generated install command in a private terminal after the hostname and Access policy are approved. A `cloudflared` service is already active on this host; its ownership and tunnel target have not been verified, so do not replace or restart it.

The approved origin template binds Nginx to `127.0.0.1:8084`. Port 8084 was free during inspection; ports 8080 and 8083 are already occupied. The actual approved domain is not known. The local origin must never be opened to public inbound traffic.

## Required Cloudflare configuration

1. Rotate/revoke the exposed tunnel token and create an app-specific tunnel or approved ingress route.
2. Bind the approved hostname to `http://127.0.0.1:8084` using the rotated token locally. Do not modify the already-active host service until its owner confirms it is the PLAI tunnel.
3. Place Cloudflare Access in front of registration and all authenticated pages. Allow only named beta testers; exclude no auth, upload, document, dashboard, or admin route. Laravel login, email verification, and admin 2FA remain required after Access.
4. Do not cache HTML, Inertia responses, auth/session, registration, upload/finalization, or private document routes. Cache only hashed `/build/assets/*` as immutable static assets. Do not add a Cache Everything rule.
5. Verify Access policy, hostname DNS, HTTPS, origin health, and cookie/redirect behavior before telling testers the site is ready.

The Laravel proxy setting is opt-in and defaults to trusting no proxies. Only after the origin is loopback-only and exclusively reached through the approved tunnel, set `TRUSTED_PROXIES=127.0.0.1`. The app trusts only forwarded-for/proto/port headers. Do not trust forwarded host/prefix or wildcard proxy ranges.

## Upload limits

Cloudflare's documented maximum per HTTP request is 100 MB on Free/Pro, 200 MB on Business, and up to 5 GB on Enterprise. The application sends each chunk separately, so the assembled 500 MiB file does not require a single 500 MiB request. The proposed Nginx body cap is 10 MiB for the current approximately 5 MiB chunk target plus multipart overhead. Confirm the actual plan and zone setting before exposing uploads. Cloudflare's default proxy read timeout is 125 seconds; a synchronous finalization/scan longer than this can fail at the edge even if Nginx/PHP-FPM wait longer. Measure real finalize latency through the hostname and preserve fail-closed behavior.

Sources: [Cloudflare maximum upload size](https://developers.cloudflare.com/network/maximum-upload-size/) and [Cloudflare Error 524 / proxy timeouts](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-524/).

## Troubleshooting

- `502`: verify Nginx syntax, the dedicated PHP-FPM pool socket, socket ownership, and PHP-FPM health.
- `413`: compare actual chunk bytes plus multipart overhead with Cloudflare, Nginx, FPM, and application limits; do not raise the assembled-file request limit blindly.
- `524`: compare finalization/ClamAV duration with the Cloudflare proxy read timeout and app/FPM timeout; never disable scanning to avoid the error.
- Redirect to HTTP or missing Secure cookies: verify the HTTPS origin signaling, canonical `APP_URL`, and Access/Tunnel route. Do not trust arbitrary forwarded headers or relax CSRF.
- Access denied: update only the reviewed Access tester policy; preserve Laravel authentication and role/2FA checks.
