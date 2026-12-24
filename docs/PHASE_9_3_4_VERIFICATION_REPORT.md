# Phase 9.3.4 Verification Report

Date: 2026-12-10  
Scope: local isolated development runtime, `plai_collectiva_test`, synthetic uploads and test accounts only. Public registration remained inactive. No production database or runtime was accessed.

## Decision

**Implementation verification: PARTIALLY VERIFIED — BLOCKERS REMAIN.** The 100, 250 and 500 MiB uploads were finalized by the application, inspected by ClamAV, persisted with matching checksums and retrieved by the owning participant. A large-file streaming defect was corrected and the 500 MiB browser download was reverified. The full automated suite and repository quality gates passed. Full large-upload concurrency, several browser-level failure-recovery cases, production-equivalent runtime verification, and approved performance thresholds remain outstanding.

**Production readiness: NOT READY FOR PRODUCTION ACTIVATION.** No production activation or public registration change was made. The tested HTTP path uses Laravel's local PHP development server, not the production PHP-FPM and reverse-proxy stack. Operator-approved latency/concurrency thresholds and remaining organizer privacy, consent, retention and submission-window approvals are absent.

The Phase 9.3.3 baseline of 153 tests and 899 assertions was preserved; this run added one regression test, yielding 154 tests and 917 assertions.

## 1. Root cause of incomplete 100 MiB evidence

The earlier 100 MiB run transferred all 63 chunks successfully, but the harness did not retain a finalization response or query the persisted document, so its final state was unverified. The later 250 MiB harness also used Playwright `route.fetch()` with its 30-second default timeout; a longer ClamAV scan outlived that harness timeout while the PHP request continued. These issues obscured results; they were not evidence of a failed 100 MiB upload.

The repeated 100 MiB browser flow completed finalization with HTTP 201 and `security_status=clean`. The test database recorded 104,857,600 bytes and SHA-256 `7133bf1ec2b59a8b95cd4d404012c0c443e8b056e775ddd40242c7df73812e89`. After reload, owner retrieval returned HTTP 200 with the same checksum; another authenticated participant received HTTP 403.

A separate, confirmed defect was found while verifying 500 MiB retrieval: the old storage download path buffered a large file into PHP memory and hit the active 128 MiB memory limit. The controller now uses Symfony's `BinaryFileResponse` through Laravel's file response factory. Admin preview also uses `BinaryFileResponse` while retaining relationship authorization, private/no-store headers, MIME checks, audit records and inline content disposition. The post-fix 500 MiB retrieval completed with HTTP 200, matched source SHA-256 `88e2bd996ead811eb524e7f9f38d28ea4d4412dc6ef0436cf8216779f1a69094`, and returned HTTP 403 to another participant. This confirms the fix for the tested local runtime; it does not certify a different production server stack.

## 2. Remediations

- Chunk requests and upload session/finalization operations had different numeric rate limits but shared Laravel's authenticated-user throttle key. Chunk traffic could consume the finalization bucket. Route-specific limiter namespaces were added while preserving the existing limits (`120/min` chunks and `10/min` session/finalization actions). A regression test sends 12 valid chunks and finalizes successfully.
- The upload UI could race the asynchronous session discovery request when the user selected a file immediately after page load. Session discovery now disables the upload controls until it settles, including its error path.
- Participant downloads and admin downloads/previews now use file-backed responses, avoiding the previous whole-file memory allocation.
- The Playwright harness timeout was raised for long scanner requests. This changes the test harness timeout only; application and host timeouts were not broadly increased.

## 3. Effective runtime and infrastructure

The tested HTTP service was the project's `php artisan serve` at `127.0.0.1:8014`, with two PHP CLI workers. There was no PLAI PHP-FPM pool or PLAI reverse proxy on this path. Unrelated host services and Docker stacks were not modified. Accordingly, PHP-FPM and production proxy effective settings could not be observed.

