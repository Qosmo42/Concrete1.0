# Production readiness audit — 2026-12-13

> **Registration wizard privacy review:** The institution must review whether the existing Privacy Policy and school-consent information cover the new wizard fields, teacher details, and competition documents, and update approved notices where necessary. This administrative review is not recorded as completed and does not add a separate per-form configuration gate; the existing legal and school-consent controls remain in force.

> **15 December 2026 synthetic UAT infrastructure:** The dedicated `collectiva_uat` Docker environment now passes guarded synthetic availability for all four competitions, with institutional approvals and production activation still false. The production preflight rejects synthetic settings; scanner outage remains fail-closed. Latest full isolated Pest: **356 tests, 2,682 assertions**; Firefox workflows remain pending. See [current browser checklist](FILAMENT_BROWSER_VERIFICATION.md).

> **15 December 2026 stabilization gate:** Admin and Participant Filament panels are **NO-GO for formal UAT** after operator findings. A local PHP `intl` runtime mismatch explained logged Filament HTTP 500 responses; authenticated source tests now render all panel GET routes, but operator Firefox verification and the live document workflow remain pending. See [FILAMENT_STABILIZATION.md](FILAMENT_STABILIZATION.md). Legacy cleanup, route cutover, release candidate, deployment, and registration activation are blocked.

## Final release preparation addendum — 15 December 2026

The operator's manual Firefox verification is **PASS** for Admin/Participant panel usability and the authentication redirect to Filament only. The isolated PHANTOM production image and seven-service Docker rehearsal passed, including live ClamAV clean/EICAR/fail-closed checks and persistence; the full isolated PostgreSQL regression passed 345 tests and 2,575 assertions, and the production asset build passed with 104 entries. No GitHub Actions run or campus VPS check is implied. A pre-cleanup source archive is prepared without a commit, but authenticated browser upload with live ClamAV and operator checkpoint review remain open. The current branch has no release commit or push. Legacy deletion, route cutover, deployment, and registration activation are NO-GO. Later historical commit authorization statements below do not supersede the current operator instruction prohibiting commit, push, merge, or deployment without approval.

## CI/CD implementation addendum — 14 December 2026 (source only)

The new CI, Delivery and deployment dry-run workflows are present in the working tree and have **not** been run on GitHub. They are not production approval. CI now uses an ephemeral loopback PostgreSQL `plai_collectiva_test` service and explicit locked-install, analysis, test, audit, build and evidence steps. Delivery is limited to a successful push CI run on `main`, checks the exact CI run ID and source SHA, creates a checksum-bound allowlisted archive and CycloneDX SBOM, and rehearses installation against an isolated test database. The manually dispatched deployment workflow only evaluates evidence; all campus checks remain `PENDING_VERIFICATION` and no SSH or server mutation exists. `infra/ci/gate.py` rejects missing, failed, blocked, pending and stale mandatory evidence; its local deliberate-failure tests passed 5/5. See `docs/CI_CD_ARCHITECTURE.md` and `docs/QUALITY_GATES.md`.

This addendum does not supersede the older PHANTOM verification counts below. A GitHub CI run, CI coverage baseline, broader secret scanner, Delivery rehearsal on GitHub, actual production-like schema compatibility, and campus VPS inventory are **NOT VERIFIED**. The locked ESLint/Vue/TypeScript check passed in a local clean isolated source copy. The custom tracked-source secret scan is scoped and does not certify absence of all possible secrets. No 80% coverage threshold is approved or active. Repository branch/environment protection and GitHub plan capabilities could not be read through the current GitHub connection; an authorized administrator must inspect them without weakening existing rules.

Local checks for this source change: `composer validate --strict` passed; PHPStan passed with zero errors; Pint passed after formatting an existing preflight file; TypeScript passed; Vite Plus formatted 148 files and linted 124 without errors; `composer audit --locked` reported no advisories; `npm audit --audit-level=high` reported zero vulnerabilities; and the scoped scanner found no matching secrets in 692 included source paths at the final scan. Five gate unit tests passed, including deliberate failure, missing, pending and stale-evidence cases. A clean isolated source copy installed locked production Composer and npm dependencies, passed PHP platform checks and ESLint, built production assets, and passed the existing release-tree verifier. This local artifact tree was deleted after verification; no immutable production archive was approved or published. A synthetic tampered archive was rejected for checksum mismatch. A synthetic dry run returned `PRE_DEPLOYMENT_REJECTED` as intended. The local PHP lacks PCOV/Xdebug, and the destructive Pest suite was not run in this task because an isolated `plai_collectiva_test` connection and live host safety preflight were not established. The GitHub workflows have not executed yet.

Campus production remains **NO-GO** pending campus-specific OS/runtime/resource discovery, approved host identity, protected environment, backup and isolated restore, migration review, legal/institutional approvals, private storage and ClamAV, queue, SMTP and OAuth end-to-end verification, browser smoke and separate publication/registration decisions. NETISH results below remain historical evidence only. CI/CD approval cannot activate account, event or competition registration.

This is an application-source audit on PHANTOM. It does not certify the campus VPS. The operator has retired NETISH from the current launch plan; its earlier evidence is historical only. The pre-commit review baseline is branch `feat/official-2027-event-information` at `a8253abd56b082228780d399704c3206028279a8`. The operator authorized a reviewed commit and push; the resulting immutable SHA must be checked against the GitHub branch after publication. The older `bfc2c758cc041b8288b9fcbbce8cc1bb14f4443b` is not the current candidate.

## Verified on PHANTOM

### Operator-approved local synthetic registration — 14 December 2026 WIB

