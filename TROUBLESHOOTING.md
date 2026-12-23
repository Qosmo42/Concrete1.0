# Troubleshooting by symptom

|Symptom|First checks and recovery|
|---|---|
|Setup exits early|Run from PowerShell in the extracted folder so messages remain visible. Check Python 3.12 x64, Node v20.19.5, internet access to PyPI and npm, write permissions and free disk. Use a short path. If a previous environment used another Python, start with a fresh extraction.|
|npm warns about esbuild install scripts|Read the npm warning. Verify the lockfile and run the production build. The tested installation completed despite this warning. Avoid globally permitting unknown scripts.|
|Blank page or old frontend|Use Start.cmd and port 8000 after setup. Press Ctrl+F5. Rerun npm.cmd --prefix frontend run build. Clear an unintended VITE_API_BASE_URL for local testing.|
|Address in use|Close the previous project window with Ctrl+C. For the demo only set `$env:DG_PORT='8001'` before Start.cmd. The Chrome test needs its own free 8137.|
|Browser job fails|Install Chrome, stop conflicting test servers and check build/browser. Three JSONDecodeError messages with message_id retry are deliberate malformed SQS smoke events. Look for subsequent PASS lines.|
|Invalid login or 429|Use the same local directory or website you registered on. Sign in again after token expiry. Wait for the throttle window. A new isolated demonstration is available via scripts/Fresh-demo.cmd.|
|Duplicate or stale version|Reload the catalog, check case and whitespace, and review the active version before resubmitting. Another writer may have succeeded.|
|FAILED after upload|Check UTF-8, extension, sheet and header, duplicate headings, blank or malformed rows, formulas, size and resource limits. Try a sample file. An accepted upload still needs content validation.|
|Upload 403, missing ETag or expiry|Check the computer clock, browser origin, exact distribution URL, request size, conditional PUT header, bucket CORS and versioning. Try a fresh upload. Keep bucket access private.|
|Stuck on schema review|Approve the profile, save at least one rule and run validation. The review pause waits for a user decision.|
|Action fails to assume role|Confirm main, exact GitHub subject including numeric IDs, audience sts.amazonaws.com, repository variable, provider and id-token permission. Check organization restrictions.|
|Bootstrap name conflict|Inspect existing stacks, provider, bucket owner and named service role. Reuse the correct provider ARN. Do not remove shared identities.|
|Stack fails or ZIP fails to load|Find the first CREATE_FAILED or UPDATE_FAILED event. Check service-role restrictions, artifact prefix, layer availability, combined size, x86_64, Python 3.12 and handler.lambda_handler. Check the Lambda log group. A managed SDK must support conditional writes.|
|Website denies access|Wait for distribution deployment and invalidation. Check site sync, OAC policy and index.html in FrontendBucket. Direct S3 access is intentionally restricted.|
|API works locally only|Check the deployed /health endpoint, VITE_API_BASE_URL during the final build, API CORS and the API function’s CloudWatch log group.|
|QUEUED or PROCESSING persists|Check function logs, SQS oldest-message age, event mappings, DLQs and run manifest. Wait for visibility timeout. Redrive only after fixing the cause and confirming ownership and state. Never fabricate completion by editing a history CSV.|
|No email|Check region, account sending status, both SES addresses, sandbox, user and dataset preferences, spam, cooldown and email queue. After an ambiguous timeout verify receipt before resending. Local outbox files never reach an inbox.|
|Bills after deletion|Review retained bucket versions, uploads, logs, alarms and remaining stacks in Billing. Cost reports can lag. Follow step 28 of the owner guide.|
