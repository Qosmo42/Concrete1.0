# FIXORA— Your AI Coding Bestie

Beginner-friendly AI code explainer, error debugger, code improver, concept tutor, and conversational coding mentor powered by the Google Gemini Interactions API.

## Local Setup (Step by Step)

### Prerequisites
- **Node.js 20+** (Node.js 22+ recommended)
- A **Google Gemini API key** from Google AI Studio

### 1. Install dependencies
```bash
npm install
```

### 2. Configure your Gemini API key
Copy `.env.example` to `.env` and add your Gemini API key:
```bash
cp .env.example .env
```
Then edit `.env`:
```env
GEMINI_API_KEY="YOUR_ACTUAL_GEMINI_API_KEY"
PORT=3000
```

### 3. Run the app locally
```bash
npm run dev
```
Open **http://localhost:3000** in your browser.

Both the React frontend and the Express backend (`/api/explain`, `/api/debug`, `/api/fix`, `/api/concept`, `/api/chat`, `/api/health`) run together on port `3000`.

### 4. Run tests & type check
```bash
npm run lint
npx tsx --test src/shared/validation.test.ts src/shared/diff.test.ts
```

## Production Build & Deployment

```bash
npm run build
NODE_ENV=production npm start
```

Suitable for deployment on **Google Cloud Run** (serving both the Express `/api/*` Gemini routes and static Vite `dist/` bundle on port `3000`) or Cloud Run backend paired with Firebase Hosting.
