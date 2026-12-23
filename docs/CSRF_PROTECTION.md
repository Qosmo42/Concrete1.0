# CSRF Protection Primitives

## Status

This milestone adds small, tested primitives only. It does not install
middleware, issue cookies, persist synchronizer tokens, or enable administrator
HTTP routes. The caller must store each CSRF token server-side and bind it to
one authenticated session. A token from one session must never be accepted for
another session.

## Token handling

Generate a high-entropy synchronizer token with `generate_csrf_token`.
Store it in the server-side session record or a dedicated session-bound store.
Return it to the authenticated browser through a response mechanism designed
for CSRF tokens (it must not be the HttpOnly session cookie). On a state-changing
request, compare the presented token with the stored token using
`validate_csrf_token`. Reject missing, malformed, or mismatched values.

Do not put CSRF tokens in URLs or logs. Rotate the token when the authenticated
session is rotated. Do not accept a token from a different session.

## Origin validation

Use `is_trusted_origin` with an explicit set of configured origins. Matching
is exact on scheme, host, and port. Wildcards, suffix matches, paths, query
strings, fragments, user information, and non-local plain HTTP origins are
rejected. Plain HTTP is permitted only for explicitly configured localhost
development origins.

The reverse proxy and deployment must preserve the browser Origin header
correctly. Missing Origin should be handled by an explicit deployment policy;
it must not silently bypass CSRF token validation.

## Integration gate

Before using these helpers in routes, add a persistent session-bound CSRF token
storage strategy and integration tests for:
- token issuance and rotation with session lifecycle;
- rejection of cross-session token reuse;
- rejection of missing and invalid tokens on every state-changing route;
- exact Origin allowlisting and production HTTPS enforcement;
- logout, expiry, and administrator deactivation;
- CORS configuration without wildcard credentialed origins.

These helpers do not replace authentication, authorization, SameSite cookies,
or a deployment-specific security review.


## Session-bound implementation milestone

Administrator session issuance now generates a separate synchronizer token and
stores only its SHA-256 digest in `admin_sessions.csrf_token_hash`. The raw
CSRF token is returned once alongside the raw session bearer at issuance; it
must be delivered through a separate browser-readable CSRF response mechanism,
never embedded in the HttpOnly session cookie. The service can validate a
presented token against a specific session and rotate it. Rotation invalidates
the previous token. Revoked, expired, or deactivated-account sessions fail
validation. Existing sessions with no CSRF digest fail closed.

The database migration is `0007_admin_session_csrf`. These are service-layer
primitives only; no browser route, cookie, middleware, or HTTP state-changing
endpoint has been enabled.


## Combined mutation request gate

`backend/app/admin_http_security.py` now combines exact Origin validation
with the session-bound synchronizer-token check. Cookie-authenticated
state-changing routes must call this gate before any mutation service, then
perform authentication and RBAC checks independently. Missing or untrusted
Origin and missing/invalid/expired-session CSRF tokens fail closed. This
helper is not automatically installed as middleware and does not create or
authenticate sessions.
