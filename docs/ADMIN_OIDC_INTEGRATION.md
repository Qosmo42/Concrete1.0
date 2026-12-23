# Administrator OIDC Integration Plan

## Status and non-goals

This document defines the integration contract for a future administrator sign-in
flow. It is a design and implementation checklist, not an implemented login
system. The repository currently has tenant-scoped external identity mapping,
RBAC services, hashed server-side administrator-session primitives, OIDC
transaction primitives, a server-side pre-authentication adapter, a route-free
Authlib authorization-code exchange and ID-token verification adapter, and
post-verification claim checks. It does not yet have a complete OIDC browser
flow, login/callback/logout routes, integrated cookie handling, CSRF middleware,
or browser integration. Do not expose administrative routes until those pieces
are implemented and reviewed together.

## Trust boundaries

The browser is an untrusted client. It may initiate sign-in and receive a
session cookie, but it must never choose its own tenant membership, role,
permissions, administrator UUID, or verified identity claims.

Only a vetted OIDC relying-party component may establish the verified identity.
The application may pass the resulting exact issuer and subject to
`load_admin_principal`; it must not pass email as an identity key or accept
claims copied from request parameters, headers, or browser storage.

The application must not implement JWT signature verification by hand. Use a
maintained OIDC/OAuth library and the provider's trusted discovery/JWKS metadata.

## Authorization Code Flow with PKCE

The future flow should use Authorization Code Flow with PKCE (S256):

1. Generate cryptographically random, one-time state, nonce, and PKCE verifier.
2. Bind the transaction values to a short-lived server-side pre-authentication
   record; do not place secrets in application logs.
3. Redirect only to a configured provider authorization endpoint and a
   pre-registered exact callback URI.
4. On callback, require and verify state before exchanging the authorization
   code using the PKCE verifier.
5. Validate the ID token using the OIDC library: signature, an explicitly
   trusted issuer, intended audience/client ID, expiry and applicable time
   claims, nonce, and authorized algorithm policy.
6. Reject issuer/subject values that are missing, malformed, or not mapped to
   an active administrator in the selected tenant.
7. Resolve the administrator through `load_admin_principal` using the
   validated issuer and subject. Do not auto-provision unknown identities.
8. Issue a fresh server-side session using `issue_admin_session` only after
   all checks succeed.
9. Return the opaque session secret only through a properly configured cookie;
   never include it in JSON, a URL, HTML, analytics, or logs.
10. Consume the pre-authentication transaction so state, nonce, and code cannot
    be replayed.

The tenant-selection design must be explicit. A tenant slug or invitation may
help select a candidate tenant, but it is not proof of membership. The final
membership is always resolved from the database using the validated external
identity pair and tenant.

## Provider configuration

Keep provider configuration server-side and deployment-specific. A syntactically valid HTTPS issuer URL is not automatically trusted: compare the discovered metadata issuer exactly to this configured issuer, and reject any mismatch. The configured value itself must come from trusted deployment configuration, never a request:

- Exact issuer URL (no wildcard or suffix matching).
- Client ID and confidential-client secret, if the selected flow requires one.
- Exact registered redirect URI.
- Allowed post-login destinations from a fixed allowlist.
- TLS-only metadata/JWKS endpoints and normal certificate validation.
- Explicit algorithm policy supported by the chosen library.

Never accept an issuer URL, JWKS URL, audience, callback URL, or redirect
destination from an untrusted request. Do not commit provider secrets to Git.

## Browser session boundary

After successful OIDC validation, create a new authenticated session; never
upgrade or reuse a pre-authentication session identifier. The session service
stores only the digest of the random bearer secret.

For production HTTPS, use a host-only cookie with `Secure`, `HttpOnly`,
an explicit `SameSite` policy, and a narrow path. Prefer a `__Host-` cookie
name when deployment constraints permit. Do not put session identifiers in
localStorage, sessionStorage, URLs, fragments, or client-readable JavaScript.

Logout must revoke the server-side session first and then clear the cookie.
Authentication, privilege changes, and other trust-boundary transitions must
rotate the session. Account deactivation must invalidate existing sessions.

## CSRF, CORS, and request protection

For cookie-authenticated state-changing requests:

- Require a session-bound synchronizer CSRF token.
- Validate the request Origin against an exact configured allowlist.
- Treat SameSite as defense-in-depth, not the sole CSRF defense.
- Do not enable wildcard origins with credentialed CORS.
- Keep allowed methods and headers minimal.
- Apply rate limits to sign-in initiation, callbacks, and session creation.
- Use generic authentication failure responses to reduce account discovery.
- Set appropriate security headers and avoid unsafe inline scripts.

