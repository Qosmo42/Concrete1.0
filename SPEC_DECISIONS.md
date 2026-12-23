# Contract decisions

The [migration instructions](reference/Migration_Request.txt) resolve inconsistencies in the [master transcription](reference/Revised_Master.md). This implementation uses the following choices.

|Question|Decision and consequence|
|---|---|
|Rule count|All 25 named checks are present. Dataset-level predicates are assigned to one of the five dimensions, as listed in API_SPEC.md.|
|ZIPs and numerical packages|All four x86_64 Python 3.12 functions reference AWSSDKPandas-Python312:32 in Mumbai. API and mail avoid eager numerical imports. The two data functions package only source for openpyxl 3.1.5, et-xmlfile 2.0.0 and defusedxml 0.7.1 for XML safety. Boto3 comes from the runtime.|
|SQS timings|The replacement for 360 / 660 / 60 is 1800 / 3600 / 180 seconds. The new timeouts with zero batching window follow [the six-times recommendation](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html) for 300 / 600 / 30-second timeouts. Three receives per contract. Batch size one with partial failures.|
|MB and resources|Decimal 10,000,000-byte parts and 200,000,000-byte cap. Memory values remain 512, 1024, 2048 and 256 MB for API, coordinator, processor and notifier. The coordinator has 1024 MB scratch space for staging. Local benchmarks support retaining these defaults for the measured fixture only.|
|Chunk correctness|Per-part exports are provisional. Reconcile all rows in original order for global checks, quantiles and final splits. The normalized dataset must fit within safe limits.|
|Review|Profile before validating, with an explicit approval path. For a new file, validation can resume the profiled run. A later rerun receives its own ID and uses the existing immutable source. An unavailable dimension has zero weight.|
|Alert semantics|Rules drive quarantine. Statistical alerts support review. SES failure is a delivery outcome. A retry can duplicate an accepted email after a crash.|
|IAM and first deployment|One app stack plus a one-time bootstrap to remove the role and bucket dependency cycle. Preverify the Mumbai sender. The conditional identity resource defaults off to avoid duplicate creation. A new identity can be provisioned explicitly by an owner instead.|
|Workflow|Publish immutable full Git SHA keys. Run protected main only. Validate the deployment account, real layer checksum and size, stack and website bucket before publishing. Pass secret parameters through a temporary file.|
|CORS|Both API and data-bucket CORS allow the CloudFront site and, for dev, localhost:5173. The bucket exposes ETag. CORS controls browser access while the signature and IAM grant S3 access.|
|Identity|The educational PBKDF2 and 24-hour JWT implementation lacks the recovery, enrollment verification, MFA and session controls of a managed identity service.|
|Preservation|Fresh Git workspace and empty demo store. Historical identities, uploads and benchmark results stay in the prior release. No implicit user migration.|
