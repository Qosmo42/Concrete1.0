# Registration System

## Phase 9.4 presentation update

Participant-facing registration labels and upload guidance were refined without changing eligibility, availability, quota, ownership, validation, inspection, or submission behavior. Upload status text distinguishes transfer/security inspection from organizer review. See `docs/UX_WRITING_GUIDELINES.md`.

## Phase 9.2.1 activation boundary

The 10 December 2026 Open Submission milestone is informational and is not the website registration opening date. The owner confirmed IDR 0 fees and unlimited capacity; neither decision activates registration. Seeded 2027 event and competition records remain unpublished and disabled pending dates, eligibility/duplicate rules, roster decisions, complete documents, and privacy/consent approvals. Top-10 finalist selection is not interpreted as a quota.

## Architecture and routes

Registration runs inside the Laravel/Inertia monolith. `RegistrationController` coordinates participant pages; `RegistrationMemberController` and `RegistrationDocumentController` handle scoped nested operations. Form Requests validate participant input. `StartRegistration` and `SubmitRegistration` own transactional lifecycle changes. `RegistrationAvailability` is the shared fail-closed readiness check used by public pages and participant actions.

All routes require `auth`, `verified`, and `role:participant`:

| Method            | Route                                                  | Name                                    | Purpose                              |
| ----------------- | ------------------------------------------------------ | --------------------------------------- | ------------------------------------ |
| GET               | `/registrations`                                       | `participant.registrations.index`       | Owner's registrations                |
| GET               | `/competitions/{competition}/registration`             | `participant.registrations.start`       | Show start/readiness state; no write |
| POST              | `/competitions/{competition}/registrations`            | `participant.registrations.store`       | Create or resume an owned draft      |
| GET               | `/registrations/{registration}`                        | `participant.registrations.show`        | Registration result/status           |
| GET               | `/registrations/{registration}/edit`                   | `participant.registrations.edit`        | Draft editor                         |
| PATCH             | `/registrations/{registration}`                        | `participant.registrations.update`      | Save leader/contact identity         |
| POST/PATCH/DELETE | `/registrations/{registration}/members[/{member}]`     | `participant.registrations.members.*`   | Team member operations               |
| POST/GET/DELETE   | `/registrations/{registration}/documents[/{document}]` | `participant.registrations.documents.*` | Private upload/download/delete       |
| GET               | `/registrations/{registration}/review`                 | `participant.registrations.review`      | Review before sending                |
| POST              | `/registrations/{registration}/submit`                 | `participant.registrations.submit`      | Validate and submit transactionally  |

Nested member and document bindings are scoped to the parent registration. Route names are included in the role-aware intended-destination allowlist only for the safe GET start page, so a guest can authenticate and return to the selected competition without an open redirect.

## Draft and submission behavior

- Starting uses POST, locks the competition row, rechecks availability, and returns the participant's existing draft for that competition if present. Repeated start requests therefore do not create duplicate concurrent drafts.
- The current registration number is the schema's existing random 20-character opaque `registration_code`; the model assigns it before insert and PostgreSQL enforces uniqueness. It contains no personal data and is not authorization.
- Identity saves use only validated `teamName`, optional contact phone, and leader school/name fields. Contact email is derived from the authenticated account. `user_id`, competition, code, status, reviewer, and review notes are never accepted from participant input.
- The leader is one `registration_members` row. The account owner is the contact/account owner; the leader row is editable as participant data. Team registrations add separate members. Individual registrations keep only their leader row.
- Drafts remain incomplete until final submission. Submission accepts only `draft` or `revision_required`, locks competition then registration, rechecks readiness, validates exactly one leader, configured type/member count, school classification, and configured required documents, then sets status/submission time. Repeated submission cannot submit twice.
- Rejected/approved/submitted registrations cannot be changed by participants. Revision-required records can be edited and resubmitted only while availability permits; post-deadline revision policy remains unresolved, so no deadline exception is inferred.
- Administrator approval/rejection endpoints accept only submitted registrations and operate under explicit unlimited capacity with transactional history and audit records. Revision still requires a configured future deadline. These routes retain admin role, verification, and confirmed-2FA protection.

## Availability and outstanding blockers

The resolver requires a published, active event; a published competition; explicit registration activation; privacy approval; a configured registration type and valid open/close window; explicit unlimited capacity (null quota); team/eligibility/duplicate rules; and complete safe configuration for required documents. Registration dates are compared with the application clock and displayed in Asia/Jakarta in Vue.

Phase 9.2.1 resolves capacity as explicitly unlimited (`quota_policy=unlimited`, SQL `NULL`) and registration cost as IDR 0. Duplicate policy remains unconfigured. Required declarations and privacy/consent prerequisites also block activation because approved declaration text and an acceptance record/policy are unavailable. Registration remains fail-closed pending these and other organizer decisions.

Registration has no finite quota and approval consumes no capacity under the owner-approved unlimited policy. The system still does not infer cross-competition account limits, and per-competition duplicate policy remains unconfigured. PostgreSQL row locking protects draft idempotency and submission state changes; no finite quota accounting is performed.

## Notifications

After a successful database commit the owner receives a Laravel mail notification containing the opaque registration code, competition name, waiting-verification status, and an authorized registration link. No documents or member details are attached. Delivery exceptions are swallowed after commit so a mail outage cannot roll back submission; local `MAIL_MAILER=log` remains suitable for development. SMTP delivery is a production prerequisite and was not tested here.

## Frontend

Participant pages include registration index, start/readiness page, draft editor, review page, and result/detail page. Explicit per-section saves, a visible four-step indicator, inline errors, team member operations, requirement-driven document forms, and duplicate-submit processing state are implemented. The Phase 6 dashboard and registration list use the same availability resolver before showing continuation or resubmission links; unavailable drafts remain visible with the blocking reason. Pages stay behind participant role middleware; UI visibility is not authorization.

## Schema

Phase 5 requires no migration. It reuses `registrations`, `registration_members`, `competition_requirements`, and `registration_documents`. Registration code generation and existing restrictive foreign keys are preserved. No official rules or fake registrations were seeded.

# Administrator review

## Historical Phase 8 integrity status (superseded by Phase 9.2.1)

At the Phase 8 audit snapshot, capacity and duplicate policies were unresolved. Phase 9.2.1 subsequently approved unlimited capacity and added explicit per-competition duplicate policy configuration. This environment still cannot execute PostgreSQL concurrency tests, so race behavior has not been verified here.

Phase 7 added a filtered, paginated review queue; Phase 9.2.1 enabled submitted-state approval/rejection for explicit unlimited-capacity records with competition-then-registration locking, status history, and audit metadata in the transaction. Review operations do not change participant identity or documents. Revision requires a configured deadline. Real registration remains closed pending other business and privacy decisions.

# Phase 9.2.1 extensions

The proposed additive schema extends competition configuration with explicit fee/quota modes, roster-size semantics, eligible school levels, advisor/substitute/game/instrument fields, technical requirement scopes, finalist-limit metadata, activation gates, and append-only registration status history. `RegistrationAvailability` now allows an explicitly unlimited null quota to pass the capacity check but still requires activation, privacy approval, confirmed rules, and dates. The 2027 seeder leaves those gates closed.

Roster validation counts only leader and main-roster members. Advisors and substitutes are stored separately. Leader inclusion is required to enforce a configured maximum; unresolved maximum semantics block readiness. Document scopes distinguish registration, main participants, advisors, and substitutes. Video uploads use configured private storage with a 500 MiB maximum and require an infrastructure capacity review.
