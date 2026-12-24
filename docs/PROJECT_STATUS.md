# Current release closure — 2026-12-13

## Final release preparation — 15 December 2026

The operator confirmed manual Firefox **PASS** for usable Filament Admin and Participant panels and authentication redirect. The production image, isolated Docker rehearsal with live ClamAV, full 345-test/2,575-assertion regression, PHP and frontend checks, and 104-entry production asset build passed locally. A source-only recovery archive was prepared without a commit. Legacy cleanup and `/admin`/`/dashboard` Filament consolidation remain gated by a live browser document upload and operator review of that archive; production activation remains NO-GO. See [Filament migration status](FILAMENT_MIGRATION_STATUS.md) and [production readiness](PRODUCTION_READINESS.md).

For the latest source, test and production-gate evidence, see `docs/PRODUCTION_READINESS_AUDIT.md`. The dated sections below are historical snapshots.

The campus VPS is now the sole production target; NETISH inventory and commands are historical. The operator reports real PHANTOM Google Workspace SMTP authentication and inbox delivery, and real Google OAuth login through loopback. These do not verify VPS SMTP, the production OAuth callback, OAuth onboarding or transactional mail workflows. The supplied Privacy Policy and Terms remain Draft v1.0. Real registration remains closed pending legal, child-data, target-service and separate activation checks. Source release review is authorized; production deployment and database operations are not.

## Historical local synthetic registration verification and production activation path

The operator approved synthetic registration testing on PHANTOM's local `plai_collectiva` database. The 2027 event and four competitions are published locally, while historical 2026 remains draft. The local site at `127.0.0.1:8000` now exposes account registration and all four competition start links under `LOCAL_SYNTHETIC_REGISTRATION_ENABLED=true`. The mode requires `APP_ENV=local`, hostname `phantom`, exact PostgreSQL database/role/server identity and a loopback HTTP host and peer. It uses private synthetic policy and terms files outside Git. Production approval flags, event privacy approval, competition registration flags and requirements confirmation remain false. Requests addressed to the production hostname receive HTTP 404 for `/register`, and the public timeline reports registration unavailable. No real participant data has been used.

The source now provides separately audited admin actions to record approved 2027 policy readiness and to activate or deactivate each competition after all standard readiness checks pass. These actions require the existing administrator role and confirmed 2FA. They have **not** been executed on production. Google OAuth is implemented and mock-tested, but PHANTOM's effective environment currently lacks all three Google OAuth variables, so a live local provider callback remains unverified. Local mail transport is `log`; it does not prove email delivery. Campus policy approval for child-data processing, finalized competition requirements, production SMTP, Google configuration, production backup/restore and NETISH smoke checks remain activation blockers. The timeline calendar and public return-home control are included in the pushed release candidate branch.

Latest automated run: 230 Pest tests, 1,657 assertions on isolated PostgreSQL `plai_collectiva_test`; PHPStan, Pint, TypeScript and frontend checks passed. The production frontend compiled, but the combined build command initially rejected an existing local `public/hot` file. That generated HMR marker was removed; the asset checker then passed with 101 Vite entries and local fonts. A browser UI session was unavailable; local HTTP/Inertia routes were checked. The sections below retain older observations and must not be read as current local database status.

The baseline before this release closure is `2865d09c18e2127e4175e77494212adaa02c9688` on `feat/official-2027-event-information`. Resolve the final approved revision with `git rev-parse HEAD` on this branch and verify the remote tracking ref before deployment. Google OAuth remains; GitHub routes and buttons are disabled without deleting historical identity records. Registration dates are 2026-12-10 00:00 inclusive through 2027-01-10 00:00 exclusive, Asia/Jakarta, in the official definitions and availability resolver. Public privacy and terms pages show clearly marked drafts until operator-managed, checksum-matching approved texts are configured. New account creation records separate versioned privacy and terms acceptances. Registration stays closed pending campus-approved child-data consent procedure, approved texts, and lifecycle retention procedure. NETISH deployment may proceed separately with registration disabled after its own infrastructure and database gates.

The final operator timeline is integrated through the existing 14 `sync_key` records. Online PLAITHON technical meeting on 12 January remains official by explicit operator confirmation, alongside PLAI CLASH and PLAI SONIC. Unconfirmed rooms, additional locations and hours were removed. Public homepage, detail pages, timeline and participant schedule read edition-scoped database records. A public `/timeline/calendar.ics` feed uses the same publication scope, stable timeline IDs and all-day events for dates without an approved hour. Manual admin edits are reflected in the feed and remain protected from silent synchronization overwrite. The timeline page uses an alternating desktop layout and a single-column mobile layout with reduced-motion-aware reveal; browser viewport verification remains pending.

Current Phantom verification: 224 Pest tests/1,604 assertions on isolated `plai_collectiva_test`; PHPStan 0 errors; Pint, Vite+ format/lint and TypeScript passed; production build and Vite asset check passed with 91 manifest entries after the timeline UI change; Composer and npm production audits reported no advisories before this timeline-only change. Submission and admin status notifications queue after commit; actual SMTP delivery remains unverified. No browser or real Google/SMTP end-to-end verification was performed. A sanitized production artifact still requires assembly and verification from the approved Git revision. The older historical sections below are retained as historical evidence.

# Project Status

Historical release snapshot: the dated sections below preserve earlier observations and may describe older branch and database states. Use the current closure section above and `git rev-parse HEAD` for the active release candidate. No production operation has been executed.

## Rehearsal provisioning correction (2026-12-13)