The operator directed registration preparation and approved a 20 MiB maximum for each school-delegation PDF. After verifying `APP_ENV=local`, host `phantom`, the effective PostgreSQL database `plai_collectiva`, role `collectiva`, loopback server `127.0.0.1/32:5432`, and more than 2 GiB available memory, four registration-scoped required PDF `Surat Delegasi Sekolah` requirements were added to the four published 2027 competitions. Each has `maximum_file_size_kb=20480` and a minimal `requirement.created` audit row with an operator-authorized local-setup marker. No existing edition, role, registration, production database or VPS was modified. The 2027 event's `registration_privacy_approved` flag and all four competition `registration_enabled` flags remain **off**; `LOCAL_SYNTHETIC_REGISTRATION_ENABLED=true` allows only the existing PHANTOM loopback development mode. Local account creation was already enabled before this check. The local welcome announcement state is now `off`.

HTTP checks against `127.0.0.1:8000` found `/register` and `/login` at 200, four public competition CTAs reported available and led unauthenticated visitors to the protected start route (302), and the home page reported `welcomeAnnouncement.show=false`. Both auth pages advertised Google; `/auth/google/redirect` returned 302 after the private PHANTOM callback URI was corrected to `http://127.0.0.1:8000/auth/google/callback`. GitHub initiation remained 404. The Google response was not followed, so this check does **not** verify a new real provider callback. No real participant or real email was created or sent. No browser was available to verify visual interaction. The isolated `plai_collectiva_test` full Pest suite passed **259 tests and 1,919 assertions** after an effective connection and safe-services preflight; the temporary test environment file was removed.

For the campus VPS, preserve `LOCAL_SYNTHETIC_REGISTRATION_ENABLED=false` permanently. Before opening real accounts, the operator must complete target-specific discovery, approved source/artifact deployment, production database identity and backup/isolated restore, migrations and guarded official sync, signed legal text and effective configuration, campus approval of the school-based child-data evidence procedure, approved retention operations, real SMTP and OAuth callback verification, HTTPS/private storage/ClamAV/queue checks, and a browser smoke test. Then configure the same required PDF requirement through the authorized admin UI on each 2027 competition and verify its audit record and 20 MiB limit. Enable `ACCOUNT_REGISTRATION_ENABLED` only after the account gate passes; activate each competition separately through the protected admin action after its server-side availability check passes. Rebuild protected config/route caches and restart only the verified application processes according to the discovered VPS service profile. Do not copy PHANTOM `.env`, synthetic data, or loopback OAuth callback to the VPS. These are operator actions, not authorization for remote execution.

- Isolated PostgreSQL `plai_collectiva_test` guard: the latest full Pest run passed 259 tests and 1,919 assertions. An earlier session passed 257 tests and 1,908 assertions after the ten-minute idle-session change. The latest run used a mode-0600 temporary `.env.testing` containing only the dedicated test database password copied privately from the local configuration, an ephemeral test key, and disabled SMTP/OAuth credentials. The preflight verified the effective database identity and safe test services; the temporary file was removed. No test secret was printed or committed.
- PHPStan: zero errors. Laravel Pint: passed. TypeScript: passed. `npm run check`: 137 files formatted and 118 linted with no errors. Compose YAML was formatted and its parsed structure compared equal to HEAD; authoritative legal Markdown was excluded from formatting. An isolated clean source copy excluding `public/hot` built 102 Vite manifest entries and passed the local font/asset checker after creating empty Laravel cache directories. It reused PHANTOM dependencies for QA, so it is not a Debian-compatible immutable artifact. The native Nginx and PHP-FPM templates passed static path consistency review, and the three systemd example units passed `systemd-analyze verify` on PHANTOM. Live native service syntax and operation on NETISH remain unverified.
- `composer audit --locked --no-dev`: no advisories or abandoned packages reported. `npm audit --omit=dev`: zero reported vulnerabilities at all severities. These are point-in-time registry results.
- `public/hot` is present because the Phantom Vite development process is running. It must be excluded from an isolated release checkout and artifact. The source tree contains the local PLAI logo, competition illustrations, and mascot asset.
- No browser surface was available in the current QA session, so responsive rendering, console errors, keyboard behavior, and toast timing are not browser-verified.

## Readiness matrix

Status describes the named component only. `GO` for source behavior does not imply production deployment approval.

