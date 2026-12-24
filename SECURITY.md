# Security Policy

## Reporting a vulnerability

Please **do not** report security vulnerabilities in public issues, pull requests, or discussions.

Report them privately using **GitHub private vulnerability reporting** (Security Advisories) on this repository:

1. Go to [Security → Advisories](https://github.com/Rathio12/OpenModmail/security/advisories).
2. Select **Report a vulnerability**.
3. Describe the issue, the affected component, and steps to reproduce it.

Include the version or commit you tested, the configuration relevant to the issue (with secrets removed), and the impact you believe it has.

## Supported versions

Only the latest code on the `main` branch is supported. Fixes are made on `main`; there are no maintained release branches.

## Scope

**In scope**

- Authentication and session handling (login, sessions, CSRF protection, password hashing)
- Authorization and permission checks in the API, bot, and dashboard
- API keys and webhook signing
- Injection, cross-site scripting, and request forgery issues in the dashboard or API
- Data exposure across tickets, customers, or workspaces
- Insecure defaults in the Docker Compose setup or documented configuration

**Out of scope**

- Vulnerabilities in third-party services, including Discord, or in dependencies that have no OpenModmail-specific impact (report those upstream)
- Issues that require physical access to a server or a compromised administrator account
- Denial-of-service testing against infrastructure you do not own or operate
- Social engineering of maintainers or users
- Reports generated automatically without a demonstrated impact

## Response expectations

Maintainers review reports as time allows and will try to acknowledge them, confirm whether they can reproduce the issue, and coordinate a fix and disclosure through the advisory. OpenModmail is maintained by volunteers, so no specific response or fix time is guaranteed.

Please keep the report confidential until a fix is available or the maintainers agree on a disclosure date.

## Safe harbor

Good-faith research that follows this policy is welcome. Do not access, modify, or delete data that is not your own, and stop testing as soon as you have confirmed the issue.

## Running OpenModmail securely

- Set strong, unique values for `POSTGRES_PASSWORD` and `SESSION_SECRET`, and never commit `.env`.
- Keep your Discord bot token and client secret private. Rotate them if they are exposed.
- Serve the dashboard over HTTPS in production, and set `APP_URL` to the public URL.
- Set `REGISTRATION_ENABLED` to `false` once your staff accounts exist.
- Keep backups of the PostgreSQL volume, and keep the host and Docker up to date.

See [Environment variables](docs/configuration/environment.md) for details.
