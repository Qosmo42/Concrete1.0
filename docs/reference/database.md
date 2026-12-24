# Database

Everything here is defined in `supabase/migrations/20260101000000_init.sql` and tested in
`supabase/tests/database/rls.test.sql`.

## Roles

| Database role   | Who                  |
| --------------- | -------------------- |
| `anon`          | Anyone not signed in |
| `authenticated` | Anyone signed in     |

| App role (`app_role`) | Meaning                                    |
| --------------------- | ------------------------------------------ |
| `user`                | Default for everyone                       |
| `admin`               | Can change roles, **only with two-factor** |

## Tables

### `profiles`

One row per user, created automatically at sign-up.

| Column                     | Type        | Notes                           |
| -------------------------- | ----------- | ------------------------------- |
| `id`                       | uuid        | = `auth.users.id`               |
| `display_name`             | text        | ≤ 80 characters                 |
| `avatar_path`              | text        | Path in the `user-files` bucket |
| `role`                     | `app_role`  | Not writable by clients         |
| `created_at`, `updated_at` | timestamptz |                                 |

| Who           | Read | Insert | Update                                         | Delete |
| ------------- | ---- | ------ | ---------------------------------------------- | ------ |
| anon          | –    | –      | –                                              | –      |
| authenticated | all  | –      | own row, `display_name` and `avatar_path` only | –      |

### `admin_allowlist`

| Column       | Type        | Notes                  |
| ------------ | ----------- | ---------------------- |
| `email`      | text        | Primary key, lowercase |
| `created_at` | timestamptz |                        |

No client access at all. Managed with `npm run admin:*`, which connects as the database owner.
Inserting an email promotes that user (now or at sign-up); deleting it demotes them.

## Functions

| Function                               | Callable by   | Purpose                                                                            |
| -------------------------------------- | ------------- | ---------------------------------------------------------------------------------- |
| `current_user_role()`                  | authenticated | The caller's `app_role`                                                            |
| `is_admin()`                           | authenticated | `true` only if the caller is admin **and** passed two-factor (`aal2`)              |
| `set_user_role(target_user, new_role)` | authenticated | Change someone's role. Refused unless `is_admin()`; admins can't demote themselves |
| `handle_new_user()`                    | trigger only  | Creates the profile at sign-up; admin if allow-listed                              |
| `sync_admin_allowlist()`               | trigger only  | Promotes / demotes when the allowlist changes                                      |
| `touch_updated_at()`                   | trigger only  | Maintains `updated_at`                                                             |

All `SECURITY DEFINER` functions set `search_path = ''` and use fully qualified names.

## Storage

Bucket `user-files`: private, 5 MB per file, PNG / JPEG / WebP / GIF only.

| Who           | Read / upload / update / delete                        |
| ------------- | ------------------------------------------------------ |
| authenticated | Only inside their own folder: `user-files/<user id>/…` |

Files are shown through signed URLs that expire after an hour.

## Demo data (`seed.sql`, local only)

| Email               | Password      | Role                      |
| ------------------- | ------------- | ------------------------- |
| `admin@example.com` | `password123` | admin (via the allowlist) |
| `user@example.com`  | `password123` | user                      |

`npx supabase db push` never sends this file to a hosted project.