| Component                                                        | Status         | Severity | Evidence                                                                                                                                                                           | Remaining action                                                                                                             | Owner                     |
| ---------------------------------------------------------------- | -------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Public routes, four competition pages, About, FAQ, Contact       | CONDITIONAL GO | P1       | `routes/web.php`, `PublicWebsiteTest`, publication scopes                                                                                                                          | Verify live content, links and layout in private origin                                                                      | Operator / Infrastructure |
| Official 2027 information, timeline, ICS                         | CONDITIONAL GO | P1       | `OfficialScheduleConsistencyTest`, `PublicCalendarTest`, database-backed public controller                                                                                         | Verify target DB has approved 2027 rows and publication state                                                                | Event Organizer           |
| Announcements and partner publication                            | CONDITIONAL GO | P2       | Public scopes and admin routes; no personal contacts bundled                                                                                                                       | Publish only approved records and logos                                                                                      | Event Organizer           |
| Guidebooks and official Instagram URL                            | NOT VERIFIED   | P2       | No verified official Instagram URL in source; guidebooks depend on stored records                                                                                                  | Supply approved URLs/files, then verify links                                                                                | Event Organizer           |
| SEO and Open Graph                                               | CONDITIONAL GO | P2       | Per-page meta/canonical/robots exist; OG and actual social previews not verified                                                                                                   | Inspect generated HTML and sharing preview                                                                                   | Codex / Application       |
| Welcome announcement                                             | CONDITIONAL GO | P2       | `WelcomeAnnouncement.vue`, server prop, three PostgreSQL tests                                                                                                                     | Browser-test tab session, timer, hover, focus and mobile; operator must explicitly select `prelaunch` after the opening time | Operator / Infrastructure |
| Email/password and account registration source                   | CONDITIONAL GO | P1       | Fortify routes, feature tests, server launch gate                                                                                                                                  | Confirm actual SMTP and approved policies before activation                                                                  | Operator / Infrastructure |
| Google OAuth source, participant-only account linking            | CONDITIONAL GO | P1       | Google-only routes, Socialite PKCE/session code, mocked feature tests; operator reports real PHANTOM loopback login                                                                | Verify production callback, onboarding, linking and external participant availability                                        | Operator / Infrastructure |
| GitHub OAuth                                                     | NOT APPLICABLE | P3       | Route provider constrained to `google`                                                                                                                                             | Keep historical identities intact                                                                                            | Codex / Application       |
| Admin access and mandatory 2FA                                   | CONDITIONAL GO | P1       | `routes/admin.php`, policies, `RoleAuthorizationTest`                                                                                                                              | Provision authorized admin and verify login on private origin                                                                | Operator / Infrastructure |
| Registration draft, roster, advisor, submission, receipt         | CONDITIONAL GO | P1       | `StartRegistration`, `SubmitRegistration`, registration tests, DB constraints                                                                                                      | Real configuration review for each competition and end-to-end private smoke                                                  | Event Organizer           |
| Revision, approval and rejection                                 | CONDITIONAL GO | P1       | Admin routes, audit/status history, tests                                                                                                                                          | Set approved revision deadlines and exercise manual workflow                                                                 | Event Organizer           |
| Withdrawal workflow                                              | NO-GO          | P2       | `withdrawn` status exists, but no participant withdrawal route/action                                                                                                              | Agree on allowed statuses and deadline before implementation                                                                 | Event Organizer           |
| Manual finalist selection and CSV export                         | NO-GO          | P2       | No corresponding admin routes/actions                                                                                                                                              | Approve required operational workflow before event selection/export                                                          | Event Organizer           |
| Private documents and fail-closed inspection                     | CONDITIONAL GO | P1       | Authorized private download, scanner and PDF unit tests                                                                                                                            | Verify real app-to-native-ClamAV scan, EICAR rejection, timeouts, storage limits                                             | DevOps                    |
| PostgreSQL schema and transaction safety                         | CONDITIONAL GO | P1       | Migration and constraint tests, locks, historical edition tests                                                                                                                    | Verify production target, schema inventory, backup and isolated restore                                                      | DevOps                    |
| Production sync guard                                            | CONDITIONAL GO | P1       | Protected permit, target binding, plan and audit tests                                                                                                                             | Separate approved target permit and positive target rehearsal/evidence                                                       | Operator / Infrastructure |
| PHANTOM Google Workspace SMTP authentication and direct delivery | GO             | P2       | Operator reports Laravel Tinker SMTP acceptance, received inbox message and screenshot                                                                                             | Keep the test receipt private; rotate the previously exposed App Password before production use                              | Operator / Infrastructure |
| PHANTOM sender branding                                          | GO             | P2       | Operator reports `collectiva@plai.ac.id` and PLAI COLLECTIVA 2027 display name in received mail                                                                                    | Keep the approved sender identity when configuring the VPS                                                                   | Event Organizer           |
| Transactional email workflows                                    | NOT VERIFIED   | P1       | Mocked verification/reset/registration notification tests only                                                                                                                     | Complete controlled eight-flow PHANTOM checklist below; verify queue and failure behavior                                    | Codex / Application       |
| Campus VPS production SMTP delivery                              | NOT VERIFIED   | P0       | PHANTOM delivery does not establish VPS outbound TLS, credentials or inbox receipt                                                                                                 | Verify one message from the actual VPS and each required transactional flow before registration activation                   | Campus IT                 |
| Historical NETISH SMTP delivery                                  | NOT VERIFIED   | P3       | No real NETISH mail receipt was verified; NETISH is no longer the current launch target                                                                                            | No current launch action; re-evaluate only if NETISH is restored to scope                                                    | Operator / Infrastructure |
| Privacy/terms text and versioned acceptance                      | CONDITIONAL GO | P0       | Pages, checksum-gated policy files, versioned DB records, re-acceptance middleware; operator approved bundled v1.0 for 14 December 2026 WIB and PHANTOM configuration was verified | Review proposed material wording; install and verify matching protected text and effective date separately on the campus VPS | Event Organizer           |
| School delegation requirement for 2027                           | CONDITIONAL GO | P1       | Source now requires a registration-scoped PDF requirement and manual acceptance before admin approval; target records remain unverified                                            | Configure and review the requirement on all four 2027 competitions with an organizer-approved file limit                     | Event Organizer           |
| Lawful processing of minors' data                                | NO-GO          | P0       | School letter does not establish parental consent; institutional assurance of school-held evidence lacks campus approval                                                           | Campus data controller approves the school-based assurance and evidence procedure before collecting child data               | Campus / Data Controller  |
| Lifecycle retention and deletion                                 | NO-GO          | P1       | Operator requests deletion after competition completion and an anonymized external event archive; execution scope and backup lifecycle remain undefined                            | Define identifiers, timing, exceptions, backups, dry-run and controlled operator procedure                                   | Event Organizer           |
| Historical NETISH origin                                         | NOT APPLICABLE | P3       | Operator retired NETISH from the current launch plan                                                                                                                               | Do not reuse its paths or service evidence for the campus VPS                                                                | Operator / Infrastructure |
| Campus VPS                                                       | NOT VERIFIED   | P0       | No target-specific runtime, storage, DB, tunnel or restore evidence supplied                                                                                                       | Verify actual VPS before production migration                                                                                | DevOps                    |
| Production artifact                                              | NO-GO          | P1       | Current source has uncommitted changes; build is not an immutable release                                                                                                          | Review, approve commit/push, build from exact SHA, run artifact checker                                                      | Operator / Infrastructure |
| Browser/accessibility/capacity                                   | NOT VERIFIED   | P1       | No browser surface or concurrent production load evidence                                                                                                                          | Private-origin smoke at mobile/desktop and controlled load on PHANTOM                                                        | DevOps                    |

