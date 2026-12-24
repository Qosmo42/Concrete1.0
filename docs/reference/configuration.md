# Configuration

## Environment variables

Only variables starting with `VITE_` reach the app, and **everything in them is public**: it is
compiled into the JavaScript that anyone can download.

| Variable                        | Required | Value                                                                |
| ------------------------------- | -------- | -------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | yes      | `http://127.0.0.1:54321` locally, `https://<ref>.supabase.co` hosted |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes      | `sb_publishable_…` (or the legacy `anon` JWT)                        |

The app validates these at startup (`src/lib/env-check.ts`) and shows a setup screen instead of
loading if they are:

- **missing**: shows how to start the local backend
- **invalid**: e.g. a non-HTTPS URL for a non-local host
- **a secret key** (`sb_secret_…` or a `service_role` JWT): refuses to run at all

### Which file is used

| File                    | Used by                                  | In git? |
| ----------------------- | ---------------------------------------- | ------- |
| `.env.example`          | Nobody; documents the variables          | yes     |
| `.env.local`            | `npm run dev`, `npm run desktop`         | no      |
| `.env.production.local` | `npm run build`, `npm run desktop:build` | no      |

`.gitignore` ignores every `.env*` file except `.env.example`.

## `supabase/config.jsonc`

Settings for the **local** stack. The hosted project is configured in its dashboard, or with
`npx supabase config push`. Security-relevant settings:

| Setting                                          | Value                         | Why                                        |
| ------------------------------------------------ | ----------------------------- | ------------------------------------------ |
| `api.auto_expose_new_tables`                     | `false`                       | New tables need an explicit `GRANT`        |
| `auth.site_url`, `auth.additional_redirect_urls` | `localhost:1420` + Tauri URLs | Where auth emails and redirects may go     |
| `auth.minimum_password_length`                   | `10`                          |                                            |
| `auth.password_requirements`                     | `letters_digits`              |                                            |
| `auth.email.enable_confirmations`                | `true`                        | Sign-ups must confirm their email          |
| `auth.email.secure_password_change`              | `true`                        | Recent sign-in required to change password |
| `auth.mfa.totp`                                  | enroll + verify enabled       | Authenticator-app two-factor               |
| `storage.file_size_limit`                        | `10MiB`                       | Upper limit for any bucket                 |

The `user-files` bucket itself (private, 5 MB, PNG/JPEG/WebP/GIF) is created in the first
migration so it exists on hosted projects too.

## `src-tauri/tauri.conf.json`

| Setting                        | Value                                                    |
| ------------------------------ | -------------------------------------------------------- |
| `productName`                  | Display name of the desktop app                          |
| `identifier`                   | Unique reverse-domain ID; never change after release     |
| `app.windows[0]`               | Size and title of the main window                        |
| `app.security.csp`             | Content Security Policy for release builds               |
| `app.security.devCsp`          | Same, for `npm run desktop` (allows the Vite dev server) |
| `app.security.freezePrototype` | `true`: blocks prototype-pollution attacks               |
| `build.devUrl`                 | `http://localhost:1420`                                  |

The CSP allows connections only to the app itself, Tauri's IPC, the local Supabase
(`127.0.0.1:54321`) and `*.supabase.co`. Narrow the last one to your project before release.

## `src-tauri/capabilities/default.json`

What the web code may do natively. Starts as `core:default` only (window basics, no files, no
shell, no network beyond the CSP). See [Add a native feature](../how-to/add-a-native-feature.md).

## `public/_headers`

HTTP headers for the web build on Cloudflare Pages or Netlify:

| Header                               | Purpose                                          |
| ------------------------------------ | ------------------------------------------------ |
| `Content-Security-Policy`            | Only our scripts run; data only goes to Supabase |
| `Strict-Transport-Security`          | Browsers always use HTTPS                        |
| `X-Content-Type-Options`             | No MIME sniffing                                 |
| `X-Frame-Options`, `frame-ancestors` | No embedding in other sites (clickjacking)       |
| `Referrer-Policy`                    | Don't leak full URLs to other sites              |
| `Permissions-Policy`                 | No camera, microphone, location, payment, USB    |
| `Cross-Origin-Opener-Policy`         | Isolate the window from pages it opens           |

## `vite.config.ts`

Dev server on port 1420 (`strictPort`, Tauri expects it), only `VITE_*` variables exposed,
`@/` alias, and the Vitest setup (jsdom, placeholder env values).
