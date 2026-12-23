# DataGuard AI

## Data quality monitoring and statistical anomaly detection

**[Student name]**  ·  [Registration number]  
[Department of Information Technology]  ·  [College or university]  
Guided by [Faculty guide]  ·  [Academic year]

![DataGuard AI sign-in page from the local Chrome demonstration](../validation/portal.png)

**B.Tech IT major project** · Academic review draft

The project pairs an interactive data quality review with a reproducible experiment. All application observations and performance figures in this report come from local execution. The Mumbai architecture awaits deployment by the account owner.

---

## 1. Problem and objectives

A repeated order identifier can violate an explicit business rule. A high order amount may simply reflect a large customer. An automated system that rejects every unusual payment would hide valid revenue. A system that checks only formatting and permitted ranges can miss subtle errors.

This project gives a reviewer two decisions. The reviewer defines the rules that justify splitting records into separate exports, then examines statistical alerts in context. The original upload remains available to the processing system so that an analyst can repeat the check after adjusting a rule.

### Acceptance criteria

- Give every user a separate dataset catalog and history.
- Read five formats, preserve source order, and keep file bytes out of the API.
- Show schema changes and require an explicit decision before updating the approved definition.
- Apply 25 supported rule types and show which dimensions contribute to a score.
- Reconcile every row into exactly one output, even when a repeat occurs across chunks.
- Summarize potential anomalies, issue a run certificate and provide a separate channel for email.
- Test a complete local path, package the four functions and prepare a first deployment for the owner.

### Evidence and scope

Chapters 2–5 describe the implementation. Chapters 6–8 present actual results, failure cases and the verification boundary. The synthetic records support repeatable tests. They cannot establish accuracy for a particular business, prove a cloud service-level objective or certify a dataset.

---

## 2. Components and responsibilities

The presentation layer uses React, TypeScript, Vite and Tailwind. The AWS plan serves private site files through CloudFront Origin Access Control. The frontend sends JSON metadata to an HTTP API and transfers file bytes through short-lived S3 links. Every regional resource belongs in Mumbai.

|Python ZIP entry point|Responsibilities|Memory / timeout|
|---|---|---|
|api_handler|Authentication, permissions, metadata, signed links and job submission|512 MB / 30 s|
|file_coordinator|Profile, plan, validate small files and reconcile large runs|1024 MB / 300 s|
|data_processor|Check one numbered chunk and record statistics and provisional exports|2048 MB / 600 s|
|email_notifier|Reserve and deliver the run summary through SES|256 MB / 30 s|

Each function uses Python 3.12 on x86_64 and references the same managed Pandas layer. The data functions bundle small Python spreadsheet readers. The API and notifier avoid eager analytics imports.

### Two execution environments

The local HTTP server maps requests to API Gateway version 2 events. Its separate object path simulates a signed transfer. A background consumer passes SQS records to the same worker entry points. A filesystem directory substitutes for the bucket and captures outgoing email previews.

On AWS, main, chunk and email queues have their own dead-letter queues. Visibility windows are 1,800, 3,600 and 180 seconds. Batch size is one. A worker returns only failed identifiers so that successful processing can stand. After repeated failures the operator can inspect dead letters.

---

## 3. Identity, storage and concurrency

The API creates a random salt per password and derives a PBKDF2-HMAC-SHA256 hash with 200,000 iterations. A successful login returns a signed HS256 token valid for 24 hours. Each protected request verifies the token and account status, then derives the resource prefix from the authenticated user.

### One authority for each decision

The user catalog holds the normalized dataset names. A create or rename operation checks uniqueness against the current catalog and writes only if the ETag still matches. A competing update forces a reread with jittered backoff. A stale name index can be rebuilt. The manifest owns run state, while the history tables are projections.

An immutable source object and a pinned version identify the bytes a run evaluated. Approved schema and rule definitions receive increasing version numbers. The client can compare those versions across time. S3 has no atomic transaction covering the run manifest, history, queue and delivery state. Operators must investigate a job that stops between those steps.

### Threats and limits

A short-lived URL still grants access to anyone who possesses it during its lifetime. The application limits request bodies and authentication attempts, scopes notification destinations, restricts regex syntax and escapes HTML. Spreadsheet exports neutralize risky prefixes, so their text display may differ from the immutable source.

An educational login implementation lacks independent verification of mailbox ownership, account recovery and multi-factor authentication. Open signup and distributed abuse remain concerns. Only synthetic data should be used in a supervised deployment.

