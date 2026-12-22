# The Poison Batch Tax

How one bad message in an SQS batch makes Lambda re-run good messages, push good data into the DLQ,
and how a one-line config mistake makes failures disappear silently. One command measures all of it.

![The Poison Batch Tax](docs/diagram.png)

## Run it (one command)

Prerequisites: Python 3.10+ and AWS credentials that can create IAM roles, Lambda functions, SQS queues
and CloudWatch log groups (`aws sts get-caller-identity` should work).

```powershell
.\run.ps1                       # Windows PowerShell
```
```bash
./run.sh                        # bash, Git Bash, AWS CloudShell
```

The wrapper creates a local `.venv`, installs boto3, then runs `run.py`. It:

1. **Deploys** 3 identical consumers (python3.12, arm64, 128 MB), each with its own queue and DLQ
   (`maxReceiveCount` 3).
2. **Sends** the same 1,000 messages (1% poison, fixed seed) to each queue.
3. **Waits** until every queue has drained.
4. **Measures** exact numbers from the Lambda `REPORT` log lines and the per-message logs, then reads each DLQ.
5. **Reports** to `results/<timestamp>-<run>/results.md` (a table you can paste) and `results.json`.
6. **Tears down** everything it created, even if a step failed.

A run takes about 5 minutes and costs well under one US cent.

## Options

| Flag | Default | Meaning |
|---|---|---|
| `--messages` | 1000 | messages per mode |
| `--poison-pct` | 1 | % of messages that always fail |
| `--batch-size` | 10 | SQS batch size |
| `--work-ms` | 50 | simulated work per good message |
| `--memory` | 128 | Lambda memory (MB) |
| `--max-receive` | 3 | `maxReceiveCount` before the DLQ |
| `--concurrency` | 2 | ESM `MaximumConcurrency`, so all modes run under the same conditions |
| `--modes` | naive,partial,misconfigured | which consumers to run |
| `--region` / `--profile` | your CLI default | AWS target |
| `--keep` | off | leave resources up so you can inspect them in the console |
| `--cleanup RUN_DIR` | n/a | delete a kept or crashed run using its `state.json` |

Example: `.\run.ps1 --poison-pct 5 --messages 2000`

## The three modes

| Mode | Handler code | Event source mapping | What happens |
|---|---|---|---|
| `naive` | raises if any record failed | default | whole batch returns to the queue |
| `partial` | returns `batchItemFailures` | `FunctionResponseTypes: [ReportBatchItemFailures]` | only the poison messages retry |
| `misconfigured` | returns `batchItemFailures` | **flag missing** | Lambda ignores the list; poison messages are deleted as successes |

Details: [docs/EXPERIMENT.md](docs/EXPERIMENT.md). Article: [docs/ARTICLE.md](docs/ARTICLE.md).

## Files

```
run.ps1 / run.sh       one-command wrappers
run.py                 deploy -> send -> wait -> measure -> report -> teardown
lambda/handler.py      the consumer (same code for every mode; behaviour set by env + mapping)
results/               one folder per run (results.md, results.json, state.json)
docs/                  experiment design + article outline
```

## License

MIT. See [LICENSE](LICENSE).
