# Upload Performance Report — Phase 9.3.6

Date: 2026-12-10. No new upload performance benchmark was run. The current verification host had 14.75 GB swap in use and only 3.04–3.17 GB available RAM in snapshots; the prior 100 MiB scanner test had crossed the 2 GiB safety floor. Larger tests and 1/2/5/10 concurrent uploads were therefore stopped before execution.

## Historical results (not rerun in Phase 9.3.6)

| Workload | Historical evidence | Phase 9.3.6 disposition |
| --- | --- | --- |
| 2 users × 512 KiB | Both completed, clean scan, checksums matched, sessions isolated (Phase 9.3.5) | Carry-forward only |
| 100 MiB, one user | 63 chunks; 4.761 s transfer; 25.499 s finalization; 30.259 s total; SHA-256 matched (Phase 9.3.5) | Not repeated: host memory guard concern |
| 250 MiB / 500 MiB repeated timings | Not completed in Phase 9.3.5 | Not run |
| 5/10-user concurrency | Stopped/not run in Phase 9.3.5 | Not run |

The prior finalization timing combines assembly, validation, malware scanning, storage and persistence; it does not separate assembly and scanner duration. The 500 MiB functional upload/download reported in earlier phase records is historical capability evidence, not a Phase 9.3.6 performance measurement.

## Phase 9.3.6 host and runtime

Host: 16.64 GB RAM, 4 logical CPU cores reported by Phase 9.3.5 host inspection, current load average 1.72/1.75/1.68, swap 17.88 GB total with 14.75 GB used. Current `/tmp` free: 7.09 GB; project filesystem free: 202.50 GB. Dedicated ClamAV daemon: healthy; 786.8 MiB container memory at one point snapshot; Compose limit 4 GiB, 2 CPUs, 6 GiB including swap. PHP HTTP path is not production-equivalent. The existing local development server and unrelated host processes were not used for load testing.

## Measurement and acceptance status

There are no new Phase 9.3.6 durations, throughput, per-request peaks, scanner durations, concurrency error rates or upload integrity measurements. No measured performance PASS is claimed. The proposed criteria of 100 MiB ≤60 s, 250 MiB ≤180 s, 500 MiB ≤360 s, five-user minimum and ten-user preferred capacity remain **proposals requiring operator approval**, with network conditions and resource limits to be specified. They are not approved service requirements.

Run the matrix only on an isolated verification host with at least 2 GiB available RAM continuously, low swap-in/out, adequate temporary/permanent capacity and per-process/cgroup telemetry. Start at 512 KiB synthetic uploads and escalate sequentially; pause immediately at the safety guard. Preserve file checksums and database associations. See `docs/evidence/phase_9_3_6/` for sanitized snapshots and gate results.
