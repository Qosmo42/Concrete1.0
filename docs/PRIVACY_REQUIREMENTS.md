# Privacy Requirements and Open Decisions

## Data categories observed in the current schema

- Account: name, email, password hash, verification timestamp, role, Fortify two-factor state/recovery-code data, and session-related data.
- Registration: competition association, opaque registration code, team name, contact email/phone, status, submitted/review timestamps, reviewer reference, and review notes.
- Members: names, school names, school level, and member role.
- Documents: requirement and registration references, private disk/path metadata, sanitized filename, detected MIME type, size, and timestamps. File contents live on private storage.
- Operations: admin audit actor/action/subject/timestamp and minimal metadata; framework logs, mail, and sessions require production access/retention review.

## Current controls

Public pages do not serialize private participant registrations. Participant reads are owner-scoped. Admin views require verified admin role and confirmed 2FA. Inertia props use explicit serializers, and the admin list was narrowed during Phase 8. Participant documents use a private disk and authorized attachment routes; download responses are private/no-store. No third-party analytics were identified in the reviewed app code. Self-service deletion remains disabled.

## Organizer decisions required before real collection

- Approve an official privacy notice and lawful purpose/retention schedule.
- Determine whether guardian consent is applicable to the student population and obtain appropriate review; do not infer a consent rule here.
- Define data/document deletion, correction, and post-event retention responsibilities.
- Define which organizer staff may access identity/contact data and participant documents, and how access is reviewed.
- Approve export purposes, minimum fields, operators, and retention; CSV export is not implemented.
- Define incident reporting, breach response, and contact ownership.
- Set backup retention and secure deletion requirements.

This document is an engineering inventory, not legal advice or a claim of regulatory compliance. Do not open real registration until the organizer resolves these decisions.
