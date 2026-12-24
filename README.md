# LLM Quality Grader — deterministic local-LLM eval

A local-LLM quality eval that needs **no human and no LLM judge**. It has 92 prompts on practical engineering, automotive, software and business topics, and every prompt was written to be graded mechanically.

The items come in three tiers, and you choose which to run:
- **core** (53 items): everyday tasks a capable model should get right.
- **hard** (21 items): multi-step problems that separate strong configurations. Examples: a loaded Wheatstone bridge, CAN signal decoding in both byte orders, an ISO-TP/OBD-II decoder, an event-driven scheduler, a fixed-point PID, DST-correct timesheets, and service-bulletin precedence.
- **ultra** (18 items): long exact bookkeeping, searches with one provable optimum, and code with unforgiving edge cases. Examples: a spreadsheet engine with cycle detection, an aligned memory pool with in-place resize, an async cache with races, a resource-constrained schedule, and three simultaneous wiring faults. **Ultra is all-or-nothing**: an answer with any mistake scores 0. The report still shows which checks were missed.

Reports give overall, per-tier and per-category scores.

| Section | Items (core + hard + ultra) | How it is graded |
|---|---:|---|
| A. Electrical / circuit design | 13 + 4 + 3 | JSON fields: numbers with tolerances (references computed from formulas in code), enums, booleans |
| B. Automotive diagnostics | 7 + 3 + 2 | JSON fields; diagnostic reasoning as fixed choices; procedure order graded by precedence constraints |
| C. Software: write code | 12 + 4 + 4 | Hidden unit tests (TypeScript, Python, SQLite, C++) run in a sandbox; score = tests passed / total (ultra: all must pass) |
| D. Software: find the bug | 6 + 3 + 3 | Buggy code + required behaviour; hidden tests target each bug (the original buggy code fails them) |
| E. Business math | 6 + 3 + 2 | JSON numeric fields |
| F. Instruction following | 5 + 2 + 2 | Strict-JSON, exact CSV, and mechanically checkable writing constraints (word limits, required facts, forbidden numbers/words, line formats) |
| G. Rules, lookup & honesty | 4 + 2 + 2 | Rulebook application, points tables, and abstention (inventing an answer where `INSUFFICIENT_INFORMATION`/null is required caps the item at 0.5) |

The full prompt text and every check: [`PROMPTS.md`](PROMPTS.md) (regenerate with `python3 run.py prompts`).

![Leaderboard: Claude models through Claude Code, with scores by category. Earlier local runs at temperature 0 are archived in archive/temp0](comparisons/leaderboard.png)

## Running it

```bash
cd llmQualityGrader
python3 run.py            # asks for: server URL/host, port, reasoning level, question set, runs, concurrency, max tokens, notes, notification
```

Or non-interactively:

```bash
python3 run.py run --url llm-box.example.net --port 8000 --effort high --tier all --runs 3 \
                   --notes "Q5_K_M, llama.cpp b6123, 1×5090"
```

