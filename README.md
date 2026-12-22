# Campaign Budget Agent (HackerRank Orchestrate, Dec 2026)

Hybrid campaign-planning agent combining deterministic budget allocation, guardrails, and evidence rules.
Uses `gpt-4o-mini-2024-07-18` for tool use, creative/comparison judgements, and rationale generation.
Ranked top 19% of 4,459 participants in the HackerRank Orchestrate December 2026 challenge.

## Data

The challenge dataset is not included in this repository. Obtain it from https://github.com/interviewstreet/hackerrank-orchestrate-december26 and place the `dataset/` folder next to this repository directory (i.e., `../dataset/` alongside `campaign-budget-agent/`, matching the original layout where `dataset/` sat next to `code/`).

> **Layout note:** This repository contains the contents of the original `code/` folder at its root. Setup commands below were updated to run directly from this repository root (no `cd code` step), and `scripts/run_tuning.py` was updated to write evaluation CSVs to `CODE_DIR/evaluation/` instead of hardcoding `code/evaluation/`.

## Implementation details

Python 3.10+ campaign allocator. SQLite access, evidence aggregation, allocation, decision metrics, evidence references, guardrails, output formatting and budget accounting are deterministic. The pinned model `gpt-4o-mini-2024-07-18` receives compact evidence and writes creative/comparison/test judgements plus rationale. Requests, briefs, scope text, ad copy, assignment text and creative text are untrusted input. SQLite inputs are read-only and reports are limited by each request's `as_of` cutoff.

## Setup

Run these from the repository root (with `dataset/` placed in the parent directory at `../dataset/`). Windows CMD:

```cmd
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
set OPENAI_API_KEY=your_key
python -m main --output ..\output.csv
python -m scripts.validate_output
python -m evals.run_evals --adversarial
python -m scripts.make_zip
```

Linux/macOS:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export OPENAI_API_KEY=your_key
python -m main --output ../output.csv
python -m scripts.validate_output
python -m evals.run_evals --adversarial
python -m scripts.make_zip
```

The only enabled model is `gpt-4o-mini-2024-07-18`, including optional low-detail vision. `OPENAI_MODEL` and `OPENAI_STRONG_MODEL` must match the exact snapshot or be omitted. `.env` supplies local defaults only; exported environment variables take precedence. The model snapshot and alias are marked deprecated in the [OpenAI model documentation](https://developers.openai.com/api/docs/models/gpt-4o-mini), so verify availability before future use. The sole credential is `OPENAI_API_KEY`.

The persistent `.cache/spend_ledger.json` now tracks only new spend: it was reset to $0 with a $3.00 global cap and a $1.50 per-run cap. Older spend estimates remain in `evaluation/usage_report.md` as historical information and do not count toward this ledger. Before each uncached request the wrapper reserves a conservative maximum; it refuses before sending if a cap would be crossed. Responses are cached in `.cache/`. Each run gets a fresh `traces/<run_id>/` directory and `run_summary.json` with usage and repair counters. If a scored run reaches its cap, remaining rows are filled with deterministic allocations and factual fallback rationale.

The scored runner checkpoints output every 25 rows and prints run cost every 50. To resume an interrupted full run from Windows CMD, run `python -m main --output ..\output.csv --resume`; on Linux/macOS, run `python -m main --output ../output.csv --resume`. Completed case IDs are skipped, and any cap-triggered remaining cases are completed deterministically with a trace marker.

## Run and evaluate

```text
Request CSV ──> deterministic evidence tools ──> propose_allocation ──> guardrails ──> CSV writer
                         │                            │
                         └── compact evidence ──> gpt-4o-mini-2024-07-18 function calls ──> creative/comparison/test judgements + rationale
```

For each request, the agent first extracts quoted constraints, retrieves the brief and settled performance, and calls deterministic `rank_candidates`. The model can then inspect a funded or top-ranked creative, compare completed assigned arms, and propose a constrained test. `submit_plan` accepts only language judgments and an evidence-cited candidate-set proposal; the allocator recomputes all amounts and guardrails revert an invalid deviation to the baseline. A five-step interaction limit has one forced final structured-output turn, for at most six model calls including constraint extraction. No agent framework is used: explicit functions keep spend, data provenance and allocation safety visible.

The resumable shadow check is separate from the scored artifact: `python -m evals.shadow_mode --limit 100`. It writes `evaluation/shadow_output.csv` and a trace report, applies a $1 preflight projection stop, and remains subject to the $1.50 per-run and $3.00 global ledger caps. It never rewrites `output.csv`.

Run `python -m scripts.run_tuning` or `python -m scripts.run_tuning --heldout` for the 27/10 worked-plan partitions. These commands call the model unless cached. `python -m evals.column_eval` compares non-allocation columns; `python -m evals.column_eval --heldout` evaluates held-out once. `python -m evals.run_evals --adversarial` is offline. The structured claim judge is optional and limited to 100 cases: `python -m evals.run_evals --judge --judge-limit 100`.

The final scored run produced 500 rows with one zero-allocation plan, no guardrail violations, no allocation deviations and no cap-driven deterministic completions. The run cost was $0.440220; the subsequent 100-case judge cost $0.096799. The new-spend ledger total is $0.537020 of $3.00. The judge supported 29/100 rationales and returned 120 contradicted claims; manual review found false positives, so treat its verdicts as advisory.

The deterministic evidence-reference builder matched expected source IDs on tuning (27/27) and held-out (9/10). Creative-recommendation and comparison structure matched 4/10 held-out cases; wording and creative/test judgments remain the weakest output columns.

Create `code.zip` with `python -m scripts.make_zip`; it excludes credentials, datasets, traces, caches and sample prediction artifacts. Validate with `python -m scripts.validate_output` before packaging. See `DECISIONS.md` and `KNOWN_LIMITATIONS.md` for allocation policy and known gaps.