The operator created the dedicated `collectiva_prod_rehearsal` role, both approved rehearsal databases and protected evidence directories. A pasted interactive `\password` command initially consumed the database SQL; the operator subsequently ran separate `CREATE DATABASE` and `REVOKE` commands and verified connections to both. Codex's read-only catalog query confirms the role has LOGIN, NOINHERIT and all high-privilege flags false, and both databases are owned by it. The six evidence directories are `root:partrick 0750`; inspected ACLs have no extra entries and the tree has no symlinks. Codex did not create or modify databases. Positive rehearsal awaits explicit runtime-access checks and a credential file outside the repository, without transmitting the password in chat. See `docs/PRODUCTION_SYNC_REHEARSAL.md`.

An isolated application copy was created under `/tmp/plai-prod-rehearsal-app-20261213` with private synthetic storage and a mode-0600 `.env` template. No developer environment, organizer presentation or participant document was copied. The database password remains a placeholder and no migration or sync command has been run on the copy. Its release fingerprint is rehearsal-only, not a Git commit SHA.

## Phase 9.10.2 operator-provisioned rehearsal preparation (2026-12-12)

The Phase 9.10/9.10.1 working tree remains uncommitted on `feat/official-2027-event-information` at `fc42c98e3c22abc4806bc62ceb7ae1190ab8b1ea`. Production synchronization now additionally requires a protected cached configuration and release-revision file, checks the applying UID differs from the configured runtime UID, and inspects ownership, permissions, sticky directories and symlink safety along trusted evidence paths. A focused guard test passed 4 tests/29 assertions after this change; PHPStan, Pint and frontend formatting/lint passed. No production-like positive rehearsal or independent-process concurrency run has occurred.

The operator approved provisioning two new synthetic PostgreSQL rehearsal databases and one dedicated role on Phantom, but will execute privileged creation manually. Read-only catalog checks found the names unused on the observed local PostgreSQL 18.7 cluster. Exact commands, the `root:partrick` evidence ownership matrix, UID/GID requirements, recovery boundaries and the post-provision execution plan are in `docs/PRODUCTION_SYNC_REHEARSAL.md`. Codex is waiting for operator confirmation before any rehearsal migration, backup, restore or apply. NETISH version inventory is recorded in `docs/NETISH_INFRASTRUCTURE.md`; Node 20.19.2 is incompatible with the locked Vite+ build engine and requires a compatible isolated builder or independently verified frontend assets. No commit, push, production operation or local-development migration was performed.

## Phase 9.10.1 release candidate continuation (2026-12-12)

The Phase 9.10 working tree was preserved on `feat/official-2027-event-information` at `fc42c98`; no other local writer was observed. A production-only synchronization guard is now opt-in and binds a protected permit to the exact PostgreSQL target, runtime UID, full release revision, fresh backup, isolated restore, current plan and one-use audit nonce. The command retains its testing and local guards, advisory transaction lock, stale-plan check and atomic audit. The positive production authorization path is **not verified**: NETISH identity and an isolated production-like rehearsal database are unavailable. Production apply remains disabled and unapproved.

The unapproved personal contact entries were removed from source configuration. The contact page retains organizer information and FAQ/announcement fallback, and a regression test confirms that even an enabled publication flag exposes no unapproved contacts. The production environment example now uses placeholders for the unknown database and role. Lockfile inspection found that Symfony 8.2 packages require PHP **>=8.4.1**, despite the broader `composer.json` constraint; NETISH compatibility is unverified.

Read-only local identity: PostgreSQL `plai_collectiva` at `127.0.0.1/32:5432`, role `collectiva`; 11 migrations ran and four remain pending. The local migration and synchronization checkpoints are separate and have not been approved or executed. Phase 9.10.1 focused Pest passed 22 tests/167 assertions; the final full run passed **203 tests/1,485 assertions**. Other checks are recorded in `docs/TESTING_REPORT.md`. Interactive browser/Chromium tooling was unavailable. No production artifact, commit, push or NETISH deployment exists for these changes.

## Phase 9.10 application recovery and release candidate (2026-12-12)

Codex resumed application ownership on `feat/official-2027-event-information` at `fc42c98`. The initial working tree was clean and matched its remote tracking ref; no concurrent local writer was observed. The latest agent work was preserved. The approved private 16-slide Grand Design presentation was checked against the 2027 seeder: the four competition dates, registration calendar dates, roster sizes, finalist counts, slogan and SONIC judging stages align. The public calendar closes on 10 January 2027; exact operational closing hour remains unset. Source discrepancy documentation was corrected accordingly.

Application-side release work adds a read-only sanitized artifact checker, a runtime requirements report, a NETISH deployment contract and an explicit pending infrastructure evidence record. No non-test migration, synchronization apply, publication, registration activation, NETISH deployment, service change or Git push was performed. The local database still has four pending additive migrations; production synchronization apply is deliberately unsupported by the current local-only guard.

Current verification: isolated PostgreSQL full Pest suite **200 passed / 1,461 assertions**; PHPStan, Pint on changed PHP, frontend format/lint, Vue TypeScript, production build (90 Vite entries), Composer advisory audit and npm production advisory audit passed. An isolated synthetic release tree passed artifact validation and a `public/hot` variant was rejected. No new end-to-end browser session or NETISH inspection occurred in Phase 9.10; prior browser evidence is in `docs/evidence/task_c/`. See `docs/TESTING_REPORT.md`, `docs/RUNTIME_REQUIREMENTS.md`, and `docs/DEPLOYMENT_CONTRACT.md`.

Release gates: source is a **conditional candidate** pending final review and approved immutable revision; local migration needs a fresh backup/restore and separate approval; local synchronization needs migration plus a positive guard rehearsal and separate approval; production migration and synchronization need independent NETISH evidence and approvals; sanitized production artifact and private staging are unverified; public information beta is **NO-GO**; participant registration is **NO-GO** pending privacy, consent, retention and operational decisions.

