# Participant Dashboard

## Phase 9.4 presentation update

Dashboard headings and registration labels are friendlier and consistent with `resources/js/lib/registrationStatus.ts`. Upload presentation communicates permitted formats, maximum size, progress, resume, and security inspection without changing the upload lifecycle. Browser E2E remains pending; see `docs/UI_UX_REDESIGN.md`.

## Phase 9.1 schedule integration

The dashboard shows published upcoming schedule entries for the latest published event, including competition-specific entries only when their competition is published. Serialization includes `dateOnly` so date-only events do not display a fabricated time. Competition-specific entries link to the existing public competition detail route. No placeholder results or announcements are created, and Open Submission does not open website registration.

## Architecture and access

`GET /dashboard` keeps the Starter Kit route name and is handled by `Participant\DashboardController`. The route requires `auth`, `verified`, and `role:participant`. Registration list/detail/edit/review and private-document routes reuse the Phase 5 controllers and ownership policies; no second registration workflow was added.

The controller queries the authenticated participant's records only. Registration summaries use one grouped status-count query across all event editions. The dashboard shows at most five recently updated registrations and at most five actionable draft/revision records. DTOs explicitly serialize fields required by the UI; no full model, reviewer identity, internal review data, file path, document body, or unrelated participant record is exposed.

## Dashboard data

- Summary counts include all owned registrations across editions and include every `RegistrationStatus` value. Cards display total, draft, submitted, revision required, approved, rejected, and withdrawn counts.
- Action-required records are selected separately from recent registrations so an older draft/revision is not hidden by newer submitted records. An edit link appears only when status and the shared `RegistrationAvailability` service both permit it. Block reasons are displayed as text.
- Recent registration cards link to the existing owner-authorized detail route. The full registration list remains available at `/registrations`.
- Published upcoming schedules and reached published announcements are selected from the latest publicly visible event. Event-wide entries and entries for publicly visible competitions are included; draft competition content and future/unpublished announcements are excluded. Each list is bounded to five schedules and three announcements.
- There is no in-app notification history or unread count. Phase 5 sends an email notification after submission; delivery depends on configured mail transport.

## Registration status and detail

`resources/js/lib/registrationStatus.ts` centralizes user-facing labels and semantic tones. The detail page displays only known current state, submission time, participant-owned member data, configured requirement completion, private document metadata, and revision notes when status is `revision_required`. It does not display reviewer identity or internal notes for other statuses. The progress component derives only from current status and known `submitted_at`; it does not invent transition timestamps.

Document download links use the existing authorized participant route, not a public storage URL. Filenames, size, requirement name, and upload timestamp are serialized; private paths and contents are not.

## Availability and limitations

The dashboard and registration list call the same Phase 5 availability resolver. They do not create, publish, or activate competitions. Current organizer decisions about quota semantics, duplicate entries, official competition rules, required declarations, and privacy/retention remain unresolved, so the resolver continues to fail closed and hides continuation/resubmission actions. Public competition detail remains the canonical entry point if a competition later becomes available.

The dashboard has no charts, fabricated counts, fake notifications, or local-storage participant data. If there is no public event or no public schedule/announcement, it displays an empty state and links to the corresponding public page.

## Layout, responsive behavior, and accessibility

`ParticipantLayout` provides a branded desktop sidebar, responsive mobile navigation, active page state, account/profile and logout links, a skip-to-content link, page title, and accessible flash status. Settings pages use the shared app shell; its sidebar now displays participant links and the PLAI wordmark for participant accounts, while admin navigation remains separate.

Status badges include text as well as color. Forms and links retain visible focus behavior from the shared design tokens. Schedule/announcement text is escaped by Vue interpolation. No browser viewport or assistive-technology audit is claimed until performed in an actual browser.

## Verification

The dashboard feature tests cover access control, owner-only summary counts, empty states, published schedule and announcement filtering, and revision-note visibility. Run `php artisan test --filter=ParticipantDashboardTest` and the full `php artisan test` against the isolated `plai_collectiva_test` database. Browser smoke testing should use synthetic participants and must not publish a competition merely to produce dashboard data.

# Administrator status updates

Phase 7 review transitions update the same registration status fields used by this dashboard. Revision instructions are rendered only for `revision_required`; rejection notes remain internal under the current participant serializer. Dashboard routes continue to scope all registration data to the authenticated participant.

# Navigation completion note

The participant information links resolve to shared published public pages for competitions, timeline, and announcements. Protected registration, profile, and security destinations remain participant-role/verification guarded; registration availability and document ownership rules are unchanged. See [Navigation Map](NAVIGATION_MAP.md).


## Phase 9.8.7

The participant overview uses actual registration summaries. Registration detail now receives its participant-visible status history and the editor indicates the active in-page section.
