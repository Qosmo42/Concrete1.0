# Security model

## The one rule

**The database is the security boundary.** The app ships with a _publishable_ key that anyone
can pull out of the JavaScript. That is expected and safe **only because every table is
protected by Row Level Security**. Hiding a button or a route in React protects nothing; a
policy in a migration does.

Everything else is defense in depth: if one layer fails, another still stops the attack.

## Layers

```
Browser / desktop window
    CSP, React escaping, safe URLs, no dangerous HTML, Tauri permissions
        │
        ▼  HTTPS + JWT
Supabase Auth
    password rules, email confirmation, two-factor, rate limits
        │
        ▼
Postgres
    GRANTs (which operations exist)
    → RLS policies (which rows)
    → constraints (which values)
    → SECURITY DEFINER functions (privileged actions)

Repository / CI (guards the code itself)
    secret scanning, dependency audit, CodeQL, pinned actions, tests
```

## Keys

| Key                                              | Where it may live                          | Bypasses RLS? |
| ------------------------------------------------ | ------------------------------------------ | ------------- |
| Publishable (`sb_publishable_…`) / legacy `anon` | The app (`VITE_SUPABASE_PUBLISHABLE_KEY`)  | No            |
| Secret (`sb_secret_…`) / legacy `service_role`   | **Only** Edge Function secrets, CI secrets | **Yes**       |

- The app refuses to start if a secret key is put in its configuration.
- `.env*` files are git-ignored, and CI scans the whole history with gitleaks.
- If a secret key is ever committed or shipped, **rotate it immediately** (Supabase → Project
  Settings → API Keys). Deleting the commit is not enough; it's already been copied.

## Threats and defenses

| Threat                                      | Defense                                                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Reading or changing other users' data       | RLS on every table, checked by a test that fails if any table lacks it                                                      |
| New table exposed by accident               | `auto_expose_new_tables: false`: no API access without an explicit `GRANT`                                                  |
| Making yourself admin                       | `profiles.role` can't be written by clients; only `set_user_role()` and the allowlist change it                             |
| Stolen admin password                       | Admin rights require two-factor (`aal2`) in the database, not just in the UI                                                |
| Posting as someone else                     | Owner columns default to `auth.uid()`, policies check them, and they can't be updated                                       |
| Cross-site scripting (XSS)                  | React escapes output; ESLint bans `dangerouslySetInnerHTML`, `innerHTML`, `javascript:` URLs; strict CSP on web and desktop |
| Malicious links (`javascript:`, `data:`)    | `SafeLink` / `safeUrl()` allow only `http(s)` and relative URLs                                                             |
| Open redirect after sign-in                 | `safeRedirectPath()` only allows in-app paths                                                                               |
| Clickjacking                                | `frame-ancestors 'none'` and `X-Frame-Options: DENY`                                                                        |
| Malicious uploads                           | Bucket allows only images up to 5 MB, enforced by the server; private bucket; generated paths                               |
| Other users' files                          | Storage policies restrict each user to their own folder                                                                     |
| `SECURITY DEFINER` hijacking                | `search_path = ''`, fully qualified names, `EXECUTE` revoked from `anon`                                                    |
| SQL injection                               | supabase-js sends parameters, never SQL strings; the admin script validates emails strictly                                 |
| Leaking schema details in errors            | `friendlyError()` maps database errors to plain messages                                                                    |
| Data leaking between accounts on one device | Query cache cleared on sign-in and sign-out                                                                                 |
| Weak or reused passwords                    | 10+ characters with letters and digits; email confirmation                                                                  |
| Desktop: web code abusing native access     | No plugins, `core:default` only, no custom commands, prototype freezing                                                     |
| Vulnerable dependencies                     | Dependabot, `npm audit` in CI, CodeQL                                                                                       |
| Compromised CI action                       | Actions pinned by commit SHA, read-only token, credentials not persisted                                                    |
| Losing all data                             | Encrypted daily backups (once configured)                                                                                   |

## OWASP Top 10 (2021)

| Risk                                | Where it's handled                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| A01 Broken Access Control           | RLS, column grants, admin functions, pgTAP tests                                               |
| A02 Cryptographic Failures          | HTTPS/HSTS, Supabase-managed password hashing and JWT signing, encrypted backups               |
| A03 Injection                       | Parameterized API, no raw HTML, CSP                                                            |
| A04 Insecure Design                 | Deny by default (no grants, no plugins), authorization in one place                            |
| A05 Security Misconfiguration       | Strict config checked into git, setup screen rejects secret keys, go-live checklist            |
| A06 Vulnerable Components           | Dependabot, `npm audit`, CodeQL                                                                |
| A07 Identification & Authentication | Password policy, email confirmation, two-factor for admins, rate limits                        |
| A08 Software & Data Integrity       | Pinned actions, lockfile (`npm ci`), signed desktop updates (when added)                       |
| A09 Logging & Monitoring            | Supabase logs (Auth, API, Postgres) in the dashboard; errors logged only in development builds |
| A10 Server-Side Request Forgery     | No server code by default; Edge Functions should only call fixed URLs                          |

## What the template can't do for you

- **Your own tables' policies.** Every new table needs RLS, grants and tests. Follow
  [Your first feature](../tutorials/your-first-feature.md).
- **Hosted project settings.** `config.jsonc` only configures the local stack; set the same
  things in the dashboard ([Create a hosted project](../how-to/create-a-hosted-project.md)).
- **Account security.** Turn on two-factor for your GitHub, Supabase, Cloudflare and domain
  registrar accounts; they can bypass everything above.
- **Rich content.** If you add HTML or Markdown rendering, follow
  [Show user content safely](../how-to/handle-user-content-safely.md).

## Desktop specifics

- Anything allowed in `capabilities/` can be used by any script in the window. Keep it minimal
  ([Add a native feature](../how-to/add-a-native-feature.md)).
- A `#[tauri::command]` is an API endpoint: validate every argument.
- Sessions are stored in the WebView's local storage, as in a browser; the CSP is what keeps
  injected scripts out.
- Sign release builds so people can tell they came from you.

## Reporting a vulnerability

See [SECURITY.md](../../SECURITY.md).
