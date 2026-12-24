# Phase 9.3.3 Verification Report

Date: 2026-12-10  
Scope: isolated local/test infrastructure and synthetic documents only. Registration remained unavailable to the public; no production database or environment was accessed.

## Decision

**Implementation verification: PARTIALLY VERIFIED — BLOCKERS REMAIN.** The security investigation, application-side PDF rejection, clean PDF browser workflow, access control, resumable 5 MiB recovery, 5–50 MiB synthetic transfers, and automated regressions have evidence. The complete 5–500 MiB matrix was not completed, and approved performance acceptance thresholds are not defined.

**Production readiness: NOT READY FOR PRODUCTION ACTIVATION.** Production scanner/runtime behavior, full-size upload capacity, failure recovery, security review of broader PDF structures, and required organizer approvals remain open. Registration activation is prohibited and was not performed.

## 1. EICAR-in-PDF investigation

ClamAV version was 1.5.5, image `clamav/clamav:1.5.5_base-debian13-slim` pinned by digest. Database serial 28206 was reported as updated 2026-12-09 06:24:59 UTC during this verification. The synthetic standalone 68-byte EICAR test string returned `Eicar-Test-Signature FOUND`.

Two valid synthetic PDF cases were tested: EICAR as visible PDF text, and an embedded EICAR file attachment. Both returned `stream: OK` from ClamAV even though `pdfdetach` extracted the embedded attachment and the extracted EICAR returned FOUND when scanned by itself. A clean synthetic PDF returned OK. An encrypted PDF was reported as `Heuristics.Encrypted.PDF FOUND` after enabling encrypted-file alerts. A malformed PDF was returned as OK by ClamAV, confirming that scanner OK alone does not establish valid PDF structure. These are observed outcomes, not assumed capability.

`ScanPDF`, `ScanArchive`, `AlertEncrypted`, `AlertEncryptedDoc`, and `AlertExceedsMax` are explicitly enabled. Signature updates run four times daily. The scanner limit configuration is `StreamMaxLength=600M`, `MaxFileSize=600M`, `MaxScanSize=750M`, `MaxRecursion=20`, `MaxFiles=10000`, and `ReadTimeout=600`. The container has CPU, memory and PID caps, a private network, persistent signature storage and a health check. Its daemon port is not publicly published; host access is loopback-only. Every allowed application file (maximum 500 MiB) is below the configured stream/file/scan limits. Limit-exhaustion alert behavior was configured but no over-limit 600 MiB scan was run.