Read-only endpoints still require authentication and authorization. Every
administrative route must call a permission-checked service; routes must not
call lower-level lifecycle functions directly.

## Failure handling and audit

Fail closed when provider metadata, signature validation, state, nonce,
audience, issuer, expiry, or tenant membership cannot be verified. Do not
fall back to email matching or a local bypass account.

Audit security-relevant outcomes with minimal metadata: provider identifier,
tenant, internal administrator ID when known, action, outcome, and timestamp.
Never log authorization codes, ID/access/refresh tokens, cookies, session
bearers, PKCE verifiers, or raw authentication headers.

## Required test plan

Before enabling any admin route, add automated tests for:

- Invalid signature, issuer, audience, expiry, nonce, and state.
- Unknown and inactive external identities.
- Cross-tenant membership isolation.
- One-time callback/state/code consumption and replay rejection.
- PKCE verifier mismatch.
- Safe redirect allowlisting and callback URI exact matching.
- Cookie flags and session rotation.
- CSRF token and Origin rejection.
- Logout revocation, idle/absolute expiry, and deactivation invalidation.
- Permission denial before any mutation or audit side effect.
- No secrets in logs, response bodies, URLs, or audit metadata.

Use a local mock OIDC provider and synthetic identities in tests. Never test
against accounts or systems without explicit authorization.

## Release gate

Administrative HTTP endpoints remain disabled until a maintainer has verified
the complete OIDC-to-session-to-CSRF-to-RBAC path, all tests pass, configuration
is documented, secrets are provisioned outside the repository, and an
independent security review has approved the deployment-specific design.


## Implemented transaction primitives

The repository now contains `backend/app/oidc_transactions.py` and migration
`0008_admin_oidc_transactions`. The service creates high-entropy state and
nonce values, an S256 PKCE challenge, and a short-lived server-side transaction.
Only SHA-256 digests of state and nonce are persisted. State consumption uses a
conditional database update so a consumed or expired transaction is rejected;
the caller must commit the transaction to make consumption durable.

The PKCE verifier is encrypted at rest in the short-lived transaction row.
`backend/app/oidc_pre_auth.py` now provides a narrow adapter: its start result
contains state, nonce, S256 challenge, and a browser-binding token, but never
the verifier. The HTTP handler must place the binding token only in the
HttpOnly cookie helper; it must not serialize that token or verifier into a
browser-readable response. Callback consumption requires the same binding
cookie and returns the verifier only to trusted server-side code. The caller
owns commit/rollback so the one-time consumption becomes durable atomically.
This adapter still does not exchange authorization codes, validate ID-token
signatures/claims, contact discovery/JWKS endpoints, or expose login/callback
routes.

The new tests cover S256 challenge generation, one-time state consumption,
nonce comparison, expiry, unknown tenants, and invalid transaction lifetimes.


## Static provider configuration validation

`backend/app/oidc_config.py` validates deployment-supplied issuer, client ID,
registered callback URI, and exact post-login redirect allowlist. Production
configuration requires HTTPS. Development HTTP is restricted to localhost.
The redirect helper uses exact string membership, not prefix, suffix, or
wildcard matching. These checks do not replace OIDC discovery validation,
TLS verification, token signature verification, or issuer/audience/nonce
validation by a maintained OIDC relying-party library.

Automated tests cover malformed URLs, credentials embedded in URLs, query
strings, non-HTTPS production URLs, unsafe development hosts, and redirect
lookalikes.


## Post-verification claim boundary

`backend/app/oidc_claims.py` contains defense-in-depth checks for issuer,
subject, audience, authorized party (`azp`), expiry, issued-at, optional
not-before, and nonce. It accepts a claims mapping only after a maintained
OIDC relying-party library has verified the ID-token signature and cryptographic
profile. This helper is not a JWT parser or signature verifier and must never
be called with unverified decoded token data. The trusted adapter must still
enforce its configured algorithm policy, trusted JWKS provenance, TLS
verification, and library-level token validation before passing claims here.
The helper also does not replace provider discovery, authorization-code
exchange, or secure PKCE verifier storage.

## Authlib client registration (implemented)

`backend/app/oidc_client.py` now registers a Starlette-compatible Authlib OIDC
client using only the deployment-configured issuer, client ID, callback
configuration, and confidential client secret. Authlib receives the issuer's
discovery metadata URL and the `openid` scope. The secret is supplied at
runtime and must come from deployment secret storage, never source control.

