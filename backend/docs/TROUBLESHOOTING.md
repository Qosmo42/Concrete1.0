# Backend Troubleshooting Guide

## Startup Errors

### `Communications link failure` / Connection refused on port `3306`
- Verify the MySQL 8 service is running (on Windows: check service `MYSQL80` in `services.msc` or run `Get-Service MYSQL80`).
- Confirm MySQL is listening on `localhost:3306`, matching `spring.datasource.url` in `src/main/resources/application.properties`.

### `Access denied for user 'root'@'localhost'`
- Set `DB_PASSWORD` (and `DB_USER` if not `root`) in the **same terminal** where you run `mvn spring-boot:run`:
  ```powershell
  $env:DB_PASSWORD="your-mysql-password"
  mvn spring-boot:run
  ```

### Port `8080` already in use (`Web server failed to start`)
- Stop the existing backend process using port 8080, or run with a different port temporarily:
  ```powershell
  mvn spring-boot:run -Dspring-boot.run.arguments=--server.port=8081
  ```

### `mvn` or `java` is not recognized
- Install JDK 17+ and Apache Maven 3.8+, then verify:
  ```powershell
  java -version
  mvn -version
  ```

## Authentication & API Errors

### Admin login returns `401 Unauthorized`
- The admin user (`admin@helphands.demo`) is seeded only when `ADMIN_PASSWORD` is non-blank and the email is not yet in `account`.
- Set `$env:ADMIN_PASSWORD="..."` before the first run.

### Protected endpoint returns `403 Forbidden`
- Ensure the request includes `Authorization: Bearer <token>` with the latest token from `/api/auth/login` or `/api/auth/register`.
- Note that logging in again replaces `account.token`, invalidating older tokens.
- Endpoints under `/api/admin/**` require a user with `role = "admin"`.

### `409 Conflict` when registering or applying
- Registration: `"Email already registered"` — email matching is case-insensitive and trimmed.
- Application: `"Already applied"` or `"This shift is full"` (`availableSlots <= 0`).

### Browser CORS errors from frontend
- `HelpHandsApplication.corsConfigurationSource()` allows `http://localhost:5173` with methods `GET`, `POST`, `PATCH`, and `DELETE`. Ensure the Vite dev server runs on port `5173` or update allowed origins.
