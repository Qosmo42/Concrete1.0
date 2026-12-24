# SignuDoc: Implementation Progress

Branch: `feature/signudoc` (checkpoint commit `checkpoint: original CRM before SignuDoc` precedes all changes).

## Status by requirement

| Requirement | Status | Where |
|---|---|---|
| SignuDoc dashboard/workspace in CRM | Done | `components/signudoc/SignuDocModule.tsx` (stats, search, status filters) |
| MOU creation and editing | Done | `SignuDocEditor.tsx` (drafts stay editable until sent) |
| Document content editor | Done (Latin text only) | editor tab + `lib/signudocPdf.ts`, `lib/signudocTemplates.ts` (MOU template) |
| PDF upload and preparation | Done | magic-byte check, 25 MB cap, private bucket |
| Signer management and roles | Done | signer / CC kinds, role label, order |
| Signature field placement | Done | `FieldPlacer.tsx` (click, drag, resize, per-signer colours; touch via pointer events) |
| Sequential and parallel signing | Done | `signudoc-core.ts: activeSigners`, enforced server-side in `signudoc-sign` |
| Email signing invitations | Done, **not run against live SMTP** | `signudoc-admin` -> `_shared/signudoc-server.ts: sendMail` |
| OTP verification | Done | emailed 6-digit code, 10 min TTL, 5 attempts, 60 s resend cooldown, 30 min session |
| Typed / drawn / uploaded signatures | Done | `SignaturePad.tsx` (all normalised to PNG) |
| Status and progress tracking | Done | `SignuDocDetail.tsx` |
| Decline, resend, cancel, expiry | Done | decline (signer), resend/cancel (staff), expiry sweep + lazy expiry |
| Final signed PDF + certificate page | Done | `buildFinalPdf` (pdf-lib), rendered and inspected |
| Document verification | Done | public `#/signudoc-verify/<code>` + in-browser SHA-256 file check |
| Tamper-evident audit trail | Done | DB hash chain, append-only trigger, `Verify integrity` button |
| Download / share signed copy | Done, **email not run live** | signed copy emailed as attachment to all parties; staff download via 5-min signed URL |
| Private storage + signed URLs | Done | bucket `signudoc` private, no client read policy |
| Reusable for other document types | Done | `doc_type`, generic `reference_type/reference_id` columns |
| Added to CRM navigation | Done | `constants.tsx` NAVIGATION, `#/signudoc` route |

## Phases completed
1. Inspection of the CRM (roles, RLS, SMTP/edge pattern, routing, Tailwind-by-CDN).
2. Database: migration, RLS, column grants, audit chain, private bucket, expiry function.
3. Server: three Edge Functions + shared core/server modules.
4. Front end: services, 9 components, wiring into `App.tsx` / `constants.tsx` / `services/roles.ts`.
5. Verification: unit, DB, Deno type-check, real PDF generation, real-browser UI tests (see SIGNUDOC_TEST_REPORT.md).

## Not done (see SIGNUDOC_PENDING_ISSUES.md)
- Not deployed anywhere; nothing was run against your real Supabase project, SMTP server or Storage.
- No "Send for signature" button inside Medical Leads / Agreements yet (data model is ready).
