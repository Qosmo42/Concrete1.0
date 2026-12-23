# Editing Infra/ui with Codex CLI and CodeAtlas

Across two pairs with a verified CodeAtlas call, combined input and output fell by **8.2%**. Excluding cached input, the combined count rose by **7.1%**. These measurements do not establish savings in cost or account quota.

| Task | Without MCP | With MCP | Change | Without MCP, excluding cache | With MCP, excluding cache |
| --- | ---: | ---: | ---: | ---: | ---: |
| Email validation | 77,287 | 80,905 | +4.7% | 8,928 | 9,987 |
| React text truncation | 96,859 | 78,965 | −18.5% | 9,247 | 9,479 |
| Total | 174,146 | 159,870 | −8.2% | 18,175 | 19,466 |

| Token category | Without MCP | With MCP |
| --- | ---: | ---: |
| Input | 172,675 | 158,466 |
| Cached input | 155,971 | 140,404 |
| Uncached input | 16,704 | 18,062 |
| Output | 1,471 | 1,404 |

Cached input fell by 15,567 tokens while the other categories together grew by 1,291. The React task used two shell commands with CodeAtlas and four without it. The email task used two in each run. After receiving the right snippet through MCP, Codex also read the file in the terminal in both sessions.

## Setup

Six independent Codex CLI 0.153.4 sessions used gpt-6-astra with low reasoning effort. Two preliminary requests for unavailable models failed before execution and returned no usage. Each session started from a separate git archive of revision 4b466c7c90b0296d47e7481a810a9363a3ec055f. Each pair used the same prompt, model settings and write permissions. The historical prompts were in Russian. The current harness uses English translations.

Control runs omitted CodeAtlas. MCP runs used the stdio settings from `codex mcp get codeatlas` and an isolated cache. Two runs granted session-only approval for CodeAtlas reads.

The file size formatting pair used 96,484 tokens without MCP and 80,429 with the server connected. The client denied the context call because approval was unavailable. Codex completed the edit through the shell. We excluded this pair and did not rerun it.

## Verification

All three pairs produced byte-identical edits. Checks covered SI and IEC units, nonfinite values, precision, exports, valid and invalid email addresses, horizontal and vertical overflow, and observer cleanup across four browser API combinations. The hook tests used React and DOM substitutes. The experiment omitted a full Infra/ui build and browser tests.

## Data and reproduction

[Usage records](test/codex-usage.json) come from `turn.completed.usage` in the [Codex CLI JSONL stream](https://developers.openai.com/codex/noninteractive/). Total usage is input_tokens + output_tokens. The second measure subtracts cached_input_tokens. Reasoning tokens are already part of output. Local E5 inference is outside the Codex counters. One run per variant and task gives limited evidence about other projects or models.

The [runner](scripts/codex-ab.js) takes a clean checkout path, an output directory, a task (`size`, `email` or `overflow`) and a variant (`plain` or `mcp`). Each invocation uses Codex quota and sends the code it reads to the model. Keep the output directory private and outside the repository. It contains project copies and logs. After all six sessions, the [checker](scripts/check-codex-ab.js) takes the same first two arguments and excludes pairs without a successful hybrid context call.
