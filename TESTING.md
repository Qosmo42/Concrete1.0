# Sadak Saathi — Testing & Verification Results

## Build & Brand Hygiene
- [x] `Select-String -Pattern "roadwatch|pune|pmc|shivajinagar|ghole"` over `src`, `backend`, `database`, `machine`, `public`, `scripts` returned **0 matches**.
- [x] `npm run seed` created `/database/sadaksaathi.db` with 12 Hyderabad wards/localities, 20 roads, 6 contractors, 30 complaints, 8 forum posts, and 11 users (one per role).
- [x] `npm run build` (`vite build`) passed with exit code 0.

## End-to-End API & Logic Verification (`node scripts/verify-e2e.mjs`)
All 11 automated checks passed against `backend/server.js` + SQLite:
1. `GET /health` returned `{ ok: true, service: 'sadak-saathi-api', city: 'Hyderabad' }`.
2. Citizen registration (`POST /api/auth/register`) returned a 7-day signed JWT.
3. Role guard blocked citizen from `GET /api/users` with HTTP `403`.
4. `POST /api/ai/analyze` returned valid AI confidence (`84%`) and fallback source tag (`source: "fallback"`) when ML service is not running.
5. `POST /api/complaints` created a complaint in `Madhapur` (`Serilingampally` Zone), resolved the authority routing chain (`GHMC Engineering (Roads & Maintenance) Department`), and awarded `+50 XP` + `+30 XP` (AI verified) = `80 XP`.
6. Duplicate detection: submitting a second `Pothole` within 50 m flagged `is_duplicate: true`.
7. Junior Officer login + `PATCH /api/complaints/:id` (`Under Review`) created a citizen notification and an `audit_logs` timeline entry.
8. Executive Engineer assigned contractor `con_01` and marked the complaint `Resolved`, awarding `+100 XP` to the citizen and recalculating the contractor's accountability score.
9. Community governance forum (`POST /api/forums`, `/vote`, `/comments`) worked and awarded XP.
10. Analytics drill-down (`Telangana -> Hyderabad -> Khairatabad -> Banjara Hills`) filtered road counts (`20 -> 13 -> 9 -> 3`) on each selection.

## Manual / Environment Notes
- Python 3.12.10 is installed; `scripts/dev-full.mjs` automatically starts `/machine` on port 8000 if `fastapi` and `uvicorn` are installed, or skips it cleanly while keeping the Node API fallback active.
- Offline report queue uses IndexedDB (`sadaksaathi_offline_db`) in `src/services/offlineSync.js` and syncs to `POST /api/sync/offline` when `online` fires.
