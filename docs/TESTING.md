# DevTrack – Testing & Verification Report

All automated tests recorded below were **actually executed** inside this workspace on Windows with Node.js `v22.20.0`.

## Summary of Executed Suites

| Suite | Command | Result | Duration |
| --- | --- | --- | --- |
| Backend API Integration Tests (Jest + Supertest + `mongodb-memory-server`) | `npm test --prefix server` | **10 / 10 Passed** | 3.808 s |
| Frontend Unit & Component Tests (Vitest + React Testing Library) | `npm test --prefix client` | **6 / 6 Passed** | 7.48 s |
| Frontend Production Build (Vite) | `npm run build --prefix client` | **Succeeded** | 14.01 s |

---

## Backend API Test Cases (`server/tests/api.test.js`)

| # | Test Case | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| 1 | `GET /api/health` | Returns `200` with `{ success: true, status: 'ok' }` | Returned `200` (55 ms) | PASS |
| 2 | Register new user & verify bcrypt password hashing | Returns `201`, JWT token, no password in JSON; stored DB password is a bcrypt hash | Returned `201`; DB password differed from plaintext (123 ms) | PASS |
| 3 | Duplicate email registration | Returns `409 Conflict` with `success: false` | Returned `409` (79 ms) | PASS |
| 4 | Login with valid credentials & reject wrong password | Valid returns `200` + JWT; invalid returns `401` | Both verified (190 ms) | PASS |
| 5 | Protected route access (`/api/auth/me`) without/with JWT | No token returns `401`; valid token returns `200` with user | Both verified (77 ms) | PASS |
| 6 | Projects CRUD, status filter, invalid ObjectId | Create `201`, filter `200` (1 match), update `200`, invalid ID `400`, delete `200` | All assertions passed (103 ms) | PASS |
| 7 | Project with deadline earlier than start date | Returns `400 Bad Request` | Returned `400` (68 ms) | PASS |
| 8 | Cross-user project ownership isolation | User B requesting User A's project returns `404` | Returned `404` (145 ms) | PASS |
| 9 | Tasks CRUD, search/filter, dashboard stats, cascade delete | Search returns 1 match; dashboard stats match exact counts (`overdueTasks: 1`, `completionPercentage: 33`); deleting project removes all 3 tasks | All assertions passed (151 ms) | PASS |
| 10 | User profile update & password change | Profile update returns `200`; wrong current password returns `400`; valid change returns `200` and login works with new password | All assertions passed (342 ms) | PASS |

> **Note on Sandbox Run**: The initial sandboxed attempt to run `npm test --prefix server` timed out because `mongodb-memory-server` could not download its test binary without network access. Re-running with network access downloaded the binary once and all 10 tests passed in 3.808 s.

---

## Frontend Test Cases (`client/src/test/helpers.test.jsx`)

| # | Test Case | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| 1 | `getInitials` helper | Returns `AJ`, `B`, `DT` for full, single, and empty names | Matched all expectations | PASS |
| 2 | `formatDate` helper | Handles `null` as `—` and formats ISO date strings | Matched all expectations | PASS |
| 3 | `isOverdue` helper | Returns `true` only for past-due incomplete tasks | Matched all expectations | PASS |
| 4 | `StatusBadge` & `PriorityBadge` | Renders `In Progress` and `Critical` badges | Rendered accurately | PASS |
| 5 | `StatCard` component | Renders title, numeric value, and subtitle | Rendered accurately | PASS |
| 6 | `ConfirmModal` component | Fires `onConfirm` and `onCancel` callbacks on click | Each callback called once | PASS |

---

## Frontend Production Build

Executed `npm run build --prefix client` (Vite v6.4.6):
- Transformed `2077` modules cleanly.
- Output artifacts:
  - `client/dist/index.html` (0.76 kB)
  - `client/dist/assets/index-qFsKs8V0.css` (28.61 kB)
  - `client/dist/assets/index-CFnCyGW3.js` (747.70 kB — note: Vite emitted a standard bundle-size info warning above 500 kB due to Recharts; build succeeded with exit code 0).

---

## Manual Testing Checklist (To Run Locally With Real MongoDB)

Because `mongod` is not installed on this machine's PATH and no MongoDB Atlas URI has been configured yet, the live end-to-end browser walkthrough against your own MongoDB instance should be executed after creating `server/.env`:

- [ ] Start local MongoDB or configure MongoDB Atlas URI in `server/.env`.
- [ ] Start backend (`npm run dev --prefix server`) and confirm `MongoDB connected:` log.
- [ ] Start frontend (`npm run dev --prefix client`) and open `http://localhost:5173`.
- [ ] Register a new user, verify duplicate email warning, logout, test wrong password error, and login.
- [ ] Create 2 projects, edit one, filter by status, and verify deletion confirmation modal.
- [ ] Create tasks across statuses/priorities/dates (including one overdue), test search/filter/sort, edit task modal, and inline status dropdown.
- [ ] Verify Dashboard stats cards, PieChart, BarChart, recent projects, and upcoming deadlines match DB records.
- [ ] Update profile details and change password, then sign out and sign back in with the new password.
- [ ] Verify mobile/tablet responsive sidebar drawer and capture screenshots into `screenshots/`.
