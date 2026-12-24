# Release management

## Native PHANTOM UAT and freeze — 16 December 2026

- **Participant Portal: UAT PASSED.** The operator states that all 18 manual checks passed on native PHANTOM on 16 December 2026, covering authentication, UI/UX, the registration wizard, member management, document upload, submission, notifications, and revision. This is an operator-reported result; individual check logs or screenshots were not supplied in this confirmation.
- **Participant Portal feature freeze is in effect.** Do not redesign, refactor, or add participant features. Review participant impact before changing shared code for Admin UAT. The source checkpoint and its scope are recorded in [Participant UAT](FILAMENT_PARTICIPANT_UAT.md).
- **Admin Portal: UAT PENDING.** The manual handoff is [Admin Portal UAT](FILAMENT_ADMIN_UAT.md). Keep `/admin-v2` and `/participant-v2`; legacy cleanup and final routing remain blocked until the operator confirms Admin UAT passed.
- Native PHANTOM remains local, with synthetic registration mode off. This UAT sign-off does not authorize deployment, VPS access, production registration activation, or a database reset. The 17 December 2026 target is a target, not release approval; remaining production gates still apply.

Delivery produces one archive containing one active `compose.yaml` and its read-only infrastructure configuration. The Compose file references the approved GHCR application image by digest and contains no build step. `manifest.json` records source SHA, image digest, archive SHA-256, CI and Delivery run IDs, migration inventory, SBOM, and rollback assessment. Operators must verify the package before a separately authorized deployment; they do not edit a release revision variable in `.env`.

Normal container startup after provisioning, authorization, backup, and any separately approved migrations is `docker compose pull`, `docker compose up -d --wait`, and `docker compose ps` from the release directory. The canonical source is not deployable. See [Docker infrastructure](DOCKER_INFRASTRUCTURE.md).
