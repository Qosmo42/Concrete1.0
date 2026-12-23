# Architecture and correctness

```text
Browser ← CloudFront OAC ← private web bucket
    ├─ JSON → HTTP API v2 → api_handler → metadata and signed links
    └─ direct PUT / GET ↔ private versioned data bucket
                             ↑ all durable application state
api_handler → main queue → file_coordinator
                   ↑              ├─ large input → chunk queue → data_processor
                   └──────────────┼───────────────── final part signals aggregation
                                  └─ email queue → email_notifier → SES
```

A separate private artifact bucket holds four ZIPs under a Git SHA. All functions target Python 3.12 x86_64 and reference the same managed layer. Only workers that parse data import numerical packages. The regional boundary is ap-south-1. IAM and CloudFront are global services.

## Local equivalence

`scripts/local_server.py` binds loopback, serves the built React assets, maps requests into HTTP API payloads and invokes the API handler. Signed /objects requests bypass it. Local metadata uses atomic replacement with a process lock. An asynchronous queue consumer invokes the same three SQS handlers, with three attempts, local dead-letter records and startup recovery. This cannot emulate IAM, distributed S3 writers, event source scaling or real mail delivery.

## From source to evidence

- CREATED → UPLOAD_PENDING → QUEUED → PROFILING → SCHEMA_REVIEW_REQUIRED. An abort can reach CANCELLED. The profile captures inferred types, nullable fields, parser settings and a SHA-256 fingerprint. A new file pauses for review. STRICT requires no differences. COMPATIBLE permits safe changes such as integer widening, changed order and added nullable fields. FLEXIBLE permits wider changes. Approve explicitly to commit a changed schema.
- Saving rules commits a second versioned definition. Validation captures both versions and the previous successful quality run, then enters QUEUED → PROCESSING. A rerun refers to immutable source bytes. Up to 10,000,000 bytes goes through a single validation pass after profiling.
- Larger inputs use record-aware readers. CSV batches hold 50,000 logical rows, other formats up to 10,000 per staged batch. Parquet reads row groups in smaller batches. The coordinator writes normalized Parquet parts. A chunk worker evaluates independent checks, stores provisional exports, checksum, statistics and result before marking the numbered part done by conditional update. Repeated messages may repeat computation. The set of completed parts cannot double-count a part.
- The last part signals main. Only after all parts exist does AGGREGATING verify counts and checksums and reassemble rows in numeric order. Full-data reconciliation computes duplicate masks, global moments, quantiles, category and distribution changes, aggregate rules and row outcomes from the same ordered frame. It avoids averaging percentages across differently sized chunks. This deliberate second pass costs CPU and memory.
- Final exports replace provisional decisions logically using separate keys. A row occurs once, in source order within its output. The first copy of a duplicate key survives uniqueness checks. A missing required column or a dataset-wide threshold failure alone cannot identify a guilty row. Potential Anomalies prompt review. Completion becomes COMPLETED or COMPLETED_WITH_WARNINGS. A processing failure after retries reaches FAILED. A failed notification only affects delivery status.
- A standard SQS delivery can repeat. Conditional creates and status checks protect final reports. A manifest update and a queue send cannot commit atomically. Investigate stuck jobs, inspect the corresponding DLQ and confirm the manifest before redrive. A notification reservation expires after 90 seconds. A crash between service acceptance and marking success may cause duplicate mail.

## Statistical interpretation

Tested dimensions average applicable rule compliance percentages. Apply weights 25, 25, 20, 15 and 15 for completeness, validity, uniqueness, consistency and statistical checks, then divide by the weights actually used. A global Boolean check contributes one observation. Without applicable checks the score is unavailable. Bands start at 90 for Excellent, 80 for Good and 70 for Needs Attention. Lower scores are Poor.

Numeric screening needs at least eight observations. It uses 1.5 IQR fences, absolute Z above 3 and absolute modified Z above 3.5. Zero scale disables the corresponding division. Historical checks use a row-count change over 20%, null-rate increase over five percentage points and unseen categories where the prior profile records low-cardinality values. PSI compares distributions on the previous run’s distinct decile cuts, with open tails and 0.5 added per bin before normalization. A constant baseline gets an adjacent representable boundary. PSI is the sum of (current proportion − baseline proportion) times the log ratio. Above 0.2 triggers review. The optional distribution_change rule instead tests the absolute mean shift in baseline standard deviations. First runs lack drift evidence.

See [storage](S3_DATA_LAYOUT.md), [API contract](API_SPEC.md) and [resource limits](KNOWN_LIMITATIONS.md).
