# Poison Batch Tax results: run `pbt-fbbd45`

- When: 2026-12-20T13:37:41.315664+00:00  |  Region: us-east-1
- Messages: 1,000 per mode, poison: 10 (1.0%), seed 42
- Batch size 10, max concurrency 2, work 50 ms per good msg
- Lambda python3.12 arm64 128 MB, timeout 10s; queue visibility 20s, maxReceiveCount 3
- Queues drained in 98.5 s
- INIT included in REPORT `Billed Duration`: True

| Metric | Naive (raise -> whole batch retries) | Partial batch response | Returns batchItemFailures, ESM flag missing |
|---|---|---|---|
| Lambda invocations | 131 | 128 | 113 |
| Batches that failed | 28 | 30 | 9 |
| Good messages processed (total) | 1,154 | 990 | 990 |
| Good messages processed more than once (wasted) | 164 | 0 | 0 |
| Poison processing attempts | 30 | 30 | 10 |
| Good messages that ended up in the DLQ | 65 | 0 | 0 |
| Poison messages in the DLQ | 10 | 10 | 0 |
| Poison messages silently deleted | 0 | 0 | 10 |
| Cold starts | 2 | 2 | 2 |
| Billed duration (ms) | 58,514 | 50,243 | 50,185 |
| GB-seconds | 7.3143 | 6.2804 | 6.2731 |
| Lambda cost for this run (USD) | $0.00012372 | $0.00010934 | $0.00010624 |
| Lambda cost per 1M messages (USD) | $0.1237 | $0.1093 | $0.1062 |

## Headline numbers

- Naive handling used **1.16x** the billed compute of partial batch responses, and **1.02x** the invocations.
- Naive handling re-ran **164** good messages (side effects ran twice or more if your handler is not idempotent).
- Naive handling pushed **65** perfectly good messages into the DLQ.
- Misconfigured (code returns `batchItemFailures` but the mapping lacks `ReportBatchItemFailures`): **10 of 10** poison messages were deleted as if they had succeeded. Nothing reached the DLQ, and no alarm fired.

Costs cover only Lambda compute and requests (SQS polling is not included). Approximate SQS counters and Lambda's batching mean small differences between runs are normal; run 2 or 3 times and quote the range.
