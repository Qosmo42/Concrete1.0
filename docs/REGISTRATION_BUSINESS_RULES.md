# Registration Business Rules

Phase 9.2.1 owner-approved 2027 settings supersede earlier Phase 5–8 statements that treated fees, unlimited capacity, and quota reservation semantics as undecided.

## Confirmed

- Registration is free.
- The event's target audience is SMA, SMK, and equivalent-level students. Competition-specific eligibility remains subject to organizer configuration.
- A verified authenticated participant account owns a registration; administrator accounts cannot use participant routes.
- Team/member records use leader, member, substitute, and advisor roles. Advisors and substitutes are stored separately from the main roster.
- Competitions and requirements are edition-specific. Draft events and competitions remain unavailable.
- Participant personal data and documents must not be public.

## Existing schema configuration

The additive Phase 9.2.1 migration adds typed rule configuration, unlimited capacity, participant identity fields, richer requirement scopes, and status history. The 2027 seeder is not automatically run and does not activate registration.

## Proposed technical behavior (not official regulations)

- A leader is represented by exactly one member row and counts as a participant. Individual registration has one leader record; team entry adds member rows. Team members need no accounts.
- Registration code remains the schema's random unique opaque code.
- Draft start is a POST and reuses the user's existing draft for the same competition, protected by a competition row lock.
- Only configured document requirements can accept uploads. Configurable file allowlists and limits are technical safeguards, not official rules. The application now has resumable chunked upload up to the configured 500 MiB technical ceiling; actual production ingress/runtime capacity remains unverified. See `docs/PRODUCTION_UPLOAD_CONFIGURATION.md`.
- Status changes accepted from participants are limited to draft/revision edit and submission; participant input cannot set status or review fields.
- The current fail-closed resolver does not activate registration even if ordinary fields are populated, pending organizer decisions below.

## Unresolved organizer decisions

- School-level and school eligibility restrictions for each competition.
- Cross-school team membership rules.
- Team sizes and whether a team name is required.
- Maximum entries per account, duplicate entries in one competition, and participation across competitions.
- Quota unit (registrations or people), which statuses consume quota, whether a draft reserves a slot, and when capacity is released.
- Official opening/closing dates and whether revision resubmission can occur after close.
- Required document categories, registration/member scope, allowed formats, and file size.
- Declaration text, acceptance record, and consent requirements. Current schema cannot persist a declaration acceptance, so any required declaration blocks availability.
- Withdrawal rules and resulting quota effect.
- Participant privacy notice, guardian consent where applicable, data retention/deletion, and organizer access to minors' documents.

## Rules that block activation

The owner approved free registration and unlimited capacity for every 2027 competition. The availability service treats the explicit `unlimited` policy with null quota as available capacity, without quota reservations or approval consumption. Registration still reports unavailable until publication, activation, dates, privacy/consent prerequisites, eligibility, roster details, duplicate policy, and required documents are fully configured. No cross-competition account limit is inferred.

## Privacy readiness

The form collects only the participant name, school name/level, optional team name, optional contact phone, account email, member information, and configured documents. It does not request identity numbers, addresses, birth dates, or family data. This is privacy-by-design groundwork, not a claim of legal compliance. Privacy notice, guardian consent, retention, and deletion decisions remain required before collecting real minors' data.

# Historical Phase 7 review note (superseded by Phase 9.2.1)

At Phase 7, administrative review actions were blocked because capacity policy was unresolved. Phase 9.2.1 approved unlimited capacity and allows approval/rejection of submitted records under that policy; revision still needs a confirmed deadline. Registration remains closed for the other pending organizer decisions.

# Phase 9.2.1 owner decisions

PLAI COLLECTIVA 2027 is free and has unlimited registration capacity. The latter is represented by an explicit `unlimited` policy with a null quota. Hackathon and Band each have a finalist cap of 10, separate from registration. PLAI CLASH is Mobile Legends: Bang Bang with a five-player main roster including captain and one optional maximum substitute. PLAITHON has max five and PLAI FLAGHUNT max three, but whether those maxima include the leader remains unresolved. Band formation has no arbitrary maximum.

The minimum roster, detailed eligibility, substitute/document rules, server/zone ID, registration close date, document templates, privacy and consent, per-competition duplicate policy, data retention, and finalist judging remain unresolved. These missing decisions are represented as incomplete configuration. Registration and finalist selection remain disabled.

## Operator decisions for 2027

The operator approved one team per account per competition, leader included in the main roster, free registration, members from different schools, Google Drive audition links for PLAI SONIC, unlimited registration until a capacity is configured, revisions until an organizer-defined deadline, manual verification and selection, unique registration numbers, and a mandatory teacher supervisor. These decisions must be reconciled with existing configuration and workflows before activation. They are not all implemented by the synchronization command. Existing unknown capacity values are not automatically reinterpreted.

Existing finite capacity is retained by test-only synchronization. Empty unconfigured capacity can be set explicitly unlimited; targets and finalist counts are not registration quotas. Official registration activation remains separately controlled.
