# Create a hosted Supabase project

Local development needs none of this. Do it when you want the app online or shared.

**Cost:** the Free plan needs no credit card, so it cannot bill you. It includes 2 active projects,
a 500 MB database, 1 GB of file storage and 50,000 monthly active users. Free projects **pause
after 7 days without activity**; restore them from the dashboard. Check current limits at
https://supabase.com/pricing.

## 1. Create the project

1. Sign up at https://supabase.com (GitHub login works) and **turn on two-factor** for your
   Supabase account (Account → Security).
2. **New project**: Free plan, a region near your users, and a strong database password. Save
   the password in a password manager.

## 2. Push the schema

```bash
npx supabase login                      # opens the browser once
npx supabase link --project-ref <ref>   # <ref> is in the dashboard URL: /project/<ref>
npx supabase db push                    # applies supabase/migrations/
```

`db push` never runs `seed.sql`, so the hosted project starts with no users and none of the
demo accounts. The storage bucket is created by the first migration.

## 3. Point the app at it

Dashboard → **Project Settings → API Keys**. Copy the **Project URL** and the **publishable** key
into `.env.production.local` (git-ignored):

```bash
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Never use the **secret** key (`sb_secret_...`) in the app. The app refuses to start if you do.

Vite reads `.env.production.local` for `npm run build` and `npm run desktop:build`, and
`.env.local` (your local stack) for `npm run dev`.

## 4. Auth settings

`supabase/config.jsonc` configures your _local_ stack only. Set the same rules on the hosted
project in the dashboard under **Authentication**:

- [ ] **Sign In / Providers → Email**: **Confirm email** on.
- [ ] **Sign In / Providers → Email**: minimum password length **10**, require letters and digits;
      turn on leaked-password protection if your plan offers it.
- [ ] **Multi-Factor**: **TOTP (app authenticator)** enabled (it is by default).
- [ ] **URL Configuration**: Site URL = your web app's URL. Redirect URLs = your web URL, plus
      `tauri://localhost` and `http://tauri.localhost` if you ship the desktop app, plus
      `http://localhost:1420` only if you want to sign in to the hosted project from local dev.
- [ ] **Emails → SMTP Settings**: the built-in sender is for testing and only sends a few emails
      per hour. Connect your own SMTP provider before launch (several have free tiers).
- [ ] **Rate Limits**: review the defaults.

You can instead push the auth settings from `config.jsonc` with `npx supabase config push`. It
shows the differences and asks before changing anything. Review the URLs it would set: the local
ones (`localhost:1420`) are not right for production.

## 5. Make yourself admin

See [Manage admins](manage-admins.md#first-admin-on-a-hosted-project).

## Day to day

- Change the schema only through migrations: `npm run db:new-migration <name>`, test locally with
  `npm run db:reset && npm run db:test`, then `npx supabase db push`.
- Avoid changing tables in the dashboard. If you do, capture the change with `npx supabase db pull`.
