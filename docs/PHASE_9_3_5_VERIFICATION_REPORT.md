# Phase 9.3.5 Verification Report

Date: 2026-12-10  
Scope: isolated local development HTTP runtime, explicitly verified `plai_collectiva_test`, synthetic files/accounts only. Public registration and production activation remained disabled. No production database or service was accessed or modified.

## Decision

**Implementation verification: PARTIALLY VERIFIED — BLOCKERS REMAIN.** Two independent users uploaded and finalized synthetic documents concurrently; 100 MiB performance timing was repeated with durable evidence; interrupted browser upload resumed after refresh; and the client now honors `Retry-After` on chunk retries. The resource guard stopped further escalation after available RAM fell below 2 GiB. The 5/10-user tests, repeated 250/500 MiB benchmarks, full failure matrix, and production-equivalent PHP-FPM/proxy verification remain open.

**Production readiness: NOT READY FOR PRODUCTION ACTIVATION.** Production runtime limits, backup/restore evidence, capacity monitoring, production scanner operations, performance thresholds, PDF-policy approval, and organizer activation decisions remain outstanding. No production change was made.

## 1. Concurrent upload results

The host was inspected before testing. It has 4 CPU cores, 15 GiB RAM, about 2.5 GiB available RAM at start, and about 6.7 GiB free in `/tmp`. The dedicated ClamAV container was using about 895 MiB. Desktop/browser processes and unrelated workloads were active. A guard stopped escalation if available RAM fell below 2 GiB or `/tmp` free space below 1 GiB.

The only full-file concurrency scenario run was **two simultaneous authenticated synthetic users**, each uploading a distinct valid 512 KiB PDF through a separate registration, session, and file. Requests used loopback without network shaping. Both session creations returned 201, chunk requests returned 200, finalization returned 201, ClamAV reported clean, database association was verified, and stored checksums matched:

| User | Create | Chunk | Finalize | Chunk time | Finalize time | Session through finalize | Result                 |
| ---: | -----: | ----: | -------: | ---------: | ------------: | -----------------------: | ---------------------- |
|    1 |    201 |   200 |      201 |     198 ms |        470 ms |                  1.080 s | clean, SHA-256 matched |
|    2 |    201 |   200 |      201 |     202 ms |        508 ms |                  1.117 s | clean, SHA-256 matched |

Effective aggregate full-cycle throughput was about 0.90 MiB/s for the combined 1 MiB. Each file was 512 KiB. This includes local request/session/finalization overhead and is not a network-throughput benchmark. No HTTP 429 occurred. Sessions remained associated with their separate synthetic registrations. Peak CPU/RAM during this brief concurrency test was not sampled, so no concurrency capacity claim is made.

The 5-user and 10-user full upload stages were **not run**. During the later 100 MiB verification, sampled available RAM reached 2,069,938,176 bytes (about 1.93 GiB), below the 2 GiB guard. Escalation stopped as required. Small-file success at concurrency two does not imply support for 5 or 10 concurrent large uploads.

## 2. Rate limit and retry analysis

Chunk traffic is limited to 120 requests per authenticated user per minute. Session/finalization operations use a separate 10/minute limiter namespace; the limits and malware inspection were not relaxed. A repeated identical-chunk probe exhausted the 120/minute chunk bucket. The next request returned HTTP 429, `X-RateLimit-Limit: 120`, `X-RateLimit-Remaining: 0`, and `Retry-After: 54`. The probe reached the rejection in about 6.36 seconds of loopback requests. A 500 MiB upload in Phase 9.3.4 had encountered this cap twice, explaining most of its long elapsed time; the client at that time did not honor `Retry-After` and required manual resume.

The upload client now parses numeric and HTTP-date `Retry-After` headers, waits at least that long with up to 250 ms jitter, and retries the same idempotent chunk within the existing three-attempt ceiling. Network errors without a server retry hint retain the short 400/800 ms backoff. Cancellation during the wait is now respected. Session/finalization limits and per-account active-session/reservation limits are unchanged.

Browser evidence: a synthetic HTTP 429 with `Retry-After: 1` was injected for the first chunk of a real 5 MiB browser upload. The next chunk attempt arrived 1.482 seconds later; statuses were 429, 200, 200, 200, 200. Finalization, scanning, persistence and the user-facing clean status succeeded. The browser did not display the internal 429 message, scanner details, paths or stack trace. This verifies client recovery for a short test hint; the real 54-second wait was observed at the HTTP/API layer, not repeated through the UI.

Rate limits remain per authenticated account across that account's sessions, which provides shared fairness and abuse protection. The server does not currently throttle by individual upload session. The 429 response carries a retry hint. No change to the limits is proposed without larger concurrency/load evidence.

