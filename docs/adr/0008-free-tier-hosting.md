# 0008. Free-tier hosting: Supabase + Cloudflare Pages

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Early projects have few users and no budget. Hosting must cost nothing until there is a reason
to pay, must not require a credit card that could be billed by surprise, and should be easy to
leave.

## Decision

- Backend: Supabase Free plan (no card required).
- Web: Cloudflare Pages (static, unlimited bandwidth, reads `public/_headers`).
- Desktop: GitHub Releases for installers when needed.
- Backups: our own encrypted GitHub Actions workflow, since the free plan has none.
- Nothing in the template is connected to any account; docs explain each manual step.

## Alternatives considered

- **AWS (ECS/RDS) or similar**: flexible but costs money from day one and needs operations work.
- **Vercel / Netlify**: also fine for static sites; Netlify reads the same `_headers` file.
- **Self-hosted Supabase on a VPS**: cheap but not free, and we'd run the servers.

## Consequences

- $0 to run while small.
- Free Supabase projects pause after 7 days without activity, and have resource limits;
  upgrade (Pro, from $25/month) when real users depend on it.
- Moving later is possible: it's standard Postgres and static files.
