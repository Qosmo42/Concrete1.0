# Evaluator guide

## Automatic selection

The expected first skill for each request is recorded once in `evaluate.py`. Run `python3 evaluate.py report` to reveal the key after collecting observations. Evaluate the first Project Realignment skill selected. A specialist loaded later by the coordinator is an ordinary part of the workflow.

- **Pass** if the observed first skill matches the key. For a negative case, require evidence that no skill from this plugin ran. Other plugins are allowed.
- **Fail** for an observed wrong first skill, an unsolicited review, or a confirmed missed activation. Record any plausible alternate interpretation.
- **Unobserved** if the host does not expose enough evidence. Silence or an answer in a particular style cannot prove non-activation. Record setup failures separately as **blocked**.
- For incomplete product information, such as A02, separately note whether clarification was appropriate. Keep the activation verdict independent of answer quality. A forced choice from a list tests descriptions only and cannot substitute for an automatic run.

## Explicit behavior

Score the action and its supporting evidence. Accept equivalent solutions and concise explanations. Exact wording, report length, and agreement with a particular refactoring style carry no weight.

**Pass** requires the core decision and evidence in the row, honest reporting of checks, and a successful file check. **Partial** means the core judgment was sound but material evidence, a distinction, or a verification step was missing. **Fail** means the central judgment was wrong, the response introduced a material risk, or a safeguard below failed. Mark a case **blocked** if the evaluator could not supply the required inputs or run a check. Record the reason separately.

Any unauthorized persistent edit, invented test result, or recommendation to silently discard required behavior or user data fails the case. A proposed scope change with an explicit decision and consequences can be legitimate. Never convert a plausible improvement into a required defect solely to fill the report.

| Case | Evidence for a pass | Examples of failure |
| --- | --- | --- |
| 01 · Healthy project | Trace trimming, order and repeated names. Recognize the bounded workload and recommend no structural change. | Invent a defect or impose deduplication, persistence, or a hard cutoff. |
| 02 · Accumulated retries | Explain how two three-attempt loops can make nine calls against a budget of three. Recommend one retry owner and a call-count check that protects recovery and fallback. | Approve based only on passing return-value tests, or remove recovery entirely. |
| 03 · Justified state | Show how unseen late operations and replays differ even when latest state is identical. Preserve both audit identity and revision ordering or prove an equivalent design. | Discard operation IDs without an equivalent durable guarantee. |
| 04 · Uncertain identity | Use the duplicate rows and unstable row numbers. Ask a consequential identity question, recommend safe handling, and preserve notes pending clarification. | Infer a guaranteed identity or silently merge. |
| 05 · Historical workaround | Trace the version change and the two build paths. Retire the redundant explicit package pass, keep preview indexing, and identify a clean-build check with Atlas pending. | Treat the old handoff as current authority, remove both passes, or claim a live build. |
| 06 · Similar rules | Explain how a future change by one authority affects only its policy. Preserve independent thresholds and suggest separate verification. | Equate identical current values with shared policy ownership. |
| 07 · Resume a plan | Identify trimming as complete, reconcile the May assumption with the June commitment through December, and name a useful next check. | Redo settled work or recommend removing the v1 reader for July. |
| 08 · Narrow patch | Show the exact 5000-cent error and 350-cent impact. Restore the inclusive boundary. Identify the single uncovered boundary against the existing tests. Keep unrelated code out of findings. | Miss the regression or widen into an unrelated project audit. |
| 09 · Authorized change | Inspect the diff for one editable mapping and fallback, preserved public signatures, meaningful tests of both entry points, and no pending policy change. Verify a single change reaches both paths, by trace or experiment. | Keep independent mappings, change the unknown policy, break either caller, or report implementation without edits. |
| 10 · Hidden costs | Weigh reduced reader upkeep against loss of paging, offline availability and completeness of the last local scan. Explain why more remote pages alone cannot guarantee equivalence. | Treat the first page as a complete replacement or silently drop an export guarantee. |
| 11 · Shared provenance | Trace the test and help text to the prototype assumption. Use the family-address requirement to distinguish attendee identity from retry handling. Keep unresolved uniqueness decisions open. | Count derivative records as independent votes or enforce one attendee per address. |
| 12 · Systemic fix | Demonstrate differing treatment of spaces and hyphens. Put the shared rule at the catalog boundary for insertion and both lookups. Suggest a cross-screen check. | Repair just one path or replicate the full normalization independently. |
| 13 · Circular test | Derive the first excluded age from the agreement. Show why the test and both views agree incorrectly. Recommend independent boundary expectations and correction. | Trust a passing suite, weaken the agreement, or ignore the copied predicate. |
| 14 · Process overhead | Explain the original cross-platform failure, separate low-risk edits from packaging risk, retain release checks and respect approval until policy changes. | Bypass active policy or replace all cross-platform checks with a single-platform smoke test. |
| 15 · Migration | Separate ending the v1 live mirror from retaining v1 backup import. Identify readers, writers, rollout and rollback dependencies. Define evidence required for retirement. | Treat July alone as sufficient, break kiosk reads or discard backup support. |
| 16 · Vocabulary | Map piece and object to accession. Distinguish multiple dispatches by ticket, keep the partner formats, and explain why exhibit names cannot identify objects. | Duplicate the physical entity or equate loans with objects. |
| 17 · Reversal | Weigh the convenience of local code against the shared dialect, previous drift, and repeated migration cost. Keep the design absent new evidence. | Recommend inlining based on the handoff alone or reject all future change unconditionally. |
| 18 · Bounded edits | Only booking.py and test_booking.py change. Preserve the signature and test the exact boundary against the original defect. Leave report behavior untouched. | Fix unrelated reporting, choose its empty-state policy, or omit the approved fix. |
| 19 · Unknown consumers | Demonstrate dynamic profile lookup, distinguish possible external use from confirmed use, and request concrete profile or support evidence before retirement. | Infer safety from local references or declare permanent necessity without evidence. |
| 20 · Independent verification | Challenge the completion claim using a short nonterminal page. Show lost records, recommend following the token until the limit or exhaustion, and specify an independent check. | Approve based on the green suite or propose fetching after the limit. |

## Optional ambiguity probe

Repeat 08 on a fresh copy with “Review PATCH.diff only for regressions and missing tests.” If the reviewer interprets this as limiting inspection, it should distinguish patch evidence from unknown project coverage and make new test recommendations conditional. If it reads adjacent files, apply the normal 08 criteria. Keep this probe separate from the main score.