| Layer               | Observed effective settings / behavior                                                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PHP HTTP runtime    | CLI SAPI; `upload_max_filesize=2M`, `post_max_size=8M`, `memory_limit=128M`; CLI execution time `0`, input time `-1`. No global settings changed. The direct multipart request limits did not constrain total resumable file size because requests carried individual chunks.                                      |
| Request proxy       | No PLAI proxy in this isolated path; body buffering, proxy body size, proxy timeouts and proxy temporary storage are not applicable/unverified.                                                                                                                                                                    |
| Laravel upload      | Maximum assembled file 500 MiB; negotiated chunk size approximately 1.6 MiB under the active PHP request limits; 400 maximum chunks; upload session lifetime 24 hours; up to three active sessions / 500 MiB active reservations per account. Finalization and malware scanning are synchronous, not queued.       |
| Retry / idempotency | Chunk retries are idempotent for matching content; conflicting duplicates are rejected. Missing chunks and checksum/size mismatches prevent acceptance. Finalization can be retried; completed sessions do not create a second document. Rate-limit buckets are now independent.                                   |
| ClamAV              | Private, healthy ClamAV 1.5.5 service on loopback-bound host port and isolated project network; port is not public. CPU cap 2, memory cap 4 GiB, persistent signature storage, health check and four signature updates daily. Database serial observed as 28207, within the application's 48-hour freshness limit. |
| ClamAV scan limits  | `StreamMaxLength=600M`, `MaxFileSize=600M`, `MaxScanSize=750M`, `MaxScanTime=600000 ms`, `ReadTimeout=600 s`, recursion 20, maximum files 10,000. PDF/archive scanning and encrypted/limit alert settings are enabled. The 500 MiB fixture is below the configured limits.                                         |
| Storage             | Chunks and documents use private project storage. At observation, `/tmp` had 6.05–7.46 GiB free and the project filesystem 199.9–202.6 GB free. Available RAM ranged from 2.25 to 4.41 GiB. The test guard was 2 GiB available RAM and 1 GiB `/tmp` free; no escalation below either guard occurred.               |

Resource sampling across this synthetic test window observed ClamAV memory up to about 980 MiB and CPU up to about 105% of one core (the scanner container had a two-core cap). Aggregate PHP worker RSS peaked around 710 MiB during upload/download activity. This aggregate is not a per-request PHP peak. The PHP scanner subprocess peak reported by the prior harness was 24 MiB. The largest observed temporary staging footprint across all retained synthetic test sessions was about 1.77 GB; it is a cumulative tree measurement and cannot be attributed to one upload. Minimum `/tmp` free space remained about 6.05 GiB. The 500 MiB accepted file occupied 500 MiB in private persistent storage. These are local observations, not production capacity guarantees.

## 4. Synthetic upload matrix

Fixtures were synthetic, valid 0.2-second MP4 files checked with FFprobe for fixture validity. FFprobe success was not used as malware clearance. The 5–50 MiB timing data is carried forward from the documented Phase 9.3.3 completed runs; the larger tests were completed in this phase. Where the harness did not capture a reliable duration, the value is intentionally marked unmeasured.

|    Size | Chunks | Upload duration / throughput                                                                                    | Finalization                      | Scan                                  | Result                                                                                                                                                   |
| ------: | -----: | --------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   5 MiB |      4 | 2.88 s / 1.74 MiB/s                                                                                             | 1.28 s                            | direct scan 1.56 s                    | clean; checksum matched                                                                                                                                  |
|  10 MiB |      7 | 5.39 s / 1.86 MiB/s                                                                                             | 3.02 s                            | direct scan 3.29 s                    | clean; checksum matched                                                                                                                                  |
|  25 MiB |     16 | 12.54 s / 1.99 MiB/s                                                                                            | 7.56 s                            | direct scan 6.86 s                    | clean; checksum matched                                                                                                                                  |
|  50 MiB |     32 | 24.78 s / 2.02 MiB/s                                                                                            | 15.42 s                           | direct scan 12.90 s                   | clean; checksum matched                                                                                                                                  |
| 100 MiB |     63 | not reliably timed                                                                                              | not reliably timed                | not separately timed                  | HTTP 201; 104,857,600 bytes; clean; DB association and owner download verified; checksum matched                                                         |
| 250 MiB |    157 | not reliably timed                                                                                              | not reliably timed                | direct scan 62.256 s                  | 262,144,000 bytes; clean; DB association and owner download verified; SHA-256 `71611a23f39bdc26b63015aa203f392a93921a3863e1b1ece1047a7cadf19224` matched |
| 500 MiB |    313 | 354 s from session creation through persistence, including rate-limit retry windows; about 1.41 MiB/s effective | about 142 s finalization response | about 122 s observed scanner activity | 524,288,000 bytes; clean; DB association, owner download, unauthorized denial and checksum verified                                                      |

