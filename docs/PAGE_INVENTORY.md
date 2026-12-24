# Page Inventory

## Added in Phase 9.0.1

| Page                                    | Route      | Purpose / content                                                                                                                                                                     |
| --------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resources/js/pages/public/About.vue`   | `/about`   | Event purpose, confirmed organizer, four confirmed categories, and competition CTA. No institutional achievements or unverified claims.                                               |
| `resources/js/pages/public/Faq.vue`     | `/faq`     | Keyboard-accessible native disclosure sections covering general information, accounts, registration, competitions, documents, and verification. Unresolved rules are labeled pending. |
| `resources/js/pages/public/Contact.vue` | `/contact` | Organizer identity, published venue only, and useful FAQ/announcement links. No fabricated phone, email, social account, or nonfunctional form.                                       |

## Existing pages preserved and improved

- `public/Home`: retained as homepage with previews; About and FAQ entry points now link to their dedicated pages.
- `public/competitions/Index`: database-driven public catalog and safe prelaunch state retained.
- `public/competitions/Show`: adds competition-scoped schedule and links to related public competitions; registration availability stays with the existing resolver.
- `public/timeline/Index`: preserves publication filtering and presents date-derived upcoming/ongoing/completed labels where dates support them.
- `public/announcements/Index` and `public/announcements/Show`: publication filters, scoped slugs, escaped content, and existing back navigation preserved.
- Participant dashboard, registration listing/detail/edit/review, profile, and security pages retain route guards and ownership checks.
- Administrator dashboard, event/competition/requirement/content/registration/activity pages retain 2FA middleware; review mutations remain deliberately blocked.

## Shared components

- Reused `PublicLayout`, `PublicNavbar`, `PublicFooter`, `SectionHeading`, `CompetitionCard`, `TimelineItem`, and existing design tokens.
- Added no dependency or component solely for the new pages.
- Public navigation highlights exact and nested destinations with `aria-current="page"`.

## Remaining content requirements

Official event dates, venue (unless present in the published event row), competition rules, registration period, team sizes, quotas, required documents, contact channels, institutional profile material, social accounts, and approved FAQ answers must come from the organizer before publication. Registration remains unavailable until existing backend readiness policies are satisfied.

## Intentionally unavailable

- No registration CTA when the registration resolver says unavailable.
- No unimplemented contact form or invented contact channels.
- Administrator approve/revise/reject actions remain unavailable until quota and status transition rules are approved and enforced.
- Unpublished events, competitions, schedules, and announcements remain hidden.