### Current application inventory

| Area | Status | Evidence and limit |
| --- | --- | --- |
| Public website, homepage, competition pages, timeline, FAQ, announcement center, contact | Implemented and automated tests pass | `PublicWebsiteController`, public Inertia pages and current Pest suite; current Phase 9.10 browser run absent. Contact publication still requires operator review. |
| Fortify authentication, roles, admin 2FA, participant/admin dashboards | Implemented and automated tests pass | Auth, authorization, dashboard and admin feature tests; production SMTP and runtime unverified. |
| Registration drafts, members, teacher, submission, manual verification, revision, withdrawal | Implemented with launch gate | Registration actions/controllers and feature tests; real activation awaits organizer privacy, consent, retention and exact operational hours. |
| Event, competition, timeline, sponsor/partner and announcement administration | Implemented with pending migrations | Admin controllers/policies and tests; four additive migrations remain unapplied to local development and production. |
| Official 2027 records | Source verified, target data blocked | Private Grand Design and seeder agree; local database has no 2027 edition. Synchronization apply requires separate target approval. |
| Private documents, chunking, inspection and ClamAV integration | Implemented and automated tests pass | Document tests and historical upload evidence; NETISH scanner/resource readiness and production acceptance policy unverified. |
| Finalist selection | Requires organizer approval | Manual decision workflow is deliberately not active; no judging engine is in scope. |
| Deployment tooling and production configuration | Partial | Vite checker, new artifact checker and environment template exist; sanitized NETISH artifact, runtime and infrastructure evidence absent. |
| Automated testing and static analysis | Verified locally | 200/1,461 Pest, PHPStan, Pint, frontend checks, build and dependency audits pass on Phantom/test DB; production smoke and full browser matrix unverified. |

Phase 9.6 implements the [festival landing page](LANDING_PAGE_DESIGN.md) and [partner administration](SPONSOR_PARTNER_MANAGEMENT.md). The additive migration has been exercised only on the isolated PostgreSQL test database. No sponsors or photos were seeded. The Phase 9.5 release gates still apply. See [current verification](TESTING_REPORT.md).

## Current phase

Phase 9.5 — deployment preparation is **blocked before service installation/public exposure**. Host has 4 CPUs, 15 GiB RAM, 2.36–3.14 GiB available across observations, up to 16.2 GiB swap used, intermittent swap-in/out, and a healthy ClamAV container using about 986 MiB. Nginx/PHP-FPM are absent; ports 8080/8083 and active Cloudflared ownership are unverified. No production DB, SMTP, approved domain, rotated Tunnel token, or Access policy is ready. A private no-data release is staged with production Composer dependencies, valid Vite manifest, 64 routes and successful Composer platform checks; no `.env` or origin is present. Two focused proxy tests passed (4 assertions); full regression tests were not rerun. No system/DB/service/tunnel changes were made. See `docs/PRODUCTION_READINESS.md` and `docs/PRODUCTION_BETA.md`.

Phase 9.4 — UI/UX overhaul is implemented in public, authentication, participant, and administrator interfaces. The final automated suite passed 154 tests/917 assertions; TypeScript, production build, targeted frontend format/lint, Composer validation/platform requirements, Pint, PHPStan, route listing, and migration status passed. Full-repository `npm run check` still reports formatting issues in three historical Phase 9.3.6 evidence files; they were left unchanged. Browser review was unavailable. Registration and production activation remain disabled. See `docs/UI_UX_REDESIGN.md` and `docs/UX_WRITING_GUIDELINES.md`.

Phase 9.3.6 — Resource Optimization & Final Upload Verification is **partially verified**. The suite passed 154 tests/917 assertions in 19.896 seconds; frontend, Composer, Pint, PHPStan, route and local migration-status gates passed. The code streams chunk persistence, assembly, hashing and scanner transfer. Current private ClamAV is healthy with fresh signatures. New large-file/concurrency benchmarks were withheld because host swap use was approximately 14.75 GB and previous 100 MiB scanning crossed the 2 GiB available-memory safety floor. Browser tools and an isolated PLAI PHP-FPM/reverse-proxy runtime were unavailable. The operator document policy remains draft. Registration and production activation stay disabled. See `docs/PHASE_9_3_6_VERIFICATION_REPORT.md` and sanitized [evidence](evidence/phase_9_3_6/).

### Phase 9.3 verification status

- PHPUnit is explicitly pinned to isolated `plai_collectiva_test`; the full suite passed in this phase.
- Read-only `migrate:status` against sanitized verified local identity (`plai_collectiva`, loopback, `local`) reports the additive document lifecycle migration `Ran`; no migration was applied this phase.
- Public/private document behavior and fail-closed scanning remain in source. Do not treat clean scanning as a guarantee of absence of all malicious content.
- Outstanding: safe 100/250/500 MiB remeasurement, concurrency stages, browser recovery E2E, isolated FPM/proxy effective limits, explicit operator policy approval, production storage/backup/monitoring and organizer privacy/consent/retention approvals.

Phase 9.2.1 — Competition Business Rules Finalization is implemented and locally verified. The developer reports that the additive migration and 2027 business-rules seeder completed successfully and all tests passed after correcting the database-seeder test to check 2026 and 2027 editions separately. The earlier run showed 131 tests; the final assertion count was not supplied. Static checks (Pint, PHPStan 0 errors, frontend check 143 formatted/97 linted, TypeScript, build, Composer validation/platform requirements, and 56-route listing) passed. Browser verification remains outstanding. Registration and finalist selection remain off. Application-layer encryption of sensitive identifiers is not implemented; encrypted database/storage volumes and backups must be verified before production data collection. This phase verification does not establish production readiness. See `docs/PHASE_9_2_1_IMPLEMENTATION_REPORT.md`.

