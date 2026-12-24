# Registration Verification

## Review queue

`GET /admin/registrations` is paginated (20 per page), filterable by event, competition, and status, and supports a maximum 100-character search across registration code, team, member, and school. Submitted registrations sort first, oldest submission first. The table shows limited identity data. Detail routes authorize through `RegistrationPolicy` and serialize only the review fields needed by administrators.

## State transitions

The explicit POST actions are approval, revision, and rejection from `submitted`. Phase 9.2.1 confirmed unlimited capacity, so approval/rejection may proceed only when the competition has the explicit unlimited policy and null quota. Each action checks state under competition/registration row locks and writes status history and audit data transactionally. Revision additionally requires a configured future deadline. No status, reviewer, note, or audit record changes for a blocked action. Registration itself remains closed until its remaining activation gates are approved.

Participants resubmit through the existing Phase 5 submission action. Admin controllers do not edit participant identity, members, or documents in-place.

## Documents

`GET /admin/registrations/{registration}/documents/{document}` checks parent-child relationship, registration view policy, and document view policy, then downloads only from `participant-private`. It applies private no-store and nosniff headers and audits the access without recording filename, file path, or contents.

## Quota and production limitation

The database has a nullable quota amount but does not encode its unit, consuming statuses, draft reservation, or release semantics. The Phase 5 resolver blocks new submissions pending organizer decisions. Review transitions are blocked server-side until those semantics are specified and implemented. Do not use this review workflow for real registrations until quota and privacy decisions are approved.

Review outcome notifications and CSV export are deferred. Participants see their current status and actual revision instructions through existing protected pages.

Phase 8 confirms review mutation remains a launch blocker, not an operationally available feature. Current status fields have database checks, but race behavior and quota effects have not been independently exercised with concurrent PostgreSQL clients.
