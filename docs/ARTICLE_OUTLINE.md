# Article outline (AWS Builder Center)

**Working title:** One Bad Message, 65 Lost Good Ones: The Poison Batch Tax in SQS + Lambda

Alternatives:
- "Your DLQ Is Lying to You: Good Messages Die in SQS Batches"
- "The One-Line Lambda Config That Silently Deletes Your Failures"

**Tags:** AWS Lambda, Amazon SQS, Serverless, Event-Driven Architecture, Cost Optimization

---

## 1. Hook (2-3 lines)
I sent 1,000 messages through SQS to Lambda. 10 were broken. By the end, **65 good messages** were
in my dead-letter queue, 164 had been processed twice, and in a second setup that "used partial batch
responses", **all 10 failures had disappeared without a trace**.

## 2. The mechanism in 4 bullets
- Batches succeed or fail as a whole by default.
- A throw means every message comes back, and every receive count goes up.
- The DLQ counts receives, not blame, so good neighbours get moved to the DLQ too.
- Partial batch responses fix it, *if* the flag is on the event source mapping.

Diagram idea: a batch of 10 with one red message. Arrow back to the queue three times. 3 green
messages fall into the DLQ.

## 3. The experiment (keep it short, link the repo)
- 3 identical consumers, same 1,000 messages, 1% poison, batch 10, maxReceiveCount 3.
- Only the failure handling differs: naive / partial / misconfigured.
- Exact numbers from Lambda REPORT lines plus per-message logs, not dashboards.
- "Reproduce it with one command: `./run.sh`."

## 4. Results (paste the table from `results/<run>/results.md`)
Call out three findings, in this order:
1. **Data loss, not cost, is the real tax.** Naive handling put 65 good messages (6.5% of all traffic)
   in the DLQ. Anyone triaging that DLQ would assume they were bad.
2. **Duplicate side effects.** 164 good messages ran more than once. Without idempotency, that means
   double emails, double charges, double writes.
3. **The silent killer.** The code returns `batchItemFailures` but the mapping lacks
   `ReportBatchItemFailures`. 10 of 10 poison messages were deleted as successes: empty DLQ, no error
   metric, nothing to alarm on.
4. Cost and latency scale with the poison rate: 1.16x billed compute at 1%, **1.74x at 5%**. At 5%, 331 of 1,000
   messages (one in three) ended up in the DLQ, and the queue took about 3x longer to drain. The dollar amount is small,
   and say so honestly. The cost is the least of the three problems.

## 5. Bonus finding (ties to my previous INIT-billing article)
The REPORT line's `Billed Duration` now includes `Init Duration` (INIT billed since Aug 2025), as
verified in this run. Retries that trigger extra cold starts now cost INIT time as well.

## 6. Fix checklist
- [ ] Set `FunctionResponseTypes: ["ReportBatchItemFailures"]` on every SQS mapping (SAM:
      `FunctionResponseTypes`; CDK: `reportBatchItemFailures: true`; Terraform: `function_response_types`).
- [ ] Return `batchItemFailures` from the handler, and return *all* records on an unexpected exception
      (or just let it throw).
- [ ] Add a test or policy check that fails if code returns `batchItemFailures` while the mapping lacks the flag.
- [ ] Make handlers idempotent (Powertools for AWS Lambda has idempotency and a batch processor utility).
- [ ] Alarm on DLQ `ApproximateNumberOfMessagesVisible > 0`, and log poison message IDs.
- [ ] Set visibility timeout to at least 6x the function timeout (AWS guidance) and choose `maxReceiveCount`
      deliberately.

## 7. Close
One flag in the wrong place decides whether failures retry, spread to good messages, or vanish.
Link to the repo and invite readers to run it with their own batch size and poison rate.

---

### Before publishing
- [ ] Run 2-3 times and quote ranges (batching varies).
- [ ] Screenshot: the results table + the DLQ in the console (run with `--keep`, then `--cleanup`).
- [x] Repo: https://github.com/Vishalghost/poison-batch-tax