## 3. Browser failure recovery evidence

| Scenario                              | Result and evidence                                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Network interruption during upload    | PASS, simulated by aborting chunk 1 three times. UI displayed `Koneksi terputus saat mengunggah.`; earlier chunk data remained resumable.                                                                                                                                                                           |
| Browser refresh and resume            | PASS at 5 MiB. After reload the UI found the active session; selecting the same file resumed missing chunks. The resulting document was clean and its persisted SHA-256 matched the source (`b9ba52c48de289457649ce0508a975c212e6b90d685b9037b1513b08c386d678`).                                                    |
| Server `Retry-After`                  | PASS for a browser-injected 1-second 429; automatic retry, finalization and clean persistence succeeded.                                                                                                                                                                                                            |
| Authentication expiry/redirect        | PASS for a simulated login redirect during the first chunk: UI showed `Sesi masuk berakhir. Silakan masuk kembali, lalu pilih file yang sama untuk melanjutkan.`, made no finalization request, and created no accepted document. The synthetic session was cancelled. A real session-store expiry was not induced. |
| Expired upload session                | Automated feature tests cover expiry and cleanup; browser expiry messaging not re-exercised.                                                                                                                                                                                                                        |
| Duplicate/out-of-order/missing chunks | Automated feature tests cover idempotent duplicate, conflicting retry, out-of-order assembly, and incomplete/missing chunk rejection. No separate browser duplicate/missing-chunk UI run this phase.                                                                                                                |
| Finalization retry                    | Automated feature tests verify idempotent completion and no duplicate document.                                                                                                                                                                                                                                     |
| Scanner unavailable/timeout           | Automated scanner/session tests verify non-clean failure/quarantine; the production-equivalent browser failure message was not re-run. Clean was never returned for unavailable/incomplete scanning.                                                                                                                |
| Insufficient temporary storage        | Not simulated because exhausting a host filesystem could affect unrelated services.                                                                                                                                                                                                                                 |
| Server interruption                   | Not simulated; restarting the shared local development service during host pressure was not necessary to establish the existing browser-refresh recovery path.                                                                                                                                                      |
| Unauthorized upload-session access    | Existing feature test verifies another participant receives 404 for session/chunk access. Cross-participant document download was previously verified as 403.                                                                                                                                                       |

The test database showed one completed document per finalized session and no accepted document for incomplete/scanner-failure feature cases. Completed files were private and owner-scoped. Session cancellation was used to remove the abandoned synthetic rate-limit probe session.

## 4. Effective runtime configuration

The actual browser/performance path was an isolated `php artisan serve` instance on `127.0.0.1:8015` using two PHP CLI workers and `APP_DEBUG=false`. The database identity was verified as `plai_collectiva_test`; the test database was not production. The host also has PHP-FPM/Nginx and queue processes in other contexts, but they were not attributable to PLAI and were not inspected or modified. No authorized isolated production-equivalent FPM pool, proxy, application stack, or worker pool was available.

| Layer             | Effective evidence / gap                                                                                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reverse proxy     | No PLAI proxy was in this request path. Request body cap, buffering, client-body timeout, upstream timeouts and proxy temp location for the intended deployment are unknown.                                                                                                         |
| PHP HTTP runtime  | CLI SAPI served requests; effective tested values were 2 MiB `upload_max_filesize`, 8 MiB `post_max_size`, 128 MiB `memory_limit`, execution time 0 and input time -1. These are not PHP-FPM evidence.                                                                               |
| Laravel           | Assembled file maximum 500 MiB; 1,677,721-byte negotiated chunk; 400 chunk ceiling; 24-hour session TTL; max three active sessions and 500 MiB active reservation per account. Finalization and scanning are synchronous.                                                            |
| Retry / storage   | Same-content duplicate chunk is idempotent; conflicting duplicate, missing chunk, wrong size and checksum mismatch are rejected. Chunks and assembly are streamed to private storage. Completed finalization is idempotent.                                                          |
| ClamAV            | Dedicated private service, loopback endpoint, healthy; version/configuration/600 MiB stream and file limit, 750 MiB scan limit, 600 s scan timeout, recursion/file limits and signature freshness are carried forward from Phase 9.3.4. No production scanner endpoint was accessed. |
| Storage / workers | `/tmp` remained at least 7.09 GB free in the 100 MiB sampling window; project filesystem free space remained at least 202,517,196,800 bytes. No proxy/FPM temp directory or durable production storage was available to inspect. Upload finalization does not use a queue worker.    |

## 5. Reliable performance measurement

The corrected harness streams the fixture in chunk-sized buffers, records chunk/finalization completion separately, uses explicit request timeouts, retries only on the returned `Retry-After`, and compares the final stored SHA-256 with the source. The measurement excludes browser login and session creation; the network is loopback with no shaping. Synthetic file is a valid 0.2-second MP4 fixture previously checked with FFprobe. The scanner remains enabled.

