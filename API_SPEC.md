# HTTP API contract

The API accepts API Gateway HTTP payload version 2.0. Local base URL is http://127.0.0.1:8000. Use JSON objects with Content-Type application/json. Bodies must be under 256,000 characters before decoding. Supply a single value per query parameter. All paths below except health start with `/api/v1`. All except health, signup and login require `Authorization: Bearer <token>`. Never submit a user_id. IDs are assigned server-side.

|Method and relative path|Request|Result|
|---|---|---|
|GET /health (root)|none|200 status ok, service dataguard-ai, region ap-south-1|
|POST /auth/signup|email, display_name, password (10–256 characters)|201 token and user|
|POST /auth/login|email, password|200 token and user|
|GET /me|none|public account fields|
|GET or PUT /preferences|PUT notify Boolean|notification preference|
|GET /ses/status|none|sender_email, sender_status, user_email, user_email_status, sandbox_mode, sending_enabled, simulation, region|
|POST /ses/verify-email|email equal to account email|verification request status|
|POST /ses/test-email|recipient_email equal to account email|delivery submission status|
|GET /catalog|none|allowed rule types, arity, category and parameter kind|
|POST /datasets|dataset_name, optional description, schema_policy, notify|201 dataset|
|GET /datasets|page=1, page_size=20, search, sort=name or score, status defaults ACTIVE|items, total, page, page_size|
|GET /datasets/{d}|none|dataset and latest_run|
|PATCH /datasets/{d}|fields to change, notification_email limited to account|updated dataset|
|DELETE /datasets/{d}|none|soft archive|
|GET /dashboard/summary|optional dataset_id|counts, latest and recent ten runs|
|GET /dashboard/trends|optional dataset_id, limit=30|time-ordered quality items|
|GET /datasets/{d}/alerts|none|per-dataset quality_score_below and quarantined_percentage_above thresholds, null when disabled|
|PUT /datasets/{d}/alerts|quality_score_below, quarantined_percentage_above (each null or finite 0–100)|saved alert thresholds|

## Under /api/v1/datasets/{d}

|Method and path|Request|Result|
|---|---|---|
|POST /uploads/initiate|filename, size_bytes, optional format and format_options|201 upload_id, multipart, part_size, parts, expires_in|
|POST /uploads/{id}/refresh|empty object|fresh pending links within session|
|POST /uploads/{id}/complete|etags ordered by part|202 run_id and QUEUED, or existing state on replay|
|POST /uploads/{id}/abort|empty object|CANCELLED for pending upload|
|GET /schema|optional run_id|approved definition and pending profile|
|GET /schema/history|none|version history items|
|POST /schema/approve|run_id, optional expected version and resume Boolean|version and run or 202 when resuming with saved rules|
|GET /rules|none|active rules and version history|
|PUT /rules|rules array, optional expected current version|new version and validated rules|
|POST /rules/suggestions|empty object|suggestions for approved schema|
|POST /rules/preview|source_run_id, draft rules|read-only per-rule result for a profiled source; limited to 1 MB and 10,000 rows|
|POST /runs|source_run_id|202 run_id and status, reuses pending review or creates rerun|
|GET /runs|page, page_size (1–200)|paginated run history|
|GET /runs/{r}|none|manifest, status, done parts and chunk count when applicable|
|GET /runs/{r}/results|after completion|final report, column_metrics and notification status|
|GET /runs/{r}/downloads|artifact=clean, quarantine, certificate or report|url and expires_in=300|

**Upload protocol.** Request links for 1–200,000,000 bytes. PUT exactly the specified slices to the returned part URLs. On S3 single PUT include `If-None-Match: *`. Let the browser set Content-Length. Send no application bearer token to object links. Retain each quoted ETag, submit the array in numeric order and poll the run. A link lasts 300 seconds, the upload session one hour. The same upload ID identifies the profiling run. On review, approve, save rules and POST /runs.

Defaults include header=true, delimiter comma, double quote, escape null, encoding utf-8-sig (alternatives latin-1 and cp1252), empty path and sheet, header_row=1, first_row=2, first_column=1, ignore_empty=true. Use flat objects and matching filename extensions csv, json, jsonl, parquet or xlsx. Read [input restrictions](KNOWN_LIMITATIONS.md).

Rule preview evaluates unsaved draft rules against a profiled source with an approved or compatible schema. It does not persist rules, create a run or history entry, write results, or send notifications. It is intentionally limited to 1 MB and 10,000 rows to fit the synchronous API request. Alert settings are stored in `<dataset-root>/alerts.json` and snapshotted in the run manifest when validation starts. Threshold matches are written to `threshold_alerts` in the final report; the account email is notified only when the quality score is below its configured threshold or the quarantined-row percentage is above its configured threshold. For alert-only runs, `notification_sent.json` records delivery or `NO_ALERT` when configured thresholds do not match. Existing opted-in run-summary emails remain independent.

## Rule request

```json
{"rules":[{"rule_type":"numeric_range","column_or_columns":["amount"],"parameters":{"min":0,"max":500},"severity":"high","enabled":true,"failure_threshold":0}]}
```

Choose 1–48 rules. Default severity is medium. Low, medium, high and critical values use lowercase. The threshold is the tolerated failure percentage, 0–100. Row masks still track individual failures. A global rule has a Boolean or unavailable outcome. Column order matters for arithmetic (first op second equals third), date order and conditional requirements.

|Rule|Dimension|Columns|Parameters|
|---|---|---:|---|
|not_null|completeness|1|none|
|required_column|completeness|1|none|
|null_percentage_max|completeness|1|limit|
|unique|uniqueness|1|none|
|unique_combination|uniqueness|2–16|none|
|duplicate_row_percentage_max|uniqueness|0|limit|
|numeric_range|validity|1|min, max|
|allowed_values|validity|1|values list|
|regex_match|validity|1|pattern|
|email_format|validity|1|none|
|date_range|validity|1|min, max (ISO dates)|
|string_length_range|validity|1|min, max|
|column_comparison|consistency|2|op|
|date_order|consistency|2|none|
|arithmetic_consistency|consistency|3|op, tolerance|
|conditional_required|consistency|2|equals|
|column_count_expected|consistency|0|limit (integer)|
|schema_fingerprint_match|consistency|0|none|
|min_max_threshold|statistical|1|min, max|
|mean_range|statistical|1|min, max|
|standard_deviation_threshold|statistical|1|limit|
|distribution_change|statistical|1|limit|
|row_count_min|statistical|0|limit (integer)|
|row_count_max|statistical|0|limit (integer)|
|row_count_change_percentage|statistical|0|limit|

Responses use JSON and x-request-id. Errors contain detail and request_id. Handle 400 invalid input, 401 invalid session, 403 forbidden, 404 unknown resource, 405 unsupported method, 409 conflict or pending, 410 expired session, 413 oversize, 415 content type, 429 throttle and 503 dependency error. Retry with fresh state. SQS consumers parse Records containing messageId, body (JSON u,d,r,part) and ApproximateReceiveCount, returning batchItemFailures with itemIdentifier for failed messages.
