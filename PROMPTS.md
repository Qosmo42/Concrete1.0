# AI usage log

Tool used during development — OpenAI Codex in ChatGPT.

The user selected the Deception Challenge after asking for a problem matching their interests and work. The implementation prompt was “start working on it and do implement it]” with a supplied ProofGate research plan. This log summarizes the work driven by that request. The summaries below are not additional verbatim prompts.

1. Reviewed the public brief and the supplied plan. Selected a single FastAPI service with a static dashboard. Used proposed PS2 routes because the public brief specified outputs without a full input contract.
2. Generated the Python normalizer, four-state evaluator, limited English refund adapter, structured policy format, claim audit and replay checks. Kept customer prose outside the decision function.
3. Generated fictional paired cases, an editable dashboard, HTTP tests and a boundary grid. Refined handling of expired, pending and offline evidence, unrelated transactions, and policies that prohibit exceptions.
4. Ran local tests and a Node controller harness after finding no usable Chromium executable. Added instructions and a Dockerfile. Docker and public deployment were not tested.

The original prototype used no runtime model calls. The developer should review generated code and record any further AI assistance before submitting.


## Release update

User prompt — “compete the full implemntaton and give me the commands to download the zip file of this project”

OpenAI Codex added the opt-in model adapter with separate trusted and customer prompts, source and quote checks, counterfactual claim analysis, deterministic replay, Windows launcher, service configuration and regression tests. The exact runtime prompts are the POLICY and CLAIMS constants in semantic.py. The test model was simulated. No paid or live inference was used to measure performance. The dashboard controller was tested in Node with a simulated DOM.

## Version 1.1 audit and regression fixes

User prompt — “Now fix those two issues you found in ProofGate, test it across different domains and give me the updated project ZIP to download.”

Codex reproduced two false approvals in 1.0 despite the original 33 passing tests. An opened item passed a refund policy limited to unopened products. A simulated translation mapped “No receipt attached” to receipt=true and passed validation.

The deterministic parser now matches complete supported refund policies. The trusted extraction prompt now specifies Boolean field names, preserves receipt and unopened constraints and explains the negative receipt example. Code validates both the quote and full source, checks required policy conditions, and rejects cropped or omitted negative evidence. Tests exercise the original failure modes and paired decisions across six fictional domains. All model results in the regression suite are simulated.

## Version 1.2 audit follow-up

The supplied review targeted version 1.0. Codex ran its ten proposed checks against 1.1 first. One passed, six failed assertions and three raised errors. One assertion expected escalation where the current parser already had enough evidence to reject. The retained test checks that the required unopened predicate is present and the opened item is rejected. The other nine scenarios keep their original expected outcomes.

Changes cover grant expiry, claim wording, hybrid records, explicit unavailable fields, normalized quotes, provider retries, and counterfactual replay. Regression checks include a mocked 429 response, a fenced model reply, manual review, and refusal to reuse a stale translation. Local verification uses Python, HTTP requests to a local server and a Node controller harness. No public latency or live inference measurements were collected. The deployment configuration is unchanged.

## Version 1.3 dashboard review

The submitted UI review proposed guided editing, message variants, source highlighting, a case runner and a stable proof hash. The existing certificate includes the original message, so Codex preserved that behavior and added a separate decision fingerprint. The suite strips display labels and expected answers from submitted packets. The review included ten examples and mentioned IT access, which became a separate eleventh case. Supported prose examples use deterministic templates. Local checks include paired counterexamples, message-only changes, HTTP calls and a Node DOM harness. No external model or deployed service was measured.

## Version 1.3.1 field alignment

The latest review suggested compiling policy names before extracting records. To avoid another sequential provider round trip, the trusted prompt asks for policy-first extraction in one call. The application validates policy rules before mapping any model facts, even if records are returned first. Approved aliases are normalized consistently on both sides. An unrelated field or conflicting alias cannot silently substitute for the required one. Missing evidence still returns request_info where appropriate.

Five regression tests cover both alias directions, structured input, numeric field drift, conflicting aliases, and a legitimately missing fact. All 67 local tests passed. The 44-request local benchmark used offline rules and zero model-assisted replies. Ten additional prose cases are ready for a configured model. No paid inference or public performance numbers are claimed.

## Gemini deployment preparation

The user selected Vercel and Gemini and requested a real inference check. Codex added a server-only GEMINI_API_KEY option, a fixed Gemini endpoint and model, a per-process request cap, and a simulated provider transport test. The provider test checks endpoint, authentication header, response handling and absence of the test key from health and decision responses. Vercel denied project creation during preparation. No live Gemini accuracy or public latency result has been recorded.

## 1.3.3 local validation update

The translation prompt requests whole policy quotes and names canonical fields for supported quantities. The independent parser checks the rule and measurements before evaluation. See semantic.py for the exact prompts. The local runner uses fictional positive and negative pairs. Simulated validation results are recorded separately from any future live run.