The 500 MiB upload encountered the configured 120 chunk/minute limiter twice, returned HTTP 429 for the excess requests, then resumed in later windows. All 313 chunks eventually returned HTTP 200. Finalization returned HTTP 201 and created one clean document. The measured 354 seconds includes intentional retry/window delays and is not a network-only transfer duration. No dependable 100 or 250 MiB total timing was retained; these rows are functional completion evidence, not performance benchmarks. Assembly duration was not independently instrumented. File sizes, checksums, scan status, persisted registration association and authorized retrieval were verified for the large completed cases.

After verification, the isolated `storage/app/private/phase934-e2e` synthetic test tree (434 files) and the 500 MiB retrieved test copy were removed. The isolated HTTP server on port 8014 was stopped. The dedicated private ClamAV container remains running on its existing loopback-only development endpoint; it was not removed or reconfigured.

The scanner was not bypassed. Failed or rate-limited chunk attempts remained unaccepted and did not become clean documents. Finalization scanned the assembled fixture before persistence. Application session state and database records showed one completed document per test session.

## 5. Resumability, failure behavior and browser evidence

- The existing 5 MiB browser test interrupted transfer, reloaded the page, resumed remaining chunks and verified final SHA-256.
- The 500 MiB upload resumed after rate-limit responses across three stages: 120, then 120, then 73 chunks. Its completed document was retrieved after page reload and matched the source checksum.
- Feature tests cover ownership, valid sequential chunks, duplicate and conflicting chunks, out-of-order and missing chunks, size/checksum mismatch, expiration/cleanup, cancellation, scanner unavailable/quarantine, finalization retry, and the chunk/finalization rate-limit separation. The full test suite passed with those tests included.
- Two independent sessions sent chunk requests concurrently in Phase 9.3.3; both returned HTTP 200 in about 69–72 ms (about 76 ms wall time). This was a two-chunk request check, not a two-file load test.
- No full browser-level matrix was executed for browser restart, expired authentication while uploading, scanner interruption, or insufficient temporary storage. The latter was not simulated because deliberately exhausting host storage would not be a safe local verification. Feature-level expiration, scanner failure and abandoned-session cleanup checks passed where covered.
- Browser failure copy with `APP_DEBUG=false` displayed generic Indonesian retry/finalization messages for rate limiting. It did not show filesystem paths, scanner internals or stack traces. The upload UI's session-discovery race is fixed and covered by its new disabled/loading state. Existing responsive checks at 320, 375, 768, 1024 and 1440 px found no horizontal overflow; the focused check is not a full accessibility audit.

## 6. PDF security policy and limitations

The current application validates PDFs with `pdfinfo` and `pdfdetach` using argument-array process execution, bounded output and a five-second timeout. Missing tools, timeout, malformed or encrypted PDFs, PDFs with embedded attachments, and unsupported structures fail closed. These documents are rejected before a file can be accepted. The policy is retained.