---

## 4. From a file to a contract

The browser requests a single PUT link for files up to 10,000,000 bytes. Larger files use parts of that size, with a shorter final part if necessary. The largest accepted request is 200,000,000 bytes. Completion checks the part list, object size and storage version. The parser then validates the actual contents.

![A new channel column appears during local schema review](../validation/drift.png)

CSV parsing respects quoted line breaks. A bounded decoder handles JSON arrays and a line reader handles JSON Lines. PyArrow reads Parquet row groups. The spreadsheet reader iterates logical rows and rejects formula cells. Limits on dimensions, record size and expansion can reject a file below the byte ceiling.

A profile records types and nullability. STRICT checks the full schema, COMPATIBLE permits a limited set of safe differences and FLEXIBLE allows broader differences. An approved change produces a new definition. The reviewer can revise checks when a field disappears or changes meaning.

---

## 5. Validation and partitioning

The visual editor accepts registry entries with typed fields. A reviewer can set severity, enabled state and tolerated failure percentage. A 120-row sales exercise uses unique identifiers, valid email format and an amount between 0 and 500.

![The visual editor selects a uniqueness rule on id](../validation/builder.png)

A large CSV produces chunks of 50,000 logical rows. Independent checks run on each chunk. The processor records its digest, counts and provisional outputs. A durable set of completed part numbers prevents double-counting on retries. Finalization waits for all parts, verifies their checksums and evaluates the ordered frame globally.

That extra pass catches a key repeated in the first and last chunks. It also allows correct full-data means, quantiles and failure percentages. The cost is a second evaluation and memory proportional to the normalized dataset. It remains possible for a high-expansion input to exceed a function’s resources.

---

## 6. Interpreting a run

![The sample run shows quality dimensions and the two record counts](../validation/results.png)

The Chrome demonstration produced **116 clean and 4 quarantined rows**. A row that fails several checks has one quarantine entry with multiple reasons. Aggregate checks can fail without identifying a particular bad record. A statistical warning alone leaves the record in its rule-based destination.

Completeness and validity each receive weight 25, uniqueness 20, consistency and statistical checks 15 each. The engine divides the sum of weighted compliance by the weights of tested dimensions. A missing dimension contributes no evidence. A score of 90 or higher is Excellent, yet the reviewer still needs to inspect each failed rule. The downloadable HTML certificate reports the configuration and outcome of this run only.

---

## Reviewer workflows added to the application

### Rule Preview

In Rule Studio, **Preview draft** evaluates unsaved rules against a selected profiled source. The UI calls `POST /api/v1/datasets/{dataset_id}/rules/preview` with `source_run_id` and draft `rules`. The backend requires an approved or compatible schema, limits the source to 1 MB and 10,000 rows, and returns the checked row count, quality score, failed-record count and per-rule outcomes. Evaluation is in memory: it does not save rules, create a run or history entry, write results, or send email. The limits make this a small-file review aid, not a substitute for a full validation.

### Enhanced Run Comparison

Dataset History compares selected completed runs using the existing `GET /api/v1/datasets/{dataset_id}/runs` and `GET /api/v1/datasets/{dataset_id}/runs/{run_id}/results` endpoints; it adds no backend endpoint or comparison storage. The UI presents differences in quality score, clean and quarantined counts, potential anomalies, rule outcomes, column profiles and null rates, and marks schema columns as added, removed, changed or unchanged.

### Configurable Dataset Alerts

Dataset History reads and updates `GET` and `PUT /api/v1/datasets/{dataset_id}/alerts`. Its `quality_score_below` and `quarantined_percentage_above` values accept `null` or finite numbers from 0 to 100. Settings persist at `<dataset-root>/alerts.json`, are copied into the run manifest when validation starts, and are evaluated into `threshold_alerts` in `final_report.json`. A matching threshold can notify the account email; existing opted-in run summaries remain independent. For alert-only runs, `notification_sent.json` records delivery or `NO_ALERT` when configured thresholds do not match. The settings update is written to the activity log.

The focused API tests cover read-only preview behavior, the file-size and row-count rejections, threshold validation, matched alerts and the no-match/repeated-notification path. The browser journey opens the run-comparison view; its comparison display is not a separate measured benchmark.

---

## 7. Experimental evaluation

