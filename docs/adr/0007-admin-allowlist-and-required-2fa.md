# 0007. Admin allowlist and required two-factor

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Admins need a reliable way to be created and should be hard to impersonate. Earlier projects
created admins by editing a database column by hand, which was undocumented, error-prone and only
worked after the person had signed up.

## Decision

- Store roles in `profiles.role`, never writable by clients.
- Create admins through an `admin_allowlist` table (no API access) managed by
  `npm run admin:add|remove|list`. Triggers promote matching users at sign-up or immediately.
- After the first admin, promote others in the app through `set_user_role()`.
- `is_admin()` requires the session to have passed two-factor (`aal2`). Every admin permission
  uses it.
- Recover a lost authenticator with `npm run admin:reset-2fa`, which needs project access.

See [Roles and admins](../explanation/roles-and-admins.md) for the reasoning.

## Alternatives considered

- **Manual SQL updates**: what we're replacing.
- **Admin emails in environment variables**: the list ships with every deploy and needs a
  redeploy to change.
- **First sign-up becomes admin**: a race anyone can win on a new deployment.
- **Two-factor enforced only in the UI**: bypassable by calling the API directly.

## Consequences

- Admins must set up an authenticator app before using admin features.
- There is one documented way to grant, revoke and recover admin access, for local and hosted
  projects alike.
- Recovery requires someone with Supabase project access.
