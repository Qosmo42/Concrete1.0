# SignuDoc: Test Report

Run on the final code, in a sandbox. "Mocked" = real browser/app code with the Supabase network endpoints replaced. **No test touched a real Supabase project or SMTP server.**

| # | Check | Result |
|---|---|---|
| 1 | Vitest: 68 existing + 37 SignuDoc core tests + 9 error-mapping/timeout tests | **114 / 114 pass** |
| 2 | `tsc --noEmit` | **63 errors = identical to the pre-existing baseline; 0 in new/modified files** |
| 3 | `vite build` | Pass. SignuDoc is code-split (module 41 kB, sign page 17.5 kB, verify 5.8 kB); main bundle unchanged (2.89 MB); pdf.js worker bundled locally (no CDN) |
| 4 | `deno check` on `signudoc-admin`, `signudoc-sign`, `signudoc-verify` | **Pass, exit 0** (the `denomailer` import was stubbed for the check only: its host was unreachable) |
| 5 | DB tests on a **stubbed** Postgres 16 (Supabase-like roles/auth/storage + the LIVE role tables `crm_roles`/`crm_user_role_assignments`; no legacy functions, migration also re-run to prove idempotence): 40+ assertions | **All pass**: owner isolation, other-BDM/patient/anon see nothing, no client-set status/hashes/signer status, secret columns unreadable (`select *` denied), drafts locked after send, audit append-only even for service role, hash chain valid, **tampering detected at the exact event**, client cannot call privileged functions, expiry sweep, bucket private, storage path policy |
| 6 | Final PDF generation (`buildFinalPdf`) with real pdf-lib, 2-page PDF, 2 PNG signatures, date/name fields, non-Latin name | **Pass**: 3 pages, signatures at correct coordinates (rendered and inspected visually), certificate page present, no crash on non-Latin text |
| 7 | Real Chromium, **public signing page** (backend mocked): `?go=` link, OTP gate, masked email, wrong/right code, real PDF render, submit blocked without signature and without consent, "Go to signature" helper, typed signature, exact payload asserted (PNG, consent, field values), success page, invalid-link page | **All pass, 0 page errors** |
| 8 | Real Chromium, **staff editor** (backend mocked): PDF upload+validation, draft insert (`status=draft`, `created_by=me`), signers, click-to-place for two signers, drag, fractional coordinates, only grant-permitted columns sent, Send -> `signudoc-admin {action:send}` | **All pass, 0 page errors** |

| 9 | **Setup-state browser tests** (real Chromium; the exact production failures mocked): nothing installed (404 `PGRST205` + blocked preflight), tables ok / functions unreachable, gateway 404 `NOT_FOUND` for an undeployed function, 403 role without access, everything installed, missing storage bucket on **Next** | **All pass**: clear setup panel with the missing steps, no cryptic toast, buttons re-enabled (no endless spinner) |
| 10 | Regression re-run of tests 7, 8 and the login test after these changes | **All pass** |

Bugs found and fixed by these tests: `viewed_at` missing from a server type (Deno check); unbounded base64 conversion; missing `id` in column-level INSERT grants (DB test); empty signature-field entry sent in `fieldValues`; signers had no way to jump to a below-the-fold signature field; an undeployed function (gateway `{code:NOT_FOUND}`) was not recognised because only an `error` field was read.

## NOT tested (be aware)
- `scripts/signudoc-deploy.ps1` / `.sh`: syntax-checked only (bash `-n`; the PowerShell script could not be executed here). They have never run against Supabase.
- The migration was run on a stub Postgres, **not** on your live database; its permission function guards for missing tables, but your live schema may still surprise it.
- Real SMTP send/receive, deliverability, attachments (the code path, `denomailer`, is the one `send-welcome-email` already uses).
- Real Supabase: PostgREST + RLS end-to-end, Storage upload/signed-URL CORS with pdf.js, Edge runtime (`npm:pdf-lib`, cold starts, memory/time limits for big PDFs), function-level concurrency.
- The signer-side server logic of `signudoc-sign` (OTP persistence, sequential hand-off, atomic completion claim) was type-checked and reviewed but not executed end-to-end; only its pure rules are unit-tested.
- Detail / audit / resend / cancel screens: rendered by code, not browser-tested. Decline flow and the verify page were not browser-tested.
- Mobile devices and touch (pointer events are used, not verified); non-Chromium browsers; accessibility audit.
- Load, security penetration testing, legal enforceability.
- Styling was verified with locally compiled Tailwind, because the app loads Tailwind from `cdn.tailwindcss.com` at runtime, which the sandbox cannot reach.

## How to re-run
```
npx vitest run
npx tsc --noEmit -p tsconfig.json          # expect the 63 baseline errors, none in signudoc files
psql <scratch-db> -f supabase/tests/signudoc_rls_test.sql   # after CRM migrations + signudoc migration
deno check supabase/functions/signudoc-*/index.ts
```
