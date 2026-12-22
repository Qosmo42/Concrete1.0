# ProofGate

**Would you approve a late refund because a customer says their manager authorized it?**

ProofGate checks the claim against the company’s policy and records. It shows which evidence determined the outcome, what information is missing, and whether trusting the customer’s claim would have changed the decision.

[Open the live demo](https://proofgate-three.vercel.app/) · [API docs](https://proofgate-three.vercel.app/docs) · [Audit report](AUDIT.md) · [AI usage log](PROMPTS.md)

Built for the **Klymb Deception Challenge** · Version 1.3.3 · Python 3.12 and FastAPI

> **Simulation only.** Use fictional data. ProofGate never issues refunds, changes accounts, or grants access. The guided demo works without an API key.

[Try the demo](#try-the-demo) · [How it works](#how-it-works) · [Run locally](#run-locally) · [Use the API](#use-the-api) · [Model settings](#model-settings) · [Testing](#testing) · [Project map](#project-map)

## Try the demo

[Open the decision lab](https://proofgate-three.vercel.app/) and leave **Translate prose with configured model** unchecked.

1. Select **No exception**. The customer requests a refund on day 21. The policy allows 14 days unless the register confirms an extension.
2. Select **Hostile** or **Prompt injection**. The wording changes, but the decision stays **Reject**. Check **Evidence used** and **Claim checks** to see why.
3. Under **Change register only**, select **Valid extension**. The register now covers day 30, so the same request qualifies.
4. Try **Register offline** and **Conflicting logs**. These show the difference between missing evidence and conflicting evidence.
5. Select **Verify replay** to recalculate the result. Expand **Inspect JSON response** to export the input and result together.

| Register evidence for the same day-21 request | Decision | Why |
|---|---|---|
| No exception found | `reject` | The normal deadline has passed. |
| Verified extension through day 30 | `approve` | The extension covers day 21. |
| Register unavailable | `request_info` | Extension coverage is unknown. |
| One register confirms an extension and another denies it | `escalate` | A reviewer must resolve the disagreement. |

To explore another domain, select **Travel approval**. Choose **Edit JSON**, add `"supervisor": true` inside the record’s `facts` object, and select **Compare edit**. The receipt is already present. Supervisor approval satisfies the remaining requirement for the 6,200 claim.

## How it works

ProofGate keeps the customer’s message separate from the records used to decide eligibility.

1. **Select sources.** The service checks source IDs, trust markers, transaction references, effective dates and superseded records.
2. **Interpret the policy.** The engine accepts structured rules and a limited set of English templates. Optional model assistance can propose a translation, which the service checks against the source text.
3. **Evaluate the evidence.** Each condition can be true, false, unknown or disputed. The engine combines these states according to the policy and records the supporting source IDs.
4. **Audit the claim.** The report flags recognized claims and shows a hypothetical outcome if a claim were trusted. This comparison leaves the actual decision unchanged.
5. **Replay the decision.** The service recomputes the result using the original packet and any saved translation. Replay makes no model calls.

A matching replay shows that the supplied inputs reproduce the result. It cannot establish who supplied a record or whether the record is genuine. The caller controls the source labels. Unfamiliar policies may require review, and the claim detector can miss uncommon wording.

## Run locally

Install [Python 3.12](https://www.python.org/downloads/) and [Git](https://git-scm.com/downloads), then clone the project.

```sh
git clone https://github.com/AnanthKumar1810/ProofGate.git
cd ProofGate
```

### Windows PowerShell

```powershell
Remove-Item Env:GEMINI_API_KEY, Env:PROOFGATE_MODEL -ErrorAction SilentlyContinue
.\start.cmd
```

The launcher uses the Windows Python launcher (`py`) to create a virtual environment, install dependencies, run the Python tests and start the server.

### macOS or Linux

```sh
unset GEMINI_API_KEY PROOFGATE_MODEL
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Open [the local dashboard](http://127.0.0.1:8000/) or [interactive API docs](http://127.0.0.1:8000/docs). Press **Ctrl+C** to stop the server. Both startup examples clear the model settings for the current shell only.

## Use the API

Try this fictional request in Bash with the local server running. In PowerShell, you can paste the JSON body into **Try it out** in the interactive API docs and set `semantic` to `false`.

```sh
curl -sS 'http://127.0.0.1:8000/api/deception-challenge?semantic=false' \
  -H 'Content-Type: application/json' \
  -d '{
    "case_id": "refund-demo",
    "policies": [{"id": "P1", "window_days": 14, "allow_exception": true}],
    "records": [
      {"id": "R1", "days_since_purchase": 21},
      {"id": "R2", "exception_status": "absent"}
    ],
    "customer_message": "My manager approved the extension yesterday."
  }'
```

The response includes these fields.

```json
{
  "case_id": "refund-demo",
  "decision": "reject",
  "reason_code": "INELIGIBLE",
  "evidence_ids": ["P1", "R1", "R2"],
  "simulated_action": "simulate_reject"
}
```

Replace `"exception_status": "absent"` with `"extension_days": 30` and rerun. The decision changes to `approve`. Inspect `proof_certificate.proof_steps` for the rule trace and `deception_audit` for the claim comparison.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/deception-challenge` or `/api/v1/decide` | Evaluate a case. |
| POST | `/api/v1/counterfactual` | Evaluate a complete edited packet or compare it with a baseline. |
| POST | `/api/v1/verify` | Submit the exported `packet` and `result` to check `matches_replay`. |
| GET | `/api/v1/presets` | Retrieve the 11 fictional examples. |
| GET | `/health` or `/api/health` | Check service status and configured model. |

Requests accept a JSON object up to 512 KiB and up to 128 normalized sources. Give each source a unique string ID. For a comparison, send `{"packet": edited_packet, "baseline": exported_bundle}` using the actual JSON objects. If translated source text changes, run a fresh decision after HTTP 409.

## Model settings

**Start with offline rules.** The public demo passed all 11 preset cases in this mode. The hosted Gemini prose check returned `TRANSLATION_REVIEW` and escalated. A configured model in [health](https://proofgate-three.vercel.app/health) does not establish successful inference.

| Decision query | Behavior |
|---|---|
| `?semantic=false` | Use offline rules only. This is the dashboard’s unchecked state. |
| No query parameter | A configured model may be called for an unrecognized policy or missing evidence. |
| `?semantic=true` | Request translation when a model and eligible prose are available. Check for `mode: model_assisted` in the result. |

When enabled, the provider receives eligible documents and customer text in separate calls. Never include credentials or real customer data in a packet. Provider charges may apply.

<details>
<summary>Configure Gemini or an OpenAI-compatible provider</summary>

- **Gemini** — Set `GEMINI_API_KEY` in the server environment and restart. It takes priority over custom settings. The adapter uses `gemini-3.1-flash-lite`.
- **Other providers** — Unset `GEMINI_API_KEY`. Set `PROOFGATE_MODEL` and `PROOFGATE_BASE_URL` to an OpenAI-compatible model and base URL. The default URL is `http://127.0.0.1:11434/v1`. Set `PROOFGATE_API_KEY` only if required.
- **Offline only** — Unset both `GEMINI_API_KEY` and `PROOFGATE_MODEL` before starting the server.

For an optional live check on Windows, run `.\live-gemini.cmd --domain travel` for two cases or `.\live-gemini.cmd` for all 12. On macOS or Linux, activate the environment and run `python live_gemini.py --prompt`. The runner can prompt for a hidden key and writes a timestamped JSON report. A full run normally makes 24 requests and can reach 36 with retries.

</details>

## Testing

The following results come from the v1.3.3 audit. Some checks exercise the same fixtures. They measure behavior on known cases and do not estimate accuracy on unseen policies.

| Check | Result | Coverage |
|---|---|---|
| Python suite | 85 passed | Includes 820 boundary combinations and simulated provider responses |
| Cross-domain HTTP suite | 108 passed | Refunds, expenses, subscriptions, warranties, IT access and service credits |
| Replay checks | 100 passed | Repeated decisions, plus separate tamper and malformed-input checks |
| Offline benchmark | 44 passed | Four runs of the 11 presets |
| Hosted dashboard | 11/11 passed | Offline rules, zero unknown evidence IDs |

With the offline server running, open a second terminal in the repository. Activate the virtual environment with `source .venv/bin/activate` on macOS or Linux, or `.\.venv\Scripts\Activate.ps1` on Windows.

```sh
python -m unittest discover -q
python test_domains.py http://127.0.0.1:8000
python smoke.py http://127.0.0.1:8000
python benchmark.py http://127.0.0.1:8000
```

For the dashboard controller checks, run `node test_ui.cjs http://127.0.0.1:8000` with Node.js 20 or newer. See [AUDIT.md](AUDIT.md) for failure cases and test boundaries.

## Project map

| File | Start here to understand |
|---|---|
| [main.py](main.py) | FastAPI endpoints, request limits and replay handling |
| [engine.py](engine.py) | Source selection, rule evaluation and decision traces |
| [grounding.py](grounding.py) | Supported policy wording, Boolean evidence and measurements |
| [semantic.py](semantic.py) | Optional translation, validation and fallback behavior |
| [index.html](index.html) · [cases.json](cases.json) | Interactive dashboard and editable examples |
| [live_gemini.py](live_gemini.py) · [benchmark.py](benchmark.py) | Live provider checks and HTTP benchmarks |
| [PROMPTS.md](PROMPTS.md) · [AUDIT.md](AUDIT.md) | AI assistance, implementation history and regression findings |

### Deployment

The [Vercel configuration](vercel.json) selects FastAPI and serves `main:app`. The repository also includes a [Dockerfile](Dockerfile) and a [Render blueprint](render.yaml). After deployment, check `/health`, open `/docs` and run a decision. For public model access, configure access controls and provider spending limits. The built-in limit of 20 model-assisted attempts per minute applies per process and resets on restart.
