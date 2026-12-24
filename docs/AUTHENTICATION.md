# Authentication

## Architecture

Authentication uses Laravel Fortify with Laravel's session guard, the existing User model, Inertia views, and the existing `MustVerifyEmail` implementation. Fortify provides registration, login/logout, email verification, password reset, password confirmation, two-factor challenges, and recovery codes. Passkeys and third-party authentication are not enabled.

Fortify is configured with `confirm: true` and `confirmPassword: true` for two-factor authentication. Authenticated Inertia props contain only `id`, `name`, `email`, `role`, and `email_verified_at`; passwords, remember tokens, TOTP secrets, recovery codes, and the full User model are not shared.

## Registration and login

Public registration asks for name, email, password, and password confirmation. Email and name are trimmed; email is lowercased before validation and storage. The creation action explicitly stores only those fields, so submitted `role` values are ignored. The database and User model default new accounts to `participant`, and role is excluded from mass assignment.

Fortify's login limiter remains five attempts per minute per normalized email/IP pair. Password reset link requests are limited to five per minute and reset submissions to ten per minute for each normalized email/IP pair. Email verification links use Fortify's signed URL and expiration behavior; verification and resend endpoints are limited to six requests per minute by Fortify.

Successful login, two-factor completion, and email verification redirect according to the stored role. A same-origin intended path is honored only if its matched route is in the role's allowlist. External, malformed, unknown, or other-role destinations are ignored. Unknown database roles fail closed and the session is cleared.

## Email verification

The User model implements `MustVerifyEmail`. Participant and administrator dashboards require `auth` and `verified`; newly registered accounts remain unverified until the signed link is used. Users awaiting verification can resend the message or log out. Changing an email resets verification and sends a new verification message.

Local mail uses the configured local mailer (normally the log mailer). Production delivery is not confirmed. Configure and test SMTP before deployment; keep SMTP credentials outside documentation and source control.

## Password reset and confirmation

Fortify handles reset tokens, token expiry, password updates, and password confirmation. Password reset requests are rate-limited by the app middleware. Production password defaults require a 12-character minimum, mixed case, letters, numbers, symbols, and the framework's uncompromised check. The admin provisioning command always enforces a 12-character mixed-case, numeric, and symbol policy.

## Two-factor authentication

Participants may enable 2FA in **Pengaturan Keamanan**. Administrators must complete and confirm enrollment before the admin dashboard or administrative policies authorize them. Admins can use their confirmed authenticator or Fortify recovery codes at login. Admin 2FA cannot be disabled through the Fortify endpoint; an admin without confirmed 2FA is sent to security settings before protected admin access.

The authenticated, verified `GET /settings/security` page does not require a fresh password confirmation, so an administrator who has not enrolled can reach the enrollment screen. Fortify's authenticated and `password.confirm` middleware continues to protect enrollment, confirmation, QR/secret retrieval, and recovery-code endpoints. When a JSON request reaches one of those endpoints after the password-confirmation timeout, Laravel responds with HTTP 423 and the user must confirm their password; this is distinct from an authorization 403. Those secrets are fetched only for the authenticated owner and are not put in shared Inertia props or logs by application code. Recovery codes are loaded only after the user requests them and the 2FA section is active.

### Admin enrollment flow

1. Verify the administrator email and sign in. If no confirmed 2FA exists, `/admin` redirects to `security.edit` (the security settings route).
2. Open security settings. Confirm the current password when Fortify prompts before an enrollment or sensitive 2FA request.
3. Start enrollment, retrieve the QR/setup key, and submit a current authenticator code to Fortify's confirmation endpoint.
4. After Fortify records confirmation, the admin dashboard is accessible. Subsequent sign-ins require the Fortify 2FA challenge.

The page route is intentionally available to authenticated, verified accounts to avoid blocking enrollment. This does not relax protection on Fortify's sensitive endpoints. `DELETE /user/two-factor-authentication` remains forbidden for administrators.

### Administrator provisioning

Run `php artisan app:create-admin` in a trusted local terminal. The command prompts for name, email, and a hidden password plus confirmation, lowercases email, rejects duplicate addresses, hashes the password through the User cast, assigns `admin` explicitly, leaves email unverified, and sends the normal verification notification. It never promotes an existing account, prints the password, or runs automatically during seeding.

After provisioning, the administrator verifies their email, signs in, opens security settings, confirms authenticator enrollment, and then enters `/admin`. In local development, inspect the configured local mail output privately for the signed verification link. Do not paste that link into logs, tickets, or shared chat.

### Account recovery

Use Fortify recovery codes if the authenticator device is unavailable. If both the authenticator and all recovery codes are lost, use the trusted operator's identity verification and account recovery procedure; no public bypass or recovery endpoint exists. A trusted operator may reset the account's 2FA state through a controlled server-side maintenance process, after verifying account ownership. The account remains blocked from admin routes until a new authenticator is confirmed. This operator procedure must be formalized before production operation.

## Production prerequisites

- Use HTTPS and set `APP_ENV=production`, `APP_DEBUG=false`, and `APP_URL` to the HTTPS origin.
- Keep `APP_KEY`, database credentials, and SMTP credentials in protected deployment configuration.
- `SESSION_SECURE_COOKIE` defaults to true when `APP_ENV=production`; retain `HttpOnly`, `SameSite=Lax`, and session regeneration behavior.
- Configure and test SMTP, signed verification links, password reset delivery, and the mail sender domain.
- Configure trusted proxy/host settings correctly before accepting traffic through a reverse proxy.
