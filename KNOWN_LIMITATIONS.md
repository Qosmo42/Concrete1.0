# Known limitations

## Allocation rule and generalization

- The allocation rule is inferred from 37 worked plans. It reproduces allocation sets, amounts and unallocated budgets on tuning (27/27) and held-out (10/10). This is sample reproduction, not proof that it generalizes to the other ~460 requests.
- A leave-one-out diagnostic selected the default 8-outcome evidence floor in all 37 folds. It runs on the same small worked-plan set, so it measures stability, not independent validation.
- The held-out set was inspected more than once during earlier iterations. Treat its 10/10 as validation context only; it was not used to tune the v4 rules.
- The default evidence floor of 8 settled outcomes is a fallback used only when no threshold is quoted from the request or brief. It is a fitted default, not a documented requirement.
- Objectives and situations that are rare or absent in the worked plans are the least validated: `net_value`, `max_confirmed_outcomes`, exact ties, multi-market budgets, restated reports, boundary dates (`settles_on` equal to `as_of`) and quoted testing allowances. Metamorphic and regression tests cover these only on synthetic data.
- `remaining_capacity` is treated as a count of fulfillment units, not dollars. Zero excludes a candidate; a positive value is not converted into a dollar cap. If the data intends it to bound spend, the allocator is more permissive than intended.

## Zero-allocation rate

- Worked plans have a zero-allocation rate of 2/37 (5.4%). The v3 output had 1/500 (0.2%).
- Repairing the `net_value` rule (not funding candidates with non-positive contribution) accounts for 16 of the v3 rows; they are rule changes, not guardrail breaches.
- The v4 scored run produced <<ZERO>> zero-allocation rows out of 500. If this is still well below the worked-sample rate, the hidden set may differ from the samples, or the rule may be over-permissive on adversarial rows (pending data, breached secondary limit, tiny samples). This is not resolved.

## Agent loop and constraint extraction

- The model works inside a six-call loop and can only propose evidence-cited deviations that must pass validation; otherwise the baseline stands. The 100-case shadow run showed 0 disagreements with the rule-only plan and 0 guardrail violations. That is good for safety, but it also means the deviation path is barely exercised. The model's real contribution is in the creative, comparison and rationale columns, not in the allocation.
- Constraints (thresholds, testing allowances, limits) are extracted by the LLM with quoted source sentences. A unit error in extraction was found and fixed in v4. Extraction accuracy is checked end to end through allocations on the worked plans, but it has no separate labeled test set.
- If the call ceiling or spend cap is reached, the case is completed deterministically from the baseline and marked in its trace. This keeps the output valid but removes the model's creative and comparison judgments for those cases.

## Weakest output columns

- Creative recommendations and comparisons are LLM-authored after tool use. Their held-out structural match was 4/10 each, so they are not dependable enough to be generated deterministically, and their grounding is the weakest part of the output.
- Creative inspection covers copy, CTA, reported video segments and at most one low-detail image or frame per case. It cannot support strong claims about visual design.
- Comparison intervals are Wilson intervals. A small-sample interval is descriptive, there is no multiple-comparison correction, and a low-volume arm stays insufficient for causal claims. Assignment text is untrusted and the causal-isolation test is intentionally conservative.
- Pending requested secondary evidence excludes the affected candidate until that metric settles. The settled portion remains in the metrics, but the allocator does not fund against a partial pending denominator.

## Evaluation quality

- Decision metrics matched 27/27 tuning and 10/10 held-out. After the evidence-reference fix, source-ID inclusion matched 27/27 tuning and 9/10 held-out.
- The structured claim judge ran on 100 cases (v3 output): 29/100 supported, 120 specific contradicted claims. Manual review of five FAILs found four false positives (a $20.19 vs $20.20 rounding difference; denying a real 175-vs-77 outcome gap; claiming 20 outcomes were below a threshold of 9; calling an estimated comparison insufficient despite a nonzero interval and `causal_claim_allowed=true`) and one correct catch (a reversed $3.31 vs $2.62 cost comparison). Five reviewed cases are too few to estimate the judge's error rate, and it must not be used as an automatic rejection gate.
- The rationale numeric checker is deliberately strict. It checks numeric mentions against decision metrics and does not establish that a claim is attributed to the right source report.
- The adversarial set (20 cases) is synthetic and written by the authors, and the deterministic path decides most of it. It does not replace audits on the full scored set.
- Regression and metamorphic tests cover synthetic data only.

## Cost and platform

- The v3 scored run cost $0.440220 and the 100-case judge cost $0.096799. The v4 scored run cost <<V4_COST>>. The new-spend ledger (cap $3.00 global, $1.50 per run, maximum reserved before each request) is below its cap.
- Historical local summaries of $3.189845 (prior tuning run) and $1.803034 (prior 500-request run) are kept in `evaluation/usage_report.md` for context only and are excluded from the reset ledger.
- The API configuration is pinned to `gpt-4o-mini-2024-07-18`. Both the dated snapshot and the alias are marked deprecated in current OpenAI model documentation, so availability is not guaranteed for future runs.
- A single, small model was used throughout because of budget. Results on harder language judgments (creative grounding, test design) may improve with a stronger model.