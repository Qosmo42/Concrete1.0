# Sadak Saathi — Assumptions & Demo Data Notes

1. **Geographic & Administrative Data (Demo/Approximate)**:
   - All Hyderabad road coordinates, ward/locality boundaries, ward health scores, budgets, and complaint counts are **approximate demo data** created for piloting and testing. Official GHMC ward numbers are intentionally omitted.
   - Drill-down hierarchy: `India -> Telangana -> District (Hyderabad, Medchal-Malkajgiri, Rangareddy) -> GHMC Zone (Charminar, Khairatabad, LB Nagar, Secunderabad, Serilingampally, Kukatpally) -> Ward/Locality`.
   - Authority routing chain (demo mapping resolved automatically from geotag, category, and road owner):
     - Default urban road: `Road -> GHMC Ward/Circle Office (by locality) -> GHMC Engineering (Roads & Maintenance) Department`.
     - Drainage / Waterlogging issues: routed to `HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)`.
     - State Highways & National Highways: routed to `Telangana R&B (Roads & Buildings) Department`.
     - Outer Ring Road (ORR): routed to `HMDA (Hyderabad Metropolitan Development Authority)`.
   - All contractor names (e.g., Deccan Infra Works Pvt. Ltd., Bhagyanagar Roadways, Charminar Civil Projects, Golconda Highways Corp., Secunderabad Infra Solutions, Telangana Asphalt & Engineering) are fictional Hyderabad-sounding names.

2. **Database Choice**:
   - SQLite via `better-sqlite3` stored at `/database/sadaksaathi.db` for zero-config local execution. Schema is defined in `/database/schema.sql` and seeded via `npm run seed` (`/database/seed.js`).

3. **Authentication & Security**:
   - JWT signed with `SADAKSAATHI_JWT_SECRET` (7-day expiry) sent via `Authorization: Bearer <token>`.
   - Passwords hashed with `bcryptjs` (no plaintext fallback).
   - Forgot/Reset password generates a demo reset token returned in the API response in development mode (no external SMTP server required) so the flow works end-to-end locally.

4. **AI / ML Service**:
   - `best.pt` custom weights are not present in the reference repo; `/machine` falls back to pretrained `yolov8n.pt` if `MODEL_PATH` does not exist.
   - If the Python ML service on port 8000 is not running or unreachable, the Node backend returns a deterministic fallback response with `"source": "fallback"` so report submission never fails.

5. **Status & Role Standardization**:
   - Unified complaint statuses across DB, API, and UI: `Submitted`, `AI Verified`, `Under Review`, `Assigned`, `In Progress`, `Resolved`, `Rejected`.
   - Roles use the permission map from the reference: `citizen`, `junior_officer`, `road_inspector`, `executive_engineer`, `district_authority`, `state_authority`, `contractor`, `admin`, `super_admin`.

6. **Gamification & Contractor Scoring**:
   - Single source of truth in `backend/lib/gamification.js` (also imported or mirrored via `/api/gamification/rules` for UI consistency):
     - XP: file complaint +50, AI verified +30, community verification +20, upvote a post +5, write a post +25, complaint resolved +100, reply upvoted +10.
     - Levels: Road Scout (0–499), Road Reporter (500–1999), Road Guardian (2000–4999), Road Inspector (5000–14999), Road Champion (15000+).
   - Contractor score (0–100): `25% road condition + 15% complaint volume (inverse) + 25% resolution performance + 15% citizen rating + 20% repair completion rate`.

7. **Simplifications for 90-Minute Scope**:
   - Dataset upload supports CSV and XLSX (using `fflate` for XLSX parsing as in reference, plus CSV).
   - `npm run dev:full` uses a small Node launcher or `concurrently` to start Vite (5173), Express API (8787), and Python ML service (8000) if `python` and `uvicorn` are available, without crashing if Python dependencies are missing.
