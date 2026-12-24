# Upload Resource Optimization — Phase 9.3.6

Date: 2026-12-10. Scope: source review, current local host snapshot, and automated regression checks. No production service, unrelated stack, or Git workflow was used.

## Findings

- Chunk upload hashes the PHP temporary upload with `hash_file()` and persists a stream. Final assembly copies each stored chunk with `stream_copy_to_stream()`, then calculates the whole-file digest with `hash_file()`. The ClamAV adapter streams 64 KiB frames over `INSTREAM`. These paths avoid building the complete document in a PHP string.
- PDF inspection invokes Poppler `pdfinfo` and `pdfdetach` with argument arrays, a five-second timeout and bounded output. MIME/signature and size checks are performed before scanner invocation.
- Finalization and scanning are synchronous. The database transaction/session lock spans assembly, validation, scanner streaming and persistence. This can hold a transaction and registration/session locks during a scan; no measured contention defect was established, so the locking lifecycle was not changed without focused concurrency evidence.
- The local scanner is a project-dedicated ClamAV daemon. It is healthy, its application adapter reported available with fresh signatures, and its daemon process is reused across requests. Compose bounds it to 2 CPUs, 4 GiB memory, 6 GiB memory+swap and 128 PIDs. `MaxThreads=4`, `MaxQueue=16`; this is not an application-level one-scan semaphore. More than four scan requests may queue in the daemon.
- The current host is under sustained swap pressure. A single memory snapshot cannot attribute historical low available RAM to ClamAV alone. Active desktop/browser and other processes are visible, ClamAV uses roughly 0.7 GiB RSS, and OS cache is reclaimable; no per-upload PHP peak or complete historical process trace exists.

## Current snapshot

At 2026-12-10 18:14 Asia/Jakarta: 16.64 GB total RAM, 3.17 GB initially available (later 3.04 GB), 14.75 GB swap used, 3.55 GB swap free, load average 1.72/1.75/1.68. `/tmp` had 7.09 GB available and the project filesystem 202.50 GB. ClamAV container used 786.8 MiB at the first sample and its host process was about 0.71 GiB RSS shortly after; CPU was below 0.1% at the point sample. The readings differ because the snapshots were not simultaneous. `MemAvailable` remained above the mandatory 2 GiB threshold during this audit, but existing high swap use makes large upload/scanner tests unsafe and non-reproducible here.

The Phase 9.3.5 100 MiB sample previously crossed the 2 GiB available-memory threshold during scanning. That evidence does not isolate scanner memory from application, host, page-cache or unrelated workload. No new large-file or concurrency load was run in this phase.

## No implementation tuning in this phase

No evidence justified changing chunk size, maximum document size, scanner limits, concurrency, transaction boundaries or retry policy. Retain the existing 500 MiB resumable capability and 2 GiB host guard. Recommended next step is a dedicated isolated host with telemetry for PHP-FPM worker RSS, clamd RSS/threads/queue, cgroup memory, swap-in/out, PostgreSQL, temporary disk and storage deltas before considering an application-level scan semaphore or asynchronous scan lifecycle.

See [raw Phase 9.3.6 evidence](evidence/phase_9_3_6/).
