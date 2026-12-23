# Sadak Saathi
> **Your road companion. Roads made accountable.**

An AI-powered road reporting, verification, and municipal accountability platform for India, piloted in **Hyderabad, Telangana**.

> **Note on Demo Data**: All Hyderabad ward/locality boundaries, road coordinates, health scores, budgets, contractor names, and complaint records are **approximate demo data** created for piloting and testing. Official GHMC ward numbers are intentionally omitted.

---

## Quick Start (5 Commands)

```bash
cp .env.example .env
npm install
npm run seed
npm run dev:full
```
Open **http://localhost:5173** in your browser. (Optional: to also run the Python YOLOv8 ML service on port 8000, run `pip install -r machine/requirements.txt` first; `npm run dev:full` will auto-detect and start it.)

---

## Architecture

```text
+---------------------------+        HTTP / JWT        +-----------------------------+
|   React 18 + Vite (5173)  | <----------------------> |   Express REST API (8787)   |
|  Tailwind + shadcn/ui     |                          |  JWT + bcrypt + zod + multer|
|  Leaflet + Recharts + PWA |                          |  SQLite (sadaksaathi.db)    |
+---------------------------+                          +--------------+--------------+
                                                                      |
                                                       HTTP multipart | (fallback if down)
                                                                      v
                                                       +-----------------------------+
                                                       |  FastAPI + YOLOv8 (8000)    |
                                                       |  /machine (yolov8n.pt/best) |
                                                       +-----------------------------+
```

---

## Demo Logins (Password for all: `Sadak@2026`)

| Role | Email |
|---|---|
| Citizen (Madhapur) | `citizen@sadaksaathi.in` |
| Junior Officer | `junior@sadaksaathi.in` |
| Road Inspector | `inspector@sadaksaathi.in` |
| Executive Engineer | `engineer@sadaksaathi.in` |
| District Authority | `district@sadaksaathi.in` |
| State Authority | `state@sadaksaathi.in` |
| Contractor | `contractor@sadaksaathi.in` |
| Admin | `admin@sadaksaathi.in` |
| Super Admin | `superadmin@sadaksaathi.in` |

---

## Key API Endpoints

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`
- **Complaints**: `GET /api/complaints`, `GET /api/complaints/:id`, `POST /api/complaints`, `PATCH /api/complaints/:id`, `POST /api/complaints/:id/upvote`, `POST /api/complaints/:id/verify`
- **AI & Uploads**: `POST /api/upload`, `POST /api/ai/analyze`
- **Geo & Analytics**: `GET /api/geo/hierarchy`, `GET /api/analytics`, `GET /api/roads`, `GET /api/wards/rankings`, `GET /api/contractors`, `GET /api/authorities`
- **Community & Gamification**: `GET/POST /api/forums`, `POST /api/forums/:id/vote`, `POST /api/forums/:id/comments`, `GET /api/leaderboard`, `GET /api/xp-events`
- **Operations & Admin**: `GET/POST/PATCH /api/repairs`, `GET/PATCH /api/notifications`, `POST /api/sync/offline`, `POST /api/datasets/upload`, `POST /api/datasets/demo-ingest`, `GET/PATCH /api/users`, `GET /api/audit-logs`

---

## Gamification & Scoring Rules

Defined in one shared module ([backend/lib/gamification.js](file:///c:/Users/lavku/OneDrive/Documents/Sadak%20Saathi/backend/lib/gamification.js)):
- **XP**: File complaint `+50`, AI verified `+30`, Community verification `+20`, Upvote post `+5`, Write post `+25`, Complaint resolved `+100`, Reply upvoted `+10`.
- **Levels**: Road Scout (`0–499`), Road Reporter (`500–1999`), Road Guardian (`2000–4999`), Road Inspector (`5000–14999`), Road Champion (`15000+`).
- **Contractor Score (0–100)**: `25% road condition + 15% complaint volume (inverse) + 25% resolution performance + 15% citizen rating + 20% repair completion rate`.

---

## Not Finished / Stubbed
- Custom trained `best.pt` weights are not included in the repository; `/machine` falls back to `yolov8n.pt`, and the Node API provides a deterministic `"source": "fallback"` response when the Python ML service is offline.
- Password reset returns a demo reset token in the API response instead of sending an email via SMTP.
