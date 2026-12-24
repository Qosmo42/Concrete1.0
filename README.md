# Rubric Room

Rubric Room is a multi-turn essay grading and rubric coaching desk. A student can grade a draft, ask why a criterion lost points, regrade with a stricter rubric, and compare draft v1 with draft v2. Every coaching turn is traced with Sentry Agent Tracing: model calls, tool calls, token usage, latency, and estimated cost.

The desk ships two engines so the same three-turn conversation can be replayed before and after a fix:

- `v2-fixed` is the default. Every tool call carries `submissionId`, `rubricId`, and `revisionHash`. A mismatch returns a structured tool error.
- `v1-buggy` keeps the first rubric and the first draft in a session cache. Later tool calls still return success, but they score the cached rubric and re-send the full essay and rubric on every step.

## Architecture

```mermaid
flowchart LR
  Browser["Rubric Room desk"] --> API["Express API"]
  API --> Session["In-memory session"]
  API --> Agent["Rubric Room Coach"]
  Agent --> Studio["Studio coach"]
  Agent --> Groq["Groq chat completions"]
  Agent --> Tools["Rubric tools"]
  Tools --> Rubrics["Rubric catalog"]
  Tools --> Essays["Draft store"]
  Agent --> Trace["Sentry Agent Tracing"]
  Trace --> Sentry["Sentry Conversations"]
  API --> Inspector["Trace inspector"]
```

The coach calls five tools:

| Tool | What it does |
| --- | --- |
| `load_rubric(rubricId)` | Loads Argumentative Essay Standard, AP Literature Strict, or Technical Writing Rubric |
| `get_criterion(rubricId, criterionId)` | Returns scoring bands and the point weight |
| `quote_evidence(submissionId, claim)` | Returns a verbatim quote and line range |
| `score_criterion(submissionId, rubricId, criterionId, score, rationale)` | Records one criterion score |
| `compare_revisions(submissionA, submissionB, rubricId)` | Compares two drafts |

## Run locally

```bash
npm install
npm test
npm run build
PORT=8787 npm start
```

Open `http://127.0.0.1:8787`.

For development with the Vite client:

```bash
npm run dev
```

In a second terminal, from the repo root, run `npx vite` and open the Vite URL. The Vite config proxies `/api` to port 8787.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | No | When set, coaching turns call Groq. When unset, the studio coach runs a deterministic tool loop so the desk stays usable. |
| `RR_MODEL` | No | Groq model id. Defaults to `openai/gpt-oss-120b`. |
| `SENTRY_DSN` | No | When set, agent spans are sent to Sentry and the trace inspector shows live ingestion. When unset, the same spans stay in the desk inspector only. |
| `SENTRY_ENVIRONMENT` | No | Sentry environment name. |
| `PORT` | No | HTTP port. Defaults to 8787. |

Groq retired `llama-3.3-70b-versatile` for developer-tier keys on 16 August 2026, and that model now returns HTTP 404. The desk calls `openai/gpt-oss-120b` unless `RR_MODEL` names another model. If the live call fails, the turn falls back to the studio coach.

## Sentry Agent Tracing

`server/instrument.ts` initializes `@sentry/node` with `tracesSampleRate: 1`. Each chat request calls `Sentry.setConversationId(sessionId)` before the agent runs, so every turn in the session shares one conversation.

Each turn creates:

- `invoke_agent Rubric Room Coach` (`gen_ai.invoke_agent`)
- `chat <model>` (`gen_ai.chat`) with input and output tokens, plus character and word counts
- `execute_tool <name>` (`gen_ai.execute_tool`) with the tool name, rubric and submission ids, revision hash, and structured verdict

Sentry spans do not include the visitor's essay text or chat prompt. The desk inspector still shows the local tool trace for the current session.

Groq auto-instrumentation is turned off so a live model call is not recorded twice. The manual chat span records provider usage when Groq answers, and the studio estimator otherwise.

In Sentry, open Dashboards → AI Agents, then the Conversations view, and search for the conversation id shown in the inspector.

## Before and after experiment

Chat turns are limited per IP and per session. Each live Groq call counts against a daily ceiling of 200 calls, and later turns use the demo coach. New sessions are limited to 40 per IP in a 10-minute window, and the desk keeps at most 240 sessions in memory. Draft ids are looked up only when the session actually owns that draft. A question may be at most 1500 characters, and a pasted essay at most 8000. After the paid-model budget for the window is used, later turns stay available on the built-in demo coach. After the hard limit, the desk returns a 429 asking the visitor to wait a few minutes.

An evidence question or an AP regrade can be the first prompt. The coach grades the draft already loaded in the editor and quotes it. It does not ask the student to paste the essay.