- **URL**: a host, `host:port`, or full URL. `/v1` is added if missing. Without a scheme, https is tried first, then http.
- **Port**: overrides any port in the URL. Leave it blank to use the URL's port or the scheme default.
- **Reasoning level**: if the server lists the model's supported efforts, only those are offered. `default` sends no `reasoning_effort` at all.
- **Question set** (`--tier`, default all): `core`, `hard`, `ultra`, `all`, or a mix such as `core,hard`. The overall score covers only the questions asked, so compare results that used the same set; `compare` and `leaderboard` warn when they differ.
- **Runs**: full passes over the suite. Each run's score is kept, and the report shows the average and every run.
- **Concurrent requests** (`--concurrency`, default 1): how many prompts are sent at once. Runs themselves still go one after another. Use 1 for wall-clock and latency figures you want to compare; higher values finish sooner but slow each request.
- **Max output tokens** (`--max-tokens`, default 32768, or 65536 when ultra is included): the limit per answer, reasoning included. If a model hits it, the live log, terminal summary and report name the item and say whether it ran out while still reasoning (no answer) or was cut off partway through the answer. Replies that stop with no answer at all are listed too.
- **Notes**: free text such as quantization, GPU or backend version (`--notes` when non-interactive). It is shown at the top of the report, on the result image and in comparisons.
- **Notification** (`--ntfy`, default off): get a push message when the run is done, through [ntfy](https://ntfy.sh). Subscribe to a topic in the ntfy app, then enter the same topic name, or a full URL such as `https://ntfy.example.net/my-topic` for your own server. The message has the model name, reasoning level, scores, question and run counts, time, and how many requests failed. You also get one if the run stops on an error, but not if you stop it yourself.
  - Anyone who knows an ntfy.sh topic can read it, so pick a name that is hard to guess. The topic is never written to disk.
  - Set `LQG_NTFY` to have a default topic, and `LQG_NTFY_TOKEN` if your topic needs an access token.
- The model is auto-selected if the server serves only one. Otherwise it asks, or use `--model`.
- **Sampling is left to the server by default**: no temperature, seed, top_p or other sampling field is sent, so each model runs with whatever its server is set to (for example a Brilliance profile's `temp`, `top-p`, `top-k`), usually the model maker's recommended settings. To choose them yourself, pass `--temperature`, `--seed`, or `--extra-body '{"top_p":0.95,"top_k":20}'`; a value in the request overrides the server's default. Results record what was sent. They also record the server's own defaults: at the start of every run, and again whenever a run is resumed or refreshed, the grader reads the server's `/props` page (offered by Radiance/Brilliance and llama.cpp) and saves its temperature, top_k, top_p, penalties and other sampling fields in `meta.json` under `server_sampling`. Reports and cards show them (e.g. `temp 1.0 · top_k 20 · top_p 0.95 (server)`), mark anything the grader sent itself as `(sent)`, and warn if the defaults changed between sittings. These are the defaults when each sitting began, not proof of every request. Hosted services, and servers without `/props`, are shown as not recorded. The leaderboard keeps results with different settings, sent or server, in separate rows.
- **What is still sent**: the question, the model name, the token limit (`--max-tokens`, so every model gets the same allowance; a server-side cap such as Brilliance's `max-tokens-cap` still cuts it shorter), and the reasoning level only if you choose one (`default` sends none).
- Other flags: `--only A01,C03`, `--api-key`.
- **API key**: if the server needs one, pass `--api-key`, or set `LQG_API_KEY` or `OPENAI_API_KEY` (for `claude-api`, see below). When running interactively, a server that answers 401/403 makes the tool ask for the key with hidden input. The key is sent only as a `Bearer` header, is never written to disk, and is scrubbed from outputs if a model ever echoes it.
- An interrupted run continues with `python3 run.py run --resume results/<dir>`. A run's time is saved after every answer, so a run's time is the total of its sittings, not just the last one. Each sitting counts up to its last successful answer, so time spent waiting on a server that has gone down is left out, and so is the pause between sittings.
- After a question is reworded, `python3 run.py refresh results/<dir>` asks just the changed questions again (see [When questions change](#when-questions-change)).

Each result goes to `results/<timestamp>_<model>_<effort>/`:

| File | Contents |
|---|---|
| `meta.json` | model + everything the server reports about it (backend, context length, supported efforts, VRAM…), settings, per-run wall clock, suite hash, grader version, toolchain versions. **No endpoint.** |
| `responses.jsonl` | every raw answer + reasoning text, tokens (prompt/completion/reasoning), latency, finish reason |
| `scores.json` | per run, per item: score and every check/test result |
| `summary.json` / `report.md` | overall, per-tier and per-category **average + each run's score + spread**, average usage per run (tokens, wall clock, tok/s, latency, errors, truncations, tool-call attempts), per-item scores, and which checks were missed |
| `card.png` / `card.svg` | a shareable one-image summary: score tiles, per-category bars (average) with a dot and the score for each run, usage, and the lowest-scoring items |

## Testing Claude with your Claude Code login

If [Claude Code](https://code.claude.com) is installed and signed in, the same questions can be asked to Claude without an API key:

```bash
python3 run.py run --url claude-code --model sonnet --effort high --tier ultra --runs 1
```

Or enter `claude-code` when asked for the server. Models: `sonnet`, `opus`, `haiku`, `fable`, or a full model name.

- It uses up your Claude plan's limits. If a limit is reached the run pauses without grading; continue later with `--resume`.
- Every question is a fresh session with no tools, project files, settings or memory. Claude Code still adds a few hundred tokens of its own instructions, so results are marked "Claude Code" and are never pooled with others.
- Temperature and seed can't be set, so expect some variation between runs. API keys in the environment are ignored.
- The model can see the account's email address, so it is removed from everything that is saved.

## Testing hosted models: Claude API, OpenAI API, Codex

Enter one of these instead of a server address (or pass it as `--url`):

| `--url` | What it uses | Pays from | Needs |
|---|---|---|---|
| `claude-code` | Claude Code, signed in (above) | your Claude plan | `claude` installed and signed in |
| `claude-api` | Anthropic's Messages API | your Anthropic Console account, per token | `pip install anthropic`, then `ant auth login`, or `ANTHROPIC_API_KEY`, or `--api-key` |
| `openai` | OpenAI's API | your OpenAI API account, per token | `OPENAI_API_KEY` or `--api-key` (asked for if missing) |
| `codex` | the Codex command, signed in with ChatGPT | your ChatGPT plan | `npm install -g @openai/codex`, then `codex login` |

```bash
python3 run.py run --url claude-api --model claude-opus-5-5 --effort high --runs 3
python3 run.py run --url openai --model <model> --effort high --runs 3
python3 run.py run --url codex --model <model> --effort high --runs 3
```

- **Model**: the Claude API and OpenAI list their models to choose from (chat models only, for OpenAI). Codex lists the models in its own model picker for your account (from `codex debug models`), best first, plus a "Codex's default" choice recorded as `codex-default`. If the list can't be read, type a model name instead.
- **Check before the run**: one tiny request with the chosen model and reasoning level. A wrong key, a missing login, or a reasoning level the model refuses stops it before any question is asked.
- **Reasoning level**: `default` sends none. Claude API: `none`, `low` to `max` (`none` turns thinking off where the model allows it; Claude Opus 5.5 doesn't). OpenAI: `none` to `xhigh`. Codex: the levels the chosen model supports, as listed by Codex.
- **Temperature and seed are not sent** to any of these: current Claude models and OpenAI's reasoning models refuse them, and Codex can't set them. Expect some variation between runs.
- **Rate limits** are waited out and retried. **Running out of credit** or a plan limit pauses the run without grading; continue with `--resume` once it's sorted out.
- **Refusals** (the Claude API's `refusal` stop) score 0 and are listed in the report as "the model declined to answer". The grader doesn't switch to another model when Claude declines, so every answer in a result comes from the model named.
- **Claude API**: thinking is adaptive with summarized reasoning, so the report can show it. Answers are streamed, so long ones aren't cut off by connection timeouts.
- **OpenAI**: OpenAI returns no reasoning text, only how many tokens it used. Its reasoning models need `max_completion_tokens` instead of `max_tokens`; the grader sends that automatically.
- **Codex** is an agent, so its tools are switched off: no shell, web search, browser, apps or helpers, a read-only sandbox, an empty folder, and your Codex config and rules ignored. If the model calls a tool anyway, that answer is rejected and asked again, never graded. Codex adds its own instructions to every question and can't set the output token limit. The signed-in account's email is removed from everything saved.
- Results from each of these are labelled with where the answers came from and are never pooled with other results, including results for the same model by another route.

## Comparing results

```bash
python3 run.py compare                    # lists graded results, asks which to compare (e.g. 1,3,4 or all)
python3 run.py compare --select 2,5       # non-interactive
```

This writes `comparisons/compare_<timestamp>.md`, with one column per result:
- **overall and per-category scores**, each shown as the average followed by the individual runs;
- tokens, wall clock, tok/s and latency;
- per-item averages, with items where the results disagree by 0.25 or more flagged ◆;
- each result's model details.

It also writes a matching `compare_<timestamp>.png`/`.svg` chart: grouped bars per category (one colour per result, up to 8), a dot for each run, and a usage table.

It warns if the results used different suite or grader versions. Older results are graded on the items they were actually asked, so results from before the ultra tier stay valid and comparable with new `core,hard` runs.

## Leaderboard

```bash
python3 run.py leaderboard                # asks which results to include
python3 run.py leaderboard --select all   # every graded result
```

This writes `comparisons/leaderboard_<timestamp>.md` with a matching `.png`/`.svg`: models ranked by overall score, with the model name, score, output tokens and time for each, then a heat map of every model's average score in each category (fixed 10-point colour bands, so colours mean the same on every card). Notes are shown in full; all rows grow together to fit the longest one. There is no limit on the number of rows.

Separate sessions of the same model become one row showing the average and every run's score. They are combined only if the model, reasoning level, notes, request settings, concurrency, suite and grader version all match, so put anything that differs (such as the quantization) in the notes.

## Sharing results safely

Everything under `results/` and `comparisons/` is meant to be posted publicly:
- The server URL is **never written** into results. It is kept only in `.local/endpoints.json`, which is git-ignored and used by `--resume`.
- Before anything is written, every file is scrubbed: endpoint hostnames, this machine's hostname and your username are replaced, and your home directory becomes `~`.
- Model answers are scrubbed the same way, in case a model echoes a path.
- `python3 run.py audit` scans all results and comparisons for anything sensitive. `audit --fix` cleans older result folders in place.

PNG rendering uses headless Chromium if installed, else `cairosvg`. If neither is available, only the SVG is written.

## How runs are combined

**Everything is averaged** over the runs: scores (overall, per tier, per category and per item), tokens, time and speed. Every run counts, and the overall score always equals the average of its items. Each run's own figures are listed next to the average, so an unusual run is easy to spot. Errors, token-limit hits and tool-call attempts are totals.

**Tool-call attempts** are answers where the model tried to call a tool. Model servers and APIs are never offered any tools, so nothing runs: the text is graded like any other answer, and the report lists the item, run and tool so you can tell "tried to use a tool" from "got it wrong". Results graded before this was added show "—" until regraded with `python3 run.py grade results/<dir>`.

## Determinism

- Grading is a pure function of the answer text. Re-grading the same answers gives byte-identical `scores.json` (`python3 run.py grade results/<dir>`). There are no clocks, randomness or network involved in grading.
- Run-to-run variance therefore comes **only from the model** (sampling, batching). With the server's sampling defaults (usually a temperature above 0), answers differ between runs, which is why the default is 3 runs. That is what the per-run columns and the "stable items" count measure.
- JSON is extracted leniently: a bare object, a fenced block, or the last parsable `{…}`, with `<think>` stripped. Values are checked strictly. Only F01 also requires the bare-object format.
- "Negative" constraints (e.g. "no other numbers") earn credit only when at least half the positive checks pass, so an evasive non-answer scores 0.

## Sandbox

Model-written code runs under bubblewrap: read-only host filesystem, private `/tmp`, no network, separate PID/IPC namespaces and a hard timeout. Each test gets a fresh temp directory, deleted afterwards. Requirements: `python3` ≥ 3.10, `node` ≥ 23 (runs TypeScript natively), `g++`, and `bwrap`. `--unsafe-no-sandbox` exists, but don't use it on a machine you care about.

## Verifying the grader

```bash
python3 run.py selftest
```

The self-tests check that:
- every item's golden answer scores 1.0, and empty or evasive answers score 0;
- the original buggy snippet in every D prompt fails its tests;
- perturbing any numeric field, or flipping any enum or boolean, in a JSON answer loses points;
- fabricated answers on the abstention items are capped;
- the text-constraint checks catch their violations;
- ultra answers with any mistake score 0, and the ultra search problems have the optimum claimed;
- grading twice gives identical output.

Change the suite only together with its golden answer (`suite/golden/` for code, the `golden` dict in each `suite/*.py` for JSON/text). Then rerun `selftest`. Any suite change alters the suite hash recorded in each result, and `compare` flags mixed versions.

## When questions change

Each result records a fingerprint of every question it asked. If a question is later reworded, its saved answers are to the old wording:

- `grade` warns and names the changed questions. The result keeps its old suite hash, so the leaderboard never pools it with results for the new wording.
- `python3 run.py refresh results/<dir> [more dirs]` asks **only the changed questions** again, with the result's saved settings, then regrades. The old answers move to `responses_superseded.jsonl`, nothing is deleted, and `meta.json` logs the refresh. Run times stay as measured; tokens include the new answers. Use `--url` if the server isn't remembered for that result.
- If no wording changed (only how a question is graded), `refresh` just regrades.

Question-set history:

| Suite | What changed |
|---|---|
| v1 (`98f24da963015514` with all tiers) | first release with core, hard and ultra |
| v2 (`a962809a06fb41e4` with all tiers) | B05 now states the goal (find the source of the voltage); B07 says what the 120 Ω reading is; A16 accepts 3633 or 3634 for the ADC code, both within the allowed resistance tolerance. Results from v1 need `refresh` (B05 and B07 only). |
| v3 (`8762012b05760d7f` with all tiers) | No question changed. C19's speed test now limits CPU time instead of clock time, so a busy machine can't fail a correct answer. Results from v2 only need `grade`. |

Releasing a change: add the previous set's fingerprints to `suite/history.py` before editing any question.

## Layout

```
run.py                 CLI: run / grade / refresh / compare / leaderboard / prompts / selftest / audit
lqg/                 client, JSON+code extraction, check primitives, sandbox, reports, images, privacy
lqg/framework/       tiny test frameworks used by hidden tests (py / mjs / hpp)
suite/a_…g_*.py        core-tier prompts, reference values and checks
suite/hard_*.py        hard-tier prompts
suite/ultra_*.py       ultra-tier prompts
suite/tests/           hidden tests for C and D items
suite/golden/          reference solutions for C and D items
selftest/              grader self-tests
```

## License

GPL-3.0. See [LICENSE](LICENSE).
