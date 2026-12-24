# Event and Competition Management

## Lifecycle

Events use the existing `draft`, `published`, `completed`, and `archived` enum values. New events are always created as drafts. Publishing sets `published_at`; returning a published event to draft clears it. Events are not hard-deleted, preserving the existing historical-record policy.

Competitions use the existing `draft`, `published`, `closed`, and `cancelled` values. New competitions are drafts. Publishing makes configured public information eligible for publication scopes; it does not open registration. The registration resolver continues to enforce a separate fail-closed decision.

## Configuration

The administrator interface edits event identity, dates, organizer, description, venue, and the typed competition configuration introduced in Phase 9.2.1. Fee and unlimited-capacity values follow the owner-approved 2027 policy. Nullable minimum/leader/substitute/revision rules and the explicit duplicate policy remain unconfigured until confirmed. No consent, judging policy, or additional official schedule is fabricated.

When a competition has registrations, changes to event assignment and registration type/team/quota/deadline settings are rejected if they differ from the stored values. Competition event reassignment is also blocked by this check. Competition records with meaningful registration history cannot be unpublished. No hard-delete route is provided.

Competition readiness is computed through `RegistrationAvailability`, the same service used by participant operations and public CTA serialization. A published event/competition is not equivalent to an open registration. There is deliberately no override endpoint or activation flag that bypasses that service.

## Requirements, timelines, and announcements

Requirements use the existing document, declaration, and information enums. MIME types are limited to PDF, JPEG, and PNG, and technical upload limits are capped at 5 MB. Requirements referenced by documents are protected from incompatible changes; no delete operation is exposed. Administrators must not mark unapproved identity documents or declarations as required.

Timeline and announcement records are event-scoped. A competition-specific record must reference a competition from the same event. Announcement content is plain text in the UI and escaped by Vue. Draft and future announcements remain hidden through the existing public scopes.

## Remaining organizer decisions

The owner approved unlimited capacity, represented by null quota plus an explicit unlimited policy, and IDR 0 fees. Detailed team/eligibility rules, per-competition duplicate policy, opening/closing/revision deadlines, complete documents/declarations, privacy notice and guardian consent, and retention/deletion rules remain unresolved. Registration activation is therefore not production-ready.