Phase 9.1 — Official Event Information Integration is implemented in source and awaits local database-backed and browser verification. It adds an idempotent draft-only 2027 event information seeder, date-only timeline serialization, competition date cards, participant schedule links, official FAQ/home copy, source discrepancy documentation, and focused regression tests. `php artisan route:list` passed (56 routes); Composer validation/platform checks, Pint, PHPStan (0 errors), frontend lint/format (135 formatted files, 97 linted), TypeScript, and production build passed. `php artisan test` discovered 126 tests: 2 passed (6 assertions) and 124 failed during PostgreSQL setup because `127.0.0.1:5432` refused the isolated `plai_collectiva_test` connection; no database-backed assertion ran. No database migration, development seeding, publication, or registration activation was performed. Browser verification is unavailable. Organizer confirmation remains required for the closing date and complete registration/privacy rules. See `docs/PHASE_9_1_IMPLEMENTATION_REPORT.md`.

Phase 9.0.1 — Navigation & Page Completion is implemented. Three dedicated public pages (`/about`, `/faq`, `/contact`) were added; public navigation and footer now target dedicated destinations; competition detail pages include competition-scoped schedules and related published competitions; timelines show date-derived state labels. Participant and administrator navigation was audited and retained with existing middleware. Real competition registration and admin review transitions remain blocked by unresolved organizer rules.

Phase 9.0.1 verification in this workspace: `php artisan route:list --except-vendor` listed 56 routes including the new public routes. `npm run build`, `npm run types:check`, and `npm run check` passed; the final lint/format check covered 132 formatted files and 97 linted files. Pint passed and PHPStan passed with zero errors. `php artisan test` discovered 124 tests: 2 passed (6 assertions) and 122 errored during database setup because PostgreSQL at `127.0.0.1:5432` refused the isolated `plai_collectiva_test` connection; no database-backed assertion ran. Browser surface inventory returned no connected browser/apps. No database migrations or Git commands were run.

The application is not production-ready: registration and review remain fail-closed pending organizer rules and privacy decisions; full database-backed tests and browser verification must be rerun locally.

## Phase 8 status (previous)

Phase 8 — Testing, Security Hardening & Production Readiness Audit is in progress. Phase 7 provides an administrator management foundation. Phase 9.2.1 resolves registration capacity as unlimited; submitted registration approval/rejection can now proceed under that explicit policy, while revision still needs a configured deadline. This does not activate registration or resolve privacy/consent requirements. The developer reports the audit migration was applied locally. This execution environment cannot connect to PostgreSQL, so full database-backed verification must be rerun locally.

## Phase 8 audit status

- Added app-wide browser security headers (`nosniff`, `DENY`, strict-origin referrer policy, restricted camera/microphone/geolocation) and HSTS only for HTTPS production requests. Two isolated unit tests pass (6 assertions).
- Changed `.env.example` to default `APP_DEBUG=false`; the existing `.env` was not read or modified.
- Reduced administrator registration queue Inertia props to the small set of fields shown in the queue and added a DB-backed regression test. That test awaits local rerun.
- Added explicit private/no-store and nosniff headers to participant document downloads.
- Static review found no request-derived raw SQL fragments or public participant-document URL. The only Vue `v-html` is for the Fortify-generated QR SVG; CSP enforcement is deferred until browser regression testing is available.
- Production launch remains **no-go**: admin review and real registration are blocked by unresolved organizer rules/privacy decisions; full DB tests, browser checks, independent PostgreSQL concurrency tests, dependency advisory feeds, and restore test remain outstanding.
- Composer and npm advisory feeds were inaccessible due DNS/network failure; no dependencies changed.
- Current `php artisan test`: Pest reports 121 tests, 2 passed and 119 database-setup errors, 6 assertions total. The 2 isolated security-header unit tests pass; the rest cannot connect to `plai_collectiva_test` at `127.0.0.1:5432`. `php artisan test --list-tests` shows 119 test entries before Pest data-provider expansion.

## Phase 7 implementation (historical status; see Phase 9.2.1 for current review behavior)

- Added a responsive, role-separated admin layout and event-scoped dashboard. Metrics are grouped by actual registration status and selected event edition; readiness uses the existing Phase 5 `RegistrationAvailability` resolver.
- Added event edition creation/edit/publication controls, competition creation/edit/configuration/publication controls, scoped requirement management, timeline management, and announcement draft/publication editing. New events and competitions always begin as drafts; publishing information does not activate registration. Historical rows are not hard-deleted.
- Added paginated registration list with event/competition/status filters and bounded search, administrator detail, and private authorized document attachment download. Review mutations are deliberately blocked server-side while quota reservation/release semantics are unresolved; the interface explains the blocker.
- Added an additive append-only-by-application `admin_audits` table and protected activity list. Supported content mutations and their audit rows share transactions; document downloads are audited without file metadata/path/content.
- Preserved all admin route middleware (`auth`, `verified`, `role:admin`, `admin.2fa`), shared security enrollment routes, participant ownership, publication scopes, and the fail-closed registration availability resolver.
- CSV export and review outcome email notifications are deferred. No activation override, invented quota policy, or destructive CRUD was added.
- Added 5 focused Phase 7 tests in `AdminManagementTest`.
- Organizer blockers remain: quota unit/consuming statuses/reservation and release, duplicate registrations, eligibility/team rules, deadlines, required declarations/consent, privacy/guardian consent, and retention/deletion. Review state mutations are intentionally disabled until quota effects and the revision workflow can be safely enforced.

### Phase 7 verification (historical)

