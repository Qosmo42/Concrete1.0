# Mumbai infrastructure

Use the [owner guide](../DEPLOYMENT_GUIDE.md) for the bootstrap and deployment sequence. Both stacks assert ap-south-1. parameters/dev.json describes nonsecret defaults. The deploy script builds the actual parameter list at runtime.

|Stack|Objects and trust|
|---|---|
|dataguard-ai-bootstrap|Conditional GitHub OIDC provider, versioned private artifact bucket and immutable-write policy, GitHub deployment role, CloudFormation service role|
|dataguard-ai-dev|Versioned DataBucket, FrontendBucket, two policies, CloudFront distribution with OAC and SPA fallbacks, conditional SES sender identity|
|Application compute|Four x86_64 Python 3.12 functions, four roles, managed layer on all four, four log groups, four function-error alarms|
|Application delivery|Three encrypted queues, three encrypted DLQs retained for 14 days, three partial-failure event mappings and three DLQ alarms|
|Application API|HTTP API, proxy integration, GET health and ANY API route, auto-deployed default stage at 25 requests/s with burst 50, invoke permission|

Bootstrap outputs DeploymentRoleArn, ArtifactsBucket and StackServiceRole. App outputs Region, DataBucketName, FrontendBucketName, CloudFrontDistributionId, CloudFrontUrl, ApiBaseUrl, MainQueueUrl, ChunkQueueUrl, EmailQueueUrl and SesSenderEmail. The workflow syncs only the checked website bucket. Data objects are outside that operation.

**Local validation** from the project root after setup

```powershell
.\.venv\Scripts\cfn-lint.exe infra/template.yaml infra/bootstrap.yaml
.\.venv\Scripts\python.exe -m pytest backend/tests/test_workflow.py
```

**Owner only, after AWS login.** Update via a reviewed main commit. Investigate any failed updates in Events. Keep bootstrap intact until the application is fully deleted. After disabling deployment, backing up data, checking queue contents and confirming exclusive ownership, the CLI equivalents for deleting these two stacks are below. Stop on a failed command. Confirm names in the console before deleting. The commands leave retained buckets in the account.

```powershell
aws sts get-caller-identity
aws cloudformation describe-stacks --stack-name dataguard-ai-dev --region ap-south-1 --query 'Stacks[0].Outputs'
aws cloudformation delete-stack --stack-name dataguard-ai-dev --region ap-south-1
aws cloudformation wait stack-delete-complete --stack-name dataguard-ai-dev --region ap-south-1
```

Only for a dedicated bootstrap with no other dependants, after verifying application deletion

```powershell
aws cloudformation delete-stack --stack-name dataguard-ai-bootstrap --region ap-south-1
aws cloudformation wait stack-delete-complete --stack-name dataguard-ai-bootstrap --region ap-south-1
```

Complete the [retained resource checks](../DEPLOYMENT_GUIDE.md#28-safe-teardown). Do not purge shared buckets or providers.
