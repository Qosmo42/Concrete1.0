# Agent Inspector

Agent Inspector is a local, harness-agnostic postmortem tool for AI-agent runs. Given an **AgentProfile** describing the task contract and a normalized **RunTrace** of what the agent actually saw and did, it produces a structured, evidence-backed **Finding**.

It is a v0.1 research prototype — not a hosted service, dashboard, or turnkey harness plugin. It does not automatically capture sessions. It reads explicit inputs and calls an OpenAI-compatible chat-completions API to produce its analysis.

## What it does

- Accepts an AgentProfile JSON and a normalized RunTrace JSON.
- Reads DSH v4 session logs and Codex rollout exports into the common trace format.
- Asks an examiner model for a structured Finding: verdict, failure class, summary, evidence, earliest divergence/state change, likely cause, suggested fix, verification and caveats.
- Validates every cited event id and quote against the trace. Invalid JSON or citations are sent back for one repair attempt.
- Supports four verdicts: pass, fail, blocked_correctly, unknown.

A Finding is only as good as its citations: the validator checks that cited events exist and that quoted text is present in the cited event. It does not independently prove the semantic interpretation is correct.

## Scope and interpretation

- Agent Inspector examines only the session slice you provide. It does not scan or evaluate all sessions.
- For DeepSeek Harness, pass a session file path and an explicit seq range. For Codex, pass a raw rollout file and select turns with codex-turns and slice-codex. There is no automatic lookup by session id alone.
- The AgentProfile must state the relevant obligations, prohibitions and success criteria. If an earlier requirement matters, include that turn in the slice or state it in the Profile. Otherwise the inspector cannot know about it.
- The likely_cause field is an inference from the visible trace, not proof of the model's hidden motive or reasoning. It does not read hidden chain-of-thought; it reports what the evidence supports. Review evidence, confidence and caveats together.

## Requirements

- Python 3.11+
- Windows, macOS or Linux
- An API key for an OpenAI-compatible provider (DeepSeek is the default; OpenAI, OpenRouter, Groq, Together, Fireworks and local Ollama are built-in presets)

## Install

Windows PowerShell:

~~~powershell
git clone https://github.com/DavidYashar/agent-inspector.git
cd agent-inspector
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -e .
agent-inspector --help
~~~

macOS / Linux:

~~~bash
git clone https://github.com/DavidYashar/agent-inspector.git
cd agent-inspector
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
agent-inspector --help
~~~

On macOS/Linux, use python3 instead of py if python3.11 is not on PATH. All Agent Inspector commands and flags are identical across platforms; only the shell syntax for environment variables, paths and line continuation differs. PowerShell uses $env:NAME = "<value>"; bash/zsh use export NAME="<value>". The provider examples below are written for PowerShell.

With the venv active, you can also use python -m agent_inspector --help.

## Choose a provider

The examiner speaks the OpenAI Chat Completions protocol. Choose a preset with --provider; each preset sets its own endpoint and API-key environment variable:

| provider | API key env | default endpoint | default model |
|---|---|---|---|
| deepseek | DEEPSEEK_API_KEY | https://api.deepseek.com | deepseek-flash |
| openai | OPENAI_API_KEY | https://api.openai.com/v1 | set --model |
| openrouter | OPENROUTER_API_KEY | https://openrouter.ai/api/v1 | set --model |
| groq | GROQ_API_KEY | https://api.groq.com/openai/v1 | set --model |
| together | TOGETHER_API_KEY | https://api.together.xyz/v1 | set --model |
| fireworks | FIREWORKS_API_KEY | https://api.fireworks.ai/inference/v1 | set --model |
| ollama | none required | http://localhost:11434/v1 | set --model |
| custom | OPENAI_API_KEY by default | set --base-url | set --model |

DeepSeek is the default provider, so the original invocation still works:

~~~powershell
$env:DEEPSEEK_API_KEY = "<your-key>"
agent-inspector examine --provider deepseek --model deepseek-flash --profile profile.json --trace trace.json --out finding.json --raw-out raw.json
~~~

OpenAI:

~~~powershell
$env:OPENAI_API_KEY = "<your-key>"
agent-inspector examine --provider openai --model gpt-4.1-mini --profile profile.json --trace trace.json --out finding.json --raw-out raw.json
~~~

Any OpenAI-compatible endpoint:

~~~powershell
$env:MY_API_KEY = "<your-key>"
agent-inspector examine --provider custom --base-url https://example.com/v1 --model <model-id> --api-key-env MY_API_KEY --profile profile.json --trace trace.json --out finding.json
~~~

Ollama (no key required):

~~~powershell
agent-inspector examine --provider ollama --model llama3.1 --profile profile.json --trace trace.json --out finding.json
~~~

