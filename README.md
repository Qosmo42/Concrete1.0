# Prompt Studio frontend

A React + Vite neumorphic frontend for the FastAPI project in the parent folder.

## Run it

1. Install Node.js 18+.
2. In this folder run `npm install`.
3. Copy `.env.example` to `.env` (optional) and set `VITE_API_URL` to your FastAPI base URL. Default: `http://localhost:8000`.
4. Start the backend, then run `npm run dev`.

## API endpoints used

- `POST /user/register-user`
- `POST /user/login-user`
- `GET /prompt/all-prompts`
- `POST /prompt/upload-prompt`
- `GET /prompt/get-latest-prompt`

The prompt endpoints in the supplied backend do not currently require or validate the login token. The UI login is connected to the existing user endpoints, but it does not imply that prompt data is user-scoped.

## CORS

For local development, add CORS middleware to `main.py` if the frontend and API use different origins:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

No backend source files or environment secrets are included in this frontend package.
