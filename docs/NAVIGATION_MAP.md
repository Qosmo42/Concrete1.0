# Navigation Map

Phase 9.0.1 route and destination inventory. Public pages use `PublicLayout`; participant and administrator pages retain their protected layouts and route middleware.

## Public navigation

| Label               | Route / URL                                    | Page component                | Access                                                             | Status                                          |
| ------------------- | ---------------------------------------------- | ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------------- |
| Beranda             | `home` · `/`                                   | `public/Home`                 | Public                                                             | Complete; previews link to dedicated pages      |
| Tentang             | `about` · `/about`                             | `public/About`                | Public                                                             | Added                                           |
| Perlombaan          | `competitions.index` · `/competitions`         | `public/competitions/Index`   | Public                                                             | Complete; latest published event only           |
| Detail perlombaan   | `competitions.show` · `/competitions/{slug}`   | `public/competitions/Show`    | Public                                                             | Complete; published competitions only           |
| Timeline            | `timeline.index` · `/timeline`                 | `public/timeline/Index`       | Public                                                             | Complete; publication-scoped                    |
| Pengumuman          | `announcements.index` · `/announcements`       | `public/announcements/Index`  | Public                                                             | Complete; reached publications only             |
| Detail pengumuman   | `announcements.show` · `/announcements/{slug}` | `public/announcements/Show`   | Public                                                             | Complete; unpublished/future records return 404 |
| FAQ                 | `faq` · `/faq`                                 | `public/Faq`                  | Public                                                             | Added; unresolved rules are pending             |
| Kontak              | `contact` · `/contact`                         | `public/Contact`              | Public                                                             | Added; no unverified channel is shown           |
| Masuk / Daftar Akun | Fortify routes                                 | `auth/Login`, `auth/Register` | Public; registration creates participant role                      | Existing                                        |
| Dashboard           | `/dashboard` or `/admin`                       | Participant/Admin pages       | Role-aware destination; server authorization remains authoritative | Existing                                        |

Homepage About and FAQ sections remain previews and link to `/about` and `/faq`. The public competition CTA is shown only when the existing availability resolver allows registration; registration remains fail-closed.

## Participant navigation

All participant routes below require `auth`, `verified`, and `role:participant`; nested registration resources remain owner-scoped.

| Label              | URL / route                            | Page                               | Status                                                 |
| ------------------ | -------------------------------------- | ---------------------------------- | ------------------------------------------------------ |
| Dashboard          | `/dashboard`                           | `participant/Dashboard`            | Complete                                               |
| Pendaftaran Saya   | `/registrations`                       | `participant/registrations/Index`  | Complete                                               |
| Detail pendaftaran | `/registrations/{registration}`        | `participant/registrations/Show`   | Complete; owner only                                   |
| Form / lanjutkan   | `/registrations/{registration}/edit`   | `participant/registrations/Edit`   | Complete; policy/status/availability constrained       |
| Tinjau pendaftaran | `/registrations/{registration}/review` | `participant/registrations/Review` | Complete; submission validates server-side             |
| Perlombaan         | `/competitions`                        | `public/competitions/Index`        | Shared public page                                     |
| Jadwal kegiatan    | `/timeline`                            | `public/timeline/Index`            | Shared public page                                     |
| Pengumuman         | `/announcements`                       | `public/announcements/Index`       | Shared public page                                     |
| Profil             | `/settings/profile`                    | `settings/Profile`                 | Existing shared settings; authenticated/verified       |
| Keamanan           | `/settings/security`                   | `settings/Security`                | Existing shared settings; Fortify protections retained |
| Kembali ke website | `/`                                    | `public/Home`                      | Complete                                               |
| Keluar             | POST logout                            | Fortify logout                     | CSRF-protected mutation                                |

## Administrator navigation

Every `/admin` route requires `auth`, `verified`, `role:admin`, and `admin.2fa`.

| Label                 | URL / route                           | Page                        | Status                                                                                 |
| --------------------- | ------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------- |
| Ringkasan             | `/admin` · `admin.dashboard`          | `admin/Dashboard`           | Complete                                                                               |
| Edisi event           | `/admin/events`                       | `admin/events/Index`        | Complete                                                                               |
| Perlombaan            | `/admin/competitions`                 | `admin/competitions/Index`  | Complete                                                                               |
| Persyaratan           | `/admin/requirements`                 | `admin/requirements/Index`  | Complete                                                                               |
| Jadwal kegiatan       | `/admin/timelines`                    | `admin/timelines/Index`     | Complete                                                                               |
| Pengumuman            | `/admin/announcements`                | `admin/announcements/Index` | Complete                                                                               |
| Pendaftaran / antrean | `/admin/registrations`                | `admin/registrations/Index` | Complete listing/filtering; review mutations intentionally blocked pending quota rules |
| Detail verifikasi     | `/admin/registrations/{registration}` | `admin/registrations/Show`  | Read-only detail; authorized private document downloads                                |
| Aktivitas admin       | `/admin/activity`                     | `admin/activity/Index`      | Complete; protected audit list                                                         |
| Profil                | `/settings/profile`                   | `settings/Profile`          | Shared settings; admin authentication retained                                         |
| Keamanan              | `/settings/security`                  | `settings/Security`         | Shared settings; mandatory admin 2FA enrollment retained                               |
| Kembali ke website    | `/`                                   | `public/Home`               | Complete                                                                               |
| Keluar                | POST logout                           | Fortify logout              | CSRF-protected mutation                                                                |

There is no separate verification-queue URL: the registration listing supports `status=submitted`, and the dashboard links to that filter. Approval, revision, and rejection endpoints currently reject state changes until organizer-approved quota and status-counting policies exist. Their presence does not imply enabled review.

## Navigation behavior

- Desktop and mobile public nav share the same route list; current-page styling covers competition and announcement detail routes.
- Mobile public navigation closes after Inertia navigation and supports Escape.
- Participant and administrator mobile links close the menu after navigation and mark the current route.
- Skip-to-content links remain available in public, participant, and administrator layouts.
- Fragment links are reserved for skip links and in-page form steps; no `href="#"` placeholder navigation was found.
