# Administrator Session Security Design

## Status

The server-side session record, hashed-token issuance, validation, idle/absolute
expiry checks, account-active checks, and revocation service now exist with tests.
This remains a service-layer milestone only: no session cookie, login endpoint,
token issuer, OIDC callback, or browser authentication route is implemented.
Administrative HTTP routes remain disabled until the complete identity and
browser session boundary is implemented and independently reviewed.

## Security objectives

- Bind each authenticated session to one immutable administrator identity and
  one tenant membership loaded by trusted server code.
- Keep session bearer material out of URLs, logs, analytics, audit metadata,
  and browser-accessible JavaScript.
- Support prompt server-side revocation after account deactivation or logout.
- Prevent cross-site request forgery for cookie-authenticated state changes.
- Keep authorization decisions server-side and deny by default.

## Session record

A future server-side session store should persist only a cryptographic digest
of a high-entropy, randomly generated opaque session secret, together with:
session ID, tenant ID, administrator ID, creation time, last-seen time,
absolute expiry, idle expiry, revocation time, and a minimal authentication
context. Never persist the raw bearer secret.

The raw secret should be issued once in a cookie and never returned in API
JSON. The session lookup must use a constant-time digest comparison where
applicable and must reject expired, revoked, or malformed records.

## Cookie requirements

For a production HTTPS deployment, the session cookie must be configured with
'Secure', 'HttpOnly', an appropriate 'SameSite' policy, a narrow path, and no
unnecessary Domain attribute. Cookie names should use the '__Host-' prefix
where deployment constraints permit. Do not place session identifiers in
query strings, fragments, local storage, or application logs.

Local HTTP development must use a separate explicitly non-production
configuration; it must never silently weaken production cookie settings.

## Lifecycle and rotation

- Issue a fresh session after successful authentication; do not adopt a
  pre-authentication session identifier.
- Rotate the session after authentication and any future privilege change.
- Enforce both idle and absolute expiry on the server.
- Logout revokes the server-side record before clearing the cookie.
- Account deactivation must cause session validation to fail immediately,
  even if a session has not reached its expiry.
- Password or identity-provider recovery events should trigger session
  revocation through a trusted administrative workflow.
- Concurrent-session policy and recovery procedures must be explicitly
  documented before production.

## CSRF and browser controls

Cookie-authenticated state-changing requests require a CSRF defense, such as
a synchronizer token bound to the server-side session plus strict Origin
validation. SameSite is defense-in-depth, not the only CSRF control. Use
appropriate content security policy and avoid unsafe inline script patterns.
CORS must use explicit trusted origins and must not combine credentialed
requests with wildcard origins.

## Authorization boundary

Every administrative request must:
1. Resolve the session server-side and reject invalid or revoked sessions.
2. Reload the administrator's current active state, tenant membership, role,
   and custom grants from the database.
3. Build the trusted 'AdminPrincipal' from those database values.
4. Call a permission-checked service function.
5. Record security-relevant changes in the tenant-scoped audit history.

Never trust tenant IDs, roles, permission lists, or administrator IDs supplied
by the browser. Do not rely on a long-lived role snapshot inside a session.

## Operational safeguards

Use TLS for all non-local traffic. Apply rate limits to authentication and
session creation, avoid account-enumeration responses, monitor repeated
authentication failures, and keep secrets in a managed secret store. Define
key rotation, database backup protection, incident response, and audit
retention before deployment.

## Deferred implementation checklist

- Trusted OIDC authorization-code flow with PKCE and exact issuer/audience
  validation.
- State and nonce validation, callback allowlisting, and safe redirect policy.
- Server-side session model and migration with hashed opaque secrets.
- Secure cookie issuance, rotation, expiry, and revocation.
- CSRF token and Origin validation middleware.
- Session invalidation on administrator deactivation and permission changes.
- Integration tests for replay rejection, expiry, logout, CSRF, and tenant
  isolation.
- Security review before enabling any administrative HTTP endpoint.

This design is not a claim of production readiness or a substitute for a
formal threat model and deployment-specific security review.


## Implemented service-layer controls

The current implementation stores a SHA-256 digest of a randomly generated
opaque bearer value in `admin_sessions`; the raw value is returned only once
from the issuance function. Validation reloads the administrator's current
active state, role, and custom grants from the database, enforces idle and
absolute expiry, and slides idle expiry without extending absolute expiry.
Explicit revocation is recorded in the audit history. Deactivating an administrator
also revokes all of that account's active sessions in the same transaction. The
service does not
issue cookies or authenticate a user; issuance must follow a trusted
authentication boundary.


## CSRF primitive milestone

The repository now includes tested helpers to generate high-entropy synchronizer
tokens, compare tokens safely, and validate exact trusted origins. They are
not wired into HTTP middleware and no CSRF token is persisted yet. The future
route integration must bind each token to its exact server-side session and
reject state-changing requests that fail token or Origin validation. See
[CSRF Protection](CSRF_PROTECTION.md) for the integration contract.


## Session-bound synchronizer token

The session service now creates a separate random CSRF synchronizer token at
session issuance and stores only its SHA-256 digest. Validation requires the
specific server-side session ID and rejects expired, revoked, or inactive
administrator sessions. Rotation replaces the digest and immediately makes
the previous token invalid. Legacy session records without a digest are
rejected for CSRF validation. The raw CSRF token is returned once by the
service and must be delivered separately from the HttpOnly session cookie.

This is not yet wired to HTTP middleware or browser routes. A future integration
must obtain the session ID from the trusted server-side session lookup, not from
an untrusted client-supplied tenant or administrator identity.

## Browser cookie policy (implemented, routes not enabled)

`backend/app/browser_cookies.py` centralizes response-cookie handling for
the future admin session and OIDC browser-binding token. Both use host-only
`__Host-` cookie names, `Secure`, `HttpOnly`, `Path=/`, and
`SameSite=Lax`, with no `Domain` attribute. The administrator session
cookie is limited to eight hours and the OIDC binding cookie to ten minutes.
Logout/invalidation helpers expire both cookies with matching attributes.
The module only writes headers; it does not authenticate, validate CSRF, or
activate routes. Deployments must serve the admin boundary over HTTPS.
