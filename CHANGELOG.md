# Changelog

All notable changes to OpenModmail are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow [Semantic Versioning](https://semver.org/) once a first release is published. See [docs/releasing.md](docs/releasing.md).

No release has been published yet. Everything below is on the `main` branch and is unreleased.

## [Unreleased]

### Added

- Discord modmail: customers open threads by direct message; staff reply from Discord thread channels, the dashboard or the HTTP API.
- Web dashboard: inbox, thread view, staff, teams and role management, analytics, audit log, webhooks, API keys, branding.
- REST API with OpenAPI docs at `/api/docs`, scoped API keys, and signed webhooks.
- Staff hidden names (alias), Discord account linking, and bot status line.
- Optional `.env` setup for the thread category and Discord role mapping.
- Source attribution headers, `NOTICE`, `COPYRIGHT`, `BRANDING.md`, and a CI attribution check.
- Complete license text (v1.0) with the same Attribution / No-Resale policy.

- Kubernetes manifests (Kustomize) with horizontal autoscaling for the API and dashboard; see `docs/installation/kubernetes.md`.
- Shared rate-limit counters in Redis, so limits hold across several API replicas.

### Changed

- Delivery of replies to Discord is event-driven and sends a few DMs concurrently; the idle poll is 10 seconds.
- Retention cleanup deletes in bounded batches.
- Hot-path database indexes for inbox ordering and analytics.

### Security

- Retention deletes re-check the full condition, so a reopened thread is never removed.
