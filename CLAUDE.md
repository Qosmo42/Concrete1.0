# Notes for AI coding assistants

- Docs are in `docs/` (Diátaxis). Commands: `docs/reference/commands.md`. Security model:
  `docs/explanation/security-model.md`. Decisions: `docs/adr/`.
- Before finishing: `npm run check` and `npm run db:test`.
- **Authorization lives in Postgres** (RLS, grants, `SECURITY DEFINER` functions), never only in
  React. UI guards are for convenience.
- Schema changes: a **new** file via `npm run db:new-migration <name>` (never edit an applied
  migration), then `npm run db:reset && npm run db:types && npm run db:test`.
- Every new table: `enable row level security`, explicit `GRANT`s (auto-expose is off), column
  lists for `UPDATE` grants, one policy per operation using `(select auth.uid())`, and pgTAP tests
  for allowed **and** denied cases.
- Admin checks use `public.is_admin()`, which requires two-factor (`aal2`). Never write
  `profiles.role` from the client; use `set_user_role()` or the `admin_allowlist`.
- `SECURITY DEFINER` functions: `set search_path = ''`, fully qualified names, revoke `EXECUTE`
  from `public, anon`.
- Never put a secret / `service_role` key in a `VITE_*` variable or any committed file.
- UI: HeroUI v3 (compound components like `Card.Header`, `onPress` not `onClick`, no provider) +
  Tailwind 4, `.tsx` only. Data: TanStack Query hooks in `src/features/<feature>/api.ts`.
- User content: render as text; links through `SafeLink` / `safeUrl()`; redirects through
  `safeRedirectPath()`; errors through `friendlyError()` / `ErrorAlert`. No
  `dangerouslySetInnerHTML` (lint blocks it).
- Desktop: keep `src-tauri/capabilities/default.json` minimal; validate all `#[tauri::command]` input.
- When behavior changes, update the matching doc in `docs/reference/` and any affected how-to.
  Record significant decisions as a new ADR.