- `php artisan about`: passed (Laravel 13.46.0, PHP 8.5.13, local environment, PostgreSQL configured).
- `php artisan route:list --except-vendor`: passed, 53 routes. `php artisan route:list -vv --path=admin`: passed, 27 admin routes; each shows `auth`, `verified`, `role:admin`, `admin.2fa`, and document downloads additionally show throttling.
- PHP syntax checks: passed. `composer validate` and `composer check-platform-reqs`: passed.
- Pint (`composer run lint:check`): passed. PHPStan (`composer run types:check`): passed with zero errors.
- `npm run check`: passed (120 files formatted, 94 linted without warnings). `npm run types:check`: passed. `npm run build`: passed; existing optional Fontaine optimization notice only.
- The developer reported applying the audit migration locally and subsequently reported the full suite passing after the two participant dashboard fixtures were corrected to satisfy PostgreSQL constraints.
- The audit execution environment still cannot reconnect to the developer's local PostgreSQL server. No migration, seed, or destructive database command was run by this agent.
- Browser verification unavailable because this workspace has no connected browser surface.
- No Git commands were run.

The audit migration is reported applied locally. Confirm `phpunit.xml` still targets `plai_collectiva_test`, then rerun the current suite to verify Phase 8's new Inertia data-minimization regression test.

## Phase 2 prerequisite verification

- Phase 2 schema is present: users.role, events, competitions, requirements, registrations, members, private document metadata, timelines, and announcements.
- Developer-provided local output confirms all eight migrations are applied, the 2026 draft event and four draft competitions seeded, and 62 Phase 2 baseline tests passed (190 assertions). These are Phase 2 results, not Phase 3 results.
- `UserRole` is a string-backed enum with `participant` and `admin`; existing Fortify features include registration, reset, email verification, and confirmed/password-confirmed two-factor authentication.
- The developer confirms Phase 5 verification succeeded after its test corrections. The last reported Phase 5 suite contained 108 tests; Phase 6 adds five dashboard tests, and the current discovered suite contains 113.

## Implemented

- Bound role-aware Fortify login, post-2FA, and email-verification responses with same-origin, role-allowlisted intended destinations.
- Added `role` and `admin.2fa` middleware; split `/dashboard` and `/admin` routes while retaining the Starter Kit `dashboard` route name.
- Enforced email verification on participant/admin dashboard routes. Admin routes and admin management policies require confirmed 2FA; administrators cannot disable 2FA through the Fortify endpoint.
- Added authenticated admin provisioning with hidden password prompts, validation, hashing, role assignment, and an email-verification notification. No admin is seeded.
- Inertia auth props now serialize only user id, name, email, role, and verification timestamp.
- Added model policies for all Phase 2 domain models, with owner-derived registration/member/document viewing and fail-closed registration mutation defaults.
- Added password reset request/submission throttling, Indonesian translations, Indonesian authentication/security screens, and minimal role-specific dashboards.
- Disabled self-service account deletion until participant data retention/deletion policy is approved; email changes now reset verification and send a new verification notification.
- Hotfix: removed fresh-password middleware from the authenticated, verified security settings page so admins can reach enrollment. Fortify's sensitive 2FA routes remain password-confirmed; recovery codes are no longer fetched automatically on page mount.
- Follow-up diagnosis from the developer's browser screenshot and account check: the account is `admin`, verified, and has no confirmed 2FA. The shared Dashboard link targeted participant-only `/dashboard`, which correctly returned 403. Shared sidebar/header/welcome dashboard links now select `/admin` for admin accounts; `/admin` redirects an admin without confirmed 2FA to security enrollment.
- Hotfix regression coverage exercises admin enrollment through Fortify password confirmation, activation, QR/setup key retrieval, valid code confirmation, and admin route access; also covers security settings before password confirmation and Fortify's authentication/password-confirmation guards.
- Phase 4 adds published-event public routes, server-serialized public data, branded landing/list/detail/timeline/announcement pages, role-aware authentication links, and empty pre-launch states. Only public model scopes are used; participant registration data is not queried by public routes.
- Phase 4 adds accessible responsive public navigation, original CSS geometric art, Indonesian date labels, reduced-motion behavior, SEO metadata, and noindex metadata for pre-launch/authenticated/auth pages. The user-provided transparent PLAI logo is now stored at `public/images/plai-logo.png` and used with the COLLECTIVA wordmark.
- Phase 4 public website tests cover draft/public visibility, latest-event selection, slug scoping, timeline ordering, announcement publication windows, empty states, non-registerable configuration, and data minimization.
- Added `docs/PUBLIC_WEBSITE.md`, `docs/DESIGN_SYSTEM.md`, and `docs/CONTENT_REQUIREMENTS.md`; updated README, AGENTS.md, and this status file.
- Added `docs/AUTHENTICATION.md` and `docs/AUTHORIZATION.md`; updated AGENTS.md, README.md, BUSINESS_RULES.md, and this status file.

## Phase 5 implementation (historical status; see Phase 9.2.1 for current approved fee and capacity rules)

- Added a fail-closed registration availability resolver. Current seeded event and competitions remain drafts/unconfigured, so no participant registration CTA or draft creation is enabled.
- Added protected participant registration routes for listing, starting/resuming drafts, identity editing, member management, configured document upload/download/deletion, review, and submission. Routes require authentication, verified email, participant role, ownership, scoped nested resources, CSRF, and throttling for mutations/downloads.
- Added transactional actions for starting and submitting registrations, owner-scoped policies, server-side request validation, private document lifecycle handling, safe registration codes from the existing model strategy, and post-commit submission notification.
- Added minimal participant registration pages and shared member/document components using the existing design tokens. Public competition details use the same availability resolver; no fake active registration CTA is shown.
- Added `docs/REGISTRATION_SYSTEM.md`, `docs/DOCUMENT_STORAGE.md`, and `docs/REGISTRATION_BUSINESS_RULES.md`; updated this status, README, AGENTS.md, authorization/public website/database documentation, and business rules.
- No migration, seed, account credential, or database reset was performed. Existing Phase 2 schema was sufficient.
- Organizer decisions still block activation: quota unit and reservation/release policy, per-account duplicate/multi-competition policy, official eligibility/team rules, schedules, required documents/declarations and consent, revision/withdrawal rules, privacy notice/guardian consent where applicable, and retention/deletion.

