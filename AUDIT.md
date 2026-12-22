# ProofGate 1.3.3 | Local audit and verification

Reviewed 20 December 2026 against AnanthKumar1810/ProofGate at ca73075dec70af5f24e05465b5b6d1fcf4ad71a3. This is a local revision. GitHub and Vercel were left unchanged.

## What changed

The first 10 regression tests produced 29 failed assertions on v1.3.2. These include repeated examples of the same defect. The revised suite retains all 68 original tests and adds 17 methods in test_decision_integrity.py.

| Area | Reproduced or observed behavior | Local change |
|---|---|---|
| Extension grants | An invalid or inactive extension could count as a grant. Approval in a different sentence could supply the authorization. | A complete affirmative grant clause must support the limit. Unclear or multiple grant clauses do not establish approval. |
| Record eligibility | Mixed case and whitespace changed the effect of draft, offline and customer markers. Expired receipt records could pass. | Normalize markers, check Boolean types and reject conflicting trust metadata. Skip stale ordinary records. |
| Refund dates | A support reply two days ago could establish purchase age. Explicit, nested and prose values could silently replace each other. | Parse complete purchase or request clauses. Inconsistent ages in the same record require corrected input. Separate conflicting records retain the normal conflict handling. |
| Numeric facts | Negative durations and amounts could satisfy upper bounds. A number in a reference could substitute for a larger claim. | Require supported quantities to be nonnegative and bind translated measurements to their field and unit in the quote and full record. |
| Policy translation | A translated rule could reverse a comparison or drop a supervisor requirement. A supplied rule could contradict its policy text. | Check the complete policy independently. Unsupported model rules go to review. If both rule and prose are supplied they must agree with the offline parser. Use structured rules alone for complex conditions. |
| Evidence and replay | Provider failure could leave evidence IDs from an earlier verdict. Missing translated numbers could omit conflicting observations. | Clear unsupported citations, check omitted numbers against other records and prevent translation changing a conclusive offline verdict. |
| API and UI | Duplicate JSON keys silently replaced earlier input. The unchecked model box could still trigger automatic inference. | Reject duplicate keys and incomplete model responses. Dashboard sends explicit semantic=false when unchecked. The example respects the checkbox. The suite requires model-assisted mode when selected. |

## Measured here

Python 3.12, FastAPI 0.141.1, httpx 0.28.1, Uvicorn 0.52.1 and Node 24 on Linux. Run in the extracted ProofGate directory with GEMINI_API_KEY and PROOFGATE_MODEL unset. Start the service in one terminal and run the remaining commands in another.

```sh
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```sh
python -m unittest discover -q
python test_domains.py http://127.0.0.1:8000
python smoke.py http://127.0.0.1:8000
python benchmark.py http://127.0.0.1:8000
node test_ui.cjs http://127.0.0.1:8000
```

- 85 Python tests passed, including the original 820-combination grid and simulated Gemini adapter cases.
- 108 HTTP checks passed. Each of six domains had six evidence states and three customer messages. These overlap the Python suite.
- 100 replay requests passed along with malformed input, aliases and tamper checks.
- 44 preset requests passed across four repetitions of 11 examples. The Node controller harness passed. It uses a lightweight DOM simulation.
- No live Gemini calls were made. The 12 positive and negative runner fixtures passed with simulated provider responses. The simulated HTTP 403 correctly failed the runner's acceptance check. The no-key path exited before inference.

## Live Gemini check on Windows

Use Python 3.12 with the Windows launcher. In the extracted project, run the following from PowerShell.

```powershell
.\live-gemini.cmd --domain travel
.\live-gemini.cmd
```

The first command is an optional two-case trial. The second runs all 12 cases. Each invocation uses GEMINI_API_KEY if present or asks for hidden input. No server or deployment is required. The launcher installs pinned dependencies into .venv. The key stays in the Python process when entered interactively. Do not put it in a source file. The test sends fictional policies, records and customer messages to Google. A full run normally uses 24 requests, up to 36 with translation retries. Check quota and potential fees first.

With dependencies already installed, use `python live_gemini.py --prompt`. Optional domains are refund, travel, subscription, warranty, access and sla. Use --delay 30 for slower pacing. Each run writes a timestamped gemini-*.json file in the working directory. Exit status zero requires every case to pass. Stop conditions include unavailable credentials, quota errors and connection failures.

Each pass requires the expected verdict, source IDs, verified proof, matching replay, model_assisted mode and a completed response from the configured model for both translation and claims. A provider returning a different model identifier or missing finish metadata fails conservatively. Inspect events, mode and reason to distinguish connection failures from rejected translations. This test checks integration and verdicts. Claim classification quality needs separate evaluation.

## Boundaries

- The parser supports controlled English. It deliberately accepts fewer expressions than v1.3.2. Unfamiliar phrasing may produce review or missing evidence. The five benchmark prose families are explicitly represented in grounding.py. Their scores measure compatibility with known templates, not unseen-language performance.
- The API retains automatic inference when the semantic parameter is omitted and a model is configured. Use ?semantic=false to guarantee offline decisions. The original service limits model attempts per process. This is not a global quota.
- Callers supply source identities and trust attributes. Replay verifies reproducibility only. The tool cannot authenticate records or perform real approvals.
- Live Gemini availability, model response quality, Windows batch execution and a deployed environment remain unverified. The local test client emits a Starlette deprecation warning for httpx. Revisit the test client before upgrading framework versions.
