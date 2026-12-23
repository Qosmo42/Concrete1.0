# DataGuard AI

A B.Tech IT project for reviewing tabular data. A declared row rule can quarantine a record. An unusual amount can also deserve a second look even when it satisfies every rule. The app keeps those decisions separate.

The portal also supports draft-rule previews, detailed comparisons between validation runs, and configurable quality-score and quarantine-rate email alerts.

![Local validation results](validation/results.png)

## Run the project

Extract to a short writable path. Use x64 Python 3.12, Node 20.19.5 and npm. Install Chrome for automated browser tests. On Windows open PowerShell in this folder.

```powershell
.\scripts\Setup.cmd
.\Start.cmd
```

Open http://127.0.0.1:8000 and register a new local user. Try [the guided demo](docs/DEMO_WALKTHROUGH.md). Stop with Ctrl+C. With the server stopped, run `.\scripts\Test.cmd`. Setup downloads dependencies from public registries. Local execution needs no cloud account.

For a Unix-like shell with the same tools, run these from the project root.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
npm --prefix frontend ci
npm --prefix frontend run build
python scripts/local_server.py --open
```

## How it fits together

React, TypeScript and Tailwind render the portal. The local HTTP adapter builds API Gateway v2 events. The cloud design uses private S3 hosting through CloudFront OAC, an HTTP API and four Python ZIP functions in ap-south-1. The coordinator, processor and notifier receive SQS batches. Three dead-letter queues isolate repeated failures. The AWS-managed Pandas layer supplies native analytics libraries. The application stores durable state in S3. The local filesystem mirrors its keys and simulated mail stays on disk.

S3 gives us inspectable CSV histories, immutable inputs and versioned definitions with a small infrastructure footprint. Every edit can require reading and rewriting an entire CSV. Competing edits retry against the current ETag, with one catalog as the naming authority. A second object can lag after a crash. There are no cross-object transactions, joins or secondary query indexes. Global user registration creates a hot key, and dashboard reads grow with dataset count. This is a low-concurrency academic application. See [architecture](ARCHITECTURE.md), [storage](S3_DATA_LAYOUT.md) and [limits](KNOWN_LIMITATIONS.md).

## Handover

- Start with [START_HERE](START_HERE.md), [student guide](docs/STUDENT_GUIDE.md) and [troubleshooting](TROUBLESHOOTING.md).
- Inspect [API](API_SPEC.md), [security](SECURITY.md), [decisions](SPEC_DECISIONS.md), [migration](OLD_VS_NEW_REQUIREMENTS.md) and [traceability](REQUIREMENTS_TRACEABILITY.md).
- Review [tests](TEST_REPORT.md), [timings](BENCHMARK_REPORT.md), [raw observations](research/results.json) and [function checksums](artifacts/checksums.json).
- Edit [report](docs/Project_Report.md), [paper](docs/Research_Paper.md) and [slides](presentation/DataGuard_AI.pptx). Practice [viva questions](docs/VIVA.md).
- Only the account owner should follow [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md). AWS provisioning and delivery remain unverified. A push to main in a configured repository can incur charges.
