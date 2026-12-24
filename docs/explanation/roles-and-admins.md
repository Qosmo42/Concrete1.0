# Roles and admins

## Goals

1. Nobody can make themselves an admin.
2. A stolen admin password is not enough to use admin powers.
3. Creating the first admin is a normal, documented command, not a manual database edit.
4. Every rule is enforced by the database, so it holds for any client.

## Where the role lives

Each user has a `role` in `public.profiles`: `user` or `admin`. Clients can read it
but **cannot write it**. The column isn't in the `UPDATE` grant, so even a user editing their own
profile through the API gets a permission error.

The role is changed in only three places, all inside the database:

| Path                             | Who can use it                                       |
| -------------------------------- | ---------------------------------------------------- |
| `set_user_role()` function       | An admin who passed two-factor; not on themselves    |
| Inserting into `admin_allowlist` | Someone with database owner access (CLI / dashboard) |
| Deleting from `admin_allowlist`  | Same                                                 |

## Why an allowlist

Every app needs a first admin, and there's nobody to promote them. Common workarounds:

- **Edit the role in the database by hand.** Easy to get wrong, undocumented, and the person must
  already have signed up.
- **Hard-code admin emails in the app or environment variables.** Every deploy carries the list,
  and changing it means redeploying.
- **"First user to sign up is admin".** Whoever finds a fresh deployment first wins.

The allowlist is a table nobody can reach through the API. `npm run admin:add -- you@example.com`
puts an email on it, and two triggers do the rest:

- If that person **already has an account**, they are promoted immediately.
- If they **sign up later**, the sign-up trigger sees the email and creates their profile as admin.
- Removing an email demotes them.

Emails are compared in lowercase, and sign-up requires email confirmation, so nobody can claim an
allow-listed email without receiving mail at it.

## Why two-factor for admins

Admin accounts are the most valuable to attack. With two-factor (an authenticator app), a leaked
or reused password isn't enough.

It's enforced in the database: `is_admin()` returns true only when the user's role is `admin`
**and** their current token has `aal = 'aal2'`, which Supabase Auth only issues after a
successful code. Every admin check (such as changing roles) goes through
`is_admin()`. The `/mfa` page and the redirect in `RequireAuth` exist to guide the person, not to
protect anything.

Two-factor via authenticator app (TOTP) is free on every Supabase plan. Regular users can turn it
on too from their profile.

## Why admins can't demote themselves

So an admin can't accidentally remove the last admin, and the people who can remove an admin are
always someone else. To step down, ask another admin, or use `npm run admin:remove`.

## Losing access

If an admin loses their authenticator, someone with access to the Supabase project runs
`npm run admin:reset-2fa -- them@example.com --remote`. Recovery needs project access, not an
in-app button, because an in-app button would be exactly what an attacker uses.

## Adding a role

The template has just `user` and `admin`. If your app needs more (for example `creator` for
people who publish), add it in a new migration and use it in your policies:

```sql
alter type public.app_role add value 'creator';
```

```sql
create policy "posts: creators publish"
on public.posts for update to authenticated
using (owner_id = (select auth.uid()))
with check (public.current_user_role() in ('creator', 'admin'));
```

Then add it to the `ROLES` list in `src/features/admin/AdminUsersPage.tsx` so admins can assign
it, and run `npm run db:types`.
