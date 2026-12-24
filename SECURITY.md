# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.3.x` | Yes |
| `<= 0.2.x` | No |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities in public GitHub issues.

Instead, open a private report using [GitHub Security Advisories](https://github.com/Taresu/vagaxcore/security/advisories/new) with:

- A clear description of the issue and affected component/file.
- Steps to reproduce or a minimal proof of concept.
- Potential impact under VagaXcore's local-first threat model.

We aim to acknowledge reports within **5 business days** and coordinate a fix before public disclosure.

## Security Model

- VagaXcore runs locally by default (`127.0.0.1:7433`) with strict default `Host`-header validation (`localhost`, `127.0.0.1`, `::1`) to defend against DNS rebinding, no central server, no telemetry, and no mandatory external logins.
- Remote/mobile access over a private network (such as Tailscale Serve) is opt-in and protected by HMAC session cookies, rate limiting, `Origin`/`Sec-Fetch-Site` CSRF checks, and hardened response headers.
- User data (`data/`, `.env`, `.access_key`) must never be committed to Git.
