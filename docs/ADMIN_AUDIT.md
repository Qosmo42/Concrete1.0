# Administrative Audit Trail

The additive `admin_audits` table records administrator actor (nullable for eventual account-retention support), action key, subject class/id, optional minimal JSON metadata, and timestamp. Current audited operations include event/competition creation, edits and publication changes; requirement, timeline, and announcement changes; and private registration document downloads. Registration state changes will be added when quota-safe review transitions are enabled.

Mutation audit records are written in the same database transaction as the mutation. Document access is audited before streaming a file. Metadata does not store raw request bodies, participant records, document paths/content, passwords, TOTP secrets, recovery codes, or session data. The activity screen is protected by administrator middleware and omits arbitrary metadata.

The application does not expose audit update/delete routes. This is not tamper-proof against database administrators or direct database access. Retention, backup, external append-only logging, and privacy policy remain to be decided. The additive migration was reported applied locally; this audit environment could not independently verify its current status.

Phase 8 added no audit mutation paths. The audit feed is not a substitute for external append-only logging or retention controls. Dependency advisory checks could not run because package registries were unreachable.