This is client construction only: no discovery request is made during unit
tests, and no login/callback/logout route is enabled. Do not call
`authorize_redirect` or `authorize_access_token` in a route until the
transaction storage and browser session boundary have been integrated and
reviewed. Authlib's Starlette flow uses the request session to retain
authorization state and related temporary values; the project must provide a
properly protected server-side session implementation rather than placing
PKCE verifiers or other sensitive transaction values in a client-readable
cookie. The existing OIDC transaction table and session service still require
a deliberate adapter before a browser flow can be enabled.

## Verified identity resolution adapter (implemented)

`backend/app/oidc_identity.py` now composes the post-verification claim
checks with the existing tenant-scoped external identity lookup. It rejects
invalid issuer, audience, time, or nonce claims before attempting the database
lookup, and it returns no administrator for unknown, inactive, or
cross-tenant identities. Synthetic tests cover these boundaries.

This adapter is not a token verifier. Its `verified_claims` argument is a
strict trust boundary: callers must pass claims only after Authlib has
successfully validated the ID-token signature and cryptographic profile.
The adapter does not exchange authorization codes, persist PKCE verifiers,
create browser sessions, or expose HTTP routes. It must not be wired directly
to unverified decoded JWT payloads.

## OIDC transaction metadata retention (implemented)

`backend/app/oidc_retention.py` provides a bounded cleanup service for
expired authorization transactions. It deletes only records whose expiry is
older than a configurable retention cutoff, processes at most 5,000 records
per call, validates timezone-aware time input, and leaves recent/active
transactions untouched. The caller owns the database transaction and commit.
The service is maintenance-only; it does not participate in authentication,
does not expose an HTTP route, and does not delete administrator sessions or
audit records. Tests cover retention boundaries, batch limits, and invalid
parameters. Production scheduling and database-specific operational monitoring
remain deployment responsibilities.

## Encrypted PKCE verifier persistence (implemented)

Migration `0009_oidc_pkce_verifier` adds a nullable encrypted-verifier column
for compatibility with transactions created before the migration. New
transactions encrypt the verifier with Fernet before persistence. The
encryption key is injected by the trusted backend caller and must be loaded
from deployment secret storage; it must never be committed to the repository,
returned to a browser, or written to logs. Consumption decrypts the verifier,
recomputes its S256 challenge, and only then attempts the one-time conditional
state consumption. Legacy rows without an encrypted verifier, corrupted
ciphertext, and a wrong key fail closed. Key rotation and re-encryption of
still-live transactions must be designed by the deployment before rotating
the configured key. This remains a service primitive, not a browser login
flow or a replacement for Authlib's full OIDC validation.

## Initiating-browser binding (implemented)

Migration `0010_oidc_browser_binding` adds a SHA-256 digest of a random,
short-lived browser-binding token to each OIDC transaction. The raw token is
returned only to the trusted backend integration, which must set it in a
short-lived, host-only, Secure, HttpOnly cookie with an explicit SameSite
policy and narrow path. The callback adapter must present that cookie value
alongside state; the service compares its digest in constant time before
allowing transaction consumption. Missing or incorrect bindings fail closed.
The cookie integration and browser routes are not yet implemented. The route-free
server-side authorization URL and callback adapters are documented below. Existing pre-migration rows have no binding
digest and cannot be consumed by this stricter service.

## Runtime key loading (implemented)

`backend/app/oidc_secrets.py` loads the Fernet key from
`MITMA_OIDC_PKCE_ENCRYPTION_KEY` (or an explicitly supplied environment
mapping in tests). Missing, malformed, and non-ASCII values fail closed.
The application never generates a replacement key automatically. Provision
one stable key through the deployment's secret manager and restrict access to
the backend process. Losing or rotating this key makes outstanding encrypted
transactions unreadable; expire outstanding login transactions before planned
rotation. The example environment file documents the variable but contains
no real key.


## Server-side pre-authentication adapter

`backend/app/oidc_pre_auth.py` coordinates transaction creation and one-time
callback consumption. Its start result deliberately omits the PKCE verifier;
the browser-binding value is intended only for the HttpOnly cookie helper.
The callback adapter fails closed when the cookie is absent or incorrect and
returns the verifier only to the trusted route/service layer. It leaves SQL
transaction ownership with the caller. Unit tests cover verifier non-exposure,
missing/wrong binding, expiry, replay, and wrong encryption key. No HTTP routes
or token exchange are enabled by this adapter.


## Post-verification session establishment service

`backend/app/admin_login.py` now composes the trusted identity-to-tenant
lookup with creation of a fresh server-side administrator session. It accepts
the typed identity emitted by the post-verification claims helper and the
tenant bound to the consumed OIDC transaction. Unknown, inactive, or
cross-tenant identities fail closed and do not receive sessions. The service
does not parse tokens or verify signatures; its caller must first use the
maintained OIDC relying-party library and validate issuer, audience, expiry,
nonce, and PKCE context. Session and transaction writes remain in the
caller-owned database transaction. Tests use synthetic identities only.