|    File |   Chunk size / count |                                               Chunk transfer | Finalization (assembly + inspection + scan + persistence) |                                      Total measured | Result                                                                                                                                                                                                                 |
| ------: | -------------------: | -----------------------------------------------------------: | --------------------------------------------------------: | --------------------------------------------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 100 MiB | 1,677,721 bytes / 63 | 4.761 s; 21.006 MiB/s effective loopback rate; 0 retries/429 |                                                  25.499 s | 30.259 s from first chunk through finalize response | HTTP 201, clean, 104,857,600 bytes, source/stored SHA-256 matched                                                                                                                                                      |
| 250 MiB |         not repeated |                                                            — |                                                         — |                                                   — | Escalation stopped after the RAM guard was crossed during 100 MiB scanning. Phase 9.3.4 functional result remains historical evidence; a repeatable timing was not retained.                                           |
| 500 MiB |         not repeated |                                                            — |                                                         — |                                                   — | Escalation stopped for host safety. Phase 9.3.4 functional upload and browser download evidence remains; the 354 s historical duration included two 120/minute limiter windows and is not a reliable upload benchmark. |

Assembly time and scanner time were not separately instrumented; the finalization time includes both. No extra duplicate 250/500 MiB scan was run because it would add load after the safety guard had been reached. No performance PASS is claimed. Raw per-second resource samples and machine-readable measurements are in [`docs/evidence/phase_9_3_5`](evidence/phase_9_3_5/).

## 6. Resource utilization

During the 100 MiB measurement, the sampler recorded 18 samples at roughly two-second intervals. Available RAM ranged from 2,069,938,176 to 2,672,521,216 bytes; the minimum crossed the 2 GiB safety limit and stopped further size/concurrency escalation. `/tmp` free space ranged from 7,090,790,400 to 7,091,961,856 bytes; project filesystem available space ranged from 202,517,196,800 to 202,517,614,592 bytes. ClamAV memory samples ranged from 678,428,672 to 700,239,052 bytes; sampled container CPU peaked at 0.16%. Short-interval CPU samples are not a capacity guarantee. Per-request PHP peak memory, proxy temp usage, persistent storage growth attributable to this measurement, and concurrent peak utilization were not captured.

Before large-file measurement, the two-user test used a point snapshot of about 2.27 GiB available RAM and about 879 MiB ClamAV memory. It passed, but no peak sampling ran during that short overlap. The two-user test does not establish safe capacity for higher concurrency.

## 7. Document acceptance policy for operator review

**Proposed interim policy — explicit operator approval required before production document collection.**

- Accept only configured MIME types and extensions under each requirement's existing size limit: JPEG/PNG portraits and identity images, PDF documents, and MP4/MOV media as approved by competition requirements.
- Require server-side signature/MIME/extension/size validation and a completed explicit-clean scanner result before a document is treated as accepted or downloadable. A non-clean, incomplete, unsupported or unavailable scan is quarantined/blocked; never convert it to clean.
- For PDFs, require successful bounded `pdfinfo` and `pdfdetach` inspection. Reject encrypted, malformed, attachment-bearing, timed-out, parser-unavailable, or unsupported/uninspectable PDFs. Keep the current fail-closed behavior.
- Keep quarantined/private files unavailable to participant preview/download and admin acceptance actions until inspection returns clean. Return generic Indonesian messages and never surface raw scanner output, paths, or stack traces.
- A clean ClamAV result plus structural parsing is risk reduction, not proof of malware-free content. JavaScript/actions, XFA, unusual object streams and future parser gaps remain residual risk. Review new PDF structures and scanner changes before broadening the accepted policy.
- For oversized/over-limit content, scanner timeouts, stream-limit exhaustion, signature staleness or daemon errors, fail closed and require safe retry/operator handling. Do not bypass scanning to meet an upload deadline.

This policy should be approved by the document-security owner and organizer. Broader PDF acceptance requires a separate security review.

## 8. Proposed performance acceptance criteria — not approved

The approved requirements set a maximum file size of 500 MiB but define no service latency, client network profile, concurrency, or utilization SLO. The following are **proposals only** for stakeholder/operations review:

