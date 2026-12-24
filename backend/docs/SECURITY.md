# Backend Security Notes

## Current Controls

- **Password hashing:** User and admin passwords are hashed using `BCryptPasswordEncoder` before storage.
- **Stateless API:** Session creation is set to `SessionCreationPolicy.STATELESS`; CSRF protection is disabled for token-based JSON API calls.
- **Token lookup:** Requests bearing `Authorization: Bearer <token>` are resolved against `Account.token` in `OncePerRequestFilter`, setting `ROLE_<user.role>` in `SecurityContextHolder`.
- **Route authorization:**
  - Public: `/api/auth/**`, `/error`, `GET /api/opportunities`, `GET /api/help-requests`.
  - Admin only: `/api/admin/**` (`hasRole("admin")`).
  - All other routes require authentication.
- **Field protection:** `Account.password`, `Account.token`, `Opportunity.json`, `HelpRequest.userId`, and `HelpRequest.pledgers` are annotated with `@JsonIgnore` so they are never serialized to clients.
- **Secret handling:** Database and admin credentials are read from environment variables (`DB_USER`, `DB_PASSWORD`, `ADMIN_PASSWORD`) rather than hardcoded in `application.properties`.
- **Input validation:** Request bodies use Jakarta Bean Validation (`@NotBlank`, `@Email`, `@Size`, `@Pattern`).

## Hardening Checklist for Production

- Serve all traffic behind HTTPS so Bearer tokens are never transmitted in plaintext.
- Add token expiration (`expiresAt`) and a logout endpoint (`POST /api/auth/logout`) that clears `Account.token`.
- Restrict CORS allowed origins from `http://localhost:5173` to your production frontend domain via configuration.
- Add rate limiting on `/api/auth/login` and `/api/auth/register`.
- Review `server.error.include-message=always` before production deployment so internal errors do not leak unexpected details.
- Replace opaque UUID tokens with signed JWTs or hashed database tokens if multi-device sessions are required.
