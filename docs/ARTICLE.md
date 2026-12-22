# One bad SQS message put 331 good ones in my DLQ

I sent 1,000 messages through SQS into a Lambda function. 50 of them were broken on purpose. By the
time the queue drained, 331 perfectly fine messages were sitting in the dead-letter queue.

That was the default setup. I also tried the version everyone recommends, partial batch responses,
except I left out one line of config. In that run all 50 broken messages just vanished. Empty DLQ, no
errors, nothing to alarm on. Honestly, that one surprised me more.

So this post is about how Lambda deals with a failing message inside an SQS batch, and what it costs
you when you get it wrong. I measured it, and the code is on GitHub if you want to run it yourself.

![One poison message in an SQS batch: default vs partial batch response vs half-configured fix](diagram.png)

## What happens to a batch when one message fails

Lambda polls the queue and gives your function up to `BatchSize` messages at once (I used 10). By
default it's all or nothing. If your function returns normally, Lambda deletes all 10. If it throws,
Lambda deletes none of them, they become visible again after the visibility timeout, and every one of
them gets its `ApproximateReceiveCount` bumped by 1.

Once a message has been received more than `maxReceiveCount` times, SQS moves it to the DLQ.

That's the part that bites. SQS has no idea which message actually broke the batch. It only counts
receives. So a good message that keeps landing in a batch with a bad one gets moved to the DLQ right
along with it, even though it did nothing wrong.

The fix is partial batch responses. Your function returns only the IDs that failed:

```python
return {"batchItemFailures": [{"itemIdentifier": record["messageId"]}]}
```

Lambda deletes the rest and only retries what you listed. But this only works if the event source
mapping has `FunctionResponseTypes: ["ReportBatchItemFailures"]` turned on. That setting sits in your
infrastructure code, which is usually a different file from your handler, and I'll come back to why
that matters.

## How I tested it

Three consumers, same code, same queue settings. The only thing I changed was failure handling:

| Mode | Handler | Event source mapping |
|---|---|---|
| Naive | throws if any record failed | default |
| Partial | returns `batchItemFailures` | `ReportBatchItemFailures` on |
| Misconfigured | returns `batchItemFailures` | flag left off |

Each queue got the same 1,000 messages, with the poison ones at the same positions (seeded). Python
3.12 on arm64 with 128 MB, batch size 10, visibility timeout 20 s, `maxReceiveCount` 3. I capped the
event source mapping at `MaximumConcurrency` 2 so all three ran under the same conditions. Each good
message "works" for 50 ms, so compute stays predictable.

Here's the handler, trimmed:

```python
def handler(event, context):
    failures = []
    for r in event["Records"]:
        body = json.loads(r["body"])
        if body.get("poison"):
            failures.append({"itemIdentifier": r["messageId"]})
            continue
        do_work(body)                      # 50 ms
        log(evt="OK", id=body["id"])

    if failures and MODE == "naive":
        raise RuntimeError("poison message in batch")
    return {"batchItemFailures": failures}
```

I didn't want to read numbers off CloudWatch graphs, because metrics show up late and get rolled up
per minute. Instead the script counts the `REPORT` line Lambda writes after every invocation (that's
what you get billed on), plus one log line per good message keyed by its ID, so every duplicate shows
up. At the end it reads every message out of each DLQ and checks whether it was poison or good.

## The numbers

At 1% poison (10 of 1,000):

| | Naive | Partial | Misconfigured |
|---|---|---|---|
| Billed duration (ms) | 58,514 | 50,243 | 50,185 |
| Duplicate runs of good messages | 164 | 0 | 0 |
| Good messages in the DLQ | 65 | 0 | 0 |
| Poison messages in the DLQ | 10 | 10 | 0 |
| Poison messages silently deleted | 0 | 0 | 10 |

At 5% poison (50 of 1,000):

| | Naive | Partial | Misconfigured |
|---|---|---|---|
| Billed duration (ms) | 84,348 | 48,364 | 48,139 |
| Compute vs partial | 1.74x | 1.00x | 1.00x |
| Duplicate runs of good messages | 715 | 0 | 0 |
| Good messages in the DLQ | 331 | 0 | 0 |
| Poison messages in the DLQ | 50 | 50 | 0 |
| Poison messages silently deleted | 0 | 0 | 50 |
| Time to drain the queue | ~6 min | ~2 min | <30 s |

Don't be fooled by the misconfigured column looking the fastest and cheapest. It's only quick because
it throws your failures away.

## The DLQ is the real problem

I went in expecting a cost story. At 1% poison the naive setup used about 16% more compute, and at
these volumes that's a fraction of a cent. It adds up at scale, but it wasn't the number that stood out.