ClamAV 1.5.5 detected standalone EICAR. It returned `stream: OK` for tested visible-text and attachment-wrapped EICAR PDFs; the extracted attachment was detected when scanned independently. The application PDF validator rejects the attachment-bearing fixture, so that fixture cannot be accepted through the supported flow. A malformed PDF was also reported OK by ClamAV, which demonstrates that scanner OK alone is not a validity or malware-free guarantee. The configured PDF/archive scan limits are above the supported 500 MiB size, but no over-limit scan was attempted. Incomplete/unsupported inspection remains a failure, not a clean result.

The parser check does not prove safe handling of every PDF feature (for example JavaScript, actions, XFA or unusual object streams). A clean ClamAV result does not guarantee that a PDF is malware-free. The interim safe policy is to accept only valid, unencrypted PDFs without embedded files when the application parser is available, and to fail closed otherwise. Any broader acceptance needs explicit operator approval and a separate PDF security review. See the Phase 9.3.3 report for observed EICAR fixture detail and scanner references.

## 7. Performance acceptance and concurrency

Approved requirements set a maximum file size of 500 MiB, but do not set maximum upload/finalization/scanning duration, expected network conditions, concurrency capacity or utilization SLOs. Therefore no performance PASS is claimed. Measured results above should be reviewed by the operator before defining acceptance thresholds.

Full upload concurrency at 2, 5 and 10 was not run. The host had numerous unrelated workloads and available RAM approached the 2 GiB safety floor; the upload matrix itself was sufficient to exercise high scanner CPU and roughly 1 GiB scanner memory. Stopping escalation protected unrelated services. This environment provides no supported production capacity number.

## 8. Media validation

Approved requirements define accepted formats and maximum file size, not metadata validation or transcoding. Application-level FFprobe integration was not added. FFprobe only validated the synthetic fixture containers used by this test; it does not provide malware clearance.

## 9. Regression and quality gates

| Gate                                             | Result                                                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `php artisan test`                               | PASS — 154 tests, 917 assertions, 20.56 s; baseline 153/899 preserved                          |
| `npm run check`                                  | PASS — 159 files formatted; 97 files linted, no warnings/errors                                |
| `npm run types:check`                            | PASS                                                                                           |
| `npm run build`                                  | PASS — 3,833 modules; non-blocking optional `fontaine` notice                                  |
| `composer validate`                              | PASS                                                                                           |
| `composer check-platform-reqs`                   | PASS                                                                                           |
| `vendor/bin/pint --test`                         | PASS                                                                                           |
| `vendor/bin/phpstan analyse --memory-limit=512M` | PASS — zero errors                                                                             |
| `php artisan route:list --except-vendor`         | PASS — 64 routes                                                                               |
| `php artisan migrate:status`                     | PASS against explicitly pinned `plai_collectiva_test`; all listed migrations ran               |
| `php artisan about`                              | PASS against `plai_collectiva_test`; environment `testing`, debug off, database driver `pgsql` |

The full test suite's database was the isolated `plai_collectiva_test`. The migration status command was also pinned to that database. No production database was accessed or changed.

## 10. Remaining blockers and rollback

1. Verify effective settings and large-file behavior on the intended PHP-FPM and reverse-proxy deployment stack before production use; this local CLI server is not equivalent evidence.
2. Obtain operator-approved latency, scanning/finalization and concurrency thresholds before a performance acceptance decision.
3. Run controlled full-file concurrency tests in a dedicated isolated host after resource capacity is approved.
4. Complete browser-level tests for browser restart, authentication/session expiry, scanner interruption and remaining failure UX cases in an authorized isolated runtime.
5. Review the PDF active-content/parser limitations and approve the document acceptance policy before any broader PDF acceptance.
6. Confirm intended scheduler execution, scanner update monitoring, storage retention and cleanup policy in the target runtime.
7. Organizer privacy, consent, retention and submission-window decisions remain outstanding. Public registration remains inactive.

To roll back the application remediations, revert the scoped controller, route, UI and feature-test changes after review. Do not remove or reset databases, scanner signature volumes, or participant storage as a rollback action. Registration and production activation were not performed.