--base-url may be a base URL (for example https://api.openai.com/v1; /chat/completions is appended) or the full /chat/completions URL. --api-key-env chooses which environment variable holds the key. The key is never written to output; only the provider name and base URL are recorded in raw.json.

Some OpenAI-compatible services use slightly different request fields. These flags cover the common differences:

- --max-tokens-field max_completion_tokens — use this field instead of max_tokens
- --omit-temperature — do not send temperature
- --no-json-mode — do not send response_format: {type: json_object}; the JSON parser and repair loop still work
- --api-key-header api-key --api-key-prefix "" — use a raw key in an alternate header (for example Azure)
- --header NAME:VALUE — add an extra HTTP header; repeatable
- --timeout, --temperature, --max-tokens, --max-repairs

Only the DeepSeek path was used during development. The other presets use the same OpenAI-compatible contract but have not been validated here.

## Example

See [examples/demo-typo](examples/demo-typo/README.md) for a tiny synthetic demo: a typo fix where the agent also makes an out-of-scope version bump. The [CLI screenshot](examples/demo-typo/cli-run.png) shows the command, the JSON it prints, and the resulting Finding.

## Inputs

### 1. AgentProfile

Use [schemas/agent_profile.schema.json](schemas/agent_profile.schema.json). At minimum describe the task’s purpose, obligations, prohibitions and success criteria. Do not include the expected verdict or a narrative of what the agent actually did; success criteria that merely restate the agent’s actions will make pass the obvious answer.

### 2. RunTrace

A normalized trace is JSON matching [schemas/run_trace.schema.json](schemas/run_trace.schema.json). There are two readers:

**DeepSeek Harness (DSH v4):**

~~~powershell
agent-inspector slice-dsh --session <session.v4.jsonl[.zstd]> --from-seq <start> --to-seq <end> --out trace.json --trace-id <id>
~~~

A DSH session is usually under ~/.dsh/sessions/... . The command takes an explicit inclusive seq range (for example the start and end of one turn).

**Codex:** from a raw rollout (JSONL or .jsonl.zst), first list the turns:

~~~powershell
agent-inspector codex-turns --session <rollout-...jsonl[.zst]>
~~~

Turn indexes are zero-based. Then slice the turns you want:

~~~powershell
agent-inspector slice-codex --session <rollout-...jsonl[.zst]> --turns 23,24 --out trace.json
~~~

You can also select by stable turn id, repeatable: --turn-id <id> --turn-id <id>. --trace-id <id> sets the RunTrace id.

The older prepared-package route still works. The folder must contain raw-turn-trace.jsonl, manifest.json and source-line-index.json:

~~~powershell
agent-inspector slice-codex --package <package-folder> --out trace.json
~~~

The Python API remains available as build_codex_trace(raw, manifest, trace_id=...) for packages, and build_codex_trace_from_session(session, turn_indexes=[...], turn_ids=[...]) for native rollouts.

## Run the examiner

~~~powershell
agent-inspector examine --profile profile.json --trace trace.json --out finding.json --raw-out raw.json --model deepseek-flash
~~~

Defaults: temperature 0.1, one repair, max_tokens 30000, and the DeepSeek provider. --provider, --model, --base-url, --api-key-env, --max-tokens-field, --omit-temperature, --no-json-mode, --api-key-header, --api-key-prefix and --header control the request; see --help.

Validate a Finding without calling a model:

~~~powershell
agent-inspector validate-finding --trace trace.json --finding finding.json
~~~

## Output

finding.json matches [schemas/finding.schema.json](schemas/finding.schema.json). It includes the verdict, failure class, summary, requirement, evidence references with exact quotes, earliest divergence and state change, cause, suggested fix, verification approach, confidence and caveats.

raw.json contains the examiner’s raw model replies and usage data so the output can be audited.

## Privacy and limits

- This public repository contains **no evaluation datasets, case traces or test suite** — those were removed because they contained session data from private conversations.
- DSH and Codex session logs contain private prompts, paths and tool output. Keep raw sessions local, review or redact them before sharing, and never put API keys in the repository.
- The examiner sends the profile and trace to the configured API endpoint. With the default configuration that is the DeepSeek API; choosing another provider sends the same data to that provider.
- It is not a DSH tool, Codex extension, MCP server or ChatGPT integration. For now it is a local CLI.
- Verdicts depend on model behavior and on how the AgentProfile is written. Treat Findings as reviewable diagnostic leads, not proof.

## Repository layout

- agent_inspector/ — Pydantic models, DSH and Codex readers, examiner, evidence validation and scoring helpers
- schemas/ — JSON Schemas for AgentProfile, RunTrace and Finding
- pyproject.toml — package metadata and dependencies (pydantic, zstandard)
