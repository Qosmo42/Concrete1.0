# DATAGUARD AI — COMPLETE MASTER IMPLEMENTATION PROMPT (SINGLE-PHASE BUILD)

Transcription of the owner's in-chat B.Tech IT master contract, 16 December 2026. Formatting and repeated instructions condensed. The separate verbatim Migration_Request.txt governs corrections. The owner will perform the cloud deployment. Implement and verify locally in one continuous pass.

## 0–1 · Platform and scope
Mumbai ap-south-1 for every regional client and resource. Private S3 website through CloudFront OAC. React, TypeScript, Vite and Tailwind. Native CloudFormation and GitHub OIDC only. Four Python 3.12 x86_64 ZIP Lambda functions. HTTP API payload v2 and three SQS queues with DLQs. Managed arn:aws:lambda:ap-south-1:336392948345:layer:AWSSDKPandas-Python312:32 for NumPy, Pandas and PyArrow on every function. Bundle only small pure Python dependencies such as openpyxl. Stdlib local HTTP adapter calls the real Lambda. No web frameworks, databases, managed identity, containers, alternate IaC or trained ML. Document S3 concurrency and scaling limits and all beginner steps.

## 2 · Required paths relative to dataguard-ai/
Brace lists expand to individual files.

- .github/workflows/deploy.yml, .env.example, README.md, DEPLOYMENT_GUIDE.md
- infra/{template.yaml,parameters/dev.json,README.md}
- backend/{requirements-lambda.txt,requirements-dev.txt}
- backend/shared/{__init__,config,auth,s3_store,http_utils,parsers,schema_engine,rule_engine,scoring,anomaly_engine,quarantine,certificate}.py
- backend/lambdas/{api_handler,file_coordinator,data_processor,email_notifier}/handler.py
- backend/tests/test_{auth,parsers,schema_engine,rule_engine,scoring_and_anomalies,quarantine_and_cert,api_handler}.py
- backend/sample_data/{sales_clean.csv,sales_with_anomalies.csv,orders_sample.jsonl,customers_sample.json}
- scripts/{local_server,package_lambdas}.py
- frontend/{package.json,tsconfig.json,vite.config.ts,tailwind.config.js,postcss.config.js,index.html}
- frontend/src/{main.tsx,App.tsx,index.css,api/client.ts,context/AuthContext.tsx,types/index.ts}
- frontend/src/components/{Layout,NeonCard,QualityGauge,RuleBuilderModal,SesSetupPanel}.tsx
- frontend/src/pages/{LoginPage,DashboardPage,DatasetsPage,UploadWizardPage,RuleStudioPage,RunResultsPage,DatasetHistoryPage,SettingsPage}.tsx

## 3 · Application infrastructure
Stack tags Project=DataGuardAI and Environment=EnvironmentName. Parameters EnvironmentName dev/prod default dev, ArtifactsBucketName, CodeVersion (Git SHA), SenderEmail, JwtSecret NoEcho min 32, PandasLayerArn above, LargeFileThresholdMB 10, LogRetentionDays 14.
DataBucket private AES256 versioned, abort multipart after one day, temporary/ seven days, CORS GET HEAD PUT POST and exposed ETag. FrontendBucket private AES256, FrontendBucketPolicy restricted to FrontendDistribution via FrontendOAC, HTTPS redirect, index.html root and 403/404 fallback, PriceClass_200.
MainProcessing, ChunkProcessing, EmailNotification Queue and DLQ each encrypted, three receives, 14-day DLQs. Original visibility 360/660/60 superseded. SesSenderIdentity. Separate ApiHandler, FileCoordinator, DataProcessor, EmailNotifier Role and Function. Memory MB and timeout seconds 512/30, 1024/300, 2048/600, 256/30. S3Key CodeVersion/name.zip. DATA_BUCKET, AWS_REGION_NAME and appropriate MAIN_QUEUE_URL, CHUNK_QUEUE_URL, EMAIL_QUEUE_URL, SES_SENDER_EMAIL, JWT_SECRET, FRONTEND_URL and LARGE_FILE_THRESHOLD_MB. MainQueueMapping, ChunkQueueMapping, EmailQueueMapping batch one with ReportBatchItemFailures. Named log groups. Alarms ApiHandlerErrorsAlarm, DataProcessorErrorsAlarm, MainDLQAlarm, ChunkDLQAlarm.
HttpApi, HttpApiIntegration, health and ANY /api/v1/{proxy+} routes, HttpApiStage $default AutoDeploy throttle 50 burst 25 rate, ApiGatewayInvokePermission. Allow CloudFront and development localhost:5173, GET POST PUT PATCH DELETE OPTIONS, Authorization and Content-Type. Outputs Region, DataBucketName, FrontendBucketName, CloudFrontDistributionId, CloudFrontUrl, ApiBaseUrl, MainQueueUrl, ChunkQueueUrl, EmailQueueUrl, SesSenderEmail.

## 4 · Object and CSV contract
Under app/auth/users.csv and app/metadata/users/<user_id>/ and app/datasets/<user_id>/<dataset_id>/history/ respectively, exact ordered headers follow.