The DLQ was. 65 good messages at 1%. At 5% it was 331, a third of all the traffic, flagged as
failed when there was nothing wrong with them.

The math is simple once you see it. With 5% poison and batches of 10, the chance a batch has at least
one bad message is `1 - 0.95^10`, about 40%. A good message has to dodge that three times in a row to
stay out of the DLQ, and a lot of them didn't.

Picture whoever is on call opening that DLQ. 381 messages. Nothing tells them which 50 are actually
broken. They either redrive the lot (and the 50 fail all over again) or purge it and lose 331 real
orders.

## Duplicates, and a slower queue

Good messages in the naive setup ran 715 extra times at 5% poison. Every one of those did its work,
then got pushed back onto the queue because some other message in the batch failed. If "work" means
sending an email or charging a card, that's 715 duplicates. Standard queues are at-least-once anyway,
so you should be idempotent already, but this turns the occasional duplicate into hundreds of them.

It was slower too. Every failed batch sits out the visibility timeout before it's retried. The naive
queue took about 6 minutes to drain against about 2 with partial batch responses.

## The misconfigured one worries me most

The handler is correct here. It returns exactly the right `batchItemFailures`. But because the mapping
doesn't have `ReportBatchItemFailures`, Lambda treats that return value as a plain successful response
and deletes the whole batch, poison messages included.

The function never threw, so the error metrics stay flat. Nothing reaches the DLQ, so a DLQ alarm
never fires either. All 50 failures are just gone.

This is really easy to end up with. The handler and the infra config usually live in different files
and often get reviewed by different people. Copy a handler from a Powertools example and forget the
mapping flag, or lose the flag in a Terraform refactor, and everything still looks healthy.

## Side note on INIT billing

This links back to my last post. Since August 2025 Lambda bills the INIT phase for on-demand
functions, and I checked every cold start in these runs: the `Billed Duration` in the `REPORT` line
already includes `Init Duration`. So retries that cause extra cold starts now pay for INIT as well.
One more reason to keep heavy imports out of your functions.

## What I'd change in a real project

First, turn the flag on in the event source mapping. In SAM:

```yaml
Events:
  Queue:
    Type: SQS
    Properties:
      Queue: !GetAtt OrdersQueue.Arn
      BatchSize: 10
      FunctionResponseTypes:
        - ReportBatchItemFailures
```

Terraform:

```hcl
resource "aws_lambda_event_source_mapping" "orders" {
  event_source_arn        = aws_sqs_queue.orders.arn
  function_name           = aws_lambda_function.consumer.arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]
}
```

CDK:

```ts
fn.addEventSource(new SqsEventSource(queue, { batchSize: 10, reportBatchItemFailures: true }));
```

Then return `batchItemFailures` from the handler for the messages that failed. If something goes
wrong that affects the whole batch, just let it throw and the whole batch retries, which is the safe
fallback. The batch processor in Powertools for AWS Lambda handles this part well.

Treat the handler and the flag as one change. I'd add a test or a policy check that fails the build if
a function returns `batchItemFailures` but its mapping doesn't have the flag. That one check would
have caught the misconfigured case above.

Make the handler idempotent anyway, since retries happen even when everything is set up right.
Powertools has an idempotency utility for that too.

Put an alarm on every DLQ (`ApproximateNumberOfMessagesVisible > 0`) and log the IDs of messages that
fail, so the person triaging knows what they're looking at.

And set the visibility timeout on purpose. AWS recommends at least six times the function timeout.
Pick `maxReceiveCount` on purpose as well, because in the naive setup a low value sends good messages
to the DLQ even faster.

## Run it yourself

It's one command. The script deploys the three consumers, sends the messages, waits for the queues to
drain, pulls the numbers from the logs and DLQs, writes a report, and deletes everything. A run costs
well under a cent.

```bash
git clone https://github.com/Vishalghost/poison-batch-tax.git
cd poison-batch-tax
./run.sh                       # or .\run.ps1 on Windows
./run.sh --poison-pct 5        # try other poison rates, batch sizes, memory
```

Lambda builds batches a bit randomly, so your DLQ counts won't match mine exactly, but you should see the same pattern.

If you only check one thing after reading this, open your SQS event source mappings and look for
`ReportBatchItemFailures`. Then check whether your handler actually returns `batchItemFailures`. If
those two don't agree, you're either losing good messages or quietly deleting bad ones.

*Tested on AWS Lambda (python3.12, arm64) and Amazon SQS standard queues in us-east-1, December 2026.*
