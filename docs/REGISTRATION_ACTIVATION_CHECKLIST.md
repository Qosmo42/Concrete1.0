# Registration Activation Checklist

Registration activation must remain off until every required item is evidenced and implemented. An administrator must not treat a checked frontend control as sufficient; the backend resolver is authoritative.

- [x] Fee is explicitly IDR 0; no payment steps.
- [x] Unlimited capacity is explicit (`quota_policy=unlimited`, `quota=NULL`); no sentinel capacity.
- [x] Native website has owner approval to replace Google Forms.
- [x] Published finalist limits are represented separately (10 Hackathon, 10 Band); selection remains disabled.
- [x] 2027 information remains draft by default and seeding does not publish it.
- [ ] Confirm official submission close date and period.
- [ ] Confirm minimum roster per competition.
- [ ] Confirm whether PLAITHON maximum five and FLAGHUNT maximum three include the leader.
- [ ] Confirm Clash substitute necessity and substitute identity/document rules.
- [ ] Confirm whether Mobile Legends server/zone ID is required.
- [ ] Approve Pakta Integritas and AI Usage Log templates and exact attachment structure.
- [ ] Confirm complete eligibility criteria and per-competition duplicate policy; do not infer a cross-competition account cap.
- [ ] Approve privacy notice, applicable participant/guardian consent, data retention/deletion, document handling, and administrator access responsibilities.
- [x] Configure approved common and competition-specific document definitions with alternative grouping for PLAITHON; the official combined/separate structure remains unresolved and both alternatives are supported without requiring both.
- [x] Provision and verify the dedicated private ClamAV scanner for isolated development; production scanner deployment, monitoring, signatures, limits, and incident response remain unverified.
- [ ] Verify the actual production PHP-FPM and reverse-proxy request limits/timeouts, temporary/private storage, capacity, backups, and restore. The isolated development HTTP path uses PHP CLI with 2 MiB upload, 8 MiB POST, and 128 MiB memory; functional 5–500 MiB uploads do not certify the production path.
- [ ] Approve finalist judging/review workflow before enabling any finalist selection.
- [x] Complete the full regression suite on isolated `plai_collectiva_test` (154 tests, 917 assertions; rerun passed in Phase 9.3.5).
- [ ] Complete the remaining 5/10-user full-upload concurrency and production-equivalent browser/runtime tests; two-user small-file concurrency, 100 MiB measurement, interrupted-upload browser resume, and rate-limit retry recovery have limited local evidence only.
- [x] The approved additive document lifecycle migration was applied to the persistent development database in Phase 9.3.2 after the authorized backup checks; production migration remains a separate approval gate.
- [ ] Explicitly approve activation for the selected 2027 competition after all gates pass.

Open Submission date does not itself activate the website workflow. Finalist limit is not registration capacity.
