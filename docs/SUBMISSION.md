# Fog Mode — submission answers (copy-paste)

Fill `<…>` placeholders with personal details and the final video URL. The deployed link below is live (S3 static website hosting, `WebMode=s3-website`; CloudFront pending new-account verification — see the README deployment note). Keep every answer problem-first and plain.

## 1. Project title (≤ 120 chars)

Fog Mode — Will you make your connecting train in winter fog?

## 2. GitHub repository link

https://github.com/Ayush24katiyar/fog-mode

## 3. Deployed link

http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/

## 4. YouTube demo video link

<YOUTUBE_URL>

## 5. What does your project do? (~120–180 words)

Fog Mode answers one winter question: you're taking two trains home and your first train is running late — will you make the connection? Enter both legs and the change station. Fog Mode combines delay and platform updates with a station-specific platform-change estimate and a wired winter-fog prior, then shows one state (SAFE, WATCH, AT_RISK, MISSED or UNKNOWN), the probability you make the connection, and the 90% worst case. It lists the next services you can still catch and gives a plain counterfactual: "If you're on platform 14 by 21:36, you make it." When updates are patchy, uncertainty widens and the screen says so honestly: stale data never raises AT_RISK, never clears an existing AT_RISK, and UNKNOWN is kept for missing data. Every decision is labelled REPLAY or SIMULATED with its sources and limits. The public demo replays five scenarios tick by tick with no sign-in.

## 6. How did you use AWS? (~120–180 words)

Fog Mode runs on AWS in ap-south-1 and deploys from one SAM template (`infra/template.yaml`). EventBridge Scheduler sends a `rate(1 minute)` heartbeat to an evaluate Lambda. That worker reads due trips from DynamoDB (one on-demand table plus a GSI1 index), calls the weather and rail adapters, runs the risk engine, writes the decision back, and re-schedules the next check. On a state transition, the alert Lambda publishes to an SNS email topic (transition-only, 10-minute cooldown). The public API is a FastAPI app on Lambda via Mangum, fronted by API Gateway HTTP API with throttling; async worker failures go to an SQS dead-letter queue via Lambda EventInvokeConfig. CloudWatch Logs keep 7-day retention. The static Next.js site uses the template's default private S3 bucket + CloudFront with origin access control and a URL-rewrite CloudFront Function; this deployment uses the template's `WebMode=s3-website` fallback (S3 static website hosting) because new-account CloudFront access is pending verification. Three Lambdas run on python3.12, arm64, 256 MB.

## 7. Leader's contributions

Solo build by Ayush Katiyar. I designed and built the whole project: the pure Python risk engine (pMake, pLow, hysteresis bands, stale-feed rule, next-service catchability), the 15-station platform-change fixture, weather/fog and RailRadar adapters, the FastAPI service, the scheduled worker and alert worker, the SAM template and deploy scripts, the Next.js static site and demo, the 334 Python tests and 976-check SEO script, the honesty table and documentation, and the demo video.

## 8. Team members

No additional members — solo entry.

## 9. Feedback on AWS services used

- **SAM + Lambda:** one template deployed the whole stack; python3.12 arm64 builds cleanly with `uv export` and pre-built wheels, though bundling needs care.
- **EventBridge Scheduler:** a 1-minute schedule is simple and predictable for a polling worker.
- **DynamoDB on-demand:** a single table with a due-trip GSI fits an idle demo workload; no capacity planning.
- **SNS email:** works well, but the subscription confirmation click is easy to forget before a demo; email only (no SMS) keeps cost and compliance simple.
- **API Gateway HTTP API + S3 + CloudFront:** cheap and fast; this deployment uses the template's S3 static website fallback while CloudFront is on a new-account verification hold. In the template's default mode, the CloudFront Function `WebUrlRewrite` maps directory URIs to `index.html`, which was not obvious.
- **SQS DLQ:** Lambda `EventInvokeConfig` made the async failure path clear, once we knew to use it instead of ad-hoc retries.

## 10. What did you like about the event / experience?

I liked that the brief was a real problem with real constraints — patchy updates, platform-change time, alerts that must not cry wolf — rather than a generic "build with an API" prompt. The winter/festive theme made the direction concrete, and being pushed to keep every claim honest (measured, inferred or guessed) changed the product for the better. The AWS credits and Builder Center material made it practical to deploy a real stack plus a public demo in a few days.

## 11. AI tools used

Built with AI coding assistance: **OpenCode** (agentic coding harness using subagents for planning, building and review). Primary model: **DeepSeek V4.1 Flash** via `opencode-go`, with other models assisting some review and exploration steps. Every change was verified by running the tests, linters and builds: 334 Python tests (`pytest`), `ruff`, TypeScript (`tsc --noEmit`), the Next.js static export build, and the 976-check SEO verifier (`npm run check:seo`).

## Final checklist (before hitting submit)

- [ ] WeMakeDevs username / profile: `<WEMAKEDEVS_USERNAME>`
- [ ] GitHub profile: https://github.com/Ayush24katiyar
- [ ] GitHub repo public: https://github.com/Ayush24katiyar/fog-mode
- [ ] LinkedIn: `<LINKEDIN_URL>`
- [ ] Public resume link: `<RESUME_URL>`
- [ ] YouTube video link (≤ 3:00, plays signed-out): `<YOUTUBE_URL>`
- [ ] Deployed demo link (opens signed-out): `http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/`
- [ ] Replace every `<…>` placeholder in this file and `docs/VIDEO-SCRIPT.md` as needed
- [ ] Submit before the deadline (Sun 20 Dec 2026, 23:59 IST)
