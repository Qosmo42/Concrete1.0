# Clear Air Window — Flask Backend API (`/api/v1`)

Production-oriented Flask REST API supporting the **Mobile User Application** (`captain`, `player`, `coach`) and **Web Admin Portal** (`admin`), directly integrating the completed five-stage intelligence engine in [`../Five-Engine`](../Five-Engine).

## Quick Setup

1. **Install dependencies**
   ```powershell
   & "..\Five-Engine\.venv\Scripts\python.exe" -m pip install -r requirements.txt
   ```
   *(Or create a dedicated `.venv` inside `Backend/` and install `requirements.txt`.)*

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in:
   - `SECRET_KEY` and `JWT_SECRET_KEY` (strong random strings)
   - `MONGODB_URI` (MongoDB Atlas URI targeting database `clear_air_window`)
   - `OPENAQ_API_KEY` (optional; inherited from `../Five-Engine/.env` if unset)
   - `MAIL_SERVER`, `MAIL_USERNAME`, `MAIL_PASSWORD` (optional; if unset, SMTP emails are cleanly skipped and reported as `smtp_not_configured`)

3. **Bootstrap the initial Admin account (never via public registration)**
   Set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` in environment or `.env`, then run:
   ```powershell
   python scripts/create_admin.py
   ```

4. **Run the automated test suite**
   Uses an isolated in-memory database (`TestingConfig.USE_MOCK_DB = True`) — never touches production MongoDB:
   ```powershell
   & "..\Five-Engine\.venv\Scripts\python.exe" -m pytest
   ```

5. **Run the server**
   - Development: `python run.py` (default `http://127.0.0.1:8000`)
   - Production (Linux/Docker/Cloud): `gunicorn -c gunicorn.conf.py run:app`

## Architecture

```
Backend/
├── app/
│   ├── __init__.py            # App factory, CORS, JWT revocation, /api/v1 blueprints
│   ├── config.py              # Dev / Testing / Production env-based configs
│   ├── database.py            # MongoDB Atlas manager + all indexes
│   ├── extensions.py          # JWT, Bcrypt, CORS, Mail singletons
│   ├── middleware/            # Auth helpers, rate limiter, RBAC decorators, error handler
│   ├── repositories/          # Uniform PyMongo + Testing InMemoryCollection adapter
│   ├── routes/                # health, auth, users, captain, teams, messages, notifications, admin
│   ├── services/              # auth, email, user, team, invitation, message, notification,
│   │                          # intelligence (Five-Engine bridge), practice_plan, admin
│   └── utils/                 # Marshmallow validators, JSON envelopes, security, pagination
├── scripts/create_admin.py    # Secure env-based admin bootstrap
├── tests/                     # Auth, users, teams, RBAC, admin, Five-Engine integration
├── docs/
│   ├── API_DOCS.md
│   └── postman_collection.json
├── gunicorn.conf.py
├── requirements.txt
└── run.py
```

## External Services Requiring Configuration
- **MongoDB Atlas**: Provide `<CLUSTER_HOST>` in `MONGODB_URI` to enable persistent database storage.
- **SMTP Email (Flask-Mail)**: Configure `MAIL_SERVER`, `MAIL_USERNAME`, and `MAIL_PASSWORD` for real email verification and password reset delivery.
- **Push Notifications (FCM)**: Notifications are stored in MongoDB; `push_delivery_status` honestly reports `fcm_not_configured` until Firebase Cloud Messaging is integrated.
- **OpenAQ API v3**: Configure `OPENAQ_API_KEY` for live monitoring station observations.

## Documentation
- [API Documentation](docs/API_DOCS.md)
- [Postman Collection](docs/postman_collection.json)
