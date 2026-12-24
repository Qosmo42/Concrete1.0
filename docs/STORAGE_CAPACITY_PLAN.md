# Storage Capacity Plan

## Current snapshot

On 2026-12-10, `df -h` reported 190 GiB available on the project volume and 7.7 GiB in `/tmp`. Participant files use the private local disk rooted at `storage/app/private/participant-documents`; chunk staging and assembly therefore consume the project storage volume unless separately mounted. No application storage quota, alert, backup capacity, or retention/deletion policy was verified. The snapshot is not a production reservation.

## Application guardrails

- Maximum configured file size: 500 MiB (512000 KiB), subject to requirement-specific limits.
- Up to 3 active upload sessions and 500 MiB of combined active reservations per account.
- Up to 400 chunks per session; 24-hour expiry; upload endpoint throttles.
- Cleanup command is dry-run by default and only targets expired temporary upload chunks when explicitly executed. It does not delete submitted participant documents.
- Registration quota is unlimited by owner approval; infrastructure resources are still finite.

## Capacity model to operationalize

Estimate required free space from concurrent uploads, not participant quota. Reserve room for received chunks plus assembly plus committed file (conservatively up to roughly three times the largest in-flight payload per simultaneous finalization), existing permanent documents, database/WAL growth, logs, and backup staging. Set an operator-approved global storage budget, concurrency cap, alert thresholds, and admission behavior before activation. Monitor free bytes and inodes on both the upload volume and PHP temporary volume. Stop accepting new uploads safely before exhaustion; do not delete submitted files automatically.

Do not claim a numeric concurrency capacity from the current free-space snapshot. Measure peak usage and cleanup under the controlled 5/20/100/250/500 MiB test matrix before choosing production limits. No large-file performance tests were run in this verification.
