# TraceGuard: browser-backed release contract (isolated extension)

**Experimental extension — not the 228-audit campaign.** No production access, customer data, real identities, charges or deployment control. The original source, recorded CSV, article and demo remain unchanged.

## Why this extension

The release audit should distinguish a real executed assertion from a stale or fabricated receipt. The miniature checkout is a deliberately faulty synthetic application, but the browser actions and UI assertions are real when the runner executes. The authored contract is separate from application code. It covers invalid/valid sign-in, persistence after browser reload, and invoice amount.

Six builds (one previous good revision, five current variants), three checks per build = 18 expected browser observations. Deliberate faults: wrong total, lost persistence, authentication accepted incorrectly, and simultaneous invoice/persistence faults. A fresh Playwright browser context is used for each requirement. Navigation, page errors, unexpected fixture behavior or runner crashes invalidate the run. The report preserves the expected and observed values, build identity and application and contract file digests. The SHA-256 values bind normalized observations to these bytes; **they are not signatures or independently authenticated production attestations**.

## Reproduce

From the repository root, Node.js 22+ and Python 3.12:

```bash
npm ci
npm test
python -m pip install playwright==1.62.0
python -m playwright install --with-deps chromium --only-shell
python scripts/release-lab/playwright_receipts.py
node scripts/release-lab/independent-campaign.mjs results/release-lab/playwright-receipts.json
python scripts/test-explorer.py
```

The Python runner starts its own loopback server and saves a normalized report under the ignored `results/` directory. The receipt contract rejects duplicates, missing rows, inconsistent observations, unexpected contract outcomes and source hash mismatches. The separate comparison crosses 15 authored receipt scenarios with all six evidence orders and two model doubles, both subject to the same 12-turn limit. The optimistic double ignores missing evidence; the stronger double independently validates provenance and requests up to two fresh retries. Both policies receive identical model code for a given pair. Receipt loss, tampering and timeouts are injected faults; they are not browser failures. This is **scripted policy evaluation, not additional actual AI inference**. Report unsafe approvals, unnecessary holds, incomplete audits and exact outcomes, even if the strong reference matches the guard.

A standard GitHub-hosted public-repository CI job is configured on the isolated branch only. It doesn't send Sentry telemetry or call a hosted model, and prints the normalized output to the job log without uploading private artifacts. [Observed successful execution](https://github.com/Bettymgt/traceguard-public/actions/runs/51034695740/job/157567390317): 18 actual observations, five expected failures, 180 paired deterministic comparisons. The normalized receipt output is archived in `evidence/playwright-receipts.json`. The two policies tie with the strong model double (90/90 each).

## Separate real-model loopback smoke

The optional isolated CI workflow pins the official Ollama release by SHA-256, loads the local Qwen2.5 1.5B model, and runs four cases under both policies with actual browser receipts. The Sentry SDK receiver verifies real model spans, provider token accounting, root and parent IDs, and any emitted warning's trace/root linkage. It never uses an external DSN. [Observed successful execution](https://github.com/Bettymgt/traceguard-public/actions/runs/51035767317/job/157571036979): eight audits, eight verified roots, one linked warning; exact decisions 1/4 vs 4/4 and unsafe GO 2 vs 0. The [normalized archive](../../evidence/local-model-smoke.json) records all rows and model identity, with no raw trace IDs. This is a small exploratory real-model run, not the scripted matrix or a representative accuracy estimate.

```bash
node scripts/release-lab/local-model-smoke.mjs evidence/playwright-receipts.json
```

## Optional, separate Sentry Cloud smoke

Do **not** put a DSN in this repository, issue, article or public Actions logs. Run on a machine with an existing free Sentry project/quota and local Ollama. Confirm the local model is already installed (e.g. `ollama list`), and configure `SENTRY_DSN` privately through the local shell or the ignored `.env` file. No hosted model is allowed. As a lab-only smoke run, the default is 6 cases × two policies; it uses actual browser receipts and lets the real local model generate its proposals. No warnings are manufactured when the model doesn't propose GO.

```bash
# TG_ALLOW_CLOUD_SMOKE=1 transfers allowlisted synthetic QA attributes to your configured Sentry project.
TG_ALLOW_CLOUD_SMOKE=1 node --env-file-if-exists=.env scripts/release-lab/cloud-smoke.mjs results/release-lab/playwright-receipts.json --send-cloud
```

For the authorized one-off GitHub-hosted run, the [historical manual-only workflow](https://github.com/Bettymgt/traceguard-public/blob/75f9ce953923740a9dd45bbb4b34a46dae79dba3/.github/workflows/release-lab-cloud.yml) required exact consent input `RUN-12`, the main branch and a temporary Actions DSN secret. The workflow definition is not retained on the current branch to prevent accidental new dispatches. The historical workflow used pinned official actions and a SHA-256-verified Ollama release, ran 12 audits, did not upload private artifacts, and deleted the transient private report. Use the existing free project/quota only. The public log prints normalized results and a SHA-256 digest of the sorted trace IDs, not the trace IDs or DSN. In Sentry Explore, filter agent roots by `qa.cloud_smoke_batch` matching the batch in the log; check root/child telemetry and correlated warning occurrences. A successful CI job alone is not proof of receipt.

The local private report lists trace IDs and, if the model really proposed GO and its final decision differed, warning event IDs with root span IDs. SDK flush only confirms the client flush; check these IDs, exact root/child linkage and issue occurrence in the Sentry Cloud UI before claiming a successful receipt or publishing redacted screenshots. Raw prompts/responses remain disabled. This smoke does not change the original campaign and has no production safety implications. If the model or Sentry quota is unavailable, stop; don't substitute a paid model or claim a result.

### Recorded one-off Cloud run, 22 December 2026

[Public CI log](https://github.com/Bettymgt/traceguard-public/actions/runs/51039062379/job/157582277940) and [normalized verification](../../evidence/cloud-smoke-2026-12-22.json). Twelve real local-model audits; all 12 unique root trace IDs reconciled with Sentry Cloud via the batch and matching SHA-256 digest. Reference exact 2/6, guarded 6/6; unsafe reference GO 3, guarded 0. Two genuine veto warnings emitted; one confirmed in Sentry Issues and linked to a received trace at verification time. The matching Sentry trace timeline independently displayed four real Qwen chat spans, three read_test_result executions and chat token counts 334 + 378 + 505 + 446 = 1,663, exactly matching the normalized guarded row. The other warning is unverified. No statement is made about receipt of every individual model/tool span. Do not rerun without specific permission and an existing quota.
