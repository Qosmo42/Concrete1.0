# DataGuard AI · Your first deployment in Mumbai

**Who should use this guide?** The student who owns the AWS account and the GitHub repository. Steps 1–2 are local. Step 3 uses GitHub. From step 4 you need your own authorized AWS environment. These instructions have had a local rehearsal with simulated cloud commands. No live deployment or SES verification has been performed.

**Stop after step 2 for a classroom demonstration without cloud charges.** Steps 8 and 16 create resources. Public URLs can receive traffic even while your computer is off. A budget sends alerts and cannot guarantee a spending cap. Use synthetic records only. Read step 28 before starting.

## 1. Install the tools

On Windows x64, install [Python 3.12](https://www.python.org/downloads/windows/) with PATH enabled, [Node 20.19.5](https://nodejs.org/dist/v20.19.5/) including npm, [Git](https://git-scm.com/downloads), [GitHub CLI](https://cli.github.com/), [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and Chrome. Use the tested Node pin for this academic reproduction. Review supported versions before long-running operation. Open a new PowerShell window. Extract All into a short writable path. Open the folder containing Start.cmd and run each line separately. Stop on any error.

```powershell
python --version
node --version
npm.cmd --version
git --version
gh --version
aws --version
.\scripts\Setup.cmd
.\scripts\Test.cmd
```

Expect Python 3.12.x, Node v20.19.5 and “PASS local regression”. If Windows uses a different Python, install the Python launcher and 3.12 x64. The setup script tries py -3.12 as a fallback. Setup uses public package registries. No AWS login is needed for this test.

## 2. Rehearse before deploying

Run `.\Start.cmd`. At http://127.0.0.1:8000 register a disposable local account. Follow [the walkthrough with real local screenshots](docs/DEMO_WALKTHROUGH.md). Confirm the split and simulated test message. Stop the server with Ctrl+C. None of your local accounts or files move to the website.

## 3. Prepare a private GitHub repository

Sign in using `gh auth login`. Choose GitHub.com, HTTPS and browser login. Accept Git authentication or run `gh auth setup-git`. In GitHub select **New repository**, choose your own account and the name dataguard-ai. Select **Private**. Leave README, license and ignore-file initialization off. Create it and verify that it is empty. In PowerShell, from the extracted project root, prepare the first commit locally. Use your own Git identity when prompted.

```powershell
$Repo = Read-Host 'Enter the exact GitHub owner/repository'
gh repo view $Repo
git init -b main
git remote add origin "https://github.com/$Repo.git"
git add .
git status --short
```

Check that .github/workflows/deploy.yml is staged and .data, .venv, node_modules, local secrets and private files are absent. If anything looks wrong, stop and fix the staging area. When satisfied run `git commit -m "Prepare DataGuard AI for Mumbai"`. **Keep this commit local until step 16**. An early push to main starts Actions. Keep the same PowerShell window for the remaining commands.

## 4. Prepare your AWS access

Use an account where you have permission to incur charges, create roles and use CloudFront and SES. Enable MFA. Use an approved admin session for bootstrap. Avoid root access for daily operations and never create access keys for GitHub. School lab roles may prohibit IAM, OIDC or CloudFront. Ask the account administrator if these are blocked. A separate demonstration account reduces the impact of mistakes.

## 5. Decide a budget before creating resources

In **Billing and Cost Management → Budgets → Create budget**, choose a cost budget or an available template. Enter a low monthly amount you can afford and an inbox you monitor. Add actual-spend alerts at 50%, 80% and 100% if the selected template permits it. Check the recipient and confirm any subscription email. Review [budget delays and pricing](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) and [estimate service costs](https://calculator.aws/). Check GitHub Actions minutes separately.

Charges can include requests, compute, extra temporary disk, API traffic, alarms, logs, storage of every object version, data transfer, CDN invalidations and email. Start with the small CSV. Limit access to trusted testers, check Billing daily, and set a teardown reminder now.

## 6. Select Mumbai

Choose **Asia Pacific (Mumbai) ap-south-1** in the AWS console. IAM and CloudFront have global consoles. Keep SES, CloudFormation, Lambda, SQS, logs and all buckets in Mumbai. For the commands below, use the [AWS CLI console sign-in procedure](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html) with a current AWS CLI v2. If your college uses IAM Identity Center, use its assigned profile with `aws sso login --profile student` instead.

```powershell
$env:AWS_REGION = 'ap-south-1'
$env:AWS_DEFAULT_REGION = 'ap-south-1'
$env:AWS_PROFILE = 'student'
aws login --profile student
aws sts get-caller-identity
```

Compare the returned Account and Arn with the intended console account. Stop if they differ. Never post this output publicly.

## 7. Identify the GitHub OIDC provider and branch

OIDC lets GitHub obtain a short-lived AWS session. Open **IAM → Identity providers**. Look for token.actions.githubusercontent.com with audience sts.amazonaws.com. If present, copy its full ARN into the prompt below. If absent, press Enter. The bootstrap creates the provider in that case. Do not duplicate an existing provider or remove another project’s audiences.

```powershell
$Provider = Read-Host 'Existing GitHub OIDC provider ARN, or Enter if none'
$Meta = gh api "repos/$Repo" | ConvertFrom-Json
$Subject = 'repo:{0}@{1}/{2}@{3}:ref:refs/heads/main' -f $Meta.owner.login,$Meta.owner.id,$Meta.name,$Meta.id
$Subject
```

Check the displayed owner, IDs, repository and main branch against GitHub. New GitHub.com repositories created after 15 July 2026 use this immutable format. For an older unchanged repository still using traditional claims use `$Subject = "repo:$($Meta.full_name):ref:refs/heads/main"`. Check [GitHub’s subject formats](https://docs.github.com/en/actions/reference/security/oidc) and [AWS federation instructions](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws). Never use a wildcard to get past a trust failure.

## 8. Create the bootstrap stack once

Review [bootstrap.yaml](infra/bootstrap.yaml) before giving it IAM permissions. The account should have no conflicting DataGuardMumbaiStackRole, stack or project bucket. If this project was already bootstrapped, first inspect the existing stack and outputs with its owner. For a new project run the following in PowerShell. This is the first infrastructure change.

```powershell
$Bootstrap = 'dataguard-ai-bootstrap'
$App = 'dataguard-ai-dev'
$params = @("RepositorySubject=$Subject")
if ($Provider) { $params += "ExistingProviderArn=$Provider" }
aws cloudformation validate-template --template-body file://infra/bootstrap.yaml --region ap-south-1
aws cloudformation deploy --stack-name $Bootstrap --template-file infra/bootstrap.yaml --region ap-south-1 --capabilities CAPABILITY_NAMED_IAM --tags Project=DataGuardAI Environment=dev --parameter-overrides $params
aws cloudformation describe-stacks --stack-name $Bootstrap --query 'Stacks[0].Outputs' --output table
```

Wait for CREATE_COMPLETE in CloudFormation. Record DeploymentRoleArn, StackServiceRole and ArtifactsBucket privately. If deploy fails, use the first failed resource in **Events** to find the cause. [AWS CLI deploy reference](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/deploy.html).

## 9. Inspect trust and permissions

In IAM open the role identified by **DeploymentRoleArn**. On Trust relationships confirm the federated provider, sts:AssumeRoleWithWebIdentity, exact audience sts.amazonaws.com and exact subject from step 7. Only the trusted main branch should match. Its permissions include publishing code and site files, invoking CloudFormation and passing DataGuardMumbaiStackRole to that service. CloudFormation uses the separate service role to manage the app. The four runtime roles belong to Lambda. Never put a runtime or service role ARN in GitHub. Restrict repository write access, require reviews where supported and examine changes to infrastructure and Actions before merging.

## 10. Check the artifact bucket

In S3 open **ArtifactsBucket** from the outputs. Its name follows dataguard-ai-artifacts-ACCOUNT-ap-south-1 with your account number in place of ACCOUNT. Confirm Mumbai, Block all public access, encryption and versioning Enabled. Keep this bucket private. A name conflict requires investigation. The workflow refuses a missing, incorrectly owned or unversioned bucket. Code lands under a 40-character commit prefix. Never edit an existing release key.

## 11. Add the role variable

In the repository open **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name it `AWS_DEPLOY_ROLE_ARN` and paste the DeploymentRoleArn value from bootstrap. Save without quotes.

## 12. Add the sender variable

Create `SES_SENDER_EMAIL` in the same Variables tab. Use a single lower-case mailbox you control. Omit display names and surrounding spaces. This is the fixed sender for everyone in the application.

## 13. Generate the JWT signing key privately

Confirm `gh repo view $Repo` points to your own private repository. The next command pipes a fresh 48-byte random value directly into a GitHub repository secret without displaying it.

```powershell
.\.venv\Scripts\python.exe -c "import secrets,sys; sys.stdout.write(secrets.token_hex(48))" | gh secret set JWT_SECRET --repo $Repo
gh secret list --repo $Repo
gh variable list --repo $Repo
```

Confirm the secret **name** appears and both repository variables exist. Keep the value out of shell history, screenshots, Git and VITE variables. Rotating it invalidates existing sessions on redeployment. [GitHub secret instructions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets).

## 14. Verify the sender in SES

Open **Amazon SES → Configuration → Verified identities** in Mumbai. If the exact email is already verified, reuse it. Otherwise select **Create identity → Email address**, enter the exact sender and create. Open the mailbox, verify using the link and refresh SES until the address shows Verified. Check spam and region if it does not. The workflow leaves CreateSenderIdentity=false so the stack does not claim the identity you just created. [Creating SES identities](https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html).

## 15. Check sandbox restrictions

In the SES account dashboard inspect sending status and sandbox access. In the sandbox verify recipients too, either by the same console procedure or the application’s verification action later. For a simple demonstration use your own verified mailbox. The app checks both addresses even with production access. If broader sending becomes necessary, review [SES production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). For a domain, use the DNS records SES supplies for DKIM, configure SPF for the chosen mail-from domain and review DMARC alignment with your DNS administrator.

## 16. Publish only when ready to incur charges

Check the account, region, private repository, costs, verified sender and three GitHub settings again. In repository Settings → Actions, ensure the required actions and OIDC tokens are permitted. This command uploads your committed source and starts deployment.

```powershell
git remote -v
git status
git push -u origin main
```

## 17. Monitor GitHub Actions

Open **Actions → DataGuard Mumbai → latest run**. The test job installs Python and Node dependencies, runs pytest, lints both templates, checks the ZIPs and builds React. The deploy job runs only on main after success. It assumes the configured role, validates the template, checks the real managed layer and uploads the four ZIPs. Wait for each step. For a retry after correcting settings use **Run workflow → main**. Do not expose logs containing personal details.

## 18. Watch CloudFormation

In Mumbai open **CloudFormation → Stacks → dataguard-ai-dev → Events**. CloudFront may take several minutes. Wait for CREATE_COMPLETE or UPDATE_COMPLETE and for the GitHub job to finish. A healthy stack can still have an unfinished frontend upload. On a rollback inspect the earliest failed event.

## 19. Record the website and API

Copy CloudFrontUrl and ApiBaseUrl from Outputs or the Actions summary. Also save the distribution ID and both bucket names for cleanup. The workflow builds with VITE_API_BASE_URL, checks the physical FrontendBucket, syncs compiled website files there and requests a CloudFront invalidation. Use CloudFront’s HTTPS link. A direct private S3 URL should deny anonymous access. [Origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html).

```powershell
aws cloudformation describe-stacks --stack-name $App --query 'Stacks[0].Outputs' --output table
$Api = aws cloudformation describe-stacks --stack-name $App --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text
Invoke-RestMethod "$Api/health"
```

Check status ok, region ap-south-1 and service dataguard-ai. The website build reads the API URL at build time. Never put signing keys in the frontend.

## 20. Sign up and log in

Open CloudFrontUrl. Register with your controlled email and a unique password. Log out and log back in. Refresh the protected page. Verify that the local simulation label is absent. If the label appears stop and check the URL and deployment configuration.

## 21. Try a small file

Select **New dataset**, enter Sales ledger, select **Upload** and choose backend/sample_data/sales_with_anomalies.csv. Choose **Upload and profile**. Verify in the browser’s Network panel that file PUT goes directly to S3. Do not share signed links.

## 22. Approve and save rules

Inspect the inferred columns. Approve the schema and add unique on id, email_format on email, numeric_range on amount from 0 to 500. Save only these three rules. [Local screenshots](docs/DEMO_WALKTHROUGH.md) illustrate the same buttons.

## 23. Watch asynchronous work

Select **Run validation**. Wait for a completed state with warnings. A small job can finish between two polls. For a stuck run inspect the run ID, the main queue, CloudWatch logs and the corresponding DLQ. Test multipart with a synthetic file just above 10,000,000 bytes only after checking cost. Inspect chunk processing and aggregation. Avoid starting with the largest benchmark.

## 24. Verify downloads

Download clean CSV, quarantine CSV, HTML certificate and JSON report. Confirm 116 clean and 4 quarantined records, reasons, matching run IDs and version fields. A link expires after five minutes. Request a new link if needed.

## 25. Check real notifications

Open **Settings**, inspect sender, user, region, sending access and sandbox badge. Request verification for your own mailbox if needed, follow the received link, then refresh. Select **Send Test Alert** once and check your inbox. Enable notifications for both the account and dataset and run a second validation. Check the notification status and actual mailbox separately. Service acceptance cannot prove final delivery. Keep a redacted record of these checks.

## 26. Troubleshoot one layer at a time

Read [TROUBLESHOOTING](TROUBLESHOOTING.md). Start with the first failed job or stack resource. Confirm repository subject, API health, website origin, exact layer ARN and SES region. Never grant broad administrator access, make a bucket public or publish a secret to resolve an error.

## 27. Update and roll back

Use a reviewed commit on main to deploy changes. Observe GitHub and CloudFormation until both finish. Keep an earlier working commit and back up important data first. A failed update normally rolls back the stack. Wait for UPDATE_ROLLBACK_COMPLETE. For a bad successful update, revert the offending commit in Git, review the resulting diff and push the correction. A new SHA republishes both code and frontend. Stack rollback does not reverse user data, sent mail or a partial website sync. If first creation ends in ROLLBACK_COMPLETE, record retained resources and resolve the cause before deleting that failed application stack and retrying.

## 28. Safe teardown

1. Disable this repository’s deployment workflow and stop further writes. Confirm the account with `aws sts get-caller-identity`. Check both stacks in Mumbai. Record physical bucket names, distribution ID and SES identity. Back up needed source data, results and versions securely. Wait for active work and inspect all six queues. Deleting a queue discards messages.
2. In CloudFormation select **dataguard-ai-dev** only. Review resources and choose Delete when you are sure. Wait until deletion completes. Keep the bootstrap service role until this succeeds. Check CloudFront distribution removal. Investigate DELETE_FAILED before proceeding.
3. Delete **dataguard-ai-bootstrap** only if dedicated to this project and no longer needed. The data, frontend and artifacts buckets have Retain policies. A newly created OIDC provider is retained too. A pre-existing provider was never owned by this stack.
4. Retained objects, prior versions and incomplete uploads can continue to cost money. Open S3 and compare each exact bucket name with your saved outputs. Only after confirming backups and exclusive ownership, choose **Empty** and confirm the bucket name. Check versions, delete markers and incomplete multipart uploads. Then delete that empty bucket. Repeat individually for the other dedicated buckets. [Emptying versioned buckets](https://docs.aws.amazon.com/AmazonS3/latest/userguide/empty-bucket.html).
5. Remove the sender identity or retained OIDC provider only when no other application relies on them. Remove the deployment variables and JWT_SECRET in GitHub. Review remaining logs, alarms and Billing over subsequent days. Keep the spending alerts until charges have settled. Never delete shared roles, identities or buckets.