The application now validates PDFs before malware scanning using `pdfinfo` and `pdfdetach` with argument-array process execution, bounded output, and a five-second timeout. It rejects encrypted, malformed, attachment-bearing, timed-out, or unsupported PDFs. Missing Poppler tools fail closed. The tested PDF-wrapped EICAR vectors therefore do not enter accepted storage. The safe interim acceptance policy is to reject encrypted and attachment-bearing PDFs; operator approval is needed before any different policy. This check does not prove that ClamAV finds malware in every PDF structure. ClamAV documents scanner-limit behavior and the configured alert option in its [scanning manual](https://docs.clamav.net/manual/Usage/Scanning.html); the observed embedded-file case is consistent with known parser coverage limitations, including [Cisco Talos issue 1773](https://github.com/Cisco-Talos/clamav/issues/1773).

## 2. Browser upload evidence

An isolated headless Chromium/Playwright environment used a synthetic participant and registration in `plai_collectiva_test`, with local public registration activation untouched. A valid synthetic PDF was uploaded through the registration wizard with network throttling. The browser observed 51 progress events including intermediate values. The server validated the PDF, scanned it and marked it `clean`; the record remained associated after reload. Owner download returned HTTP 200; another authenticated participant received HTTP 403. SHA-256 of source and downloaded bytes matched: `b297071855db1f052c731e12418bfc1543499cf120d8777e1fd6a9a4b722eac3`.

The same page was checked at 320, 375, 768, 1024 and 1440 CSS pixels. No horizontal overflow was measured. Indonesian upload labels, status, validation, cancel/retry controls and document presentation were visible. This was a focused registration-document page check, not a full visual/accessibility audit of every wizard state.

## 3. Resumable upload and access evidence

- A valid synthetic 5 MiB MP4 upload was interrupted after chunk zero persisted. After browser reload and reselecting the same file, the remaining three chunks resumed. Finalization marked the document clean and stored 5,242,880 bytes; the stored SHA-256 matched the source (`b9ba52c48de289457649ce0508a975c212e6b90d685b9037b1513b08c386d678`).
- Two independent sessions uploaded chunks concurrently with two PHP CLI workers; both chunk requests returned HTTP 200 (about 69–72 ms each; about 76 ms wall time). An oversized chunk attempt returned 422. Sessions were canceled through the application endpoint.
- Feature tests exercise session ownership, sequential chunks, duplicate idempotent retry, conflicting duplicate rejection, out-of-order chunks, missing chunks, size/checksum mismatch, unavailable scanner/quarantine, expiration cleanup, cancel cleanup, and repeated finalization.
- Browser refresh/resume is verified at 5 MiB. Browser-level concurrent, scanner timeout/unavailability, 100 MiB+ resume, and abandoned cleanup flows were not all exercised; those cases are represented by isolated feature tests where listed above.

## 4. Effective runtime and capacity

The HTTP server for browser and matrix work was the project’s `php artisan serve` on `127.0.0.1:8014`, with two PHP CLI workers. There is no PLAI PHP-FPM process or reverse proxy on this path. Unrelated Nginx/PHP-FPM services were not modified. Effective PHP settings were `upload_max_filesize=2M`, `post_max_size=8M`, `memory_limit=128M`, `max_execution_time=0`, `max_input_time=-1`; the application negotiated approximately 1.6 MiB chunks under the POST cap. The configured maximum file size is 512,000 KiB, chunk target 5 MiB, maximum 400 chunks, three active sessions and 500 MiB active reservations per account. No global PHP or proxy settings were changed.

Temporary upload staging was under the project’s private storage tree. At start, `/tmp` had 6.95 GiB free and the project filesystem had about 190 GiB free; host available RAM was about 2.44 GiB. An escalation guard stopped a matrix attempt whenever observed available RAM fell below 2 GiB or `/tmp` free space below 1 GiB. During completed 25 MiB work, available RAM briefly reached 2.05 GiB; it recovered above 2.2 GiB. ClamAV resident use was approximately 0.85–0.95 GiB. PHP worker RSS was around 180 MiB aggregate and scanner PHP peak was 24 MiB. No separate FPM, reverse-proxy, production, or deployment runtime was available to inspect. Scheduler cleanup is registered hourly in Laravel; a persistent host scheduler was not verified.

## 5. Synthetic performance results

There are no approved latency or throughput SLOs in the requirements. Therefore these timings are measurements only; no performance PASS is declared. Each completed file was a valid 0.2-second synthetic MP4, passed `ffprobe`, and had matching source/final SHA-256. One sequential upload at a time was run. Upload rate was about 32 KiB/s in the harness. “Duration” includes chunk transfer and finalization. Finalization response includes assembly and application scan; an additional direct ClamAV scan was timed separately, so its duration is not additive application latency.

|    File | Chunks | End-to-end (s) | Throughput (MiB/s) | Finalize response (s) | Direct scan (s) | PHP scan peak | Request errors | Integrity / status                                           |
| ------: | -----: | -------------: | -----------------: | --------------------: | --------------: | ------------: | -------------: | ------------------------------------------------------------ |
|   5 MiB |      4 |           2.88 |               1.74 |                  1.28 |            1.56 |        24 MiB |              0 | SHA match, clean                                             |
|  10 MiB |      7 |           5.39 |               1.86 |                  3.02 |            3.29 |        24 MiB |              0 | SHA match, clean                                             |
|  25 MiB |     16 |          12.54 |               1.99 |                  7.56 |            6.86 |        24 MiB |              0 | SHA match, clean                                             |
|  50 MiB |     32 |          24.78 |               2.02 |                 15.42 |           12.90 |        24 MiB |              0 | SHA match, clean                                             |
| 100 MiB |      — |              — |                  — |                     — |               — |             — |              — | Not completed; stale/resume session interrupted the harness. |
| 250 MiB |      — |              — |                  — |                     — |               — |             — |              — | Not run.                                                     |
| 500 MiB |      — |              — |                  — |                     — |               — |             — |              — | Not run.                                                     |

Temporary chunk usage was observed in the resource sampler; final storage growth was 5 MiB when replacing an existing 5 MiB fixture with 10 MiB, then 15 MiB at 25 MiB and 25 MiB at 50 MiB. No sustained concurrent load test was performed. The sample resource log is `/tmp/phase933-resource-samples2.csv` (ephemeral local evidence, not a repository artifact).

## 6. Media validation decision

Approved requirements specify accepted media formats and a 500 MiB maximum but do not require metadata inspection or transcoding. Application-level FFprobe validation is therefore not added. Synthetic MP4 fixtures were checked with standalone FFprobe for test validity; this is not malware clearance. The application still relies on server-side MIME/signature validation, private storage and malware scanning.

## 7. Regression and quality gates

| Gate                                             | Result                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| `APP_ENV=testing php artisan test`               | PASS — 153 tests, 899 assertions, 17.1 s (baseline 148/881)       |
| `npm run check`                                  | PASS — 97 files, no warnings/lint errors                          |
| `npm run types:check`                            | PASS (exit 0)                                                     |
| `npm run build`                                  | PASS — 3,833 modules; non-blocking optional `fontaine` notice     |
| `composer validate`                              | PASS                                                              |
| `composer check-platform-reqs`                   | PASS                                                              |
| `vendor/bin/pint --test`                         | PASS after `vendor/bin/pint` formatted three touched files        |
| `vendor/bin/phpstan analyse --memory-limit=512M` | PASS — 0 errors                                                   |
| `php artisan route:list --except-vendor`         | PASS — 64 routes                                                  |
| `php artisan about`                              | PASS — local environment; Debug Mode enabled in local config      |
| `APP_ENV=testing php artisan migrate:status`     | PASS — all migrations ran, including document lifecycle migration |

No tests were skipped or removed. Only the isolated test database was used by the test suite.

## 8. Remaining blockers and rollback

1. Complete the 100, 250 and 500 MiB browser end-to-end matrix after resolving the abandoned-session/harness resume state; use the 2 GiB RAM and 1 GiB `/tmp` minimum guard.
2. Define operator-approved upload latency/throughput and concurrency acceptance thresholds before assigning a performance PASS.
3. Independently review PDF policy and broader PDF parser attack surface. Current safe policy rejects encrypted PDFs and PDF attachments; malformed PDFs fail closed.
4. Verify cleanup scheduler execution in the intended deployed environment; only Laravel’s hourly schedule registration was verified here.
5. Production PHP-FPM/reverse-proxy limits, scanner signatures/update monitoring, storage sizing, and recovery are unverified. Do not infer them from local CLI results.
6. Organizer privacy/consent/retention/submission-window approvals and registration activation remain outstanding.

Changes are limited to the dedicated private ClamAV Compose/configuration, application PDF pre-validation and scanner-result handling, the registration upload component’s member scope default, synthetic upload/PDF regression fixtures, and documentation. To roll back the application change, revert those scoped code/configuration edits. To stop only the PLAI scanner service, use the existing Compose project/service command in `MALWARE_SCANNER_SETUP.md`; do not remove its persistent signature volume. Do not roll back the additive schema or delete participant documents as part of this verification.
