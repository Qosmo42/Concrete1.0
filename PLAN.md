# Sadak Saathi — Build Plan

## Architecture
- **Frontend (`/src`)**: React 18, Vite, Tailwind CSS, shadcn/ui, React Router v6, React Query, Leaflet, Recharts.
- **Backend (`/backend`)**: Node.js + Express REST API on port 8787 (`SADAKSAATHI_API_PORT`), JWT auth (`jsonwebtoken` + `bcryptjs`), `zod` input validation, `multer` file uploads to `/uploads`, `express-rate-limit` on login, SQLite via `better-sqlite3` (`/database/sadaksaathi.db`).
- **ML Service (`/machine`)**: Python FastAPI + YOLOv8 (`ultralytics`) + OpenCV on port 8000, using exact severity thresholds (1.5%, 4%, 10%) and health weights (LOW 2, MEDIUM 5, HIGH 12, CRITICAL 25) from the reference. Falls back to `yolov8n.pt` if `best.pt` is missing; backend falls back to deterministic local demo analysis (`source: "fallback"`) if ML service is unavailable.

## Phases
1. **Setup & Docs (0–10 min)**: Unzip reference, write `PLAN.md`, `ASSUMPTIONS.md`, `LICENSE`, root `package.json`, `.env.example`.
2. **Database & Backend (10–30 min)**: SQLite schema (`/database/schema.sql`), Hyderabad seed script (`/database/seed.js`), shared gamification (`/backend/lib/gamification.js`), Express server (`/backend/server.js`) with JWT auth, RBAC, complaints, duplicate detection (50m / 7 days), authority routing, contractor scoring, analytics drill-down, forums, notifications, dataset upload.
3. **ML Service (30–45 min)**: Copy `/reference/RoadWatch-main/machine` to `/machine` (excluding `testing/`), rebrand to Sadak Saathi, add `yolov8n.pt` fallback when `best.pt` is absent.
4. **Frontend (45–75 min)**: Copy and adapt `/reference/RoadWatch-main/src` & `public/`, rebrand all RoadWatch references to Sadak Saathi, replace `base44Client.js` with `apiClient.js`, wire all pages to Express API, update map centre to Hyderabad (`17.3850, 78.4867`), update geo drill-down and authority routing, add placeholder SVG logo.
5. **Verification & Docs (75–90 min)**: Run `npm install`, `npm run seed`, `npm run dev:full`, `npm run build`, verify acceptance checklist, write `TESTING.md` and `README.md`.
