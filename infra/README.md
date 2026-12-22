# Fog Mode — AWS infrastructure

Everything Fog Mode needs to run on AWS, sized to stay inside free tiers for a
hackathon demo. One SAM template (`infra/template.yaml`), one deploy config
(`infra/samconfig.toml`), one Lambda bundler (`scripts/build-lambda.ps1`) and
one deploy helper (`scripts/deploy.ps1`).

- **Backend:** Python 3.12 + uv + FastAPI on Lambda (Mangum), arm64, 256 MB.
- **Frontend:** Next.js static export (`web-next\out\`) in a private S3 bucket,
  served by CloudFront (OAC, default `*.cloudfront.net` domain).

Target region: **ap-south-1 (Mumbai)**. Templates only land artifacts in the
deploy region (the S3 bucket `--resolve-s3` creates is the one exception; the
CloudFront distribution is global). Delete the artifact bucket after the event
if you want a clean account.

---

## Architecture

```
  browser ──https──► ┌──────────────────────────────────────────────────────┐
                     │ CloudFront  WebDistribution  (global default domain) │
                     │  PriceClass_200, HTTP/2+3, IPv6, redirect-to-https   │
                     │  CachingOptimized, 403/404 -> /404.html (status 404) │
                     │  WebUrlRewrite: /demo[/] -> /demo/index.html         │
                     └───────────────────────────┬──────────────────────────┘
                                                 │ OAC (sigv4, s3:GetObject)
                                                 ▼
                     ┌──────────────────────────────────────────────────────┐
                     │ WebBucket (S3, private, SSE-S3)                      │
                     │  Next.js static export: index.html, demo/,           │
                     │  how-it-works/, honesty/, scenarios/<id>/, 404.html, │
                     │  sitemap.xml, robots.txt, _next/*                    │
                     └──────────────────────────────────────────────────────┘

  browser (fetch to NEXT_PUBLIC_API_BASE baked into the static build)
        │
        ▼
  ┌──────────────────────────────────────────────┐
  │ HTTP API  FogModeHttpApi  ($default stage)   │
  │ throttling: burst 50 / rate 25 per second    │
  └───────────────────────┬──────────────────────┘
                          │ payload v2 (all routes incl. OPTIONS /{proxy+})
                          ▼
              ┌──────────────────────────────┐   SNS Publish   ┌──────────────┐
              │ ApiFunction   python3.12     │────────────────►│ AlertTopic   │──► email
              │ app.api.lambda_handler       │                 │ (email only) │
              │ FastAPI + Mangum (+ CORS)    │                 └──────────────┘
              └───────────────┬──────────────┘                          ▲
                              │ read/write                              │ SNS Publish
                              ▼                                         │
  EventBridge Scheduler ──►  ┌──────────────────────────────┐           │
  EvaluateSchedule           │ EvaluateWorkerFunction       │───────────┘
  rate(1 minute), input      │ app.worker.evaluate.handler  │── async failure ──► EvaluateDLQ (SQS)
  {"source":"scheduler"}     └───────────────┬──────────────┘
  (Condition: HasScheduler)                  │ read/write + GSI1 query
                                             ▼
              ┌──────────────────────────────────────────────────────┐
              │ FogModeTable (DynamoDB, on-demand)                   │
              │  PK / SK  +  GSI1 (GSI1PK, GSI1SK)                   │
              │  TRIP#<id>/META | MEM | DEC#<seq>                    │
              │  FEED#<train>#<startDate>/<observedAt>               │
              │  STN#<code>/PARAM                                    │
              └──────────────────────────────────────────────────────┘

              ┌──────────────────────────────┐
              │ AlertFunction  python3.12    │── SNS Publish ──► AlertTopic
              │ app.worker.alert.handler     │── async failure ──► EvaluateDLQ (SQS)
              └──────────────────────────────┘   (DynamoDB read, no public URL)

  All three Lambdas -> CloudWatch log groups /aws/lambda/<stack>-{api,evaluate,alert}
  (7-day retention, set via LoggingConfig.LogGroup + DependsOn).
```

### Service → job table

| Service / resource | Logical ID | Job | Cost profile |
|---|---|---|---|
| S3 static site bucket (private) | `WebBucket` | Holds the Next.js static export (`web-next\out\`): HTML pages, `404.html`, `sitemap.xml`, `robots.txt`, `_next\` assets. No website hosting config, no public access, SSE-S3 (AES256), ACLs disabled (`BucketOwnerEnforced`). `DeletionPolicy: Delete`. | S3 free tier (new accounts, 12 months): 5 GB standard storage + 20,000 GET + 2,000 PUT/month. The export is a few MB and only CloudFront reads it; S3 → CloudFront transfer is free. No versioning, no logging bucket, no lifecycle rules. |
| CloudFront distribution + OAC + bucket policy + rewrite function | `WebDistribution`, `WebOriginAccessControl`, `WebBucketPolicy`, `WebUrlRewrite` | CDN in front of `WebBucket`. OAC signs origin requests with sigv4; the bucket policy allows `cloudfront.amazonaws.com` `s3:GetObject` only for this distribution's ARN (`AWS:SourceArn`). `DefaultRootObject: index.html`, HTTP/2+3, IPv6, `redirect-to-https`, `Compress: true`, managed cache policy `CachingOptimized` (`658327ea-f89d-4fab-a63d-7e88639e58f6`), GET/HEAD only, 403/404 → `/404.html` with status 404 and `ErrorCachingMinTTL: 0`. `WebUrlRewrite` is a viewer-request CloudFront Function (`cloudfront-js-2.0`, `AutoPublish: true`) that rewrites directory URIs to `index.html` because the S3 REST origin behind OAC does not resolve index documents (`/demo/` and `/demo` → `/demo/index.html`; paths whose last segment has a dot are untouched). `WebPriceClass` controls `PriceClass` (default `PriceClass_200`). Uses the default `*.cloudfront.net` domain/cert. | CloudFront always-free tier: 1 TB data transfer out + 10M HTTPS requests + 1,000 invalidation paths/month, plus 2M CloudFront Function invocations/month. A static demo site is a few MB, so traffic (and one rewrite invocation per viewer request) is far inside that. No WAF, no custom domain/ACM cert, no Lambda@Edge, no standard logging. |
| DynamoDB table (on-demand, PK/SK, GSI1) | `FogModeTable` | Single table: trips (`TRIP#<id>/META`, `MEM`, `DEC#<seq>`), feed cache (`FEED#<train>#<startDate>/<observedAt>`), station params (`STN#<code>/PARAM`). GSI1 (`GSI1PK`/`GSI1SK`) finds due trips by `dueAt`. | On-demand: no charge when idle. Free tier 25 GB storage + 25 WCU/25 RCU equivalent of on-demand requests. No PITR (paid feature, off on purpose). |
| HTTP API | `FogModeHttpApi` | Public API, explicit `/api/*` routes + `OPTIONS /{proxy+}` preflight, all → `ApiFunction`. Default throttle burst 50 / rate 25. | 1M requests/month free for 12 months; no REST API, no authorizer, no access logging. |
| Lambda `ApiFunction` | `ApiFunction` | Python 3.12, FastAPI app via Mangum (`app.api.lambda_handler.handler`): serves every `/api/*` route, validates input, writes trips, returns CORS headers itself (including OPTIONS). | arm64, 256 MB, 10 s timeout. 400,000 GB-s + 1M requests/month free (always-free tier). |
| Lambda `EvaluateWorkerFunction` | `EvaluateWorkerFunction` | Python 3.12 (`app.worker.evaluate.handler`). Runs every minute (scheduler) and on demand: query due trips via GSI1 → adapters → risk engine → conditional write → alert on transitions → reschedule. | arm64, 256 MB, 30 s timeout. 1-minute cadence is ~43,200 invocations/month at ~0.2–0.5 s each: well inside always-free. |
| Lambda `AlertFunction` | `AlertFunction` | Python 3.12 (`app.worker.alert.handler`). Async alert fan-out / SNS publish helper. No function URL, not reachable from the internet. | Same free tier as above; idle unless invoked. |
| EventBridge Scheduler | `EvaluateSchedule` + `SchedulerRole` | `rate(1 minute)`, flexible time window OFF, input `{"source":"scheduler"}` → `EvaluateWorkerFunction` only. Role trusts `scheduler.amazonaws.com` scoped to this account and allows `lambda:InvokeFunction` on that one function. | Scheduler: 14M invocations/month free (Lambda targets are not billed as scheduler invocations). |
| SNS topic + optional email subscription | `AlertTopic`, `AlertEmailSubscription` | Delivers transition alerts by email. Subscription only exists when `AlertEmail` is non-empty. | 1,000 email notifications/month free; 1M publish requests/month free. |
| SQS dead-letter queue | `EvaluateDLQ` | Receives async invocations that still fail after Lambda's 2 retries (via `AWS::Lambda::EventInvokeConfig` on both workers). 14-day retention. | Always free (1M requests/month). No queue policy needed: only the Lambda role writes to it. |
| CloudWatch log groups | `LogGroupApi`, `LogGroupEvaluate`, `LogGroupAlert` | `/aws/lambda/<stack>-api`, `-evaluate`, `-alert`, each with `RetentionInDays: 7` and set as `LoggingConfig.LogGroup` on its function. | 5 GB ingest/month free; 7-day retention stops unbounded growth. No X-Ray. |
| IAM roles | auto-created by SAM per function | One role per function: DynamoDB actions on the table + `index/*`, `sns:Publish` on `AlertTopic`, `sqs:SendMessage` on `EvaluateDLQ`, logs on its own log group. | Free. |

**Deliberately not included:** VPC/NAT, X-Ray, Cognito (public no-sign-in
demo, capability tokens only), Bedrock, Provisioned Concurrency, RDS, SMS,
PITR, REST API, WAF, one-off per-trip schedules, CloudWatch alarms/dashboard,
custom domain/ACM certificate, CloudFront access logging, S3 versioning.

---

## Design decisions (what to know before changing the template)

- **CORS is handled by the FastAPI app, not by API Gateway.** The HTTP API has
  no `CorsConfiguration`. Preflight requests hit the explicit
  `OPTIONS /{proxy+}` route, which goes to `ApiFunction` like every other
  route; FastAPI's CORS middleware reads `ALLOWED_ORIGINS` and answers `OPTIONS`
  with `204` and echoes `Access-Control-Allow-Origin` only when the request
  `Origin` is listed (or answers `*` when `ALLOWED_ORIGINS=*`). Every
  non-OPTIONS response also needs the CORS headers. There is no separate
  `CorsOrigins` parameter: one value, `AllowedOrigins`, feeds `ALLOWED_ORIGINS`
  and nothing else. The browser `Origin` of the static site is
  `https://<distribution>.cloudfront.net`, so tighten `AllowedOrigins` to that
  value (or a comma-separated list) after the first deploy.
- **One error path for the workers:** `AWS::Lambda::EventInvokeConfig`
  (`OnFailure` → `EvaluateDLQ`, `MaximumRetryAttempts: 2`,
  `MaximumEventAgeInSeconds: 3600`) on both `EvaluateWorkerFunction` and
  `AlertFunction`. Their roles carry `sqs:SendMessage` on the queue — Lambda
  needs that permission to deliver to a destination. Scheduler itself has no
  DLQ config; its 2 retries feed the same Lambda async path. Because Scheduler
  retries *and* Lambda retries *and* the 1-minute cadence can overlap, handlers
  **must stay idempotent** (conditional write on `evidenceSeq`, transition-only
  SNS publish).
- **No `lambda:InvokeFunction` for `ApiFunction`.** The replay path
  (`POST /api/trips/{id}/replay`) runs the evaluation in-process in the API
  Lambda (import the same modules) or just writes state for the next sweep;
  it must not call `EvaluateWorkerFunction` via the Lambda API.
- **No one-off schedules.** PLAN.md mentions a one-off schedule per trip at
  creation time. This template does not grant `scheduler:CreateSchedule` or
  create a second scheduler role, so due trips are driven purely by the
  1-minute `EvaluateSchedule` sweep over GSI1 (`dueAt`, `nextCheckAt`).
  Adding one-off schedules needs an extra execution role + `iam:PassRole`.
- **Email only, no SMS.** SNS SMS in India requires TRAI DLT registration
  (sender/template whitelisting) and is billed per message; email is free
  within 1,000/month and needs only a click on the confirmation link.
- **No region parameter.** The deploy region comes from
  `sam deploy --region` / `samconfig.toml`. arn:aws: partitions are not
  hardcoded anywhere. CloudFront and its OAC are global resources; the bucket
  and Lambda functions land in the deploy region.
- **Deletion policies are `Delete`** (and `UpdateReplacePolicy: Delete`) on the
  table and the web bucket so `sam delete` leaves nothing behind. Use `Retain`
  if the table ever holds real trips. CloudFormation cannot delete a non-empty
  S3 bucket: empty `WebBucket` before `sam delete` (see below).
- **Log groups are created by the template** (`/aws/lambda/<stack>-api` etc.)
  and referenced from `LoggingConfig.LogGroup`; the functions `DependsOn`
  their log group so it exists before first invocation.
- **Bundling is ours, not SAM's.** `CodeUri: ../dist-lambda` (relative to
  `infra/`), no `Metadata: BuildMethod`, so `sam build` is not part of the
  flow. `scripts/build-lambda.ps1` produces the exact layout (see below);
  handlers are `app.api.lambda_handler.handler`,
  `app.worker.evaluate.handler`, `app.worker.alert.handler`. The folder
  contents (not the folder itself) are zipped at the bundle root.

### Lambda bundle layout and build (`scripts/build-lambda.ps1`)

```
dist-lambda\
  app\__init__.py
  app\api\lambda_handler.py      -> handler  app.api.lambda_handler.handler  (Mangum(app))
  app\worker\evaluate.py         -> handler  app.worker.evaluate.handler    (def handler(event, context))
  app\worker\alert.py            -> handler  app.worker.alert.handler       (def handler(event, context))
  fixtures\                      (JSON fixtures read by app/fixtures.py from /var/task/fixtures: fog-prior.json, timetable.json, platform-change.json, scenarios\*.json, ...)
  <third-party packages>         (fastapi, mangum, pydantic, httpx, ... installed at the bundle root)
```

`fixtures\` must ship in the bundle because the engine reads `fog-prior.json`,
`timetable.json`, `platform-change.json` and `scenarios\*.json` at import/runtime
via `app/fixtures.py`, which resolves paths relative to the package root.

Built from the repo root (`pyproject.toml`, `uv.lock`, `app\`, `fixtures\` must exist):

```powershell
.\scripts\build-lambda.ps1
```

What it runs (flags verified with **uv 0.12.0** on Windows):

```powershell
uv export --frozen --no-dev --no-emit-project --no-hashes --prune boto3 --prune botocore -o dist-lambda\requirements.txt
uv pip install --target dist-lambda --python-platform aarch64-unknown-linux-gnu --python-version 3.12 --only-binary :all: -r dist-lambda\requirements.txt
```

- `--frozen` means `uv.lock` is authoritative: run `uv lock` after editing
  `pyproject.toml` and commit `uv.lock`.
- `--python-platform aarch64-unknown-linux-gnu --python-version 3.12` selects
  Linux arm64 manylinux wheels for the `python3.12` Lambda runtime, and
  `--only-binary :all:` refuses source builds so nothing host-compiled can
  sneak in. If a dependency lacks an aarch64/3.12 wheel the build fails loudly.
- **boto3 / botocore are excluded on purpose.** The `python3.12` Lambda runtime
  already provides them, and botocore alone is tens of MB unzipped. The
  installed uv (0.12.0) has no `--no-install-package` flag on `uv pip install`,
  so the script prunes `boto3` and `botocore` (and their exclusive transitive
  deps) at export time with `uv export --prune`. If `dist-lambda` ever
  approaches Lambda's limits (250 MB unzipped; 50 MB zipped for direct upload),
  check for another large dependency before reaching for anything else.
- The script copies `app\` and `fixtures\` (minus `__pycache__`/`.pyc`),
  deletes the temporary `requirements.txt`, checks the three entry files and
  the required fixture JSONs exist and prints the total unzipped size.

---

## Runtime & handlers

| Function | Runtime | Arch / memory / timeout | Handler | Entry module |
|---|---|---|---|---|
| `ApiFunction` | `python3.12` | arm64, 256 MB, 10 s | `app.api.lambda_handler.handler` | `app/api/lambda_handler.py` — `handler = Mangum(app)` wrapping the FastAPI `app` in `app/main.py` |
| `EvaluateWorkerFunction` | `python3.12` | arm64, 256 MB, 30 s | `app.worker.evaluate.handler` | `app/worker/evaluate.py` — `def handler(event, context)` |
| `AlertFunction` | `python3.12` | arm64, 256 MB, 30 s | `app.worker.alert.handler` | `app/worker/alert.py` — `def handler(event, context)` |

Runtime/arch/memory/tags come from `Globals.Function`; only the handler strings
differ per function.

### Handler contract (for backend authors)

- **API (`app.api.lambda_handler.handler`):** API Gateway **HTTP API payload
  format 2.0** → FastAPI via Mangum. `event.requestContext.http.method`,
  `event.rawPath`, `event.pathParameters`, `event.queryStringParameters`,
  `event.headers`, `event.body` are translated by Mangum; responses are normal
  FastAPI `JSONResponse`s (`statusCode`, `headers`, `body`). The app must
  answer CORS preflight itself (FastAPI `CORSMiddleware` driven by
  `ALLOWED_ORIGINS`).
- Routes (all to `ApiFunction` via explicit `HttpApi` events in the template):

  | Method | Path | Notes |
  |---|---|---|
  | GET | `/api/health` | no auth |
  | GET | `/api/meta` | provenance, honesty, limits |
  | GET | `/api/demo` | 3 server-side presets |
  | POST | `/api/trips` | body: trip JSON; 201 + capability token; 422 `{field, code}` on validation failure |
  | GET | `/api/trips/{id}?token=` | capability token in query string |
  | DELETE | `/api/trips/{id}?token=` | capability token in query string |
  | GET | `/api/trips/{id}/decision` | current decision JSON |
  | GET | `/api/trips/{id}/timeline` | decision timeline |
  | POST | `/api/trips/{id}/replay` | body `{ scenario, speed }` |
  | OPTIONS | `/{proxy+}` | CORS preflight, answered by the FastAPI app |

  Unknown API routes/methods get API Gateway's own 404/405 with no CORS headers
  unless FastAPI/Mangum answers them; the web app should not rely on API
  Gateway error bodies.
- **Evaluate worker:** scheduler event body `{"source":"scheduler"}` →
  `EvaluateWorkerFunction`; also invoked asynchronously on demand. Same Python
  package as the API (shared engine/adapters/logic), so keep imports free of
  API-only startup costs.
- **Alert worker:** `AlertFunction` has no trigger in this template; invoke it
  from the console or tests when you need async fan-out. Both workers are
  idempotent on retries.
- **boto3/botocore are not in the zip** — they come from the Lambda runtime.
  Do not pin/vendor them in the bundle; `uv run` locally still installs them
  from the project dependencies.

### Environment variables (all three functions)

| Variable | Source | Meaning |
|---|---|---|
| `TABLE_NAME` | `!Ref FogModeTable` (name from parameter `TableName`) | DynamoDB single table |
| `SNS_TOPIC_ARN` | `!Ref AlertTopic` | topic for transition alerts |
| `ALLOWED_ORIGINS` | parameter `AllowedOrigins` (default `*`) | comma-separated origin allow-list for CORS headers |
| `FOGMODE_ENV` | parameter `Environment` (default `prod`) | e.g. `prod`, `demo`, `dev` |
| `EVAL_LOOKAHEAD_MIN` | parameter `EvalLookaheadMin` (default `180`, range 15–720) | start evaluating this many minutes before departure |
| `RAILRADAR_KEY` | parameter `RailradarKey` (`NoEcho`, default `""`) | live adapter key; empty = replay/timetable only |

CloudFormation parameters: `Environment`, `TableName`, `AlertEmail`,
`AllowedOrigins`, `RailradarKey`, `EvalLookaheadMin`, `EnableScheduler`,
`WebPriceClass` (`PriceClass_100|PriceClass_200|PriceClass_All`, default
`PriceClass_200`).

Stack outputs: `ApiUrl`, `TableName`, `AlertTopicArn`, `EvaluateFunctionName`,
`ApiFunctionName`, `EvaluateDlqUrl`, `ScheduleName` (only when the scheduler is
enabled), `WebBucketName`, `WebDistributionId`, `WebUrl`.

---

## Static web frontend (Next.js export on S3 + CloudFront)

- `web-next\` is a Next.js app with `output: 'export'`. `npm run build` emits
  `web-next\out\` (`index.html`, `demo/index.html`, `how-it-works/index.html`,
  `honesty/index.html`, `scenarios/<id>/index.html`, `404.html`,
  `sitemap.xml`, `robots.txt`, `_next\` assets).
- **Build-time configuration:** the app reads `NEXT_PUBLIC_API_BASE` (falls
  back to embedded mock data when empty) and `NEXT_PUBLIC_SITE_URL`. Next.js
  inlines `NEXT_PUBLIC_*` into the static files at build time, so
  `deploy.ps1` sets both **after** the stack outputs exist (`ApiUrl`, `WebUrl`)
  and before `npm run build`. Changing the API URL or site URL means rebuilding
  and re-uploading the site. `-SiteUrl` overrides `NEXT_PUBLIC_SITE_URL` (for
  example when a custom domain is attached later).
- **Private bucket + OAC:** `WebBucket` has Block Public Access on all four
  flags, SSE-S3 encryption, ACLs disabled and no website configuration. Only
  `WebBucketPolicy` lets `cloudfront.amazonaws.com` call `s3:GetObject` on
  `arn:aws:s3:::${WebBucket}/*`, and only when `AWS:SourceArn` equals this
  distribution's ARN. `WebDistribution` points at the bucket's regional domain
  with `OriginAccessControlId` → `WebOriginAccessControl` (`SigningBehavior:
  always`, `SigningProtocol: sigv4`, `OriginAccessControlOriginType: s3`), with
  an empty `S3OriginConfig` (no origin access identity).
- **Caching:** managed cache policy `CachingOptimized`
  (`658327ea-f89d-4fab-a63d-7e88639e58f6`), GET/HEAD only, compression on,
  `redirect-to-https`. HTML is cached with CloudFront's default TTL, so every
  deploy must invalidate `/*` (deploy.ps1 does it; one path counts against the
  1,000 free invalidation paths/month). `_next/static/*` files are
  content-hashed and safe to cache.
- **404 handling:** with no S3 website endpoint, missing keys surface as 403
  (or 404), so `CustomErrorResponses` maps both 403 and 404 to `/404.html` with
  HTTP status 404 and `ErrorCachingMinTTL: 0`.
- **Directory URIs — `WebUrlRewrite` CloudFront Function:** the bucket is
  private behind OAC, so CloudFront must use the S3 REST endpoint, and that
  endpoint does not resolve directory index documents (unlike the S3 website
  endpoint). Next.js static export with `trailingSlash: true` emits
  `demo/index.html`, `how-it-works/index.html`, `honesty/index.html`,
  `scenarios/<id>/index.html`, so a raw request for `/demo/` would otherwise
  look up the key `demo/` and hit the 404 page. `WebUrlRewrite`
  (`AWS::CloudFront::Function`, `cloudfront-js-2.0`, `AutoPublish: true`,
  attached as a `viewer-request` `FunctionAssociations` on the default cache
  behavior) fixes this before the origin lookup:
  - URI ends with `/` (e.g. `/demo/`, `/`): append `index.html` →
    `/demo/index.html`, `/index.html`.
  - Last path segment contains no `.` (e.g. `/demo`, `/scenarios/<id>`): append
    `/index.html` → `/demo/index.html`, `/scenarios/<id>/index.html`.
  - Last segment contains a dot (e.g. `_next/static/chunks/app-abc123.js`,
    `sitemap.xml`, `robots.txt`, `favicon.ico`, `404.html`): untouched.
  - `DefaultRootObject: index.html` still handles the bare `/` (the function
    also maps `/` → `/index.html`). CloudFront Functions include 2M invocations
    per month on the free tier; one invocation per viewer request is far inside
    that for a demo site, and the function has no network/CPU cost beyond the
    free allowance. The function name is `fogmode-url-rewrite-<stack-name>`
    (must be unique per account). If the app ever drops `trailingSlash` or
    changes its export layout, revisit this function first.
- **Custom domain later (optional):** request/validate an ACM certificate in
  **us-east-1** (CloudFront only accepts us-east-1 certs), then add
  `Aliases` + `ViewerCertificate` (`AcmCertificateArn`, `SslSupportMethod:
  sni-only`, `MinimumProtocolVersion: TLSv1.2_2021`) to `WebDistribution` and a
  DNS record (Route 53 alias or your DNS provider's CNAME) pointing at
  `WebDistribution.DomainName`. Out of the box the site uses the default
  `https://<distribution>.cloudfront.net` domain and CloudFront's default
  certificate — no ACM, no Route 53, no extra cost.
- **Price class:** `WebPriceClass` defaults to `PriceClass_200` (broad edge
  coverage including Asia, excluding the most expensive edge regions);
  `PriceClass_100` is the cheapest subset; `PriceClass_All` uses every edge
  location.

### WebMode

`WebMode` chooses how the same Next.js static export is served:

- `cloudfront` (default): private `WebBucket` behind CloudFront (OAC +
  `WebUrlRewrite`), intended production architecture. Deploy with
  `.\scripts\deploy.ps1` (or explicitly `-WebMode cloudfront`).
- `s3-website`: fallback for accounts that cannot create CloudFront resources
  yet (for example a new account still pending verification). Enables S3 static
  website hosting on `WebBucket` with a public-read bucket policy (ACLs stay
  blocked, object ownership stays `BucketOwnerEnforced`); CloudFront resources
  are skipped. Deploy with `.\scripts\deploy.ps1 -WebMode s3-website`.
  This mode is **HTTP only** (no HTTPS/CDN) and `WebUrl` becomes the S3
  website endpoint (`http://<bucket>.s3-website.<region>.amazonaws.com`).
  `scripts\deploy.ps1` syncs the same export and skips CloudFront invalidation.

---

## Pre-deploy account actions

1. **AWS Builder Center / SheerID verification** — confirm your account is
   verified and any hackathon credits are applied before you deploy; new
   accounts can have service activation limits.
2. **CloudFront verification hold** — new accounts are sometimes blocked from
   CloudFront until account verification clears (Bedrock too, though Bedrock is
   not in this template). If CloudFront is unavailable, wait for verification
   before deploying the web slice; the API stack still deploys but the single
   template creates the distribution too.
3. **Budget guardrail** — Billing → Budgets → create a **zero-spend** budget
   (e.g. USD 1–5, actual spend alert at > $0.01) with your email. Takes a minute.
4. **Tooling** — AWS CLI v2 and the AWS SAM CLI must be installed locally and
   configured for ap-south-1 (or run the deploy from **AWS CloudShell**, which
   has both preinstalled), plus **uv** and **Node.js 20+/npm** for the web
   build. An AWS CLI named profile can be selected with `$env:AWS_PROFILE`.
   `deploy.ps1` checks all five tools (`uv`, `node`, `npm`, `aws`, `sam`) up
   front and tells you what to install.
5. **SNS email** — have the email address you want alerts sent to; you must
   click the confirmation link SNS mails you after deploy.

---

## Deploy

### One command (recommended)

From the repo root:

```powershell
# 0. optional: keep the live key out of the repo / shell history
$env:RAILRADAR_KEY = "<your RailRadar key>"   # omit to deploy replay-only

.\scripts\deploy.ps1 -Email you@example.com -Origins "*"
```

`deploy.ps1` parameters and defaults:

| Parameter | Default | Notes |
|---|---|---|
| `-StackName` | `fog-mode` | CloudFormation stack name |
| `-Region` | `ap-south-1` | deploy region |
| `-Email` | `""` | `AlertEmail`; empty = no SNS subscription |
| `-Origins` | `*` | `AllowedOrigins`; tighten to the CloudFront URL after first deploy |
| `-RailradarKey` | `$env:RAILRADAR_KEY` | `RailradarKey` (`NoEcho`); empty = replay/timetable only |
| `-EnableScheduler` | `true` | `true|false`; `false` removes schedule + role |
| `-WebPriceClass` | `PriceClass_200` | `PriceClass_100|PriceClass_200|PriceClass_All` |
| `-SiteUrl` | `""` | overrides `NEXT_PUBLIC_SITE_URL` for the web build (default: `WebUrl` output) |
| `-SkipWeb` | off | deploy only the SAM stack; skip `npm install/build`, S3 sync, invalidation |
| `-SkipTests` | off | skip the `uv run pytest -q` gate |

What it does, in order:

1. Preflight: `uv`, `node`, `npm`, `aws`, `sam` on PATH (friendly install
   hints), `aws sts get-caller-identity`, prints account/ARN/region and a
   read-only budgets hint.
2. `uv run pytest -q` from the repo root (unless `-SkipTests`).
3. `scripts\build-lambda.ps1` → `dist-lambda\`.
4. From `infra\`: `sam validate --lint --region <region>` (falls back to plain
   `sam validate` when cfn-lint is missing), then `sam deploy --stack-name ...
   --region ... --resolve-s3 --capabilities CAPABILITY_IAM
   --no-confirm-changeset --parameter-overrides AlertEmail=... AllowedOrigins=...
   RailradarKey=... EnableScheduler=... WebPriceClass=...`.
5. `aws cloudformation describe-stacks ... --query "Stacks[0].Outputs"` and
   reads `ApiUrl`, `WebBucketName`, `WebDistributionId`, `WebUrl`.
6. Unless `-SkipWeb`: checks `web-next\` exists, sets
   `NEXT_PUBLIC_API_BASE=$ApiUrl` and `NEXT_PUBLIC_SITE_URL=(-SiteUrl or
   $WebUrl)`, runs `npm install` + `npm run build` in `web-next\` (static
   export → `web-next\out\`), `aws s3 sync web-next\out s3://$WebBucketName
   --delete --region $Region`, and
   `aws cloudfront create-invalidation --distribution-id $WebDistributionId
   --paths "/*"`.
7. Prints `WebUrl`, `ApiUrl`, `Invoke-RestMethod "$ApiUrl/api/health"`, the
   SNS confirmation reminder, and the scheduler-disable / delete hints.

After the first deploy, re-run with `-Origins "https://<distribution>.cloudfront.net"`
so CORS is locked to the site's origin (and pass `-Email` again; use `-SkipWeb`
if only the API stack changed).

### Manual sequence (what `deploy.ps1` automates)

```powershell
# 0. optional: live key
$env:RAILRADAR_KEY = "<your RailRadar key>"

# 1. tests + Lambda bundle -> dist-lambda\   (run from the repo root)
uv run pytest -q
.\scripts\build-lambda.ps1

# 2. validate + deploy from infra\   (uses infra\samconfig.toml)
Push-Location infra
sam validate --lint --region ap-south-1
sam deploy --parameter-overrides "AlertEmail=you@example.com" "AllowedOrigins=*" "RailradarKey=$env:RAILRADAR_KEY" "EnableScheduler=true" "WebPriceClass=PriceClass_200"
Pop-Location

# 3. read the outputs
$outputs = (aws cloudformation describe-stacks --stack-name fog-mode --region ap-south-1 --query "Stacks[0].Outputs" --output json | ConvertFrom-Json)
$apiUrl    = ($outputs | Where-Object { $_.OutputKey -eq "ApiUrl" }).OutputValue
$webBucket = ($outputs | Where-Object { $_.OutputKey -eq "WebBucketName" }).OutputValue
$webDistId = ($outputs | Where-Object { $_.OutputKey -eq "WebDistributionId" }).OutputValue
$webUrl    = ($outputs | Where-Object { $_.OutputKey -eq "WebUrl" }).OutputValue

# 4. build the Next.js static export with the API base baked in, then publish
$env:NEXT_PUBLIC_API_BASE = $apiUrl
$env:NEXT_PUBLIC_SITE_URL = $webUrl
Push-Location web-next
npm install
npm run build            # emits web-next\out\ (next.config: output: 'export')
Pop-Location
aws s3 sync web-next\out "s3://$webBucket" --delete --region ap-south-1
aws cloudfront create-invalidation --distribution-id $webDistId --paths "/*"
```

`infra/samconfig.toml` holds `stack_name = "fog-mode"`,
`region = "ap-south-1"`, `resolve_s3 = true`,
`capabilities = "CAPABILITY_IAM"`, `confirm_changeset = false` and placeholder
`parameter_overrides` (`AlertEmail=""`, `AllowedOrigins="*"`,
`RailradarKey=""`, `EnableScheduler="true"`,
`WebPriceClass="PriceClass_200"`). CLI `--parameter-overrides` **replaces** that
placeholder entirely, so always pass the same keys (or none) to keep the same
behaviour. `deploy.ps1` always passes all five.

**Why run SAM from `infra\`:** SAM resolves a relative `--config-file` against
the template's folder, and defaults to `samconfig.toml` in the current
directory. Running from `infra\` with no `--config-file` / `--template-file`
flags avoids that ambiguity on every SAM CLI version. `CodeUri: ../dist-lambda`
and the `sam deploy` package step resolve relative to `infra/template.yaml`, so
`dist-lambda/` at the repo root is what gets zipped. Do not copy
`samconfig.toml` to the repo root: the frontend and backend tooling live there
and a second config would only drift.

**Note on `sam deploy` without `sam build`:** the bundle is produced by
`scripts/build-lambda.ps1`, not by SAM (`CodeUri` has no `BuildMethod`
metadata), so `sam build` is never needed and `sam deploy` packages
`dist-lambda/` as-is. `--resolve-s3` creates an artifact bucket in the deploy
region; delete it after the event if you want a clean account.

---

## Post-deploy verification

```powershell
# API
Invoke-RestMethod "$apiUrl/api/health"
Invoke-RestMethod "$apiUrl/api/demo"

# CORS preflight (expect 204 + Access-Control-Allow-Origin: <web origin>):
curl.exe -i -X OPTIONS "$apiUrl/api/trips" -H "Origin: $webUrl" -H "Access-Control-Request-Method: POST"

# Static site
curl.exe -I "$webUrl"                       # expect HTTP/2 200, content-type text/html
curl.exe -i "$webUrl/this-page-is-missing"  # expect HTTP/2 404 + body from /404.html
curl.exe -I "$webUrl/sitemap.xml"           # expect HTTP/2 200
```

- Open `WebUrl` in a browser: the demo should call `ApiUrl` (check DevTools →
  Network for requests to `*.execute-api.ap-south-1.amazonaws.com`, not only
  the embedded mock data). If it stays on mock data, `NEXT_PUBLIC_API_BASE` was
  empty at build time — re-run `deploy.ps1` (or the manual web steps) so the
  build happens after the stack outputs exist.
- `ApiUrl`, `WebUrl`, `WebBucketName`, `WebDistributionId` are printed by
  `deploy.ps1` or by
  `aws cloudformation describe-stacks --stack-name fog-mode --region ap-south-1 --query "Stacks[0].Outputs"`.
- Open the SNS **Confirm subscription** email sent to `AlertEmail`.
- CloudWatch → Log groups → `/aws/lambda/fog-mode-evaluate`: within a minute or
  two the scheduler should have produced a log stream. If it has not, check
  `EnableScheduler` and the schedule state in EventBridge → Schedules. The same
  applies to `/aws/lambda/fog-mode-api` after the first API call (look for
  Mangum/FastAPI startup logs, not Node stack traces).
- Send one test alert with the SNS console **Publish message** to confirm mail
  actually arrives.
- S3 → `WebBucket`: objects appear only through `aws s3 sync` (deploy.ps1);
  trying the bucket's direct S3 URL should be denied (private bucket, OAC
  only). CloudFront → `WebDistribution` should show `Enabled` / `Deployed`.

### Disable the scheduler (kill switch)

```powershell
# 1. Re-deploy with EnableScheduler=false (removes EvaluateSchedule + SchedulerRole via HasScheduler):
.\scripts\deploy.ps1 -EnableScheduler false -Email you@example.com -Origins "*"

# or directly, from infra\:
Push-Location infra
sam deploy --parameter-overrides "AlertEmail=you@example.com" "AllowedOrigins=*" "RailradarKey=$env:RAILRADAR_KEY" "EnableScheduler=false" "WebPriceClass=PriceClass_200"
Pop-Location
```

Quick pause without a redeploy: in the EventBridge console open
**Scheduler → Schedules → `<ScheduleName>`** and disable it (re-enable the same
way). The CLI equivalent is `aws scheduler update-schedule --name <ScheduleName>
--region ap-south-1 --state DISABLED ...`, but `update-schedule` replaces the
whole schedule definition, so you must re-supply the schedule expression, the
flexible time window and the target from
`aws scheduler get-schedule --name <ScheduleName>`; the redeploy above is less
error-prone. Re-deploy with `EnableScheduler=true` to bring the heartbeat back.
Re-pass your other parameters: CLI overrides replace the placeholder in
`samconfig.toml`. Use `-SkipWeb` when only toggling the scheduler.

### Delete the stack

```powershell
# CloudFormation cannot delete a non-empty S3 bucket: empty WebBucket first.
aws s3 rm "s3://$webBucket" --recursive --region ap-south-1

sam delete --stack-name fog-mode --region ap-south-1
```

The table and the web bucket are `DeletionPolicy: Delete`, so rows and objects
go with them. Deleting a CloudFront distribution takes several minutes; SAM
waits for it. The `--resolve-s3` artifact bucket is not part of the stack;
empty/delete it too if you want a clean account. Log groups, topic, queue,
schedule, role, Lambdas, distribution, OAC, rewrite function and bucket policy
are all removed by `sam delete`. `web-next\out\`, `node_modules\` and `dist-lambda\` are local
files and are not touched.

---

## Region constraints

- Written for **ap-south-1 (Mumbai)**: DynamoDB, HTTP API, Lambda `python3.12`
  on arm64, EventBridge Scheduler, SNS, SQS and S3 are all available there.
  CloudFront is global; the bucket is created in the deploy region.
- EventBridge Scheduler's finest rate is **1 minute** (`rate(1 minute)`), which
  is exactly what the heartbeat uses; sub-minute cadence is not possible.
- Latency to Indian users is the reason for ap-south-1 and `PriceClass_200`
  (or `PriceClass_All`) for CloudFront; if you must deploy elsewhere, only
  change `region` in `samconfig.toml` / `-Region` — nothing in the template
  names a region.

---

## $0-budget guardrail checklist

- [ ] Zero-spend AWS Budget alert configured (Billing → Budgets) before deploy.
- [ ] CloudWatch log groups keep `RetentionInDays: 7` (template sets it on all three).
- [ ] No VPC / NAT gateway anywhere in the template.
- [ ] No provisioned concurrency, no reserved concurrency, no RDS, no OpenSearch.
- [ ] No X-Ray tracing, no REST API, no WAF, no Cognito.
- [ ] DynamoDB stays `PAY_PER_REQUEST`; no PITR, no backups.
- [ ] SNS is email-only (1,000/month free); no SMS (TRAI DLT + per-message cost).
- [ ] HTTP API throttle left on (burst 50 / rate 25).
- [ ] `RAILRADAR_KEY` is empty unless demoing live: keeps RailRadar usage < 100 calls/demo day (free quota 500/month).
- [ ] S3 bucket stays private (Block Public Access + OAC), no versioning/logging; static export is a few MB (inside 5 GB/12-month S3 free tier).
- [ ] CloudFront stays on the default `*.cloudfront.net` domain (`PriceClass_200` or `PriceClass_100`, no custom domain/ACM, no WAF, no logging); static traffic is inside 1 TB + 10M requests/month free tier.
- [ ] Keep exactly one CloudFront Function (`WebUrlRewrite`, 2M invocations/month free); no Lambda@Edge, no extra functions or cache behaviors.
- [ ] Invalidations stay rare: one `/*` per deploy (1,000 paths/month free).
- [ ] `EnableScheduler=false` when the demo is over, or `sam delete` the stack (empty `WebBucket` first).
- [ ] Keep `AlertEmail` to one inbox, keep `AllowedOrigins` tight once the web origin is known.
