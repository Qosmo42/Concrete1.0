# Product Feedback Lifecycle Tracker

**From feedback to closure — without the follow-up.**

React + TypeScript frontend and FastAPI backend using **MongoDB** as the primary application database.

## MongoDB setup

1. Create a MongoDB Atlas cluster (or use a reachable MongoDB deployment).
2. Create a database user and allow the backend host IP in Atlas Network Access.
3. Copy `.env.example` to `.env` in the project root (or `backend/.env`).
4. Set `MONGODB_URI` to your Atlas connection string and `MONGODB_DATABASE=product_feedback_tracker`.
5. Do not commit `.env` or share your URI/password.

The backend pings MongoDB on startup and creates indexes. It does not silently fall back to SQLite.

## Collections

- `accounts`
- `feedback` (dataset issues and user-submitted feedback)
- `issues` (reserved raw issue records)
- `feature_requests`
- `tasks`
- `meeting_notes`
- `lifecycle_events`
- `dataset_versions`

Dataset records are tagged with `record_origin=dataset`. On re-import, dataset-owned records are refreshed while user-created feedback and lifecycle events are retained.

If you need to preserve pre-existing records from the included local `feedback.db`, run the optional one-time migration before relying on MongoDB:

```bash
cd backend
python migrate_sqlite_to_mongodb.py
```

The script reads the old SQLite file and upserts its records into MongoDB with `record_origin=sqlite_migration`; it does not delete or modify the SQLite file.

## Run locally

```bash
cd backend
python -m pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Dataset import

- On backend startup, the active Markdown dataset is imported into MongoDB.
- `POST /api/admin/ingest` re-imports the currently active dataset.
- `POST /api/dataset/upload` accepts a new ZIP, validates it, activates it, imports it into MongoDB and rebuilds the in-process RAG index.
- `POST /api/dataset/reload` manually reloads the active dataset.
- `GET /api/dataset/status` reports the active dataset version and collection counts.
- `GET /api/health` verifies MongoDB connectivity.

## Important

The semantic retrieval index in this MVP is rebuilt in process after ingestion. MongoDB is the persistent source of truth for structured records. Atlas Vector Search is not automatically configured by this migration; it requires an Atlas Search index and an embedding provider before enabling native vector search.

## Environment variables

`MONGODB_URI`, `MONGODB_DATABASE`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ALLOWED_ORIGINS`, and optional email provider credentials.

Never put MongoDB credentials in frontend environment variables.