## Findings and boundaries

1. **P0, external decision:** The target audience includes minors. Policy pages and a boolean readiness flag do not establish lawful consent. [Article 25 of Law 27/2022](https://peraturan.bpk.go.id/Download/224884/UU%20Nomor%2027%20Tahun%202022.pdf#page=13) requires parental and/or guardian consent for processing children's personal data. Keep real participant registration closed until the campus data controller approves a working procedure. A teacher supervisor is not presumed to be a legal guardian.
2. **P0, target-specific missing evidence:** The operator verified direct Google Workspace SMTP authentication and inbox delivery from PHANTOM with the approved sender and screenshot, and real Google OAuth authentication through loopback. These are operator-reported results, not proof of campus VPS mail delivery, transactional email, the production OAuth callback, OAuth onboarding, account linking, public OAuth availability or Google publishing status. The account's sending capacity remains unmeasured; [Google Workspace describes account-dependent sending limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace). Keep real registration closed until the target and transactional paths pass.
3. **P1, source revision:** At the pre-commit review baseline, the source differed from every committed SHA. The operator has authorized a reviewed local commit and push; verify the resulting full SHA against the remote branch. A sanitized VPS-compatible artifact still needs separate target-specific construction and checksum verification.
4. **P1, target evidence:** User-supplied historical NETISH logs show PostgreSQL migrations and isolated post-migration restore, a sync dry-run for a draft 2027 event, private `/up` 200, and `/register` 404. NETISH is now out of scope. None of those observations prove campus VPS operation. No production endpoint was probed in this audit.
5. **P1, runtime:** The documented native Debian `/var/www/collectiva` paths and `/srv/collectiva/private` storage belong to the retired NETISH profile. The campus VPS needs its own verified identities, paths, service topology, permissions and syntax checks. Do not copy the old Compose or NETISH-native values into the VPS configuration without target evidence.
6. **P1/P2, feature scope:** Withdrawal, finalist selection, and CSV export are not implemented as interactive actions. Withdrawal needs an organizer-approved **manual request channel and handling procedure before real registration**, because the supplied Terms describe a withdrawal mechanism; the operator has now approved `collectiva@plai.ac.id` for `/contact`, but the handling procedure remains unverified. Do not imply a self-service button exists. Manual finalist selection needs an approved organizer workflow before finalist announcements, not before initial registration. CSV export is an operational improvement, not a prerequisite to account creation. No new workflow was added during feature freeze.
   The supplied Draft v1.0 Privacy Policy and Terms now appear in full on their public routes. The text promises withdrawal, data-rights handling, incident response, retention/backup lifecycle and organizer contact channels that are not all implemented or operationally approved. Legal approval and an implementation/operational procedure remain separate gates. New acceptance records include a document-content SHA-256 after the additive legal migration; existing records are preserved. Returning participants are redirected to `/legal/acceptance` when an applicable approved version has not been accepted. Drafts are never treated as applicable approved documents. Keep version changes behind a separate legal approval and activation gate.
   On 14 December 2026, the operator reported approval of the bundled v1.0 texts, selected 14 December 2026 WIB as their effective date, and approved `collectiva@plai.ac.id` as the public contact. The date metadata in both bundled files was changed accordingly; their current SHA-256 values are `a1b91e4e2b1403ea7496246f8c350dc6c1098d8e67c312ff7718758bde5f2f55` (privacy) and `b5feb9d25cb964496c9c04e9b2a0106ff6d5b9faa2be25f576e325c6d84c6411` (terms). PHANTOM has matching protected local copies and approved document configuration; account creation remains disabled. No campus VPS configuration was changed. The operator assigns schools the internal task of obtaining and retaining parental/guardian permission while retaining the organizer's controller responsibility; campus approval of the institutional assurance and evidence procedure remains unverified. The requested retention outcome is deletion of competition-specific personal data after competition completion with only anonymized event results in an external archive. The affected records, timing, lawful exceptions, backup lifecycle and restoration controls remain unspecified. Do not publish revised legal wording, approve the child-data or retention gates, accept child data, or execute deletion until the final text and operating procedure are reviewed. Article 25 and Article 47 of Law 27/2022 remain applicable to the controller.
   Proposed wording for organizer and campus legal review, **not yet part of either public document**: “Sekolah yang mengikutsertakan peserta anak bertugas memperoleh dan menyimpan bukti persetujuan orang tua atau wali yang sah sesuai prosedur yang disepakati dengan penyelenggara. Penyelenggara tetap bertanggung jawab atas pemrosesan data pribadi pada platform PLAI COLLECTIVA dan wajib memastikan dasar pemrosesan serta bukti persetujuan dapat diverifikasi.” The external event archive should contain only results that have been demonstrably anonymized; transferring identifiable records to external storage is continued retention, not deletion.
   The operator's final school delegation policy supersedes the earlier parent/guardian letter proposal. No parent or school letter template, download button, parent portal, account or consent token is provided. For each 2027 competition, the source requires a registration-scoped `Surat Delegasi Sekolah` PDF requirement before real activation, and admin approval requires manual acceptance of its linked document. Mixed-school teams must provide a school-issued letter for each represented school in one PDF. The panitia verifies only those school letters as routine participation documents; it does not collect or routinely verify individual parent letters or contact parents for routine permission. Schools determine the letter format, coordinate internal parental permissions and retain supporting evidence. Teacher advisors are operational supervisors. These administrative boundaries do not transfer the organizer's personal-data-controller obligations to schools or make the delegation letter proof of child-data-processing consent. The existing account routes collect a name and email before any age question; Google OAuth collects provider identity before a guardian check, and team-member records have neither age category nor guardian-evidence state. The campus must approve an institutional, school-based pre-processing assurance and evidence procedure, including how proof can be obtained when necessary. This is an external governance decision, not an additional website feature. Production guardian and retention approval flags remain false. Source changes have not configured live requirement rows or activated registration.
7. **P2, visual evidence:** The welcome toast uses the existing design tokens and icon package, but browser behavior is unverified. Default `off` suppresses it. `prelaunch` is an explicit operator declaration that can show the approved copy after the scheduled opening only while the published 2027 event and competition window remain active and registration flags are still off. `upcoming` retains its stricter future-opening rule. Neither state changes schedule or registration availability. On PHANTOM, the approved preview returned `welcome_show=true` and `registration_available=false` after local configuration. The operator then began editing `.env`; the later read-only check returned `welcome_show=false` and `registration_available=false`. The operator asked Codex not to edit `.env` further. No production setting was changed.
8. **P1, session policy:** The operator's ten-minute inactivity rule is now set in the shared Laravel session configuration and production templates. Persistent remember login is disabled in the UI and rejected server-side, including previously issued remember cookies. A protected request after session expiry requires fresh authentication. The native target must verify its effective `SESSION_LIFETIME=10` and both participant/admin behavior after the approved release switch.
9. **P1, credential rotation:** During a failed local Dotenv parse, a parser diagnostic included the locally configured SMTP App Password in command output. Its value is intentionally omitted from this report. The operator must revoke/rotate that App Password and enter the replacement privately before real SMTP verification or registration activation. Codex did not copy the credential into Git or documentation.

## Controlled transactional email verification plan

The operator reports **PASS** for direct SMTP authentication and a received Google Workspace message from PHANTOM. The sender was `collectiva@plai.ac.id` with the approved PLAI COLLECTIVA 2027 display name. A screenshot was reported but is not stored in this repository. The checks below are **planned, not executed**. Use only synthetic identities whose mailbox addresses are controlled by the operator. Never send a test to a real participant, enable real registration, put SMTP credentials in fixtures, or copy message bodies, signed URLs, reset tokens or job payloads into reports.

Before manual end-to-end testing, isolate an application process on PHANTOM and verify its effective `APP_ENV=testing`, `DB_CONNECTION=pgsql`, actual database `plai_collectiva_test`, local PostgreSQL address/role, private test storage and test queue. The process must not be publicly reachable and must not share production credentials or storage. Keep public account and competition registration closed. Create synthetic event/competition, participant and 2FA-admin records only in that approved test database; exercise submission through a test-only launch configuration rather than changing production gates. Do not run `RefreshDatabase` concurrently with this manual test. Inject the authorized SMTP secret through a private operator-controlled channel only for the real-mail portion, then remove the test process and synthetic data under the existing test-database authorization. Verification and reset links must use an operator-approved private HTTPS test origin for click-through testing; do not click a production-host link from a synthetic PHANTOM test. If such an origin is unavailable, verify HTTPS URL generation separately and leave actual callback navigation unverified.

| Flow                       | Controlled action on PHANTOM                                                                                                                                                                                                                                                                                                                                                                                     | Evidence required                                                                                                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Email verification      | Create one synthetic unverified participant at an operator-controlled mailbox; dispatch Laravel's standard verification notification, which sends synchronously in the current source. Open the signed link only through the approved private test origin while authenticated as that synthetic account.                                                                                                         | Inbox receipt, expected sender/branding, HTTPS link, `email_verified_at` transition, invalid/expired link rejection, no other account modified.                                                                                                               |
| 2. Password reset          | Request `/forgot-password` for a synthetic existing account and a nonexistent address. Follow the delivered `/reset-password` link, set a new synthetic password, then try the same token again and test expiry.                                                                                                                                                                                                 | Equivalent public response for known/unknown addresses, inbox receipt, HTTPS host, single-use and expiry behavior, old password rejected, no token in logs.                                                                                                   |
| 3. Submission confirmation | In the isolated test-only launch configuration, complete a synthetic draft with safe test documents, submit once through the participant route, and let the queue worker send `RegistrationSubmittedNotification`.                                                                                                                                                                                               | Committed `submitted` status and one registration code before dispatch, exactly one expected mail at the account mailbox, receipt link limited to its owner, no mail on rollback or duplicate submit.                                                         |
| 4. Approval                | Use the synthetic admin with confirmed 2FA to approve a separate synthetic `submitted` registration at `/admin/registrations/{registration}`.                                                                                                                                                                                                                                                                    | Status history and minimal admin audit committed, queued `RegistrationStatusChangedNotification`, inbox message says approved, no duplicate on repeated decision.                                                                                             |
| 5. Revision                | For another synthetic `submitted` registration, configure a test-only future revision deadline, enter an appropriate participant-visible note, and request revision through the admin route.                                                                                                                                                                                                                     | `revision_required` status/history, correct recipient and mail wording, no private admin note leakage; invalid/past deadline is rejected.                                                                                                                     |
| 6. Rejection               | Reject a third synthetic `submitted` registration using the protected admin action.                                                                                                                                                                                                                                                                                                                              | `rejected` status/history and audit, one status mail to its owner, no other participant receives it.                                                                                                                                                          |
| 7. Queue delivery          | With `QUEUE_CONNECTION=database`, inspect `jobs`/`failed_jobs` counts, process only the isolated test queue with one supervised worker, and check the operator inbox. Keep queue `retry_after` greater than worker `--timeout`; the native example's 120-second timeout must not be paired with the database default of 90 seconds without adjustment.                                                           | Job exists only after commit, drains after SMTP acceptance, no failed job, worker survives restart, actual mailbox receipt. Avoid displaying serialized payloads.                                                                                             |
| 8. Failure and retry       | In an isolated test process, replace the SMTP transport with an intentionally unavailable test endpoint or a failing fake, never by changing shared production settings. Exercise the documented three-attempt/backoff policy (`60`, `300`, `900` seconds) and inspect aggregate queue/failed-job state. Restore the normal test transport and retry only after confirming the message was not accepted earlier. | Registration/status transaction stays committed, failure is observable without secret/PII disclosure, one failed job after attempts, controlled retry succeeds, no duplicate message. A fake transport test is not proof of Google delivery failure handling. |

`RegistrationSubmittedNotification` and `RegistrationStatusChangedNotification` implement `ShouldQueue`, declare three tries/backoff, and request `afterCommit`; submission and admin decisions also dispatch after the database transaction commits. Laravel's current verification and reset notifications do **not** implement `ShouldQueue`, so their real SMTP failures affect the corresponding request and must be tested separately. Mocked automated assertions cover notification dispatch, but they do not certify the eight live-mail flows. The campus VPS must repeat target-specific SMTP, queue, HTTPS-link, and inbox verification before participant registration is activated. NETISH is not part of the current launch path.

## Historical NETISH manual release checkpoints

The following examples use the retired NETISH path layout. **Do not run them on the campus VPS.** The VPS needs a separate target-specific runbook after its actual inventory is supplied. These examples do not authorize deployment, migration, synchronization, publication, or activation.

```sh
APPROVED_SHA='REPLACE_WITH_OPERATOR_APPROVED_FULL_SHA'
BUILD="/var/www/collectiva/repository/build/$APPROVED_SHA"
RELEASE="/var/www/collectiva/releases/$APPROVED_SHA"
test "$(git -C /var/www/collectiva/repository rev-parse "$APPROVED_SHA")" = "$APPROVED_SHA"
test -f /var/www/collectiva/shared/.env
test ! -L /var/www/collectiva/shared/.env
php "$BUILD/infra/deploy/check-release-artifact.php" "$RELEASE" "$APPROVED_SHA"
```

The checker is appropriate only after a release tree has been built from the approved source with Debian-compatible production Composer dependencies and Vite assets. Verify `composer check-platform-reqs --no-dev` on native NETISH, then check the exact PostgreSQL target and role, backup checksum, isolated restore, native ClamAV, systemd queue/timer, loopback-only Nginx origin, DNS/HTTPS, mail receipt, OAuth callback, and private storage. The target-specific migration and synchronization commands are separately approval-gated in `docs/DEPLOYMENT_CONTRACT.md` and must never be combined with publication or registration activation. Keep `APP_DEBUG=false`, `ACCOUNT_REGISTRATION_ENABLED=false`, `LOCAL_SYNTHETIC_REGISTRATION_ENABLED=false` until their distinct checks pass. Refresh the protected native Laravel configuration cache after private configuration changes and restart only the dedicated queue service.

For an already authorized **native** deployment, these commands inspect service state without changing database records. Substitute the verified loopback port and run only after confirming the release uses the intended production `.env`:

```sh
ORIGIN='http://127.0.0.1:REPLACE_WITH_VERIFIED_PORT'
cd "$RELEASE"
php artisan migrate:status --database=pgsql --no-ansi
php artisan schedule:list --no-ansi
php artisan queue:failed --no-ansi
systemctl is-active php8.4-fpm nginx postgresql clamav-daemon collectiva-queue.service collectiva-scheduler.timer
curl --silent --show-error --max-time 10 --output /dev/null --write-out 'origin_up_http=%{http_code}\n' --header 'Host: collectiva.plai.ac.id' "$ORIGIN/up"
```

Only after separate approvals and verified infrastructure should the operator follow the native build, migration and production synchronization procedures in `docs/DEPLOYMENT_CONTRACT.md`. Cloudflared, firewall, SSH, off-site backup and log rotation still need target-specific verification. A private-origin browser smoke must cover desktop/mobile widths, keyboard focus, reduced motion, OAuth, reset/verification emails, disabled registration, publication visibility, static assets and 4xx/5xx pages before exposure.

For rollback, retain the previous verified native release and SHA. Before switching `/var/www/collectiva/current`, check that the earlier code tolerates the current database schema; code rollback does not undo migrations, synced 2027 records, emails already sent, or participant uploads. Restore database and private storage together only under a separate operator recovery decision.

## Manual browser checklist when a private browser is available

Use an approved private origin at widths 320, 390, 768 and 1440 pixels. Check `/`, `/competitions` and all four competition details, `/timeline`, `/timeline/calendar.ics`, `/announcements`, `/faq`, `/contact`, `/privacy-policy`, `/terms-of-service` and `/login`. Confirm navigation and footer links, no horizontal overflow, all production assets and local fonts, no console errors, keyboard focus/Enter/Escape behavior and reduced-motion layout. With account registration disabled, direct `/register` and Google account creation must remain unavailable; existing Google login is a separate test with an approved tester. After legal approval in a private test plan, verify an existing participant is redirected from `/dashboard`, `/registrations` and `/settings/profile` to `/legal/acceptance`, can read both policies, must check separate controls, can log out, and returns to the dashboard only after acceptance. Verify the welcome toast under an operator-selected `prelaunch` state after opening but before closing, once per tab session, auto-dismiss after about three seconds, pause on hover/focus, manual close and no repeat on Inertia navigation. Verify suppression after activation, closure or event completion. Do not use real participant or synthetic test data on NETISH or the campus VPS.

## Independent gates

| Gate                           | Decision now   | Required evidence to advance                                                                                |
| ------------------------------ | -------------- | ----------------------------------------------------------------------------------------------------------- |
| Application source             | CONDITIONAL GO | Verify published commit and complete private-origin browser smoke                                           |
| Production artifact            | NO-GO          | Build and validate from approved full SHA on compatible Debian environment                                  |
| NETISH infrastructure          | NOT APPLICABLE | Retired from current launch plan; historical results do not transfer to the campus VPS                      |
| Database migration             | CONDITIONAL GO | Exact target identity, fresh backup/checksum/isolated restore, separate approval                            |
| Official event synchronization | NO-GO          | Current target plan, protected permit, separate apply approval and audit check                              |
| Public informational website   | CONDITIONAL GO | Valid artifact, private-origin smoke, DNS/HTTPS, no draft leakage, operator publication decision            |
| Participant accounts           | NO-GO          | Approved policy/consent, VPS SMTP and transactional email, OAuth, session/queue checks, separate activation |
| Competition registrations      | NO-GO          | Account gate plus per-competition official rules, scanner, documents and admin workflow checks              |
| Permanent campus VPS           | NOT VERIFIED   | Complete VPS-specific inventory and migration/rollback procedure                                            |

The shortest safe path is: approve and publish the reviewed source revision; build and verify an immutable artifact; verify the private target and backups; separately approve migration and official sync; verify public information; then complete policy, SMTP, OAuth, scanner and per-competition checks before activating real registration.

## Final working tree review and proposed commit

At pre-commit HEAD `a8253abd56b082228780d399704c3206028279a8`, the local branch had 39 modified and 25 new paths. A live GitHub ref check confirmed the remote feature branch at the same baseline SHA. The operator approved committing and pushing the reviewed source. No dependency manifests or lockfiles changed. At that historical review, the legal Draft v1.0 SHA-256 values were `be6bc3152c4fdf1ecdd300bb3ccebfd29084ae6696fb3b7fb0183a7e71ed9d2b` (privacy) and `cea2e57d83773fa47046ef5f3c37ab0e063b49d8a93d9f9bd08196ad21644783` (terms). Those historical hashes were superseded by the operator-approved effective-date metadata update recorded above.

The reviewed diff groups into: legal pages/acceptance and one additive acceptance-hash migration; Google onboarding, Fortify reset safety and notification/mail templates; welcome announcement and public navigation; the ten-minute session policy and rejection of persistent remembered logins; historical NETISH records plus campus VPS discovery guidance, while retaining optional Compose; test guards and regression tests. Security-sensitive changes affect account creation, OAuth, legal middleware, reset responses, registration launch gate, SMTP/TLS, session lifetime/remember cookies, proxy headers and private environment templates. No private `.env`, documents, backups, credentials, `public/hot`, binary files or dependency caches appear among the intended paths; `.env.example` is a placeholder template. The Compose YAML change is formatting-only and previously parsed equal to HEAD. No unrelated feature changes were identified. The local ignored `.env` was privately deduplicated and updated for the operator-approved PHANTOM preview; it is never part of the commit.

**Modified paths (39):**

```text
.env.example
.gitignore
app/Actions/Fortify/CreateNewUser.php
app/Http/Controllers/Auth/OauthController.php
app/Http/Controllers/Public/PublicWebsiteController.php
app/Models/ParticipantConsent.php
app/Models/TermsAcceptance.php
app/Notifications/RegistrationStatusChangedNotification.php
app/Notifications/RegistrationSubmittedNotification.php
app/Providers/AppServiceProvider.php
app/Support/RegistrationLaunchGate.php
bootstrap/app.php
compose.production.yaml
config/collectiva.php
config/mail.php
config/session.php
docs/DEPLOYMENT_CONTRACT.md
docs/NETISH_INFRASTRUCTURE.md
docs/PROJECT_STATUS.md
infra/deploy/nginx/collectiva.conf.example
infra/deploy/php-fpm/collectiva.conf.example
infra/deploy/production.env.example
lang/id.json
lang/id/passwords.php
phpunit.xml
resources/js/components/public/PublicNavbar.vue
resources/js/layouts/ParticipantLayout.vue
resources/js/layouts/PublicLayout.vue
resources/js/pages/auth/Login.vue
resources/js/pages/public/Privacy.vue
resources/js/pages/public/Terms.vue
routes/participant.php
routes/settings.php
routes/web.php
tests/Feature/Auth/OauthTest.php
tests/Feature/Auth/PasswordResetTest.php
tests/Feature/Auth/RegistrationTest.php
tests/TestCase.php
vite.config.ts
```

**New paths (25):**

```text
app/Http/Controllers/Participant/LegalAcceptanceController.php
app/Http/Middleware/EnsureCurrentLegalAcceptance.php
app/Http/Middleware/RequireFreshSessionLogin.php
app/Http/Responses/SafePasswordResetLinkRequestResponse.php
app/Support/ApplicableLegalDocuments.php
app/Support/LegalDocument.php
database/migrations/2026_12_13_000004_add_legal_document_hashes.php
docs/PRODUCTION_READINESS_AUDIT.md
infra/deploy/production.native.env.example
infra/deploy/systemd/collectiva-queue.service.example
infra/deploy/systemd/collectiva-scheduler.service.example
infra/deploy/systemd/collectiva-scheduler.timer.example
resources/js/components/public/LegalDocumentContent.vue
resources/js/components/public/WelcomeAnnouncement.vue
resources/js/pages/participant/LegalAcceptance.vue
resources/legal/privacy-policy-v1.0.md
resources/legal/terms-of-service-v1.0.md
resources/views/vendor/mail/html/button.blade.php
resources/views/vendor/mail/html/message.blade.php
resources/views/vendor/mail/text/message.blade.php
tests/Feature/Auth/SessionTimeoutTest.php
tests/Feature/LegalDocumentsTest.php
tests/Feature/LegalReacceptanceTest.php
tests/Feature/WelcomeAnnouncementTest.php
tests/Unit/GoogleSmtpConfigurationTest.php
```

Approved commit message: `feat: finalize Collectiva 2027 release candidate and production readiness`. The operator authorized this commit and push to the feature branch; merge remains separately approval-gated. The immutable release SHA must be verified after committing. The pull request should be titled `Finalize Collectiva 2027 release candidate and campus VPS handoff` and describe the legal draft lifecycle, safe prelaunch notice, ten-minute idle policy, historical NETISH record, campus VPS discovery, regression evidence and remaining activation gates.

### Explicit Git review commands

Stage exactly the reviewed paths below after a final secret and source review. Inspect `git diff --cached` before committing. The operator authorized commit and push, but not merge.

```sh
git add -- \
  .env.example \
  .gitignore \
  app/Actions/Fortify/CreateNewUser.php \
  app/Http/Controllers/Auth/OauthController.php \
  app/Http/Controllers/Public/PublicWebsiteController.php \
  app/Models/ParticipantConsent.php \
  app/Models/TermsAcceptance.php \
  app/Notifications/RegistrationStatusChangedNotification.php \
  app/Notifications/RegistrationSubmittedNotification.php \
  app/Providers/AppServiceProvider.php \
  app/Support/RegistrationLaunchGate.php \
  bootstrap/app.php \
  compose.production.yaml \
  config/collectiva.php \
  config/mail.php \
  config/session.php \
  docs/DEPLOYMENT_CONTRACT.md \
  docs/NETISH_INFRASTRUCTURE.md \
  docs/PROJECT_STATUS.md \
  infra/deploy/nginx/collectiva.conf.example \
  infra/deploy/php-fpm/collectiva.conf.example \
  infra/deploy/production.env.example \
  lang/id.json \
  lang/id/passwords.php \
  phpunit.xml \
  resources/js/components/public/PublicNavbar.vue \
  resources/js/layouts/ParticipantLayout.vue \
  resources/js/layouts/PublicLayout.vue \
  resources/js/pages/auth/Login.vue \
  resources/js/pages/public/Privacy.vue \
  resources/js/pages/public/Terms.vue \
  routes/participant.php \
  routes/settings.php \
  routes/web.php \
  tests/Feature/Auth/OauthTest.php \
  tests/Feature/Auth/PasswordResetTest.php \
  tests/Feature/Auth/RegistrationTest.php \
  tests/TestCase.php \
  vite.config.ts \
  app/Http/Controllers/Participant/LegalAcceptanceController.php \
  app/Http/Middleware/EnsureCurrentLegalAcceptance.php \
  app/Http/Middleware/RequireFreshSessionLogin.php \
  app/Http/Responses/SafePasswordResetLinkRequestResponse.php \
  app/Support/ApplicableLegalDocuments.php \
  app/Support/LegalDocument.php \
  database/migrations/2026_12_13_000004_add_legal_document_hashes.php \
  docs/PRODUCTION_READINESS_AUDIT.md \
  infra/deploy/production.native.env.example \
  infra/deploy/systemd/collectiva-queue.service.example \
  infra/deploy/systemd/collectiva-scheduler.service.example \
  infra/deploy/systemd/collectiva-scheduler.timer.example \
  resources/js/components/public/LegalDocumentContent.vue \
  resources/js/components/public/WelcomeAnnouncement.vue \
  resources/js/pages/participant/LegalAcceptance.vue \
  resources/legal/privacy-policy-v1.0.md \
  resources/legal/terms-of-service-v1.0.md \
  resources/views/vendor/mail/html/button.blade.php \
  resources/views/vendor/mail/html/message.blade.php \
  resources/views/vendor/mail/text/message.blade.php \
  tests/Feature/Auth/SessionTimeoutTest.php \
  tests/Feature/LegalDocumentsTest.php \
  tests/Feature/LegalReacceptanceTest.php \
  tests/Feature/WelcomeAnnouncementTest.php \
  tests/Unit/GoogleSmtpConfigurationTest.php
git diff --cached --check -- . ':!resources/legal/privacy-policy-v1.0.md' ':!resources/legal/terms-of-service-v1.0.md'
git diff --cached --name-status
git diff --cached --stat
git diff --cached -- .env.example infra/deploy/production.env.example infra/deploy/production.native.env.example
git commit -m 'feat: finalize Collectiva 2027 release candidate and production readiness'
git rev-parse HEAD
git push origin feat/official-2027-event-information
```

After the approved push, create a PR from `feat/official-2027-event-information` to `main` with the title above; describe the draft legal lifecycle, protected re-acceptance, SMTP and password-reset safeguards, the operator-controlled welcome announcement, ten-minute idle sessions, campus VPS discovery, test counts and external NO-GO gates. Recheck the remote SHA and complete a separate review before any merge.
