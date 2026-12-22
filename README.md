# DeployFlow — Automated CI/CD Deployment Platform

DeployFlow is a full-stack automated CI/CD deployment platform that helps developers connect GitHub repositories, auto-detect frameworks, configure 7-stage pipelines, generate GitHub Actions workflow YAML files, monitor live build logs over WebSockets, validate Dockerfiles statically, and manage Vercel and Render deployments.

## Objectives

- Centralize repository imports, CI/CD configuration, build monitoring, and deployment history in one developer-friendly interface.
- Keep execution honest and secure: real builds and tests run on GitHub Actions (never arbitrary untrusted code on the web server), webhook deliveries require HMAC-SHA256 verification, and secrets are encrypted at rest with AES-256-GCM.
- Provide a clearly labeled **Demo Workspace** so reviewers can explore the full platform before configuring OAuth or deployment provider tokens.

## Key Features

- **Authentication**: Email/password registration and login (`scrypt` salted hashes), forgot-password request flow, GitHub OAuth 2.0 popup sign-in, session management, protected routes, and Demo Workspace entry.
- **GitHub Integration**: Minimum-scope OAuth, repository browser, framework and package-manager auto-detection (`React`, `Next.js`, `Vite`, `Node.js`, `HTML/CSS/JS`, `Python`), Dockerfile detection, workflow dispatch, and HMAC-SHA256 verified push webhooks.
- **7-Stage Pipeline Builder**: Visual editor covering Checkout, Install, Validation, Automated Testing, Build, optional Docker Image Build, and Deployment, plus one-click GitHub Actions YAML generation (copy & download `.yml`).
- **Real-Time Build Logs**: WebSocket log stream (`/ws`) with search, log-level filtering, stage filtering, auto-scroll, copy, download (`.log`), and automatic secret redaction.
- **Deployment Management & History**: Vercel and Render official API integration, gated deploys requiring passing builds/tests, rollback controls, retry actions, and filterable deployment history.
- **Docker Management**: Static Dockerfile editor and validator checking pinned tags, non-root `USER`, exposed ports, multi-stage recommendations, and accidental hardcoded secrets.
- **Environment Secrets, Notifications & Analytics**: AES-256-GCM encrypted server-side environment variables (`production`, `preview`, `development`), masked values, unread notification center, audit log, and interactive Recharts analytics computed strictly from stored records.

## Technology Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend**: Node.js, Express, WebSockets (`ws`), Zod validation
- **Security**: `crypto.scrypt`, AES-256-GCM encryption at rest, HMAC-SHA256 webhook signature verification, CSRF `Origin` validation, rate limiting
- **Integrations**: GitHub OAuth 2.0, GitHub REST API, GitHub Webhooks, GitHub Actions, Vercel API, Render API
- **Database**: Atomic server-side store (`data/deployflow.store.json`) with a full PostgreSQL reference migration at `database/migrations/001_initial_schema.sql`

## Architecture Overview

```
Browser (React SPA + Recharts + WS Client)
   │  HTTPS / REST (Bearer token or HttpOnly SameSite=None cookie)
   │  WSS /ws (real-time build logs & notifications)
   ▼
Express Server (server.ts, port 3000)
   ├── Security Middleware (rate limit, Zod validation, CSRF Origin check)
   ├── OAuth & Webhook Handlers (/api/auth/url, /auth/callback, /api/webhooks/github)
   ├── Encrypted Token & Env Secret Store (AES-256-GCM)
   ├── GitHub Actions / Vercel / Render API Clients
   └── Static Dockerfile Validator (no shell execution on web server)
```

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your credentials.
3. Run in development mode (Express + WebSockets + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Type-check and build for production:
   ```bash
   npm run lint
   npm run build
   ```

## Environment Variables

| Variable | Description |
| --- | --- |
| `APP_URL` | Public base URL of the running app (used to build `/auth/callback`) |
| `GITHUB_CLIENT_ID` | GitHub OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App Client Secret (server-side only) |
| `GITHUB_WEBHOOK_SECRET` | Secret used to verify `X-Hub-Signature-256` on push webhooks |
| `VERCEL_TOKEN` | Optional Vercel API token for live deployments |
| `VERCEL_TEAM_ID` | Optional Vercel Team ID |
| `RENDER_API_KEY` | Optional Render API key for live deployments |
| `ENCRYPTION_KEY` | Optional 32-byte hex key for AES-256-GCM encryption at rest |
| `DATABASE_URL` | Optional PostgreSQL connection string for production migration |

## GitHub OAuth & Webhook Setup

1. Open **GitHub Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set the Authorization callback URL to `<APP_URL>/auth/callback`.
3. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to server secrets.
4. For push auto-triggers, create a repository Webhook pointing to `<APP_URL>/api/webhooks/github` with Content type `application/json`, event **Just the push event**, and the matching `GITHUB_WEBHOOK_SECRET`.

## Core API Endpoints

- `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/demo` · `POST /api/auth/logout` · `GET /api/auth/me` · `PUT /api/auth/profile`
- `GET /api/auth/url` · `GET /auth/callback` · `GET /api/auth/status`
- `GET /api/github/repositories` · `GET /api/github/repos/:owner/:repo/detect` · `GET /api/github/repos/:owner/:repo/runs` · `DELETE /api/github/disconnect`
- `GET/POST /api/projects` · `PUT/DELETE /api/projects/:id`
- `GET/POST /api/pipelines` · `PUT/DELETE /api/pipelines/:id` · `GET /api/pipelines/:id/yaml` · `POST /api/pipelines/:id/trigger`
- `GET /api/builds` · `GET /api/builds/:id` · `GET /api/builds/:id/logs`
- `GET/POST /api/deployments` · `POST /api/deployments/:id/rollback` · `POST /api/deployments/:id/retry`
- `GET/POST /api/env` · `DELETE /api/env/:id`
- `GET /api/docker/projects` · `POST /api/docker/validate`
- `GET /api/notifications` · `POST /api/notifications/:id/read` · `POST /api/notifications/read-all`
- `GET /api/analytics` · `GET /api/audit-logs` · `GET /api/webhooks/events` · `POST /api/webhooks/github`

## Demo Mode

Click **Explore Demo Workspace** on the landing or sign-in page to load sample React/Vite, Next.js, Node.js, and Python projects. Every sample record and demo pipeline execution is clearly labeled as **Demo**, and running a demo pipeline explicitly notes that no real GitHub Actions run or production deployment took place.

## Security Considerations

- Zero hardcoded secrets or client-exposed tokens.
- Passwords hashed with `scrypt` and unique 16-byte random salts.
- OAuth access tokens and secret env vars encrypted at rest with AES-256-GCM.
- Constant-time HMAC-SHA256 verification on incoming GitHub webhooks.
- Single-use CSRF `state` bound to a browser cookie for GitHub OAuth.
- No arbitrary shell or Docker commands executed on the application server.
- Automatic secret redaction in build logs and audit trails.

## Future Improvements

- Direct PostgreSQL repository adapter using `database/migrations/001_initial_schema.sql`
- Team RBAC workspaces and shared approval gates
- GitHub App installation flow for finer repository permissions
- SMTP delivery for password resets and email build alerts
