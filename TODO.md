# TODO

- [x] Database schema, core services, API, bot, docs, CI
- [x] Dashboard: all pages
- [x] Build and smoke-test Docker Compose stack
- [x] SMTP support for password reset emails (untested against a real mail server)
- [x] SEO for the landing page
- [ ] Real-Discord end-to-end test of the bot
- [ ] Enable branch protection and Pages once the repo is public
- [ ] Screenshots for the README
- [ ] Focus trap for the mobile drawer

## Dependency advisories

`pnpm audit --prod --audit-level high` reports no known vulnerabilities. Fixed by upgrading nodemailer (10.x), zod (4.x), react-router-dom (7.x), and overriding `@fastify/static`, `effect` (3.22.x) and `deepmerge-ts` (8.x) for the Prisma CLI. The overrides live in `pnpm-workspace.yaml`; remove them when Prisma ships patched dependencies itself.
