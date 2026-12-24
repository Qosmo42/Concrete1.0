# Business Rules

## Confirmed rules

- PLAI COLLECTIVA is an annual event; the current edition is 2026.
- The organizer is Politeknik Artificial Intelligence Budi Mulia Dua.
- The target audience is SMA, SMK, MA, and equivalent-level students. Competition-specific eligibility remains unconfirmed.
- The announced categories are CTF, Hackathon, Band, and E-Sport. PLAI CLASH's game title/format remain unconfirmed.
- Earlier project context described participation as free; the Phase 9.1 organizer sources do not confirm the 2027 event fee. Do not display or configure a fee until confirmed.
- The application manages event information and registrations. It does not run competitions, scoring, or tournament brackets.

These confirmed facts do not define dates, eligibility, team composition, quotas, or required documents.

## Proposed system assumptions

- A Fortify-authenticated user owns each registration.
- A team is represented by one registration and its registration-member rows. The owner is the account owner; a leader is represented by one member row with role `leader`.
- Team members do not need individual accounts.
- Registration status supports manual review. Any approval/rejection action must later require server-side admin authorization.
- Competition rules are configured per event edition.
- An event or competition created by the development seeder is draft and not publicly registerable.
- The historical Phase 5 gate required a positive quota. Phase 9.2.1 supersedes that assumption: 2027 capacity is owner-approved unlimited and stored as `quota_policy=unlimited` with SQL `NULL`; no finite slot reservation is performed. Per-competition duplicate rules and other readiness gates remain unresolved.
- Published, closed, and cancelled competitions remain visible under a public event; only draft competitions are hidden. Registration availability is not inferred from competition publication alone.
- A null quota means unlimited only when `quota_policy=unlimited`; otherwise capacity remains unconfigured. No large sentinel number represents unlimited.
- For the current schema, exactly one leader row is allowed per registration. A draft may have no members or no leader until completed. Submission validation must require exactly one leader.
- The existing school-level field still records the schema's classifications (`smp`, `sma`, or `smk`); it does not by itself establish eligibility for a particular competition. Competition-specific eligibility must be configured by the organizer.
- Public accounts are participants and must verify email before using participant routes. Administrator accounts are provisioned through the trusted Artisan command, must verify email, and must confirm two-factor authentication before admin access.
- Participant accounts may optionally enable 2FA. Administrators may not disable 2FA through the application.
- Self-service account deletion is disabled until retention/deletion rules for participant and minor data are approved.

## Unconfirmed competition rules

No official guidebooks were available while implementing Phase 2. Do not configure or enforce the following until the organizer confirms them:

- Competition eligibility by school level, age, or other criteria.
- Minimum/maximum team size and whether team members must attend the same school.
- Registration quota values, whether quotas count registrations or individuals, and when a slot is reserved/released.
- Registration open/close dates and competition schedule.
- Documents, declarations, and member information required for each competition.
- Whether a participant may register for multiple competitions.
- School/teacher/mentor participation limits or mentor requirements.
- Whether a competition is capped or uncapped.
- Withdrawal rules and whether pending registrations consume quota.

All corresponding database settings remain nullable or empty in seeded records. Competitions remain draft and non-registerable.

## Registration lifecycle

The schema supports these proposed states:

```text
draft -> submitted
submitted -> approved | rejected | revision_required
revision_required -> submitted
```

`withdrawn` is stored as a possible state, but who may withdraw, when withdrawal is allowed, and its quota effect remain pending. Invalid transitions, submission validation, review actions, and workflow notifications are outside Phase 2; do not allow direct participant updates of review state.

Draft registrations may be incomplete. Phase 5 implements participant draft editing and submission validation for configured member and document requirements. Submission and draft creation remain disabled by the fail-closed availability gate until organizer decisions listed below are confirmed. Review actions remain outside Phase 5; participants cannot set review state.

## Quota policy

Quota storage is per competition and nullable until configured. The database rejects negative values and treats null as unconfigured. The organizer has not decided whether quota counts registrations or participants, whether pending registrations hold a slot, or how concurrent submissions reserve capacity. Phase 5 therefore does not enforce quota or claim concurrency safety; registration stays unavailable until these policies are approved. Future enforcement must use a transaction and lock the competition row (or another suitable PostgreSQL locking strategy) before counting/reserving capacity.

## Administrative verification

Registration review fields store the reviewer, review timestamp, and notes. The schema ensures the reviewer exists and that review metadata is paired, but it cannot establish the reviewer's role. Future review actions must authorize an admin server-side. Public administrator registration and default admin accounts are prohibited.

## Outstanding questions

1. What are the official registration windows and event/competition dates?
2. What are team sizes and member/school eligibility rules for each competition?
3. What are the quotas, their counting unit, and slot reservation/release rules?
4. Which documents/declarations are needed, and for registration or each member?
5. Can participants enter more than one competition? Are school or mentor limits applied?
6. Who can withdraw a registration, and at which states?
7. Are any competitions uncapped?
8. What data-retention periods and deletion/withdrawal procedures should apply to minors' records?
