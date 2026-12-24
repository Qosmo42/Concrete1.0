# Public Website

The [Phase 9.6 landing page](LANDING_PAGE_DESIGN.md) integrates the existing public data with original illustrations, eligibility, a registration guide, an approved gallery slot and an event-scoped partnership showcase. Empty gallery, schedule, news and partner sections are omitted. Partner navigation is offered on the homepage when the section is present.

## Phase 9.4 presentation update

Public page headings and supporting copy use concise Indonesian and an editorial event-campaign rhythm. Public routes continue to use approved publication scopes; no dates, contact information, event claims, or registration availability were added. See `docs/UI_UX_REDESIGN.md` for changes and the browser verification limitation.

## Phase 9.1 official content

The 2027 event, competitions, and schedule reuse existing database models and publication scopes. See `OFFICIAL_EVENT_INFORMATION.md` and `EVENT_SOURCE_DISCREPANCIES.md` for source reconciliation. Date-only schedule items are stored at midnight in Asia/Jakarta and serialized with a `dateOnly` flag; the UI suppresses their storage time. The timed opening ceremony is 08:00–10:45 WIB, as stated in the proposal master schedule. Open Submission is a timeline milestone only; it does not activate participant registration. Draft information remains hidden until authorized publication.

## Architecture and routes

The public site is a Laravel controller and Inertia/Vue application inside the existing modular monolith. `PublicWebsiteController` serves:

| Route                                              | Page                         | Public data                                                                                                  |
| -------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /` (`home`)                                   | `public/Home`                | Latest public event, public competitions, schedule, announcements; safe category previews before publication |
| `GET /about` (`about`)                             | `public/About`               | Approved event purpose, organizer identity, and confirmed category previews                                  |
| `GET /faq` (`faq`)                                 | `public/Faq`                 | Reviewed static answers; unresolved rules explicitly marked pending                                          |
| `GET /contact` (`contact`)                         | `public/Contact`             | Organizer identity and venue only when available in a published event                                        |
| `GET /competitions` (`competitions.index`)         | `public/competitions/Index`  | Published competitions for the latest public event                                                           |
| `GET /competitions/{slug}` (`competitions.show`)   | `public/competitions/Show`   | Published competition, its scoped schedule, and related published competitions within that event             |
| `GET /timeline` (`timeline.index`)                 | `public/timeline/Index`      | Public event-wide and published-competition milestones                                                       |
| `GET /announcements` (`announcements.index`)       | `public/announcements/Index` | Published, reached announcements for that event                                                              |
| `GET /announcements/{slug}` (`announcements.show`) | `public/announcements/Show`  | Published announcement resolved within that public event                                                     |

`activeEvent()` selects the highest-year event satisfying the existing `publiclyVisible` model scope; event id breaks year ties deterministically. Draft, archived, and future-published events are excluded. If no public event exists, listing and landing pages render a branded pre-launch/empty state; detail URLs return 404. No event or competition is published by this code.

## Public data and privacy

Queries select only fields used by public pages, order by configured sort order/name or chronological/publication time, and eager load only public competition labels. Competition and announcement slugs are scoped to the selected event. Draft competitions are hidden from direct slug access. Competition-linked timelines and announcements are shown only when their competition is public. Announcement content is rendered as escaped text, never through `v-html`.

Registration, member, and document models are not queried or returned to public pages. The Phase 5 availability resolver supplies public status and a safe reason; it remains fail-closed while quota counting, duplicate rules, and required declaration handling remain unconfirmed. A registration start link is returned only if the resolver explicitly reports availability. A guidebook link is returned only for a relative path that exists on the configured public storage disk; private participant documents are not exposed.

The homepage may show four non-actionable category previews while no public competition records are available. They are based on the confirmed event categories and link to no draft records. Listing pages do not turn previews into records or detail links.

## Components and layout

`PublicLayout` provides a skip link, responsive `PublicNavbar`, page content, and `PublicFooter`. Public navigation uses dedicated About, FAQ, and Contact pages; homepage sections remain previews. Shared presentation components include `BrandWordmark`, `BrutalButton`, `SectionHeading`, `CompetitionCard`, `RegistrationStatus`, `TimelineItem`, `AnnouncementCard`, and `EmptyState`. `resources/css/app.css` owns the shared palette-derived brutalist styles and reduced-motion behavior.

The user supplied the transparent PLAI logo, now stored at `public/images/plai-logo.png` and paired with the COLLECTIVA wordmark. No official event artwork was present in project assets; the Laravel starter mark is not used as public branding.

## SEO and limits

Public pages render title, description, canonical, Open Graph, and robots metadata. Pre-launch pages without a public event use `noindex,follow`; authenticated app and authentication layouts use `noindex,nofollow`. Canonical URLs use Laravel's current configured origin, so production `APP_URL` must be set to the approved domain. The current Inertia client rendering is not pre-rendered for crawlers; social preview and indexing quality should be checked on the production hosting setup. No sitemap or analytics service is added.

Registration starts are connected to the protected Phase 5 flow only when available; the current unconfigured event has no active registration CTA. Competition scoring and payment are absent. No browser dimensions/Lighthouse score is reported until measured in an actual browser.


## Phase 9.8.7

The homepage displays the owner-supplied mascot image, optimized locally as WebP with descriptive alternative text.