```
users.csv user_id,email,display_name,password_hash,salt,created_at,updated_at,status
datasets.csv dataset_id,dataset_name,dataset_name_normalized,description,schema_policy,notification_email,created_at,updated_at,status,current_schema_version,current_rule_version,last_run_id,last_run_status,last_quality_score
dataset_names.csv dataset_name_normalized,dataset_id,created_at
activity.csv activity_id,timestamp,user_id,dataset_id,run_id,activity_type,description,status
run_history.csv run_id,dataset_id,run_number,created_at,started_at,completed_at,status,source_file_key,source_file_name,file_format,file_size_bytes,row_count,clean_row_count,quarantined_row_count,schema_version,rule_version,quality_score,rules_passed,rules_failed,anomaly_count,notification_status,error_code,error_message
quality_history.csv run_id,dataset_id,created_at,overall_score,completeness_score,validity_score,uniqueness_score,consistency_score,statistical_score,row_count,null_count,duplicate_count,anomaly_count
schema_history.csv schema_version,created_at,schema_file_key,schema_fingerprint,change_summary,approved_by,approval_status
rule_history.csv rule_version,created_at,rule_file_key,rule_count,created_by,change_summary
```

Dataset root schemas/schema_vNNN.json, rules/rules_vNNN.json and runs/<run_id>/{run_manifest.json,source/original.<ext>,profile/data_profile.json,chunks/chunk_<NNNNNN>_{result.json,clean.csv,quarantine.csv},results/{rule_results.csv,column_metrics.csv,anomaly_summary.json,anomaly_samples.csv,clean_records.csv,quarantined_records.csv,quality_certificate.html,final_report.json,notification_sent.json}}.
UTF-8 DictWriter, ISO UTC, IfMatch/IfNoneMatch, five attempts with jitter. Normalized unique email and per-user names with 409 conflicts. 200000 rounds PBKDF2 SHA256 and constant-time verification, HS256 signed 24-hour subject tokens, no client-supplied identity.

## 5 · HTTP contracts
GET /health returns status ok, region ap-south-1 and service dataguard-ai. All below under /api/v1. POST auth/signup {email,password,display_name} 201 and auth/login {email,password} 200 return {token,user}, duplicate 409, invalid 401. Others require Bearer JWT.
- GET me, GET ses/status {sender_email,sender_status,user_email,user_email_status,sandbox_mode,region}, POST ses/verify-email {email}, POST ses/test-email {recipient_email}
- POST datasets, GET datasets?page=1&page_size=20&search=&sort=, GET/PATCH/DELETE datasets/{dataset_id} with latest run, rename and soft archive
- Under datasets/{dataset_id}/ POST uploads/initiate returns PUT link(s), POST uploads/{upload_id}/complete verifies size and returns {run_id,status:QUEUED}, POST uploads/{upload_id}/abort
- GET schema and schema/history, POST schema/approve with optional resume, GET and PUT rules with versions, POST rules/suggestions
- POST runs revalidates stored upload, GET runs?page=1&page_size=20, GET runs/{run_id} with progress, GET runs/{run_id}/results, GET runs/{run_id}/downloads?artifact=clean|quarantine|certificate|report with five-minute presigned GET
- GET dashboard/summary including latest ten runs, GET dashboard/trends?dataset_id=&limit=30

## 6–7 · Analysis and experience
Five formats CSV, JSON array, JSONL, Parquet, XLSX. Browser direct up to 200 MB, single PUT through 10 MB then 10 MB parts. STRICT, COMPATIBLE and FLEXIBLE. Explicit schema approval. CSV chunks 50000 rows, format-safe batches for others. CREATED, UPLOAD_PENDING, QUEUED, PROFILING, SCHEMA_REVIEW_REQUIRED, PROCESSING, AGGREGATING, COMPLETED, COMPLETED_WITH_WARNINGS, FAILED, CANCELLED. Independent consolidated mail.
Rules as enumerated in Migration_Request section 11 (original heading counts 24). Completeness 25, validity 25, uniqueness 20, consistency 15, statistical 15, renormalize evaluated dimensions. Excellent from 90, Good 80, Needs Attention 70, Poor below. IQR 1.5, absolute z >3, absolute modified z >3.5, PSI >0.2, null and row deviations, unseen categories versus prior success. Mark potential anomalies with details. Protected CSV splits and styled certificate.
Full-color neon dashboard with trends, comparisons, search, sort, modals, polling and exports. Theme and components in Migration_Request sections 14–15, dates dd-mm-yyyy. Live SES status, sandbox guidance, optional DNS instructions, verification and test alert controls.

## 8–9 · Workflow and handover
Push to main and workflow_dispatch. Contents read and id-token write. Python 3.12 pytest and Node 20 npm ci and build precede deploy. aws-actions/configure-aws-credentials@v4 assumes AWS_DEPLOY_ROLE_ARN. Validate template, confirm STS and dataguard-ai-artifacts-<account>-ap-south-1. Package four functions, upload under Git SHA. Deploy dataguard-ai-dev with CAPABILITY_NAMED_IAM, SES_SENDER_EMAIL variable and JWT_SECRET secret. Read outputs, build with VITE_API_BASE_URL, sync frontend with --delete, invalidate /* and summarize actual URLs. Provide beginner instructions, tested local build and concise verification summary.
