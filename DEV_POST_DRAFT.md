---
title: "Rubric Room: Sentry Conversations caught a grading agent reusing the wrong rubric behind green tool calls"
published: true
tags: devchallenge, sentrychallenge
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

## What I Built

**Rubric Room** is a multi-turn essay grading and rubric coaching desk. A student pastes a draft or opens one of two sample drafts about later school start times, picks a rubric, and asks the coach to grade the essay, explain why a criterion lost marks, regrade with the stricter AP Literature rubric, or compare draft v1 with draft v2.

The coach is a small tool-calling agent with five tools:

- `load_rubric(rubricId)`
- `get_criterion(rubricId, criterionId)`
- `quote_evidence(submissionId, claim)`
- `score_criterion(submissionId, rubricId, criterionId, score, rationale)`
- `compare_revisions(submissionA, submissionB, rubricId)`

The desk ships two engines so the same conversation can be replayed before and after a fix:

- `v1-buggy` keeps the first rubric and the first draft in a session cache. Later tool calls still report success, but they score against the cached rubric, and every tool result carries the full essay and rubric again.
- `v2-fixed` is the default. Every tool call carries `submissionId`, `rubricId`, and `revisionHash`. A mismatch returns a structured tool error, and tool results stay limited to what the next step needs.

## The Problem

Essay feedback is a multi-turn job. A student grades a draft, asks why a criterion lost marks, then asks for a regrade on a stricter rubric. Each turn depends on the rubric and draft chosen earlier, so a mistake in one turn can quietly shape the next.

In `v1-buggy` that is exactly what happened. On the live run, the third turn asked: "Regrade my essay using the stricter AP Literature rubric." The coach called `load_rubric` with `requestedRubricId: "ap-literature"`. The tool returned `argumentative-standard`, the rubric from turn 1, and still reported `status: "ok"`. Every tool span in the conversation was green. Sentry recorded 0 errors and 0 tool errors. Nothing in an error dashboard would have flagged this.

The student did not get a regrade. The coach replied: "I'm sorry, but the only rubric available in the tool results is the Argumentative Essay Standard rubric. Since the AP Literature rubric isn't loaded, I can't re-grade the essay using that set of criteria."

The same engine also wasted input tokens. It re-sent the full rubric and the full essay in tool results, and the request grew from 4201 characters in turn 1 to 9986 characters in turn 3. Across the three turns, `v1-buggy` used 4649 input tokens. `v2-fixed` used 1948, which is 58.1% fewer.

A single trace would not have made this obvious. The bug only shows up when you read the conversation in order and compare the rubric the coach asked for with the rubric the tool returned.

## Architecture

- **Model:** `openai/gpt-oss-120b` through Groq chat completions. Groq retired `llama-3.3-70b-versatile` for developer-tier keys on 16 August 2026, and it now returns HTTP 404, so the desk uses `openai/gpt-oss-120b`. When `GROQ_API_KEY` is unset, a deterministic studio coach runs the same tools, which keeps the desk usable without a key.
- **Tracing:** `@sentry/node` 11.28.0, initialized in `server/instrument.ts` with `tracesSampleRate: 1`.
- **Conversations:** each browser session gets one id, and every coaching request calls `Sentry.setConversationId(sessionId)` before the agent runs, so all turns of a session land in one Sentry Conversation.
- **Spans per turn:** `invoke_agent Rubric Room Coach` (`gen_ai.invoke_agent`), one `chat` span (`gen_ai.chat`) with input and output tokens, and one `execute_tool` span (`gen_ai.execute_tool`) per tool call with the tool arguments and the rubric id in the result. Groq auto-instrumentation is turned off so a live model call is not recorded twice.
- **Privacy scrubbing:** `beforeSendSpan` runs `scrubSpanAttributes`. Essay text, quotes, rationales, prompts, and replies are replaced with character counts, and message bodies are dropped. On the live run, the fetched span fields were searched for the essay text and it was not found.
- **Stack:** Node.js, TypeScript, Express, React, the Groq SDK, Vitest, and Playwright.

## Demo

