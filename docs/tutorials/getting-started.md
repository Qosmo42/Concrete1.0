# Getting started

In this tutorial you will run the app on your own computer, sign in as each kind of user, set up
two-factor authentication as an admin, and open the same app as a desktop window. It takes about
20 minutes, most of it waiting for downloads the first time. You need no accounts and it costs
nothing.

## What you need

- [Node.js](https://nodejs.org) 20 or newer
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running)
- For the desktop window: Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
  for your operating system
- An authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password,
  Bitwarden, …) for step 5

## 1. Get the code

On GitHub, click **Use this template → Create a new repository**, then clone your new repository.
Or clone this one directly:

```bash
git clone https://github.com/KarlThimm/tauri-react-supabase-template.git my-app
cd my-app
npm install
```

## 2. See the app with no backend

```bash
npm run dev
```

Open http://localhost:1420. You will see the welcome page with a yellow **No backend connected
yet** notice. The app checks its configuration before it loads anything else and tells you what
is missing instead of failing.

Click **Docs** in the header: these same docs, readable inside the app, even with no backend.
Leave it running.

## 3. Start the local backend

In a second terminal:

```bash
npm run db:start     # first run downloads the Supabase images (a few minutes)
npm run env:local    # writes .env.local with the local URL and public key
```

`db:start` runs Postgres, Auth, Storage and a test email inbox in Docker, and creates the tables
from `supabase/migrations/` and the demo data from `supabase/seed.sql`.

Restart `npm run dev` (stop it with <kbd>Ctrl</kbd>+<kbd>C</kbd>) and reload the page. The
**Status** card now shows **Connected**.

## 4. Sign in as a regular user

Click **Sign in** and use `user@example.com` / `password123`. These demo accounts exist only in
your local database.

- **Profile**: change your display name and upload an avatar. Try a display name like
  `<script>alert(1)</script>`: it is shown as text, not run.
- Visit http://localhost:1420/admin/users: you are sent back home. Regular users have no admin
  access, and the database would refuse them anyway.

Sign out.

## 5. Sign in as an admin and set up two-factor

Sign in as `admin@example.com` / `password123` and click **Users**.

Instead of the user list you get **Two-factor authentication**. Admin features only work after
an authenticator-app check, so a stolen admin password alone is not enough.

1. Click **Start setup**.
2. Scan the QR code with your authenticator app (or type the key shown).
3. Enter the 6-digit code.

You land on the **Users** page. Make the demo user an **admin**, then back to **user**. This calls a database function
that re-checks that you are an admin _and_ passed two-factor.

## 6. Look inside the database

- **Supabase Studio**: http://127.0.0.1:54323 (tables, auth users, storage)
- **Test inbox**: http://127.0.0.1:54324. Sign up with any new email in the app and the
  confirmation email arrives here.

Run the security tests, which prove who can and cannot read or change each table:

```bash
npm run db:test
```

## 7. Open the desktop app

Stop `npm run dev`, then:

```bash
npm run desktop
```

The first run compiles the Rust shell (a few minutes). The same app opens in a native window; the
Status card says **Desktop app (Tauri)**. Changes to files in `src/` reload in both.

## What you learned

- The app is one React codebase that runs in a browser and in a desktop window.
- Supabase runs locally in Docker; nothing touches the internet or any account.
- The database, not the UI, decides what each user may do.
- Admin powers require two-factor authentication.

Next: [Your first feature](your-first-feature.md). To reset the local data at any time, run
`npm run db:reset`. To stop the backend, `npm run db:stop`.
