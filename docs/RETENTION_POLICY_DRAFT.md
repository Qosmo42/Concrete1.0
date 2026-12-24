# Participant data retention — institutional review draft

**Status:** technical proposal; not an approved privacy notice, deletion authorization, or production setting. The operator requested a maximum of 30 days after official closure of the 2027 edition. The institution must approve the exact scope and operating procedure before `REGISTRATION_RETENTION_POLICY_APPROVED` can be set to true.

## Clock and scope

- An authorized administrator records the official closure timestamp and actor only after the event's completion is formally confirmed. `events.officially_closed_at` is the sole start of the 30-day clock. Scheduled end dates and competition end dates do not substitute for official closure. A missing closure timestamp blocks any automated retention run.
- The deadline is `officially_closed_at + 30 days` in an absolute timestamp. All competition-specific personal data must be removed or irreversibly anonymized by that deadline. Do not defer the deadline because a later edition begins.
- The inventory for institutional review includes registrations, member identities and NISNs, game IDs, contact and school details, review notes, status histories, documents and upload sessions, private file objects and quarantine copies, notifications, audit metadata, logs, and backups. Account and legal acceptance data need separate purpose and retention decisions; they must not be silently deleted with a registration.
- The external archive may contain only results verified as anonymous. A team name, school, player name, contact, or reversible identifier may still identify a person and requires review before export.

## Controlled execution plan

1. The institution approves the final inventory, lawful exception criteria, backup expiry, restoration controls, evidence log, and public notice amendment. Record the approver, exact document versions, and approval time outside a source-code flag.
2. The operator verifies the production database identity, backup and restore capability, event identity, and official closure record. Run a read-only count and path inventory scoped to the event; do not print personal data or private paths into general logs.
3. An authorized, event-scoped retention action removes private files and dependent database records in a reviewed order, verifies absence, and records a minimal audit with aggregate counts. It must be resumable after partial file deletion. Do not execute against a shared or unverified database.
4. A restoration procedure must prevent expired personal records from being reintroduced from backups. Backup lifetime and any immutable backup exception need explicit institutional approval and a documented purge or re-deletion process.
5. A legal hold may exceed the routine deadline only when the institution identifies a specific lawful basis, scope, custodian, and expiry. `legal_hold_until` and `legal_hold_reason` are metadata for that reviewed exception, not an automatic extension. The current migration does not create a hold workflow or authorize a hold.

## Current implementation and gate

The additive migration `2026_12_14_000001_add_official_closure_and_retention.php` records official closure, retention processing, and paired legal hold metadata. `Event::retentionDeadlineAt()` computes the 30-day bound. No live closure action, deletion job, archive export, or backup purge is enabled. Registration remains gated by `REGISTRATION_RETENTION_POLICY_APPROVED=false` until institutional approval and an operational deletion implementation are verified. The public v1.0 Privacy Policy and Terms retain their current content hashes; any public amendment requires a new reviewed version and re-acceptance decision.