The fixture generator uses seed 3026. In each group of 50 records it places a malformed email, a repeated identifier, a negative amount and an amount of 185 designated erroneous. A separate row with an amount of 148 represents an unusual legitimate order. Other amounts follow a Gaussian generator centred at 100 with standard deviation 10. The generator records labels before any detector runs.

|Screen|TP|FP|FN|TN|Precision|Recall|F1|FPR|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Rules|120|0|40|1840|1.000|0.750|0.857|0.000|
|Statistics|80|46|80|1794|0.635|0.500|0.559|0.025|
|Hybrid|160|46|0|1794|0.777|1.000|0.874|0.025|

TP, FP, FN and TN count correct alerts, false alerts, missed errors and correctly unflagged valid rows. The rule-based split retained 1,880 rows and quarantined 120. Its accuracy was 98%. Hybrid screening found forty additional errors and raised forty-six false alerts. Its F1 of 0.874 marginally exceeded the rule screen’s 0.857 on this fixture. The operational value depends on review cost.

### CSV processing on Windows

|Bytes|Rows|Upload s|Workers s|Rows/s|Main MiB|Chunk MiB|
|---:|---:|---:|---:|---:|---:|---:|
|1,000,000|1,953|0.0397|1.205|1621|96.38|—|
|9,999,999|19,531|0.0471|1.766|11057|110.15|—|
|10,000,000|19,531|0.0571|1.727|11309.9|110.27|—|
|10,000,001|19,531|0.0736|1.977|9881.1|190.37|174.53|
|50,000,000|97,656|0.2173|5.609|17412.1|431.04|306.85|
|100,000,000|195,312|0.4594|9.837|19855.4|596.46|403.28|
|200,000,000|390,624|0.8389|19.589|19941.1|644.96|370.12|

Elapsed worker time excludes upload and user review. The 200 MB input contained 390,624 records and repeated a previous identifier in the last row. All seven sizes produced one quarantine record. A dash indicates no chunk process. Each size ran once on a Windows 11 x64 machine with 30.9 GiB RAM. Values are local observations, with easily compressed padding. See BENCHMARK_REPORT.md for the full method.

---

## 8. Verification and deployment boundary

A fresh Windows extraction exercised the local app in Chrome at desktop, tablet and phone widths. The tests checked authentication, all 25 predicates, five formats, interrupted processing, version conflicts and simulated email. A separate Python process loaded each function from its own ZIP for a multipart validation. The first 50,000 rows survived and the repeated final identifier was quarantined.

![Local email verification simulation and test alert](../validation/ses.png)

Native CloudFormation defines the application. A small one-time bootstrap supplies the GitHub OIDC provider, deployment identity, stack role and artifact bucket. A protected main workflow tests and packages source, validates the regional layer, deploys the app and publishes the website. The student must verify actual IAM permissions, Linux imports, S3 CORS, delivery and costs. Local acceptance does not establish these results.

---

## 9. Conclusions and further work

The rule engine can give a precise reason for quarantining a row. Statistical checks can direct attention to valid-looking values that deserve review. The experiment illustrates that detecting more injected errors also creates work for a reviewer. The safest classroom demonstration shows both the additional findings and the legitimate rows that would be lost by automatic rejection.

### Engineering priorities

1. Repeat the measurements across seeds, corrupted proportions, column counts and different file encodings. Capture stage memory in separate runtimes and report distributions.
2. Move full-data reconciliation towards bounded external passes if larger or wider sources become necessary. Quantify any approximation used for quantiles or distinct counts.
3. Before broader use, strengthen account enrollment and session controls, add operational monitoring and measure cost and recovery on an authorized deployment.
4. Evaluate the time taken by a human to adjudicate alerts. Compare that cost with the cost of missing a genuine error.

### Sources and project evidence

- AWS, [Lambda packaging with Python](https://docs.aws.amazon.com/lambda/latest/dg/python-package.html) and [deployment quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html).
- AWS SDK for pandas, [managed layers by region](https://aws-sdk-pandas.readthedocs.io/en/stable/layers.html).
- AWS, [SQS event sources](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html) and [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html).
- DataGuard AI, local evidence dated 16 December 2026. See research/measure.py, research/results.json and validation/clean-test.txt in the accompanying repository.

### Authorship note

AI assistance was used in implementation, testing and drafting. The student should verify every claim, complete the identity fields and follow institutional disclosure requirements. This document reports a local academic prototype.