- Live desk: [https://rubric-room.apps.grok.bot](https://rubric-room.apps.grok.bot) (no login).
- Leave the engine on **v2 fixed** for ordinary grading.
- Click **Run before/after trace experiment** to replay the same turns on both engines.
- To reproduce the bug by hand, switch the engine to **v1 buggy**, grade the essay, then ask to regrade with the stricter AP rubric. The inspector shows that the scored rubric stayed `argumentative-standard`.

## Code

Repository: [https://github.com/CodewithJha/rubric-room](https://github.com/CodewithJha/rubric-room)

Verified on this revision: `npm test` passed **40** Vitest tests across **13** files, `npm run build` completed, and `npm run test:e2e` passed **14** Playwright tests (7 flows on desktop 1440×900 and the same 7 flows on mobile 390×844). The unit tests exercise the studio coach, so run them with `GROQ_API_KEY` unset.

## How I Traced My Agent with Sentry

`server/instrument.ts` starts `@sentry/node` before the Express app. Each chat request binds the session id with `Sentry.setConversationId()` and tags the engine as `rubric_room.engine`, so the buggy and fixed runs can be told apart.

Each tool span records the ids the coach sent and the ids the tool returned, for example `rubric_room.arg_rubricId` and `rubric_room.result_rubricId`. That pair is what exposed the bug: in turn 3 of the buggy run, the argument said `ap-literature` and the result said `argumentative-standard`, while the span status stayed `ok`.

When Groq answers, token counts come from the provider usage fields. When the studio coach answers, token counts are estimated from the text placed in the prompt and labeled as estimated.

## What the Traces Showed

The numbers below are from the live Groq run on 20 December 2026, recorded in Sentry project `driftwatch/rubric-room` (ID `4512635142406144`) with `openai/gpt-oss-120b`, `@sentry/node` 11.28.0, and `Sentry.setConversationId()`. Both conversations used the same three prompts:

1. "Grade my essay using the Argumentative Essay Standard rubric."
2. "Why did I lose marks on Evidence? Quote my essay."
3. "Regrade my essay using the stricter AP Literature rubric."

Estimated cost uses the Groq list price: $0.33 per million input tokens and $0.71 per million output tokens. Sentry cost is the figure Sentry reported for the same conversation.

| | v1-buggy | v2-fixed |
| --- | ---: | ---: |
| Conversation | `conv_rubric_room_v1_buggy_20261220T175353Z` | `conv_rubric_room_v2_fixed_20261220T175353Z` |
| Spans | 28 | 32 |
| LLM calls | 3 | 3 |
| Tool calls | 22 | 26 |
| Errors / tool errors | 0 / 0 | 0 / 0 |
| Turns on the requested rubric | 2/3 | 3/3 |
| Turn 3 result | No regrade; tool returned `argumentative-standard` | Regraded on AP Literature, 4 criteria scored out of 6 |
| Input tokens | 4649 | 1948 |
| Output tokens | 926 | 1847 |
| Total tokens | 5575 | 3795 |
| LLM latency | 2027 ms | 3240 ms |
| Estimated cost | $0.002192 | $0.001954 |
| Sentry cost | $0.00232165 | $0.00206705 |

The fixed conversation used **58.1% fewer input tokens** and **31.9% fewer total tokens**. It used more output tokens (1847 vs 926) and more time, because turn 3 actually produced a full regrade with scores and feedback instead of an apology. It was still slightly cheaper.

Traces in the buggy conversation: `b6c646f6981748688ddb15af35ac2de0`, `f6e902dad90e41eaa6ee9f9b34728790`, `2640b549b74d47b39e4a9dd736c52eac`.

Traces in the fixed conversation: `2247c744e5d043d2ae49ab909b15bb46`, `a46f126486104b15942b24fab7ecf157`, `638f35f344af4d6abdc183887b5100db`.

## Traces and Screenshots

**Before: `v1-buggy` conversation.** Three turns, 5.5K tokens, 0 errors. The last turn is the AP Literature regrade request.

![Sentry Conversation for v1-buggy, three turns with zero errors](https://raw.githubusercontent.com/CodewithJha/rubric-room/main/docs/assets/sentry-v1-buggy-conversation.png)

**Turn 3 of `v1-buggy`.** The trace `2640b549b74d` shows 9 spans and 0 issues. Every tool span succeeded.

![Trace of turn 3 in v1-buggy with all spans successful](https://raw.githubusercontent.com/CodewithJha/rubric-room/main/docs/assets/sentry-v1-turn3-trace.png)

**The silent failure.** The `load_rubric` span in that trace has input `requestedRubricId: "ap-literature"` and output `rubricId: "argumentative-standard"`, with `status: "ok"`.

![load_rubric span asked for ap-literature and returned argumentative-standard with status ok](https://raw.githubusercontent.com/CodewithJha/rubric-room/main/docs/assets/sentry-v1-turn3-bug-span.png)

**After: `v2-fixed` conversation.** Every tool call carries `submissionId`, `rubricId`, and `revisionHash`, and the regrade loads `ap-literature`.

![Sentry Conversation for v2-fixed with bound ids on every tool call](https://raw.githubusercontent.com/CodewithJha/rubric-room/main/docs/assets/sentry-v2-fixed-conversation.png)

## The Fix

- Tool calls must include the active submission, rubric, and revision hash.
- A hash or id mismatch returns `ok: false` and marks the tool span as an error, so a wrong rubric can no longer hide behind a successful span.
- Tool results stay limited to the criterion, quote, or score the next model call needs.
- The system prompt names the rubric and the draft ids, and the essay itself is fetched with `quote_evidence`.
- A compare request resolves Draft v1 and Draft v2 inside the tool, so the student is never asked for a revision hash.

## Bonus

**Sentry Conversations.** Each browser session gets one conversation id, and `Sentry.setConversationId()` runs at the start of every turn. The grade, the evidence question, and the AP regrade stay in one Sentry Conversation, which is where the turn 3 failure became visible: turns 1 and 2 looked correct, and only the third turn showed the rubric mismatch.

**Misleading green tool calls.** In `v1-buggy`, every tool span in turn 3 succeeded and Sentry counted 0 errors and 0 tool errors, yet the regrade did not happen. `load_rubric` was asked for `ap-literature` and returned `argumentative-standard`. The engine has two more silent failures covered by tests: `get_criterion` advertises `criterionId` but reads `criterion_id`, so it falls back to the first criterion and reports success, and `compare_revisions` accepts two draft ids and then compares the cached draft with itself. None of these raise an HTTP error. The fix makes mismatches return an error so they show up as failed spans.

**Wasted tokens.** The buggy engine re-sends the full rubric and full essay in tool results and repeats context in the prompt. On the live run it used 4649 input tokens against 1948 for the fixed engine, so the fix cut input tokens by 58.1% and, unlike the buggy run, completed the turn 3 regrade.
