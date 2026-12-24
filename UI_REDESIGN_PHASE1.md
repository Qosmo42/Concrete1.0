# UI/UX redesign: Phase 1 report

Scope of this phase: authentication (forgot / reset password) and the global shell (sidebar, header, search).
The remaining phases are listed at the bottom with the decisions they need. Nothing here claims more than was verified.

## Done and verified (real Chromium, Supabase endpoints mocked; unit tests; type-check; build)

### Forgot / reset password (real Supabase Auth, no fake flow)
- `#/forgot-password`: validates the address, calls `supabase.auth.resetPasswordForEmail` with `redirectTo = <this site>/`, shows the same confirmation whether or not an account exists (no account enumeration), 60 s resend cooldown, friendly message on rate limit (429) and network errors.
- Reset page: opened by the recovery email link. Waits for the recovery session, asks for a new password + confirmation with a strength meter and live checklist, calls `supabase.auth.updateUser`, then **ends the temporary recovery session** and returns to sign-in with a one-time "Password updated" message.
- Expired / already-used / manually typed links show "Link not valid" with a path to request a new link.
- **Security fix found while wiring this:** previously a recovery link would have been treated as a normal login (the app saw the new session and opened the dashboard) and, for accounts without a CRM role, the role gate would have signed the person out before they could reset. `lib/recoveryLink.ts` now detects the link before the app starts (first import in `index.tsx`), and `App.tsx` shows the reset page and skips the role gate during recovery.
- The login page gained "Forgot password?" and the success notice.

### Shell (applies to every authenticated page)
- **Sidebar:** 8 logical groups (Overview, Patients & Leads, Network, Documents & Agreements, Finance, Operations, Communication, Administration), collapsible (state remembered, the group of the current page always opens), active-route highlight with `aria-current`, keyboard focus rings, user card with role and sign-out, mobile drawer (Escape closes, closes on navigation). Permission filtering and the WaruBuddy-only rule are unchanged. A unit test proves every `NAVIGATION` entry appears exactly once, so no module can disappear; any future module lands in "More".
- **Header:** hamburger (mobile), current module title, **working global search** over patient leads (name, email, lead ID; debounced, keyboard accessible combobox; hands the lead's name to the Patient Leads page filter), user chip, sign out.
- **Removed because they were fake:** the "Active HIPAA Session" badge (an unverified compliance claim), the notification bell with a permanent red dot (no notification source exists), the non-functional search box, and the hard-coded "System Online" status.

### Files
Created: `lib/recoveryLink.ts`, `lib/passwordStrength.ts`, `lib/globalSearch.ts`, `components/login/{AuthShell,AuthField,ForgotPasswordPage,ResetPasswordPage}.tsx`, `components/shell/{sidebarConfig.ts,GlobalSearch.tsx,Topbar.tsx}`, `tests/unit/{auth-recovery,sidebar-config}.test.ts`.
Modified: `App.tsx`, `index.tsx`, `components/Sidebar.tsx` (rewritten), `components/login/{LoginForm.tsx,login.css,loginContent.ts}`, `components/PatientLeads.tsx` (6 additive lines: accept the search hand-off).
Tests: 130 unit tests pass (was 114); 8 forgot/reset browser checks, 7 shell browser checks; login and signing browser tests re-run and still pass; `tsc` unchanged at the 63 pre-existing errors.

## Configuration needed for password reset to work (not something code can do)
These live in the Supabase dashboard; whoever has access must check them:
1. **Authentication -> URL Configuration:** Site URL = `https://admin.waruwenjo.com`, and add `https://admin.waruwenjo.com/**` (plus `http://localhost:3002/**` for development) to Redirect URLs. Otherwise the emailed link will not return to the CRM.
2. **Authentication -> SMTP Settings:** configure the company SMTP. These Supabase-Auth emails do **not** use the Edge Function secrets, and the built-in default sender is heavily rate-limited and may only deliver to team members.
3. Email template "Reset Password" must keep `{{ .ConfirmationURL }}` (default does).
Not verified: a real reset email round trip. All tests mock Supabase.

## Not done in this phase
| Item | Status | What is needed |
|---|---|---|
| **Create Account / registration** | Deliberately not built | This is a private CRM: staff accounts are created by a Super Admin (`create-crm-user`), and patients share the same Supabase project. An open sign-up page would let anyone create accounts (no CRM role, but spam, and it invites misuse). **Decision needed:** (a) invitation-only (no public page; keep current flow), (b) a "Request access" form that notifies admins (needs a table or email function), or (c) open sign-up (not recommended). |
| **Landing page** | Not built | The site root is the login. A public marketing page needs real copy, real screenshots and genuine trust information from you; and it changes what `admin.waruwenjo.com` shows to the public. **Decision needed:** do you want it, and on this domain? |
| **Dashboard redesign** | Not started | Next phase. Will use only real data (no invented metrics). |
| **~40 module pages** (27,000+ lines, e.g. PatientLeads 4,491 lines, AgreementModule 2,857) | Not started | A shared design-system layer (buttons, inputs, tables, modals, badges, page headers, empty/loading/error states) should come first, then modules in priority order. Doing them all at once would be unreviewable and unsafe. |
| Per-page responsive and accessibility audit | Not started | Part of each module phase. |
| `#/orders` ("Procurement") | Left as is | It is in the menu but has no route (opens "Access Restricted"). Removing or building it needs your decision. |

## Proposed next phases (each shippable and testable)
2. Design-system primitives (tokens, Button, Input, Badge, PageHeader, EmptyState, DataTable, Modal) + Dashboard with real data.
3. Highest-traffic modules: Patient Leads, Medical Leads, Hospitals, Doctors.
4. Documents and finance modules: Agreements, Quotations, Consent, Vault, Finance, Disputes.
5. Operations and communication modules.
6. Responsive + accessibility pass over everything, and a final regression run.
