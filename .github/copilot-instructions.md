# Project Notes

- Frontend: React + TypeScript + Vite. Run `npm run build` for type-checking and production compilation.
- Backend: FastAPI under `backend/app`. Run tests from `backend/` with `python -m pytest`.
- Keep Gemini credentials and connector secrets in `backend/.env`; never commit them.
- The Magnitude adapter is a configurable REST POST connector; preserve the connector boundary when adding providers.