## Server-side authorization URL adapter (implemented)

`backend/app/oidc_authorization.py` now builds the provider authorization URL
from the persisted `OIDCLoginStart` transaction. It supplies the exact
configured callback URI, transaction state and nonce, and the stored PKCE
challenge with `S256`. The callback adapter independently recomputes the
PKCE challenge from the decrypted verifier and compares it in constant time
before any token exchange. It uses Authlib's lower-level
`create_authorization_url()` method and does not call the Starlette
`authorize_redirect()` helper, so it does not store state in a request
session or generate a second, unrelated PKCE verifier.

Before returning the URL, the adapter rechecks the discovery issuer and
required HTTPS/code-flow metadata, verifies that Authlib's URL points to the
configured provider authorization endpoint, and checks that all security
parameters occur exactly once with their expected values. The raw PKCE
verifier and browser-binding token are never included in the authorization
URL. Tests use a fake provider client and synthetic transaction values; no
external identity provider or browser flow is contacted.

## OIDC callback parameter parser (implemented)

`backend/app/oidc_callback_params.py` extracts exactly one authorization
`state` and one `code` from parsed query pairs. It rejects duplicate
security parameters, missing or malformed values, and provider error
responses. If the optional authorization-response `iss` parameter is present,
it must exactly match the deployment-configured issuer. Provider-supplied
error descriptions are never included in returned errors. The parsed state
and code are excluded from the dataclass representation to reduce accidental
logging. This parser does not consume state, validate a browser binding, or
authenticate an identity; those remain separate mandatory server-side steps.

## Authlib callback adapter (verified against Authlib 1.9.12 source)

The registered Starlette client in `backend/app/oidc_client.py` remains a
provider-client factory. The route-free
`backend/app/oidc_callback.py` adapter now uses Authlib's documented lower-level
methods, `fetch_access_token()` and `parse_id_token()`, without calling the
Starlette convenience methods `authorize_redirect()` or
`authorize_access_token()`.

Authlib's Starlette convenience flow stores state and related protocol values
in the framework request session. MITMA therefore keeps state, nonce hash,
browser binding, and encrypted PKCE verifier in its own short-lived
server-side transaction. The nonce is also encrypted at rest and is released
only inside the server-side callback context, so Authlib can validate the
ID-token nonce without storing plaintext nonce data in the database.

The callback adapter performs these checks in order:

1. It requires an already-consumed server-side callback context and validates
   that the nonce matches the stored nonce digest.
2. It loads provider discovery metadata and requires an exact match between
   discovered and configured issuer.
3. It validates the discovery authorization, token, and JWKS endpoints as
   absolute HTTPS URLs without embedded credentials or fragments; it requires
   Authorization Code support, advertised PKCE S256, and the configured
   `client_secret_basic` method when the provider publishes supported methods.
4. It rejects missing or unsupported ID-token signing algorithms; the accepted
   allowlist excludes `none` and symmetric HMAC algorithms.
5. It exchanges the authorization code using the confidential registered
   client, exact configured redirect URI, and transaction-bound PKCE verifier.
6. It calls Authlib's `parse_id_token()`, which verifies the signature against
   provider JWKS and validates OIDC claims including issuer, audience, time
   claims, and nonce.
7. It applies MITMA's additional issuer/client/nonce checks and returns only
   the immutable verified issuer/subject identity. Access tokens and ID tokens
   are not returned or persisted by this adapter.

Authlib is constrained to `>=1.9.12,<2.0`. This minimum includes the 1.9.0
security change that no longer permits an ID-token claim to disable nonce
validation. Provider metadata is still treated as untrusted until its issuer
matches the configured value, and all metadata/JWKS traffic must use normal
TLS certificate validation.

This is a server-side protocol adapter, not a complete browser login system.
It does not add HTTP routes, cookies, session issuance, logout, CSRF middleware,
or admin endpoint exposure. The caller must durably consume the transaction
before invoking the exchange, then pass the returned identity and transaction
tenant to `establish_admin_session_after_oidc` within a caller-owned database
transaction.

Reference: Authlib's current [web-client documentation](https://docs.authlib.org/en/stable/oauth2/client/web/index.html),
[async OIDC client implementation](https://github.com/authlib/authlib/blob/v1.9.12/authlib/integrations/base_client/async_openid.py),
and [1.9.12 release](https://github.com/authlib/authlib/releases/tag/v1.9.12).
The integration tests use synthetic callback data and a fake client; they do
not contact a real identity provider or claim end-to-end browser verification.