| Metric                 | Proposed acceptance criterion                                                                                                                           | Status                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Maximum supported file | 500 MiB for configured video requirement; all other limits remain requirement-specific                                                                  | Technical maximum exists; production ingress unverified                                                   |
| Network profile        | 10 Mbit/s client upload, RTT ≤100 ms, packet loss ≤1%, measured at the real ingress                                                                     | Needs operator approval and test environment                                                              |
| Upload duration        | 500 MiB completes within 15 minutes under the stated profile, excluding user pauses                                                                     | Proposed; not measured under this profile                                                                 |
| Finalization           | ≤180 s at 500 MiB, including assembly, validation, scanner and persistence                                                                              | Proposed; 100 MiB was 25.499 s; 500 MiB repeat not run                                                    |
| Malware scan           | ≤150 s at 500 MiB with fresh signatures and explicit complete result                                                                                    | Proposed; separate scanner timing not instrumented                                                        |
| Concurrency            | Five simultaneous 500 MiB uploads as an initial production capacity target; 10 only after a separate capacity decision                                  | Proposed; this host stopped before 5-user testing                                                         |
| Error rate             | <1% non-client failures over at least 100 representative upload attempts; intentional 429s counted separately and must recover within Retry-After       | Proposed; sample too small                                                                                |
| Resource limits        | Keep host/approved container RAM below 80% sustained; preserve ≥20% reserve; temporary storage below 70% of approved budget; scanner CPU <80% sustained | Proposed; requires production monitoring and capacity budget                                              |
| Recovery               | 100% of tested interrupted sessions either resume with matching checksum or remain blocked/quarantined; zero duplicate accepted documents               | Proposed; current evidence is functional examples and automated cases, not a statistically sufficient run |

Do not silently adopt these values as owner requirements. Record accepted, changed or rejected thresholds with approver and date before declaring performance PASS.

## 9. Regression and quality gates

The implementation changes in this phase are limited to client `Retry-After`/cancellation handling and detection of login redirects so an expired browser session cannot treat an HTML login response as a successful chunk/finalization. The full suite and all gates were rerun after these changes. The Phase 9.3.4 baseline is 154 tests and 917 assertions.

| Gate                                             | Result                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `php artisan test`                               | PASS — 154 tests, 917 assertions, 16.67 s; baseline preserved                  |
| `npm run check`                                  | PASS — 162 files formatted; 97 files linted, no warnings/errors                |
| `npm run types:check`                            | PASS                                                                           |
| `npm run build`                                  | PASS — 3,833 modules; optional `fontaine` notice only                          |
| `composer validate`                              | PASS                                                                           |
| `composer check-platform-reqs`                   | PASS                                                                           |
| `vendor/bin/pint --test`                         | PASS                                                                           |
| `vendor/bin/phpstan analyse --memory-limit=512M` | PASS — zero errors                                                             |
| `php artisan route:list --except-vendor`         | PASS — 64 routes                                                               |
| `php artisan migrate:status`                     | PASS — all migrations ran against explicitly pinned `plai_collectiva_test`     |
| `php artisan about`                              | PASS — testing, debug off, PostgreSQL driver; pinned to `plai_collectiva_test` |

## 10. Remaining blockers

### Technical verification blockers

1. Five- and ten-user large-file concurrency is untested; current host safety margin was crossed during a single 100 MiB scan.
2. Reliable 250 and 500 MiB timing, separate assembly/scan timings, and concurrent peak CPU/RAM/storage samples remain missing.
3. Expired-auth browser UX, browser expiry, browser duplicate/missing chunk recovery, scanner timeout/unavailable UX, insufficient-storage handling, and server interruption recovery were not all re-exercised end to end in this phase. Some core states are covered by automated tests; storage exhaustion was not safely simulated.
4. No authorized project-specific PHP-FPM/reverse-proxy/queue production-equivalent runtime was available. Host processes for unrelated stacks were not used or modified.
5. Production storage durability/capacity, cleanup scheduler execution, backup restore, monitoring and scanner update response remain unverified.

### Stakeholder/operator approval blockers

1. Approve or revise the proposed document acceptance policy, especially the restricted PDF policy and residual parser risks.
2. Approve measurable performance thresholds and capacity targets; proposals in section 8 are not requirements until signed off.
3. Organizer privacy/consent, retention/deletion, registration period, roster/eligibility interpretations, document templates and authorized processing decisions remain open.
4. Any production infrastructure provisioning, global/runtime configuration change, production migration, deployment, and registration activation require their own explicit approval.

## 11. Pre-production activation runbook

The non-executed, gated procedure is in [Pre-Production Activation Runbook](PRE_PRODUCTION_ACTIVATION_RUNBOOK.md). It covers identity, infrastructure, backup/restore, migration review, scanner, private storage, effective FPM/proxy limits, monitoring, security, activation, rollback and smoke tests. It authorizes no production action by itself.

## Final status

**Implementation verification: PARTIALLY VERIFIED — BLOCKERS REMAIN.**  
**Production readiness: NOT READY FOR PRODUCTION ACTIVATION.**  
No public registration or production activation occurred.