## Phase 5 verification in this workspace

- `php artisan about`: passed; Laravel 13.46.0, PHP 8.5.13, locale `id`, timezone `Asia/Jakarta`.
- `php artisan route:list --except-vendor`: passed; application routes include the participant registration endpoints.
- `php artisan migrate:status`: blocked because this sandbox cannot connect to local PostgreSQL at `127.0.0.1:5432`; no migration was run.
- `php artisan test`: Pest discovered 108 tests, but test setup could not connect to isolated `plai_collectiva_test` (0 assertions). This is an environment block, not a passing or assertion-failing test result.
- `composer validate` and `composer check-platform-reqs`: passed. Composer emitted a non-fatal warning that its cache directory is not writable in this environment.
- Pint (`composer run lint:check`): passed. PHPStan (`composer run types:check`): passed with zero errors.
- `npm run check`: passed (104 files). `npm run types:check`: passed. `npm run build`: passed; Vite reported only the optional Fontaine optimization notice.
- PHP syntax checks for new PHP files passed. Browser smoke testing was unavailable because no browser/app surface was connected; no visual or interaction result is claimed.
- No Git commands were run.

## Follow-up fixes from developer's PostgreSQL test run

- The developer's full run reached all 108 tests: 105 passed and three failed. One authorization assertion still expected the Phase 3 fail-closed policy after Phase 5 intentionally enabled an owner's draft updates; the test now expects the owner to edit their own draft and still denies another participant. This preserves the new workflow's intended policy.
- The unverified-route test used `User::factory()->create()`, whose default state is verified. It now uses `User::factory()->unverified()` so it exercises the intended middleware behavior.
- The public availability status now consistently reads `Informasi pendaftaran menyusul`, matching the public website test and competition card fallback.
- The fixes were followed by Pint, PHPStan, frontend formatting/lint, TypeScript, and production build; all passed. The developer later confirmed Phase 5 verification succeeded. The earlier 105/108 output is retained as historical context, not the final Phase 5 result; the exact final Phase 5 output was not supplied here.

## Phase 6 implementation

- Replaced the participant dashboard placeholder with owner-scoped summary counts across all event editions, recent registrations, independent action-required records, upcoming schedules, and latest published announcements. All summaries use real application records; no chart, fake count, or in-app notification history was added.
- Added `Participant\DashboardController` and retained the protected named `/dashboard` route. Registration status aggregation is grouped in SQL; recent/action records and public information are bounded and serialized explicitly.
- Added a responsive participant app shell with branded desktop sidebar, mobile navigation, active links, account/profile/security links, logout, skip link, and accessible flash status. The shared settings app shell now uses participant-specific links and PLAI branding for participant accounts; admin route protections remain unchanged.
- Added central status labels/tones, progress state derived from actual status/submission timestamp, revision notices, document requirement completion display, private download links, and safe owner-only detail information.
- Refined the registration list and detail actions to display continuation/revision links only when status and the shared fail-closed availability service permit them. Current draft actions show their blocking reason; actual registration activation remains off.
- Schedule and announcement queries use the latest publicly visible event, exclude unpublished competition content/future announcements, format dates in `Asia/Jakarta`, and support empty states.
- Added `docs/PARTICIPANT_DASHBOARD.md` and updated README, AGENTS.md, design system, authorization, registration system, and this status file. No migration or seed changes were made.
- Added `ParticipantDashboardTest` for access control, owner-only counts, zero-data states, publication filtering, and revision note visibility. Existing Phase 5 tests were reviewed; owner draft editing remains allowed only for the owner and only the documented editable statuses, while another participant remains denied.

## Phase 6 verification in this workspace

- `php artisan about`: passed; Laravel 13.46.0, PHP 8.5.13, PostgreSQL configured, timezone `Asia/Jakarta`.
- `php artisan route:list --except-vendor`: passed; 27 application routes listed, including the participant dashboard controller and existing Phase 5 routes.
- `php artisan test --list-tests`: discovered 113 tests. `php artisan test`: setup failed for all 113 before assertions because connection to isolated `plai_collectiva_test` at `127.0.0.1:5432` was refused (0 assertions). This is an environment block; no tests are claimed as passed or assertion-failing in this run.
- `php artisan migrate:status`: blocked by the same unavailable PostgreSQL service; no migration was run. `phpunit.xml` remains configured for the isolated testing database.
- `composer validate` and `composer check-platform-reqs`: passed.
- Pint (`composer run lint:check`) and PHPStan (`composer run types:check`): passed; PHPStan reports zero errors.
- `npm run check`: passed (109 files; no lint warnings/errors). `npm run types:check`: passed. `npm run build`: passed; Vite only noted the optional Fontaine optimization package.
- PHP syntax checks for participant controllers/models: passed.
- Browser inventory contains no connected browser/app surface, so browser/viewport/console verification was unavailable.
- No migrations, seeders, credentials, or Git commands were run.

## Earlier Phase 4 verification in this workspace

