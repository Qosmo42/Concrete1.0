# Poison Batch Tax results: run `pbt-1fd48e`

- When: 2026-12-20T13:43:05.110214+00:00  |  Region: us-east-1
- Messages: 1,000 per mode, poison: 50 (5.0%), seed 42
- Batch size 10, max concurrency 2, work 50 ms per good msg
- Lambda python3.12 arm64 128 MB, timeout 10s; queue visibility 20s, maxReceiveCount 3
- Queues drained in 347.1 s
- INIT included in REPORT `Billed Duration`: True

| Metric | Naive (raise -> whole batch retries) | Partial batch response | Returns batchItemFailures, ESM flag missing |
|---|---|---|---|
| Lambda invocations | 190 | 186 | 112 |
| Batches containing a poison message | 122 | 116 | 40 |
| Good messages processed (total) | 1,665 | 950 | 950 |
| Good messages processed more than once (wasted) | 715 | 0 | 0 |
| Poison processing attempts | 150 | 150 | 50 |
| Good messages that ended up in the DLQ | 331 | 0 | 0 |
| Poison messages in the DLQ | 50 | 50 | 0 |
| Poison messages silently deleted | 0 | 0 | 50 |
| Cold starts | 2 | 2 | 2 |
| Billed duration (ms) | 84,348 | 48,364 | 48,139 |
| GB-seconds | 10.5435 | 6.0455 | 6.0174 |
| Lambda cost for this run (USD) | $0.00017858 | $0.00011781 | $0.00010263 |
| Lambda cost per 1M messages (USD) | $0.1786 | $0.1178 | $0.1026 |

## Headline numbers

- Naive handling used **1.74x** the billed compute of partial batch responses, and **1.02x** the invocations.
- Naive handling re-ran **715** good messages (side effects ran twice or more if your handler is not idempotent).
- Naive handling pushed **331** perfectly good messages into the DLQ.
- Misconfigured (code returns `batchItemFailures` but the mapping lacks `ReportBatchItemFailures`): **50 of 50** poison messages were deleted as if they had succeeded. Nothing reached the DLQ, and no alarm fired.

Costs cover only Lambda compute and requests (SQS polling is not included). Approximate SQS counters and Lambda's batching mean small differences between runs are normal; run 2 or 3 times and quote the range.
