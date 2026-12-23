# PEC-SAARTHI — AI Study Assistant

Personalized AI Study Assistant for students at **Punjab Engineering College (PEC Chandigarh)** combining a calm Formal Editorial React frontend with a FastAPI + SQLite + Gemini backend.

## Architecture

- **Frontend (`src/`)**: React 18, Vite, Tailwind CSS, Recharts, Lucide Icons
  - **Formal Editorial Day / Night Design System**: Warm Academic Paper (`#F7F6F2`) and Warm Charcoal Studio (`#1A1918`) with `Newsreader`, `Inter`, and `JetBrains Mono`.
  - **Code-Split Views (`React.lazy`)**: Dashboard, AI Study Room, Group Study Rooms, CGPA Roadmap, Daily Tracker, PYQ Bank, Sources & Files Vault, Settings, and Onboarding Wizard.
  - **Credit-Weighted SGPA Predictor**: `SGPA = Σ(Cᵢ × Gᵢ) / ΣCᵢ` driven by `45% Syllabus Readiness + 30% Quiz Accuracy + 25% PYQ Coverage` (strictly bounded by course credits).
- **Backend (`backend/`)**: FastAPI, SQLite, `pypdf`, `google-genai`, WebSockets
  - **Hybrid Semantic Vector RAG (`rag_engine.py`)**: `gemini-embedding-001` page vectors cached in SQLite + pure-Python cosine similarity (`0.75 * semantic + 0.25 * keyword + 0.05 personal boost`).
  - **Multimodal Gemini AI (`ai_engine.py`)**: `gemini-3.1-flash-lite` with smart `chat` vs. `study_card` routing, transparent `inUploadedSources` grounding badges, Photo Doubt solving (`≤ 5 MB`), Whiteboard Vision review, MCQs, Flashcards (5/20), and Cheat Sheets — with crash-proof local fallback.
  - **Real-Time Group Study Rooms (`ws_rooms.py`)**: WebSocket sync (`/ws/room/{code}`) for collaborative HTML5 Whiteboard strokes, live room chat + `@Saarthi` replies, quiz leaderboard, and shared PDF summaries persisted in SQLite.

## Local Development

### 1. Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
copy .env.example .env   # add your GEMINI_API_KEY
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
- API root: `http://127.0.0.1:8000/`
- Health check: `http://127.0.0.1:8000/api/health`
- Interactive docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (Vite)
```powershell
npm install
copy .env.example .env   # VITE_API_URL=http://localhost:8000
npm run dev
```
Open `http://localhost:5173`.

## Deployment (Render + Vercel)

1. **Backend → Render**: Push to GitHub and create a Blueprint from `render.yaml`. Set `GEMINI_API_KEY` in the Render dashboard (`GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`). Health check path is `/api/health`.
2. **Frontend → Vercel**: Import the repo (SPA rewrites configured in `vercel.json`). Set environment variable `VITE_API_URL` to your deployed Render HTTPS URL (e.g., `https://pec-saarthi-api.onrender.com`). WebSocket URLs (`wss://`) derive automatically.