- `php artisan about`: passed; Laravel 13.46.0, PHP 8.5.13, locale `id`, timezone `Asia/Jakarta`.
- `php artisan route:list --except-vendor`: passed; all 13 application routes listed, including public pages and existing protected dashboards/settings. Authentication and Phase 3 route definitions remain present.
- `composer validate`: passed. `composer check-platform-reqs`: passed.
- Pint: passed. PHPStan (`composer run types:check`): passed with zero errors.
- `npm run check`: passed with no lint warnings/errors (77 files). `npm run types:check`: passed. `npm run build`: passed; Vite reported only the optional existing `fontaine` optimization notice.
- `php artisan migrate:status`: could not connect to local PostgreSQL at `127.0.0.1:5432` from this sandbox; no migration was run.
- `php artisan test`: Pest discovered 98 tests but all were blocked before setup by the same PostgreSQL connection failure to isolated database `plai_collectiva_test` (0 assertions). This does not establish whether assertions pass or fail; rerun from the developer terminal.
- Browser verification was unavailable: no browser or app surface is connected in this environment. No screenshot, viewport, interaction, or console result is claimed.
- No seeders, migrations, administrator commands, credentials, or Git commands were run during Phase 4.

## Follow-up fix from developer test run

- The developer's PostgreSQL-backed run reported 96 passing tests and two failures in `PublicWebsiteTest`: timeline and announcement serialization passed PostgreSQL `CarbonImmutable` values to a helper typed only for `Illuminate\Support\Carbon`.
- `PublicWebsiteController::isoDate()` now accepts `DateTimeInterface` and formats it as ISO 8601, covering both mutable and immutable Carbon values.
- After the fix, PHP syntax, Pint, and PHPStan passed. The sandbox still cannot connect to `plai_collectiva_test`, so the public feature tests could not be rerun here. Run `php artisan test --filter=PublicWebsiteTest` locally to verify the two regressions, then run the full suite.

## Prior phase verification notes

- Developer-provided Phase 2 output confirmed eight migrations applied and 62 tests passing (190 assertions).
- Phase 3 hotfix tests and browser checks could not be fully verified from the sandbox. The previous local test run reported 89 tests blocked on PostgreSQL, and the browser's precise 403 request was not captured. The security fix and route behavior are documented in the authentication/authorization sections; rerun the checks locally.
- Browser smoke testing and production SMTP delivery remain unverified.

## Required local verification

This is historical Phase 8 guidance. The Phase 7 `admin_audits` migration was reported applied by the developer; Phase 9.3 uses a separate additive migration. For current checks, see the Phase 9.3 status at the top of this document. Registration activation remains blocked by unresolved privacy, consent, retention, schedule, and competition decisions; explicit unlimited quota is approved and must not be treated as unresolved.

## Recommended next phase

Phase 8 — Testing, Security Hardening, and Production Readiness Audit. First apply the reviewed audit migration locally, run the PostgreSQL test suite, complete browser verification, and resolve organizer decisions before considering registration/review operations for real participants.
## Phase 9.8.1 — Final Visual Integration QA (2026-12-12)

Four Arenas is now active on the public homepage using database-driven
competition props. ArenaBadge, home.css, GSAP motion, WebP branding, footer, and
BrutalButton improvements are rendered or executed. Chromium verification passed
at 320/375/390/768/1024/1440/1920px. Full Pest passed with 164 tests and 1,188
assertions. Production build passed with 88 manifest entries; `public/hot` is
absent. Browser evidence is documented in `docs/PHASE_9_8_1_VISUAL_VERIFICATION.md`.
Remote push/deployment and registration activation remain blocked by explicit
authorization and unresolved guidebook edition conflicts.
## Phase 9.8.5 — Announcement Center

Announcement Center publik ditambahkan pada branch `feature/announcement-center`.
Perubahan meliputi lima kategori terpusat, dropdown navigasi desktop/mobile,
filter kategori/kompetisi/search server-side dengan pagination, urutan pinned dan
important, serta field admin kategori/ringkasan/status perhatian. Migration
bersifat additive dan belum dijalankan ke production. Attachment publik dan rich
text sanitization belum diaktifkan.


## Phase 9.8.7

Phase 9.8.7 source changes are in progress on feature/immersive-ui-auth-experience. Registration activation and production deployment require separate authorization.


## 2027 synchronization

The 16-slide source presentation and its notes were inspected. Existing published records require review and synchronization. Registration remains subject to existing activation gates.

## Phase 9.8.8 provisioning continuation

Missing-edition dry-run and test-only provisioning are implemented. The 2027 edition was not created in the existing local database. Competition detail presentation, existing-edition synchronization, reviewed backup and restore, audit logging, browser verification and safe non-test apply remain incomplete. Do not proceed to production activation on this basis.

## Phase 9.8.8 closure continuation

Existing-edition test-only synchronization uses an advisory transaction lock, rechecks roster conflicts and records a CLI audit. Full existing-edition synchronization and deterministic plan verification remain incomplete. An archive backup exists; restore rehearsal remains blocked by missing database creation permission. Four competition desktop/mobile screenshots were captured against synthetic test data; complete browser verification remains pending.

Reviewed-plan continuation: the test-only synchronization command prints a deterministic plan identifier, requires it during apply, rejects stale snapshots and records it in the CLI audit. Complete existing-edition synchronization, non-test safety verification, structured competition pages and full browser verification remain open.

## Recovery rehearsal update

The private backup was restored successfully to the separately provisioned `plai_collectiva_restore` database. Source and restored row fingerprints matched for all 22 public tables. Constraint inventories matched; 20 CHECK constraint definitions displayed cast-serialization differences that still need semantic review. The existing local source was not modified by the restore, and no 2027 apply was performed.

Recovery Task A constraint review is complete for the PostgreSQL database archive: 20 differing CHECK definitions were classified equivalent, supported by catalog analysis and 541 synthetic combinations. Private files and application configuration are outside the archive; broader recovery and event synchronization gates remain separate.

## Task B continuation

