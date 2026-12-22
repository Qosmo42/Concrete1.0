# Speed Chatbot

A responsive college-support chatbot built with React, TypeScript, and Vite, backed by the existing FastAPI and Gemini integration. It preserves the `POST /api/chat` request and response contract and can use the configured Magnitude-compatible REST connector for official, institution-specific information.

## Features

- WhatsApp-inspired chat with message timestamps, typing indicator, search, follow-up context, and in-session conversation history
- Auto, Fast, and Detailed reply modes; assistant responses can be copied or regenerated
- Quick questions for library hours, exam schedules, fees, and bonafide certificates
- English/Telugu response selection, browser speech input where supported, and optional spoken replies
- Student dashboard with recent conversations, quick access, and safe empty states for unavailable college data and private student records
- Study Assistant for notes, simple explanations, MCQs, important practice questions, and 5-/10-mark answers; notes can be saved on-device
- Personalized revision plans, daily preparation targets, in-tab revision reminders, interactive AI-generated mock quizzes, and score tracking
- Dark appearance, chat transcript export, and settings menu
- Gemini answers grounded in the configured college-data connector when available
- No hardcoded college policies or invented contact details; uncertain official information is directed to the relevant college office
- Responsive layout with accessible controls, loading feedback, retry handling, and reduced-motion support

## Requirements

- Node.js 20 or newer
- Python 3.11 or newer
- A Gemini API key
- Optional Magnitude-compatible REST endpoint containing official college information

## Configure

Configure credentials locally in `backend/.env`; never put API keys in frontend code or commit them. The FastAPI settings read `.env` from the backend working directory. Set `GEMINI_API_KEY` for Gemini. For live college data, also set `MAGNITUDE_BASE_URL`; set `MAGNITUDE_API_TOKEN` if the endpoint requires bearer authentication. The optional endpoint path defaults to `/query`.

The default model is `gemini-3.5-flash-lite`. If an existing `.env` still sets the retired `gemini-2.5-flash`, the backend logs a warning and uses the supported replacement in memory without editing `.env`.

The Magnitude adapter sends a `POST` to `{MAGNITUDE_BASE_URL}{MAGNITUDE_ENDPOINT}` with:

```json
{
  "query": "A concise college-information question selected by Gemini"
}
```

The endpoint should return JSON. Object responses are passed through to Gemini; arrays and scalar values are wrapped as `{"result": ...}`. Non-JSON response bodies are wrapped as `{"result": "..."}`. Adapt `backend/app/services/magnitude.py` only if your deployment uses a different request or response contract.

The chatbot does not contain official college policies or contact information by default. Populate the connected data source with verified college information. If a detail is missing, Gemini is instructed to say it cannot confirm the information and direct the student to the relevant college office. Attendance and assignment details remain unavailable until an authenticated student portal is integrated; the dashboard never displays fabricated personal records.

## Run

In one terminal, start the API:

```sh
cd backend
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
# Only if .env does not already exist: cp .env.example .env
# Add GEMINI_API_KEY and optional connector settings to your local .env without overwriting existing secrets.
uvicorn app.main:app --reload --port 8001
```

In another terminal, start the UI:

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). Vite proxies `/api` requests to FastAPI on port 8001. Restart FastAPI after changing its environment settings.

## API contract

The frontend sends the existing chat request:

```json
{
  "messages": [
    { "role": "user", "content": "What are the library timings?" }
  ]
}
```

The backend returns the existing response:

```json
{
  "reply": "I can't confirm the current hours from the available college information. Please check with the library office.",
  "used_data_connector": false
}
```

## Checks

```sh
cd backend && python -m pytest
npm run build
```

Backend tests mock Gemini and the data connector, so they run without credentials or a live college-data service. Conversation history remains in browser memory for the current page session and clears on refresh. Chat history and recent conversations are held in `sessionStorage` for the current browser tab session. Saved notes and the appearance preference are stored in `localStorage` on the device. Revision reminders run while the page remains open; optional browser notifications depend on browser permission. Authentication, cloud sync, and production rate limiting are not included.
