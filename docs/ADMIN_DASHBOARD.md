# Administrator Dashboard

The **Sponsor & Partner** destination at `/admin/partners` manages edition-specific categories and logos. The same administrator middleware and confirmed-2FA event policy guard its mutations and private previews. See [partner management](SPONSOR_PARTNER_MANAGEMENT.md).

## Phase 9.4 presentation update

The dashboard favors a softer panel hierarchy and direct Indonesian labels. Registration status filters use the shared presentation mapping; underlying filter values and admin authorization are unchanged. See `docs/UI_UX_REDESIGN.md`.

## Access and routes

Every route in `routes/admin.php` uses `auth`, `verified`, `role:admin`, and `admin.2fa`. The last middleware redirects an administrator who has not completed Fortify two-factor confirmation to the shared security settings. Those security enrollment routes remain outside the admin business route group.

The admin dashboard is `GET /admin` (`admin.dashboard`). Management routes cover events, competitions, requirements, registrations, timelines, announcements, and activity. Controllers use explicit Inertia data and Laravel policies; no participant dashboard route grants management access.

## Dashboard metrics

The dashboard selects the latest event edition by default and supports an event selector. Registration totals are grouped by the actual `RegistrationStatus` values and scoped through the selected event's competitions. Competition and submitted-review counts use the same event scope. Timeline previews are bounded to five future entries. Recent audit entries are bounded to eight. Zero values are returned when no event or records exist.

Competition readiness is displayed using the shared `RegistrationAvailability` resolver. Event/competition publication is distinct from registration availability. Phase 9.2.1 confirms IDR 0 and unlimited capacity; registration still fails closed while duplicate policy, activation dates, declaration/consent, and privacy decisions remain unresolved.

## Layout and modules

`AdminLayout.vue` provides distinct responsive admin navigation, mobile menu, active route indication, user security link, logout, skip link, and flash status. Management screens use server pagination and event/competition scoping. Registration lists support validated filters and bounded search; detail props exclude secrets and internal filesystem paths. Private documents are attachment downloads guarded by registration and document policies and audited.

Events and competitions can be created in draft, edited, and published/unpublished using existing lifecycle values. Competition rules already represented by the schema can be configured, but unresolved organizer rules are not inferred. Rules that affect existing registrations are blocked from incompatible edits. Requirements allow only PDF/JPEG/PNG MIME configuration and are not deleted through the UI. Timelines and announcements can be created and edited; announcement text uses escaped Vue rendering and existing public publication scopes.

Registration queue and detail views are implemented. Submitted-state approval/rejection is available for explicit unlimited-capacity competitions and is row-locked, status-history tracked, and audited. Revision requests require a configured future deadline. The detail page does not expose review actions for unsupported states.

## Limitations

There is no CSV export or review outcome notification in this phase. There is no guidebook upload UI, hard-delete workflow, or registration-activation override. Registration stays closed through the authoritative availability service. The additive admin audit table is operational application logging, not tamper-proof against database administrators; retention is not configured. The audit migration has not been applied automatically by this implementation.

No browser or assistive-technology audit is claimed until run in a connected browser. The admin layout follows the existing neo-brutalist design tokens and mobile-first patterns.

# Navigation completion note

All administrator sidebar links map to existing `/admin` pages or shared profile/security settings. The registration listing can be filtered to submitted entries; review mutations enforce the explicit unlimited-capacity policy and valid state transitions. All administrative business routes retain mandatory confirmed 2FA. See [Navigation Map](NAVIGATION_MAP.md).


## Phase 9.8.7

The dashboard presents the selected edition and actual registration counts in a compact responsive summary. Mobile navigation supports scrolling and active page labels.
