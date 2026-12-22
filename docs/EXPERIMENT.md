# Experiment design

## Question

When an SQS-triggered Lambda gets a batch that contains a message that always fails, what does
the default failure handling cost, compared with partial batch responses? What happens if partial batch
responses are only half set up?

## Background: the mechanism

- Lambda polls SQS and hands your function a batch of up to `BatchSize` messages.
- By default the batch either succeeds or fails as a whole. If the function throws, **no message in the
  batch is deleted**. They all become visible again after the visibility timeout, and each one's
  `ApproximateReceiveCount` goes up by 1.
- When a message's receive count passes `maxReceiveCount`, SQS moves it to the DLQ. SQS does not know
  *why* the message was retried, so a **good** message that was unlucky enough to share a batch with a
  poison message several times gets moved to the DLQ too.
- With `FunctionResponseTypes: ["ReportBatchItemFailures"]` on the event source mapping, the function
  returns `{"batchItemFailures": [{"itemIdentifier": messageId}, ...]}`. Lambda deletes the rest, and only
  the listed messages retry.
- The trap: the flag lives on the **event source mapping**, not in the code. If the code returns
  `batchItemFailures` but the mapping lacks the flag, Lambda sees a normal return value, treats the
  whole batch as a success, and deletes everything, poison messages included.

## Variables

| Held constant | Value |
|---|---|
| Message set | same IDs and the same poison positions in every mode (seeded) |
| Runtime | python3.12, arm64, 128 MB, 10 s timeout |
| Work per good message | 50 ms `sleep`, so compute is predictable |
| Queue | visibility 20 s, maxReceiveCount 3, batch size 10, no batching window |
| Concurrency | ESM `MaximumConcurrency` = 2 per mode |

| Changed | naive / partial / misconfigured (see README) |
|---|---|

## Metrics and where they come from

| Metric | Source |
|---|---|
| Invocations, billed ms, init ms, cold starts | Lambda `REPORT` log lines (exact, not sampled metrics) |
| Good messages processed / reprocessed | one `OK` JSON log line per good message; reprocessed = total - unique IDs |
| Poison attempts | `FAIL` log lines |
| Good and poison messages in the DLQ | the script drains each DLQ and reads the bodies |
| Silently dropped poison | poison sent - poison found in the DLQ |
| Cost | billed GB-s x $0.0000133334 + invocations x $0.20/M (us-east-1 arm64) |

The script also checks whether `Billed Duration` in the `REPORT` line already includes `Init Duration`.
INIT has been billed since 1 Aug 2025. If the check finds init missing from billed duration, the script
adds it.

## Why these choices

- **CloudWatch Logs, not CloudWatch Metrics.** Metrics arrive late and are aggregated per minute. Log lines
  give exact counts per message.
- **`MaximumConcurrency` = 2.** This keeps all three modes under the same conditions and well below
  low default account limits, so throttling doesn't distort the results.
- **The naive handler processes every record and then raises.** This is the worst realistic case for
  duplicate work. A handler that raises on the first failure wastes less compute, but it still
  returns the whole batch to the queue, so the DLQ effect is the same.
- **Sleep-based work.** CPU-bound work would scale with memory size and add noise. Here the subject is
  retries, not CPU speed.

## Threats to validity (say these in the article)

- Lambda builds batches non-deterministically, so the number of good messages that land in the DLQ
  varies between runs. Run 2 or 3 times and quote a range.
- The absolute dollars are tiny at 1,000 messages. The meaningful numbers are the ratio, the
  duplicated work, and the good messages lost to the DLQ.
- SQS polling and request charges are not counted. They exist in every mode.
- The poison rate drives everything. At 0% all modes are equal. The 1% and 5% runs show the trend.

## Results so far

| Run | Poison | Naive vs partial billed compute | Good msgs re-run (naive) | Good msgs in DLQ (naive) | Poison silently dropped (misconfigured) |
|---|---|---|---|---|---|
| pbt-fbbd45 | 1% (10/1000) | 1.16x (58,514 vs 50,243 ms) | 164 | 65 | 10 of 10 |
| pbt-1fd48e | 5% (50/1000) | 1.74x (84,348 vs 48,364 ms) | 715 | 331 | 50 of 50 |

At 5% the naive queue also took about 6 minutes to drain, against about 2 minutes with partial batch responses (about 40% of batches held a poison message, and each of those waited out the visibility timeout again).

Full tables are in `results/<run>/results.md`.
