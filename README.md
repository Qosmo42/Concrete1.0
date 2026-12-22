# HAI+

HAI+ is a Laravel-based platform for running Key Opinion Leader (KOL) campaigns: daily check-ins and body-progress tracking, branded missions with submission review, a points and leaderboard system, and digital reward vouchers. It serves two roles from a single codebase and origin — **Member KOL** (mobile-first) and **Admin Operasional** (desktop-first) — through a JSON API backed by session-cookie authentication.

## Features

- **Member onboarding** — self-registration with versioned consent, profile management, and program enrollment.
- **Tracker** — daily check-ins, weight logs, activity logs, and progress photos (with configurable evidence policies).
- **Missions** — admin-defined missions with evidence requirements (link, screenshot, or both), submission review workflow, and automatic assignment.
- **Points & leaderboard** — a versioned point-rules engine, wallet ledger, manual adjustments with audit trail, and weekly/monthly leaderboards.
- **Rewards & Vouchers** — digital discount vouchers unlocked by point thresholds, bulk voucher code import (XLSX/CSV), claim/usage tracking, and admin lifecycle management (active/expired/archived).
- **Notifications** — in-app notifications and reminders, driven by a scheduled tick command.
- **Admin Operasional** — dashboards, reports/analytics, participation exports, and role-based access control for all of the above.

## Tech stack

- **Backend:** PHP 8.3+, Laravel 13
- **Frontend:** Vite, Tailwind CSS 4, vanilla JS (no SPA framework) served from the same origin as the API
- **Database:** MySQL in production; SQLite supported for local development and testing
- **Testing:** PHPUnit (feature/API coverage) and Node's built-in test runner for frontend unit tests

## Getting started

### Requirements

- PHP 8.3+ and Composer
- Node.js 20+ and npm
- MySQL (or SQLite for a quick local setup)

### Installation

```bash
git clone <repository-url>
cd hai_plus

composer install
npm install

cp .env.example .env
php artisan key:generate

# point DB_* in .env at your database, then:
php artisan migrate

npm run build
php artisan serve
```

For local development with hot reload, run `npm run dev` alongside `php artisan serve` (or `composer run dev`, which runs both together).

## Testing

```bash
# Backend
php artisan test

# Frontend
npm run check:fe
npm run test:fe
```

See `tests/Feature/Api` for the backend feature-test suite and `tests/Frontend` for frontend checks.

## License

Proprietary. All rights reserved.