Existing-edition test synchronization reuses official seed descriptions for empty fields, preserves differing administrator content through conflict rejection, sets finalist counts and handles explicit capacity conservatively. Participant roster mutations now lock competition before registration. Complete structured content, stable timeline synchronization, concurrency coverage and non-test apply remain open.

## Task B.1

An additive migration introduces edition-scoped stable timeline identities and fingerprints. Test-only existing-edition synchronization creates missing official records, updates previously synchronized unedited records, flags legacy/administrator-edited conflicts and preserves unrelated manual records. Non-test apply remains blocked and the migration has not been applied to the local or production database. Structured competition content and full concurrency safeguards remain separate tasks.

## Task B.2 structured content

Competition records have edition-scoped JSONB public content and a synchronization fingerprint. Ordered sections and finalized judging stages use stable IDs. Official definitions validate unique IDs and require finalized weighted stages to total 100%. A differing manual fingerprint blocks synchronization. Existing guidebook handling remains separate; admin structured editing and the full presentation UI remain future work. Pending migrations are never applied automatically to a non-test database.

## Task B.2

Structured public content and judging definitions are provisioned for four 2027 competitions in isolated tests. An additive JSONB migration is pending for local non-test databases, together with the previous timeline identity migration. Local dry-run stops safely before generating an incomplete plan. Structured admin editing, public presentation UI and non-test apply remain future work.

## Task B.3 continuation

A validated authorized draft-content action and timeline/event lock coordination were added. The actual synchronization process was tested against a concurrent SQL writer at an observed PostgreSQL lock barrier. Complete concurrent application scenarios, a dedicated migration rehearsal database, migration and full synchronization rehearsal, and verified non-test apply safeguards remain open. The four local migrations remain pending; no local migration or apply was run.

Final Task B.3 verification: full isolated regression 188 tests / 1,366 assertions. The dedicated migration rehearsal database `plai_collectiva_migration_rehearsal` was not found, so migration and synchronization rehearsal remain blocked pending administrator provisioning. Local `plai_collectiva` remains at 11 applied migrations with four pending and 1 event, 4 competitions, 0 timelines. Non-test apply stays blocked.

The separate PostgreSQL migration rehearsal database has been provisioned and verified. Restore and all four pending migrations succeeded there, and 2027 provisioning produced a draft edition, four disabled competitions and 14 official timeline identities. A repeated synchronization did not duplicate records. Two simultaneous actual sync processes serialized with one stale-plan rejection; sync and the actual content-draft action also serialized safely in the observed ordering. Synthetic legacy registration/document migration coverage and the remaining concurrency scenarios remain open. No local non-test apply or migration occurred.

## Task B.3 final closure continuation

Additional isolated application races exercised actual synchronization against `StartRegistration` in both observed orderings and concurrent `SubmitRegistration` calls. Roster HTTP races, admin HTTP races, complete rollback/deadlock scenarios, historical registration/document migration fixtures and controlled local apply safeguards remain open. A separate empty legacy rehearsal database was requested because existing evidence databases must be preserved and the application role cannot create databases.

The provisioned legacy rehearsal passed synthetic historical registration/document preservation through four migrations and 2027 synchronization. Additional actual StartRegistration/sync races in two orderings and concurrent SubmitRegistration were observed on isolated test fixtures. The remaining application concurrency matrix and controlled local non-test apply safeguards remain open, so Task B.3 and beta readiness are not complete.

Task B.3 additional isolated concurrency verification now covers participant member create/update/delete and submit HTTP paths, administrator competition/event/timeline HTTP paths, simultaneous roster creation and a bounded registration lock timeout. Both operations were observed waiting before release. Some inverse orderings and controlled local apply authorization remain unverified; these finite scenarios do not establish universal deadlock freedom.

## Task C beta UI

Competition detail sections and judging visualization consume the edition-scoped structured public content. Account registration is disabled by default through `ACCOUNT_REGISTRATION_ENABLED`; isolated tests explicitly enable it where required. Production configuration and cached configuration must be verified before any beta release. Local non-test migrations, event sync, publication and deployment remain separately gated. Task B.3 remains incomplete.
## Registration launch release candidate (2026-12-13)

The operator changed the target from information-only beta to real participant registration. The feature branch `feat/official-2027-event-information` now has two operator-approved local commits; Git publication still requires separate approval. Google and GitHub OAuth were added with Socialite 5.33, session state, PKCE, stable provider identities, unique database constraints, explicit participant linking, and verified-email checks for new accounts. Account creation records a versioned participant consent. A public privacy page reads only a checksum-matching operator policy file. Centralized sensitive-form and OAuth/submission limiters are in place. The landing page now has the requested six-step participation guide, using database availability for its CTA.

The operator confirmed the date-only 10 December 2026–10 January 2027 registration period in Asia/Jakarta, but exact hours, approved privacy text, participant and guardian consent procedure, retention and deletion decisions remain pending. The registration launch gate therefore stays closed. The provided production hostname is `https://collectiva.plai.ac.id`; DNS, private OAuth secrets and real-provider end-to-end verification remain operational checkpoints. NETISH and the future campus VPS are production-only; no source changes or synthetic participant tests may run there.

The final isolated `plai_collectiva_test` regression passed **217 tests and 1,556 assertions** after explicit operator approval and effective connection verification. PHPStan, TypeScript, frontend checks and Pint passed. Vite compiled; the release asset checker verified **91 entries** when the existing development `public/hot` marker was temporarily moved and restored. Both Composer and npm production dependency audits found zero advisories. No push, merge, production migration, production synchronization, publication or registration activation was performed. The positive production-guard rehearsal remains pending operator sealing of its backup and permit; see `docs/PRODUCTION_SYNC_REHEARSAL.md`.
