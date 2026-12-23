# Requirements traceability

Use the master and correction sections in [reference](reference/). Test names refer to backend/tests unless otherwise stated. [Clean regression log](validation/clean-test.txt) and [benchmark data](research/results.json) provide the observations.

|Migration sections|Implementation|Evidence or remaining check|
|---|---|---|
|1–2 · Preserve and isolate|Independent migration/mumbai Git repository, OLD_VS_NEW_REQUIREMENTS.md|Original checkpoint and three historical digests recorded separately|
|3–4 · Region, runtime, layer and corrections|infra/template.yaml, shared/config.py, SPEC_DECISIONS.md|test_workflow.test_infra, test_package, TEST_REPORT.md|
|5 · Direct HTTP v2|lambdas/api_handler/handler.py, shared/http_utils.py, scripts/local_server.py|test_api_handler, API_SPEC.md, Chrome and ZIP journeys|
|6 · Auth|shared/auth.py, AuthContext.tsx|test_auth covers concurrent creation, disabled users, tamper, algorithm, expiry and login. test_journey checks ownership.|
|7 · Storage|shared/s3_store.py and records.py, S3_DATA_LAYOUT.md|test_race, test_repair, test_conditional, test_sdk_conditional_requests and test_rule_recovery|
|8 · Five formats and limits|shared/parsers.py, transfer.py, api/client.ts|test_parsers, test_boundaries, test_refresh_expiry_and_replay, test_mumbai_signed_urls, test_sdk_seal, browser.py|
|9–10 · Worker envelopes and reconciliation|shared/queues.py, pipeline.py, records.py, three SQS handlers|test_processing covers interruption, duplicate work, missing chunks, partial batch and terminal failure. scripts/zip_journey.py checks independent ZIP processes.|
|11 · All 25 predicates and five weights|shared/rule_engine.py, scoring.py, RuleBuilderModal.tsx|test_rule_engine.test_rule parameterization, bounded patterns, test_scores. API_SPEC.md lists every rule.|
|12 · Statistical screening|shared/anomaly_engine.py and schema_engine.py|test_schema_engine, test_scoring_and_anomalies, research/results.json|
|13 · Outputs|shared/quarantine.py, certificate.py, transfer.py|test_multi, test_export_header_collisions, test_escape, authorized link tests and Chrome downloads|
|14 · SES|shared/mail.py, email_notifier and SesSetupPanel.tsx|test_mail, test_ses_status and local preview. Live sender, recipient and production access pending.|
|15 · React interface|frontend/src pages, components, context, types, api and index.css|scripts/browser.py, ten Chrome captures under validation|
|16–18 · Cloud setup|infra/bootstrap.yaml and template.yaml, deploy.yml, scripts/package_lambdas.py and release.py|cfn-lint, test_workflow, SDK stubs, extracted package comparisons. Real control plane pending.|
|19–20 · Student path|Start.cmd, scripts/Setup.cmd, Test.cmd, Fresh-demo.cmd|validation/clean-setup.txt and clean-test.txt|
|21 · Remeasurement|research/measure.py|Raw seven sizes plus seeded labels, BENCHMARK_REPORT.md|
|22 · Academic materials|docs/Project_Report and Research_Paper in Markdown and PDF, docs/VIVA.md, STUDENT_GUIDE.md and DEMO_WALKTHROUGH.md|Ten report pages and five paper pages rendered. Editable 16-slide presentation with two native charts and notes.|
|23 · First deployment|DEPLOYMENT_GUIDE.md, infra/README.md, TROUBLESHOOTING.md|28 owner steps. AWS account, billing, IAM, SES and live deployment pending.|
|24–25 · Handover|scripts/handover.py, artifacts, validation and sidecar|Compare every archived byte to tracked files and match rebuilt function digests. See adjacent DataGuard_AI_Revised_Verification.txt.|

## Master inventory

The application root in the distribution is dataguard-ai/. The path inventory comes from section 2 of reference/Revised_Master.md. The 25-type registry is checked individually in test_rule_engine.py. Every section 5 endpoint is documented in API_SPEC.md and routed by the same Lambda in local and cloud modes. The role, function, mapping, alarm and queue inventory is listed in infra/README.md. The four functions map to the identically named ZIPs with handler.lambda_handler at archive root.
