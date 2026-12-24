# Registration continuation — engineering handoff (14 December 2026)

## Recovered state and work completed

The working tree already contained PLAI CLASH rules, submission-time NISN conflict detection, participant UI changes, and the additive retention migration. Those changes were preserved. Git was used only for read-only context recovery; no reset, commit, or branch operation was performed.

- Submission serializes the per-event duplicate check with a PostgreSQL advisory transaction lock. Matching NISNs among active student records in the same edition block a second submission across teams and competitions. Draft entries do not reserve an identity. Advisors and inactive registrations do not create conflicts. The administrator marker now uses the same active student scope.
- Participant registration, member, and document edit policies allow an already submitted registration to change only after an administrator moves it to `revision_required`. The configured revision deadline is exclusive. The 2027 seed and sync definition use 10 January 2027 00:00 WIB. Participant copy identifies the revision state and explains the duplicate rule.
- The additive retention migration records official closure and actor, processing time, and paired legal hold metadata. The event model computes the requested 30-day deadline. The migration was applied only to the verified local development database `plai_collectiva` as the sole pending migration; the post-migration read-only check found its columns. No existing registration or document rows were deleted. There is no live deletion or closure workflow yet.
- `COMPETITION_BUSINESS_RULES.md` was updated to remove superseded open-rule statements. `RETENTION_POLICY_DRAFT.md` contains the scope and operating questions for institutional review. The public v1.0 Privacy Policy and Terms were not changed; their SHA-256 values remain `a1b91e4e2b1403ea7496246f8c350dc6c1098d8e67c312ff7718758bde5f2f55` and `b5feb9d25cb964496c9c04e9b2a0106ff6d5b9faa2be25f576e325c6d84c6411`.

## Actual verification

- A separate PostgreSQL cluster was initialized under `/tmp/plai-collectiva-test-20261214` on loopback port 55432. The test harness verified database name, role, server address, port, and data directory before testing. No existing database was reset.
- Focused PLAI CLASH baseline: 12 passed, 12 assertions. New revision and retention tests: 2 passed, 12 assertions. Synchronization tests after the ephemeral identity fix: 12 passed, 68 assertions.
- Full Pest invocation: 277 tests, 266 passed, 11 failed. Three failures required the live ClamAV service on port 13310, which was not responding during this run. Eight failures came from a hard-coded synchronization test port; the isolated identity guard was corrected. The final run excluding only the three marked `live-scanner` integration tests passed **274 tests, 2,004 assertions**. This is not a claim that the live scanner tests passed during this continuation. The operator reported a separate successful isolated Docker scanner run before handoff.
- PHPStan passed with zero errors; Pint, frontend formatting and lint, and TypeScript passed. Vite production build passed and verified 103 manifest entries with local fonts. The existing `public/hot` development marker was moved for the build and restored afterward.
- Read-only local readiness check: `plai_collectiva` on loopback, role `collectiva`; retention migration columns present; all four competitions unavailable and `registration_enabled=false`; event privacy approval false; guardian-procedure and retention-approval flags false. The account gate returned true only through the local synthetic-registration path. The local scanner endpoint was unavailable. No campus VPS was accessed.

## Institutional approval packet

Obtain a decision from the authorized campus data controller or signatory on the exact participant/guardian evidence procedure, the 30-day retention scope, account and acceptance-record treatment, lawful exception process, backup expiry and restoration controls, anonymous results archive, and amended public notice and effective date. Record the actual approver, document versions and hashes, effective time, and operational custodian outside this repository. Do not infer approval from the operator's competition decisions or the migration.

The draft retention plan is in `RETENTION_POLICY_DRAFT.md`. The legal reviewer should check the proposed deletion and notice procedure against Law 27/2022, including Articles 25 and 43–45: https://peraturan.bpk.go.id/Download/224884/UU_Nomor_27_Tahun_2022.pdf. No new public legal version or approval flag was set here.

## Production activation handoff

**Decision: NO-GO.** Before activation, complete institutional approval and a reviewed, tested deletion/backup procedure; verify the campus target identity, approved hostname and Cloudflare Access policy, rotated token, SMTP/OAuth callbacks, private storage, live ClamAV and signatures, PostgreSQL backup/isolated restore, resource-safe runtime, browser QA, and target-specific registration availability. Review the migration and official 2027 sync plan on the production database separately. Keep the event privacy flag, competition activation flags, and production registration closed until those checks pass. This report does not authorize deployment, service restart, or opening registration.
