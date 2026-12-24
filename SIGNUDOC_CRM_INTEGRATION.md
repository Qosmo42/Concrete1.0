# SignuDoc: CRM Integration Guide

## Files created
**Database**: `supabase/migrations/20261201000000_signudoc.sql` (same content as the paste-ready `supabase/SIGNUDOC_SETUP.sql`), `supabase/tests/signudoc_rls_test.sql`
**Setup**: `scripts/signudoc-deploy.ps1`, `scripts/signudoc-deploy.sh`, `components/signudoc/SetupRequired.tsx`, `lib/signudocErrors.ts`
**Edge Functions**: `supabase/functions/signudoc-admin/`, `signudoc-sign/`, `signudoc-verify/`, `_shared/signudoc-core.ts`, `_shared/signudoc-server.ts`
**Front end**: `services/signudoc.ts`, `lib/signudocPdf.ts`, `lib/signudocTemplates.ts`, `components/signudoc/` (SignuDocModule, SignuDocEditor, SignuDocDetail, FieldPlacer, PdfViewer, SignaturePad, StatusBadge, SignuDocSignPage, SignuDocVerifyPage)
**Tests**: `tests/unit/signudoc-core.test.ts`

## Existing files modified (additive only, no deletions)
- `App.tsx`: lazy imports; public routes `#/signudoc-sign/<token>` and `#/signudoc-verify[/<code>]` (checked before the auth gate); `#/signudoc` route; `?go=` allow-list extended.
- `constants.tsx`: one NAVIGATION entry (SignuDoc) after Agreements.
- `services/roles.ts`: `'#/signudoc': 'finance.read'` in both route-permission maps (same gate as Agreements).

## Reused (not duplicated)
Supabase client (`integrations/supabase/client.ts`), SMTP secrets and `denomailer` mechanism used by `send-welcome-email`, `jsPDF` (already a dependency), `pdfjs-dist` (already a dependency), `lucide-react`, `sonner`, existing Tailwind design language, `crm_has_permission()`.
**Not used**: Gemini, OpenRouter, Twilio (not required for this feature).

## Setup (three steps, about five minutes, once per Supabase project)

SignuDoc's screens ship with the CRM, but its backend must be installed in your Supabase project. Until then the SignuDoc page shows a **"Finish setting up SignuDoc"** panel that tells you which step is missing (and **Check again** re-tests).

### Step 1: database
Supabase Dashboard -> **SQL Editor** -> **New query** -> paste the whole of **`supabase/SIGNUDOC_SETUP.sql`** -> **Run**. Safe to run twice. It is standalone (needs no other CRM migration) and creates the tables, security rules, audit trail, the `signudoc_has_permission()` function and the private `signudoc` storage bucket, then reloads the API schema cache.

### Step 2: functions + email secrets
Open a terminal in the CRM project folder and run:
- Windows: `powershell -ExecutionPolicy Bypass -File scripts\signudoc-deploy.ps1`
- macOS/Linux: `bash scripts/signudoc-deploy.sh`

It signs you in to Supabase (browser), deploys `signudoc-admin`, `signudoc-sign`, `signudoc-verify` to project `aedzbijwbwklbbuwpzni` (no Docker needed), then asks for the SMTP host, port, user, site URL and password (typed hidden, written to a temp file that is deleted immediately) and stores them as Supabase function secrets. Needs Node.js. Manual equivalent: `npx supabase@latest functions deploy <name> --project-ref <ref> --use-api` and `npx supabase@latest secrets set SMTP_HOST=... SMTP_PORT=... SMTP_USER=... SMTP_PASS=... --project-ref <ref>`.

Secrets used (names only): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (same ones `send-welcome-email` reads), optional `SIGNUDOC_SITE_URL` (default `https://admin.waruwenjo.com`) and `SIGNUDOC_FROM` (default = SMTP user). `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase. Frontend `.env` is unchanged.

### Step 3: check
Reload the CRM -> **SignuDoc** -> the setup panel disappears. Create a test MOU and send it to your own email.

### Who can use it
Checked against your live role system (`crm_user_role_assignments` -> `crm_roles`):
- `super_admin` / `admin`: everything, and they see every document.
- `bdm`: create and manage their own documents.
- Any other role: ticked `finance.write` (or `signudoc.write`) in its permissions; `finance.read` / `signudoc.read` for read.
- Patients (also Supabase users) and everyone else: no access.

## Troubleshooting (errors seen in the field)
| Message / symptom | Cause | Fix |
|---|---|---|
| `Could not find the table 'public.signudoc_documents' in the schema cache` | Step 1 not done (or API cache not reloaded yet) | Run `SIGNUDOC_SETUP.sql`; wait ~10 s or run `NOTIFY pgrst, 'reload schema';` |
| `Bucket not found` when pressing **Next** | Step 1 not done (the bucket is created by the SQL) | Same |
| Console: `blocked by CORS policy ... preflight ... does not have HTTP ok status`, `ERR_FAILED` on `/functions/v1/signudoc-admin` | Functions not deployed (Supabase answers an undeployed function with a 404 that has no CORS headers) | Step 2 |
| `Email is not configured ... SMTP secrets are missing` (503) | Step 2 secrets not set | Re-run the deploy script and answer Y to the secrets question |
| "SignuDoc is not enabled for your role" | Role lacks permission | See "Who can use it" |

## Workflow as implemented
1. Staff create a draft: details, PDF (upload or generated), signers, fields. All RLS-protected; clients cannot set status/hashes.
2. **Send** (`signudoc-admin`): validates the draft, hashes the original PDF (SHA-256), flips status to `sent`, writes audit events, emails the first signer group (all signers if parallel). If email delivery fails the document returns to draft.
3. Signer opens `/?go=/signudoc-sign/<token>`, receives an emailed code, verifies it, only then does the PDF load.
4. Signer completes fields and signs; dates are stamped server-side; the signature PNG is stored privately and hashed.
5. Sequential mode: the next group is invited automatically.
6. Last signature: one request wins an atomic claim, builds the final PDF + certificate page, stores it at `final/<doc>/signed.pdf`, records its hash, and emails the PDF to all signers, CC recipients and the document owner.
7. Anyone can verify at `/?go=/signudoc-verify/<code>`.

## Security design
Public signers never touch tables; token = 256-bit random, only its SHA-256 is stored; OTP hash bound to signer id; secrets are not column-selectable by clients; documents are locked after sending; audit rows cannot be updated or deleted (even by service role); privileged SQL functions are revoked from clients; private bucket with no read policy; patients (also Supabase users) have no access because every policy requires a CRM permission.
