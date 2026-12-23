# Local verification record · 16 December 2026

**94 tests passed.** Use [clean-test.txt](validation/clean-test.txt) and [clean-setup.txt](validation/clean-setup.txt) for the commands’ actual output. The installation path has been shortened. These logs are from a clean extraction of the release candidate containing the final application, dependencies, workflow, templates and tests. The outer release adds documentation and verification evidence. The adjacent DataGuard_AI_Revised_Verification.txt identifies the final archive by SHA-256 and records its independent extraction check. Timings vary between runs.

## Reproduce the checks

On Windows, extract the ZIP under a short path, open PowerShell inside dataguard-ai, run `.\scripts\Setup.cmd` then `.\scripts\Test.cmd` with Chrome installed. No AWS credentials are required. The test server starts on 127.0.0.1:8137 with temporary data. Screenshots from a new test go under build/browser. The included [captures](validation/) come from a local browser session with synthetic records.

|Check from a clean candidate extraction|Observed|
|---|---|
|Fresh virtual environment, pip and npm ci|Python 3.12.16 AMD64, Node 20.19.5, pip check clean, 139 npm packages. npm warned about the esbuild install script. The build succeeded.|
|pytest backend/tests|94 passed in 15.07 s|
|Production web build|TypeScript check and Vite build succeeded, 3.46 s for Vite in Test.cmd|
|Native templates|cfn-lint 1.63.0 exited successfully for infra/template.yaml and infra/bootstrap.yaml|
|Workflow|Parsed YAML and checked triggers, role and job dependencies. Simulated deploy, account, branch, bucket, role, region and immutable-key retry paths with local fixtures.|
|S3 interface|SDK model, stubbed conditional requests, URL signing, completion and version checks. No service contact.|
|ZIP import and handler events|Four isolated Python imports and v2 health or SQS events. Three JSONDecodeError log entries deliberately exercise partial failure on invalid SQS bodies.|
|Isolated successful ZIP path|New interpreter per event. Multipart CSV, two chunks, 50,001 rows, one cross-chunk duplicate, 50,000 clean, one quarantined, simulated email.|
|Chrome journey|Real registration and sign-in, duplicate rejection, upload, schema review, rule setup, polling, downloads, later schema, comparison, SES simulation, logout and protected redirect. All five formats and the multipart case passed.|

## Package measurements

|Archive|ZIP bytes|Expanded bytes|Combined reference bytes|Smoke seconds|Process MiB|
|---|---:|---:|---:|---:|---:|
|api_handler.zip|26,396|72,913|198,510,876|0.163|23.48|
|file_coordinator.zip|293,808|1,002,113|199,440,076|1.347|88.45|
|data_processor.zip|293,806|1,002,107|199,440,070|1.391|89.48|
|email_notifier.zip|11,889|30,307|198,468,270|0.116|22.70|

Startup samples include handler import, smoke events and instrumentation in separate Windows processes. API and mail assertions confirm no eager numerical imports. No memory adjustment was indicated by this check. Both data ZIPs load openpyxl from the archive. All four are below 15,000,000 compressed bytes. Each includes handler.py at root and shared modules. Rebuilding in the clean environment produced identical bytes and [digests](artifacts/checksums.json). The packager fixes file order, timestamp, permissions, compression and line endings. Compression libraries can differ across systems.

The [managed layer catalog](https://aws-sdk-pandas.readthedocs.io/en/stable/layers.html) lists `arn:aws:lambda:ap-south-1:336392948345:layer:AWSSDKPandas-Python312:32`. The separate [public 3.18.0 release](https://github.com/aws/aws-sdk-pandas/releases/tag/3.18.0) supplied a Python 3.12 x86_64 reference archive. Its 60,893,984 compressed bytes passed CRC and SHA-256 checks (ed2081b064f2d9503800625c8f778131e7c146d1abfaccf47ca7d4bbabae8a57). The expanded total was 198,437,963 bytes. Package metadata showed pandas 3.1.0, NumPy 2.5.4 and PyArrow 24.0.0, matched locally.

The combined numbers above add this **reference** size. They fit the [Lambda 250 MiB expanded quota](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html). The regional layer bytes and Linux runtime require account access for confirmation. scripts/release.py obtains the real layer through [GetLayerVersionByArn](https://docs.aws.amazon.com/lambda/latest/api/API_GetLayerVersionByArn.html), checks its returned digest and totals actual expanded bytes before publication. The exact runtime-provided SDK version remains a live check.

## Browser evidence

[Sign-in](validation/portal.png) · [Rule builder](validation/builder.png) · [Results](validation/results.png) · [New column](validation/drift.png) · [Comparison](validation/compare.png) · [Overview](validation/overview.png) · [SES](validation/ses.png) · [Tablet](validation/tablet.png) · [Mobile](validation/mobile.png) · [Mobile results](validation/mobile-results.png).

The browser exercised accessible labels and button names and checked page width at 1380, 820 and 390 pixels. It checked nonempty files and confirmed 116 clean + 4 quarantined, positive anomaly count and the certificate heading. It checked page errors and console errors excluding expected 409 and favicon messages. This is a functional review, with no formal accessibility certification.

**Unverified live work** includes actual GitHub OIDC trust, stack creation, execution policies, hosted API and site, delivery retries, service quotas, regional SES verification, email receipt, billing and teardown. No remote push, registry publication, cloud validation call or email send was performed.
