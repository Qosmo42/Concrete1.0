# SignuDoc: Pending Issues, Blockers and Known Limitations

## Blockers (need you / your environment)
1. **No `.env` was in the uploaded ZIP.** I could not inspect or verify Supabase, Gemini, OpenRouter, SMTP or Twilio values. SignuDoc needs only Supabase + SMTP. SMTP host/port/user were given in the brief; **the SMTP password was not**, so it must be set as the `SMTP_PASS` function secret.
2. **Nothing has been run against your live systems.** Migration, functions, SMTP delivery and Storage signed URLs are untested in production conditions (see SIGNUDOC_TEST_REPORT.md for what *was* tested).
3. **Prerequisite migrations**: `crm_has_permission` must exist in the live DB (migrations 20260920 and 20260930). The repo has no CREATE for several tables the CRM uses (`crm_roles`, `crm_user_role_assignments`, ...), so the live schema may differ from the repo; apply the SignuDoc migration on a staging copy first.
4. **Rotate leaked credentials (pre-existing, not changed by me).** The repo contains hardcoded SMTP and database passwords (`vite.config.ts`, `setup_exchange_rates.js`, `supabase/functions/send-welcome-email`, Python scripts). I deliberately did not copy, print or alter them. SignuDoc reads secrets only from environment/secrets. Rotate them, because they remain in git history.

## Known limitations of SignuDoc itself
| # | Limitation | Impact / workaround |
|---|---|---|
| 1 | Final PDFs are **hash-verified and audit-chained, not cryptographically signed** (no PAdES / certificate). | Tamper-*evident* yes; legally "advanced/qualified" e-signature no. Have counsel confirm it meets your jurisdiction and counterparties' requirements (I did not assess enforceability). |
| 2 | OTP goes to the same mailbox as the signing link. | Protects against a forwarded link being used by someone without mailbox access; it is not an independent second factor. SMS/WhatsApp OTP via the existing Twilio code is a natural extension. |
| 3 | Generated PDFs and the certificate page support **Latin characters only**; other scripts become `?` (e.g. Arabic names in certificate text). | Upload a ready-made PDF for non-Latin documents. Signature images themselves are unaffected. |
| 4 | Typed-signature looks depend on fonts installed on the signer's device. | Drawn/uploaded signatures are device-independent. |
| 5 | PDFs with page rotation (`/Rotate`) or encryption: placement may be off / load fails. | Re-save the PDF flattened. Not handled. |
| 6 | Replacing the PDF of a draft leaves the old upload orphaned in storage (clients have no delete policy by design). | Periodic cleanup of `originals/` not referenced by a document. |
| 7 | No per-IP rate limiting on the public functions (only per-signer OTP limits and 256-bit tokens). | Add Supabase/edge rate limiting if exposed to abuse. |
| 8 | Expiry is enforced lazily (on open/submit) and by a sweep run when staff open the dashboard; no scheduled job. | Optionally schedule `select public.signudoc_expire_due();` with pg_cron. |
| 9 | Signing links stay valid until completion/cancel/decline/expiry (no separate link TTL). | Set an expiry date on documents; use Resend to rotate a link. |
| 10 | The sidebar shows SignuDoc to roles with `finance.read` (same as Agreements). Server access now follows the live role system (admin/super_admin/bdm, or `finance.write`/`signudoc.write` ticked), so a role with `finance.read` only can see the page but not create documents. | The page explains "not enabled for your role" when the server refuses. |
| 11 | No "Send for signature" shortcut inside Medical Leads / Agreements yet. | `reference_type/reference_id` columns exist; wiring is a small follow-up. |
| 12 | Concurrent final-PDF generation is guarded by an atomic claim, but a crash between claim and upload leaves a completed document without a stored PDF. | UI shows a warning and a "Generate signed PDF" button (`regenerate_final`). Not load-tested. |
| 13 | Email attachments can be large (PDF as base64); very large documents may hit SMTP limits. | 25 MB upload cap; consider link-only emails for big files. |
| 14 | Existing CRM tests only cover validations/constants; no existing test covers CRM permission code. | Out of scope. |

## Pre-existing CRM problems (not caused or fixed by this work)
Reported in the earlier audit: 63 TypeScript errors (still exactly 63, none new), over-broad `crm.read` RLS, public `Enquiry_docs` bucket, unauthenticated functions, dev-only `/api/send-*` email endpoints, duplicate migration versions, secrets in the repo. SignuDoc was designed to avoid depending on them: it uses Edge Functions for email (the `/api/send-email` route only exists in the Vite dev server, so it would not work in production), permission-specific RLS, and a private bucket.
