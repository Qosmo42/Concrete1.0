# Registration Data Dictionary

| Field                             | Storage                      | Meaning / handling                                                                                   |
| --------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `registration_fee_idr`            | integer, default 0           | Confirmed free fee; no payment flow is required                                                      |
| `quota_policy`                    | enum-like string             | `unconfigured`, `unlimited`, or `finite`; for 2027 only unlimited is allowed by the admin form       |
| `quota`                           | nullable integer             | Null with `unlimited`; never a large sentinel number                                                 |
| `duplicate_registration_policy`   | enum-like string             | Unconfigured, one entry per account per competition, or multiple entries per account per competition |
| `minimum_members_configured`      | boolean                      | Whether an explicit minimum/no-minimum decision has been made                                        |
| `maximum_members_includes_leader` | nullable boolean             | Required before a configured maximum can be enforced                                                 |
| `eligible_school_levels`          | JSON string array            | `sma`, `smk`, `ma`, `sederajat`; SMP is historical only                                              |
| `substitute_limit`                | nullable integer             | Clash main-roster substitute limit is one                                                            |
| `substitutes_required`            | nullable boolean             | Null remains unresolved and blocks readiness when substitute policy applies                          |
| `substitute_documents_required`   | nullable boolean             | Null remains unresolved and blocks readiness when substitute policy applies                          |
| `game_id`, `game_server_id`       | strings                      | Identifiers are never numeric-cast                                                                   |
| `nisn`, `nip`, `contact_phone`    | strings                      | Sensitive student/advisor/contact identifiers; not returned publicly                                 |
| `instrument_roles`                | JSON string array            | Zero or more user-entered role/instrument labels; custom labels allowed                              |
| `finalist_limit`                  | nullable small integer       | At most 10; not a registration quota                                                                 |
| `registration_enabled`            | boolean, default false       | Separate activation switch; current administration cannot bypass readiness                           |
| `registration_privacy_approved`   | event boolean, default false | Remains false until approved privacy/consent workflow exists                                         |
| `status_history`                  | separate table               | Actual from/to status, optional actor, participant-visible note, timestamp                           |

`school_level` expands to 16 characters to store `sederajat`. New participant input accepts only SMA/SMK/MA/sederajat while legacy SMP records remain readable.

## Phase 9.3 additions

`competition_requirements` includes nullable `group_key`, `group_option`, and `group_part` for alternatives; `registration_documents` includes SHA-256, upload/security/review state, reviewer and lifecycle timestamps; `registration_document_versions` stores replacement metadata; `registration_upload_sessions` and `registration_upload_chunks` store owner-scoped resumable transfer state. See `DOCUMENT_MANAGEMENT_ARCHITECTURE.md` and the additive migration `2026_12_11_000001_add_document_management_lifecycle.php`.
