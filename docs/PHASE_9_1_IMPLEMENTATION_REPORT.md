# Phase 9.1 Implementation Report

## Scope

Integrates organizer-provided PLAI COLLECTIVA 2027 competition and schedule information into the existing Laravel/Inertia data model. No schema changes, migrations, publication changes, production writes, registration activation, or deployment were performed.

## Implementation

- Added `OfficialEventInformationSeeder` for a draft 2027 event, four draft competition records, and 12 event-wide/competition-specific timeline entries. Existing first-or-create rows are not overwritten on rerun.
- Added the seeder to `DatabaseSeeder`; it has not been executed in the development database.
- Kept unconfirmed deadline, registration type, quota, eligibility, team size, fee, requirements, consent, and capacity unset.
- Public event/competition publication scopes and the shared fail-closed availability resolver remain authoritative. Registration stays closed even if public information is later published.
- Public competition cards show configured competition dates. Timeline entries distinguish date-only records from timed entries, and competition-specific schedule links appear in the participant dashboard.
- Updated user-facing FAQ/home copy to mark unresolved items and avoid asserting a game title or fee.
- Added tests for seeder idempotence, draft/closed registration defaults, published 2027 information, competition schedule scoping, and date-only serialization.

## Sources and decisions

See [OFFICIAL_EVENT_INFORMATION.md](OFFICIAL_EVENT_INFORMATION.md) and [EVENT_SOURCE_DISCREPANCIES.md](EVENT_SOURCE_DISCREPANCIES.md). Key decisions: use the spreadsheet's Asia/Jakarta dates; use the proposal's 08:00–10:45 opening ceremony time; do not import outdated 2026 competition rundown entries; treat 10 January 2027 closing as unconfirmed; omit private source details; do not interpret top-10 finalists as quota.

## Verification

`php artisan route:list --except-vendor` passed and listed 56 routes. `php artisan about` passed (Laravel 13.46.0, PHP 8.5.13, Asia/Jakarta). `composer validate` and `composer check-platform-reqs` passed. Pint passed. PHPStan passed with zero errors. `npm run check` passed (135 formatted files, 97 linted files); `npm run types:check` passed; `npm run build` passed (3,833 modules transformed; the existing optional Fontaine notice remains).

`php artisan test` discovered 126 tests: 2 passed with 6 assertions and 124 errored during database setup because PostgreSQL at `127.0.0.1:5432` refused the isolated `plai_collectiva_test` connection. No database-backed test assertions ran; this is not a passing suite. `phpunit.xml` targets the isolated `plai_collectiva_test` database. No seeder or migration was run. Browser verification was unavailable in the current tool environment.

PHP syntax checks passed for all changed PHP controllers, seeder, and feature tests. No database content was changed. To load the draft records in a reviewed local development database, first confirm the active connection targets local development, then run `php artisan db:seed --class=OfficialEventInformationSeeder`; inspect records in the admin workflow before publishing. Do not run against production. To rerun tests locally, start PostgreSQL and execute `php artisan test` with `phpunit.xml` still targeting `plai_collectiva_test`.

## Remaining blockers

Organizer confirmation is still needed for closing date, eligibility details, team rules, fee, quota/capacity semantics, required documents, complete rules, PLAI CLASH game and format, privacy/consent, official contacts, and exact event times. Event, competition, and timeline records remain drafts until an authorized administrator reviews and publishes them.

The legacy participant school-level enum/forms include SMP and do not explicitly model MA/equivalent categories. This phase did not change schema, validation, or historical school data; reconcile that classification before registration activation.
