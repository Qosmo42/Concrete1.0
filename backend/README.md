# HelpHands Backend (Spring Boot)

REST API for the HelpHands community volunteering platform, built with Spring Boot 3.3.5, Spring Security, Spring Data JPA, and MySQL 8.

## Prerequisites

- JDK 17+
- Apache Maven 3.8+
- MySQL 8 (running on `localhost:3306`)

## Environment Variables

Copy `.env.example` for reference and export the variables before starting the server:

| Variable | Default | Description |
| --- | --- | --- |
| `DB_USER` | `root` | MySQL username |
| `DB_PASSWORD` | *(empty)* | MySQL password |
| `ADMIN_PASSWORD` | *(empty)* | Password used to seed `admin@helphands.demo` on first startup if blank account does not exist |

## Running Locally

### PowerShell (Windows)

```powershell
cd backend
$env:DB_PASSWORD="your-mysql-password"
$env:ADMIN_PASSWORD="your-strong-admin-password"
mvn spring-boot:run
```

### Bash (macOS / Linux)

```bash
cd backend
export DB_PASSWORD="your-mysql-password"
export ADMIN_PASSWORD="your-strong-admin-password"
mvn spring-boot:run
```

On first run, Spring Boot:
1. Creates the `helphands` MySQL database if it does not exist.
2. Executes `src/main/resources/schema.sql` (`spring.sql.init.mode=always`).
3. Seeds opportunities from `src/main/resources/opportunities.json` when the `opportunity` table is empty.
4. Seeds the admin user (`admin@helphands.demo`) if `ADMIN_PASSWORD` is non-blank and the account is not yet present.

The API listens on `http://localhost:8080` and allows CORS requests from `http://localhost:5173`.

## Authentication

- Passwords are hashed with BCrypt.
- `POST /api/auth/register` and `POST /api/auth/login` return `{ "token": "<uuid>", "user": { ... } }`.
- Protected endpoints require the header:
  ```
  Authorization: Bearer <token>
  ```
- Admin endpoints (`/api/admin/**`) require role `admin`.

## API Overview

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check returning status, service name, database (`mysql`/`sqlite`), counts, and timestamp |
| `POST` | `/api/auth/register` | Public | Register a `volunteer` or `help-seeker` account |
| `POST` | `/api/auth/login` | Public | Authenticate and issue a Bearer token |
| `POST` | `/api/auth/logout` | Required | Invalidate the current user's Bearer token |
| `POST` | `/api/auth/change-password` | Required | Change password and issue a new Bearer token |
| `GET` | `/api/me` | Required | Return the current authenticated user |
| `PATCH` | `/api/me` | Required | Update the current user's `name` and `location` |
| `POST` | `/api/contact` | Public | Submit a contact form message |
| `GET` | `/api/opportunities` | Public | List opportunities (supports `?category=&location=&search=`) |
| `GET` | `/api/opportunities/categories` | Public | List distinct sorted opportunity categories |
| `GET` | `/api/opportunities/{id}` | Public | Get a single opportunity with live `availableSlots` |
| `POST` | `/api/saved/{id}` | Required | Toggle an opportunity ID in the user's saved list |
| `GET` | `/api/applications` | Required | List the current user's applications |
| `POST` | `/api/applications/{id}` | Required | Apply to an opportunity (locks row & decrements slot) |
| `DELETE` | `/api/applications/{id}` | Required | Withdraw an application (locks row & increments slot) |
| `GET` | `/api/help-requests` | Public | List community help requests (supports `?status=&category=`) |
| `GET` | `/api/help-requests/mine` | Required | List help requests created by the current user |
| `GET` | `/api/help-requests/{id}` | Public | Get a single help request by ID |
| `POST` | `/api/help-requests` | Required | Create a new help request (status defaults to `In Review`) |
| `PATCH` | `/api/help-requests/{id}` | Required | Edit own help request while status is `In Review` |
| `DELETE` | `/api/help-requests/{id}` | Required | Delete own help request (or any request as admin) |
| `POST` | `/api/help-requests/{id}/pledge` | Required | Pledge support for a help request |
| `DELETE` | `/api/help-requests/{id}/pledge` | Required | Remove support pledge from a help request |
| `GET` | `/api/admin/summary` | Admin | Return counts of users, opportunities, applications, and help requests |
| `GET` | `/api/admin/contacts` | Admin | List all submitted contact form messages |
| `GET` | `/api/admin/users` | Admin | List all registered user accounts (password & token omitted) |
| `GET` | `/api/admin/applications` | Admin | List volunteer applications (supports `?status=`) |
| `PATCH` | `/api/admin/applications/{id}` | Admin | Update volunteer application status |
| `PATCH` | `/api/admin/help-requests/{id}` | Admin | Update help request status |

See [`docs/API.md`](docs/API.md) for full request/response schemas and validation rules.