A compare request never asks the student for a revision hash or submission id. `compare_revisions` resolves Draft v1 and Draft v2 from the session, including both revision hashes, and returns the score change with a quote from each draft. Coach replies render GFM Markdown, including tables and italics. Student-facing headings say Draft v1 and Draft v2.

The desk button **Run before/after trace experiment** starts with `POST /api/experiment`, then runs one coaching turn per `POST /api/experiment/turn` so each request stays short. The same three prompts run on both engines:

1. Grade my essay
2. Regrade with the stricter AP rubric
3. Compare Draft v1 vs v2

From the command line:

```bash
npm run experiment
```

### What the live Sentry run showed

These figures are from the live Groq run on 20 December 2026, traced into Sentry project `driftwatch/rubric-room` (ID `4512635142406144`). The model was `openai/gpt-oss-120b`. Spans were recorded with `@sentry/node` 11.28.0 and `Sentry.setConversationId()`. Estimated cost uses the Groq list price: $0.33 per million input tokens and $0.71 per million output tokens. The Sentry cost column is the cost Sentry reported for the same conversation.

| | v1-buggy | v2-fixed |
| --- | ---: | ---: |
| Conversation | `conv_rubric_room_v1_buggy_20261220T175353Z` | `conv_rubric_room_v2_fixed_20261220T175353Z` |
| Spans | 28 | 32 |
| Errors | 0 | 0 |
| Input tokens | 4649 | 1948 |
| Output tokens | 926 | 1847 |
| Total tokens | 5575 | 3795 |
| Latency | 2027 ms | 3240 ms |
| Estimated cost | $0.002192 | $0.001954 |
| Sentry cost | $0.00232165 | $0.00206705 |

The fixed conversation used 58.1% fewer input tokens and 31.9% fewer total tokens than the buggy conversation.

On `v1-buggy`, turn 3 failed behind tool calls that all stayed successful. The conversation traces are `b6c646f6981748688ddb15af35ac2de0`, `f6e902dad90e41eaa6ee9f9b34728790`, and `2640b549b74d47b39e4a9dd736c52eac`.

On `v2-fixed`, turn 3 graded cleanly on the AP Literature scale. The conversation traces are `2247c744e5d043d2ae49ab909b15bb46`, `a46f126486104b15942b24fab7ecf157`, and `638f35f344af4d6abdc183887b5100db`.

A local `npm run experiment` without a Groq key still uses the studio coach. Those token counts are estimated and are not the live figures above.

## Screenshots

These are real captures from Sentry project `driftwatch/rubric-room` for the live run described above.

![Sentry Conversation for v1-buggy](docs/assets/sentry-v1-buggy-conversation.png)

![Turn 3 trace of v1-buggy, all spans successful](docs/assets/sentry-v1-turn3-trace.png)

![Turn 3 load_rubric span asked for ap-literature and returned argumentative-standard with status ok](docs/assets/sentry-v1-turn3-bug-span.png)

![Sentry Conversation for v2-fixed](docs/assets/sentry-v2-fixed-conversation.png)

## The bug and the fix

In `v1-buggy`:

- The first `load_rubric` caches the rubric id. A later request for `ap-literature-strict` still returns `argumentative-standard`.
- `get_criterion` advertises `criterionId` and reads `criterion_id`. When that field is absent, the tool returns the first criterion and reports success.
- `quote_evidence` marks a miss as a match and returns the opening line.
- `compare_revisions` replaces the second draft with the cached first draft.
- Tool results include the full rubric and the full essay text, and the system prompt repeats both drafts and the full rubric catalog.

In `v2-fixed`:

- Tool calls must include the active submission, rubric, and revision hash.
- A hash or id mismatch returns `ok: false` and marks the tool span as an error.
- Tool results stay limited to the criterion, quote, or score the next model call needs.
- The system prompt names the rubric and the draft ids. The essay itself is fetched with `quote_evidence`.

## Tests

```bash
npm test
npm run test:e2e
```

The unit suite exercises the studio coach, so run it with `GROQ_API_KEY` unset. It covers the five tools, the rubric-bleed bug, the fixed binding checks, draft comparison without a student-supplied hash, GFM comparison replies, conversation ids on traces, token and cost accounting, Sentry span export, trace privacy, spend and session limits, and the HTTP API. The Playwright suite covers the desk at 1440×900 and 390×844, including rendered comparison tables and italics, the before/after experiment, and a readable error when an API response is HTML.

## Verification notes

- The live Sentry figures above come from project `driftwatch/rubric-room`.
- `npm test` passed: 13 files, 40 tests.
- `npm run build` completed.
- `npm run test:e2e` passed: 14 tests, 7 flows on desktop 1440×900 and the same 7 flows on mobile 390×844.
