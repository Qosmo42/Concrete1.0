# Production Beta

## Current decision

**Not ready to expose.** The host has 4 CPUs and 15 GiB RAM; a snapshot showed only about 2.2 GiB available, 13.1/17.1 GiB swap used, load 4.33, and a ClamAV process near 986 MiB. A short `vmstat` sample also showed swap-in/out. This is too close to the project's 2 GiB safety floor to add PHP-FPM and an app workload safely. No load test or large upload was started.

Nginx and PHP-FPM are absent, ports 8080/8083 are occupied, 8084 was free at inspection, PostgreSQL is active on loopback, Cloudflared is active but its tunnel identity is unverified, and SMTP is not configured in the safe environment template. No public hostname, rotated tunnel token, or Cloudflare Access policy was provided. Do not expose participant account registration until Access restricts beta users.

A private release artifact is staged at `/home/partrick/.local/share/collectiva-production/releases/20261210-beta1`. Production Composer install/platform checks and a production-mode route listing passed (64 routes). The production Vite manifest is present (77 entries). No `.env`, database credentials, app key, production database, or user-facing origin exists in this release; it is not serving traffic.

The temporary user-level systemd unit template `infra/deploy/systemd/collectiva-beta.service.example` binds Laravel's PHP server only to 127.0.0.1:8090. Port 8090 was unused at the last check. The unit has not been installed or started.

## Beta boundaries

The Fortify account-creation action assigns new users the participant role but does not itself impose a beta tester allow-list. Therefore a public Tunnel hostname without Cloudflare Access would permit public account creation even though competition registration is separately guarded by `RegistrationAvailability`. No account gate or competition availability was bypassed or changed.

- Use only synthetic tester identities and documents. Do not seed or import development users, registrations, uploaded files, or database dumps.
- Public official pages may show only approved COLLECTIVA information. Any synthetic event/rules must be visibly labeled as beta and stay separate from the 2027 official content.
- Keep admin creation private; use `php artisan app:create-admin` interactively after SMTP and the production database work. Verify email and mandatory confirmed 2FA. Never create default passwords.
- Keep registration availability authoritative. Configure valid beta rules through existing admin forms only after the owner approves the exact synthetic scope. Never force `registration_enabled` or skip readiness checks.
- Do not benchmark large uploads or concurrency on this host while below the memory safety margin.

## Conditions to resume

Obtain a sustained resource-safe host snapshot with at least 2 GiB available plus capacity for FPM, database, and scanner; approve an Arch maintenance window for compatible packages; identify the existing 8080/8083 listeners and Cloudflared owner; supply an approved hostname, rotated token locally, Access tester list/policy, SMTP details locally, backup destination, and synthetic beta rules. None of the secret values belong in chat or this repository.
