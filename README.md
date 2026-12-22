# Marketing Budget Allocation Agent

An evidence-grounded Python and LLM system for allocating remaining advertising budgets across multi-market marketing campaigns while enforcing reporting cutoffs (`as_of`), placement eligibility, spend caps, secondary metric guardrails, A/B comparison analysis, and creative evidence checks.

Built for the **HackerRank Orchestrate (December 2026)** challenge and packaged here as a clean, dataset-free portfolio repository.

---

## 1. Project Overview

Marketing agencies manage multi-channel campaigns with competing ad variants across regions, audiences, and platforms. Deciding how to allocate remaining budget requires reconciling delivery logs, qualifying outcome snapshots, secondary guardrail metrics (such as return rates, uninstall rates, or rejection rates), operational spend caps, and A/B test evidence—strictly bounded by what has actually settled by the decision date (`as_of`).

This repository provides:
- A reusable SQLite, campaign-brief, and media retrieval toolkit (`code/tools.py`)
- A deterministic constraint-enforcing allocation and experiment-feasibility solver (`code/evidence_solver.py`)
- A multi-backend agent (`code/agent.py`) supporting OpenAI tool calling (when quota is available) and local **Qwen2.5-Coder 3B through Ollama** in a hybrid architecture
- An independent evaluator (`code/evaluation/main.py`) and token/cost tracker (`code/usage_tracker.py`)

---

## 2. Problem Statement

Given marketing budget requests (`case_id`, `campaign_id`, `question`, `as_of`, `decision_deadline`, `budget_usd`, `objective`, `success_event`, and `secondary_metric` limit), generate a structured JSON-in-CSV campaign plan per request that:
1. Relies **only on evidence reported and effective on or before `as_of`**, distinguishing `confirmed`, `pending`, `unavailable`, and `projected` values.
2. Allocates funds only to **eligible** scopes (`eligible == 1`) that pass the secondary guardrail and respect both scope-level and ad-level spend caps.
3. Optimizes the requested `objective` (`cost_per_outcome`, `max_confirmed_outcomes`, or `net_value`) and leaves unsupported or capped-out budget in `unallocated_budget_usd`.
4. Analyzes completed A/B tests, proposes feasible follow-up comparisons (including cost and deadline feasibility when specified), recommends creative edits grounded in copy or video-segment metrics, and cites exact source IDs.

---

## 3. Real-World Problem Solved

In real-world agency media buying:
- **Premature metrics distort spend:** Early cohorts often have pending return or uninstall windows; scaling spend before a guardrail settles risks funding poor-quality traffic.
- **Layered operational caps:** Regional dealer capacity, stock limits, or finance-approved contribution terms constrain spend below the headline campaign budget.
- **Confounded experiments:** Multi-variable creative changes cannot isolate a single element's impact without designing a controlled follow-up A/B test.

Pairing deterministic SQLite filtering and optimization in Python with LLM-assisted synthesis and groundedness validation prevents arithmetic drift while keeping recommendations auditable.

---

## 4. System Architecture

```mermaid
flowchart TD
    A["CLI Runner (code/main.py)"] --> B["CampaignAgent (code/agent.py)"]
    B -->|"OpenAI probe OK"| C["Multi-Turn OpenAI Tool Calling + Vision"]
    B -->|"OpenAI 429/Auth fallback"| D["Ollama Hybrid Mode"]
    D --> E["Deterministic Planner (code/evidence_solver.py)"]
    C --> F["DatasetToolbox (code/tools.py)"]
    E --> F
    F --> G["Read-Only SQLite DBs + campaign_briefs/ + media/"]
    E --> H["verify_plan_constraints()"]
    H --> I["Ollama qwen2.5-coder:3b (_call_ollama_rationale)"]
    I --> J["_is_rationale_grounded() Gate"]
    J --> K["output.csv + Traces + UsageTracker (usage_report.md)"]
    K --> L["Independent Evaluator (code/evaluation/main.py -> evaluation.md)"]
```

---

## 5. Technologies Used

- **Language & Runtime:** Python 3.13 (compatible with Python 3.10+)
- **Local LLM Inference:** **Qwen2.5-Coder 3B** (`qwen2.5-coder:3b`) via **Ollama** HTTP API (`/api/chat`)
- **Cloud LLM SDK (optional when funded):** `openai`
- **Data Access & Serialization:** `sqlite3` (thread-local read-only URI connections), `csv`, `json`
- **Media Frame Extraction & Imaging:** `opencv-python-headless`, `pillow`
- **HTTP, Retries & Config:** `httpx`, `tenacity`, `pydantic`, `python-dotenv`

---

## 6. Qwen2.5-Coder 3B and Ollama Integration

Because the configured `OPENAI_API_KEY` had exhausted credits (`429 credit_balance_exhausted`), `CampaignAgent._resolve_backend` automatically fell back to **Ollama** running **`qwen2.5-coder:3b`** locally at `http://localhost:11434`.

- **Configuration (`code/config.py`):** `OLLAMA_BASE_URL` defaults to `http://localhost:11434` and `OLLAMA_MODEL` defaults to `qwen2.5-coder:3b` (override via `.env` or environment variables).
- **Inference Parameters (`code/agent.py`):** `_call_ollama_rationale` posts to `/api/chat` with `format="json"`, `temperature=0.0`, `num_ctx=1024`, `num_predict=48`, and `keep_alive="60m"` under a thread lock (`workers=1` in `code/main.py`).
- **Usage Accounting (`code/usage_tracker.py`):** Every Ollama call logs real `prompt_eval_count` and `eval_count` values via `record_ollama_usage` (`$0.0000` API cost).

---

## 7. Python and LLM Responsibilities

Verified directly against the source files in `code/`:

| Layer | Exact Source Responsibilities |
| --- | --- |
| **Python Retrieval & Validation (`code/tools.py`)** | Thread-local read-only SQLite access; `as_of` cutoff filtering; metric aggregation (`cost_per_outcome`, `max_confirmed_outcomes`, `net_value`, secondary rates); local OpenCV/Pillow media frame extraction; `verify_plan_constraints` (schema, budget math, eligibility, caps, secondary guardrails). |
| **Python Solver (`code/evidence_solver.py`)** | `build_deterministic_plan` computes confirmed/pending/unavailable statuses, parses signed contribution terms from `ad_limits.reason`, evaluates single-block projections (`math.floor`), greedily allocates budget by efficiency, summarizes `ab_tests`, computes test `estimated_cost_usd` and `fits_deadline`, and builds `evidence_refs_json`. |
| **Local LLM (`code/agent.py` -> Ollama `qwen2.5-coder:3b`)** | `_call_ollama_rationale` generates one concise client takeaway sentence from verified facts. `_is_rationale_grounded` rejects outputs containing unknown `ad_`/`scope_` IDs, altered `$` or `%` figures, or truncated sentences, keeping the verified Python rationale. |
| **Cloud LLM (`code/agent.py` / `code/tools.py` -> OpenAI, optional)** | When a funded `OPENAI_API_KEY` is present, `_solve_with_openai` runs multi-turn function calling across all 6 tools in `TOOL_SCHEMAS`, and `inspect_creative_media` sends images/frames to `VISION_MODEL`. |
| **Runner, Tracker & Evaluator (`code/main.py`, `code/usage_tracker.py`, `code/evaluation/main.py`)** | Concurrent/sequential orchestration, compact UTF-8 LF `output.csv` output, markdown token/cost reporting, and independent per-case deterministic/LLM auditing. |

---

## 8. Evidence Retrieval and SQLite Usage

`DatasetToolbox` (`code/tools.py`) opens read-only SQLite URI connections (`file:<db>?mode=ro`, thread-local via `threading.local()`) across eight databases under `DATASET_DIR`:
- `case_scopes.sqlite`: Maps `case_id` to `scope_id` (`eligible`, `max_spend_usd`, market/audience/platform attributes).
- `delivery_report.sqlite`: Delivery spend, clicks, impressions, video starts (`delivery_date <= as_of`).
- `outcome_reports.sqlite`: Latest snapshot per `(delivery_id, event)` with `reported_on <= as_of`; marks null counts or `settles_on > as_of` as `pending`.
- `secondary_reports.sqlite`: Latest guardrail report per `(delivery_id, metric)` with `reported_on <= as_of`; computes `round((numerator / denominator) * 100, 2)` and `meets_limit`.
- `ad_limits.sqlite`: Latest active limit per `(scope_id, ad_id)` where `effective_on <= as_of` and `reported_on <= as_of`.
- `ab_tests.sqlite`: Completed multi-arm comparisons (`reported_on <= as_of`) enriched with per-arm delivery outcomes and secondary metrics.
- `video_segment_metrics.sqlite`: Timestamp-range playback and CTA click metrics (`cta_clicks_per_100_starts`).
- `ads.sqlite`: Client and peer creative copy, CTAs, and `media_path` references (paired with `dataset/campaign_briefs/*.md`).

---

## 9. Budget Allocation and Business Constraints

- **Cutoff & Guardrail Enforcement:** Only placements with `eligible == 1`, non-zero effective cap, and confirmed secondary metric passing `secondary_operator` (`<=`, `<`, `>=`, `>`) against `secondary_limit_pct` are eligible for funding.
- **Layered Caps:** Each `(scope_id, ad_id)` is capped by `min(scope.max_spend_usd, active_ad_limit.max_spend_usd)`, and total spend within each `scope_id` cannot exceed `scope.max_spend_usd`.
- **Objective Optimization:** Eligible candidates are ranked by `1 / cost_per_outcome`, historical `outcomes / spend`, or `net_value / spend` (using `outcome_value_usd - incentive_cost_usd` or signed contribution terms parsed from `ad_limits.reason`). In single-block / full-budget alternative mode, at most one complete block is selected using `math.floor((eff_cap / spend) * outcomes)`.
- **Budget Conservation:** `sum(allocations_json) + unallocated_budget_usd == budget_usd`. Proposed test costs are checked against `unallocated_budget_usd` (`available_for_test_usd`) without deducting them from rollout unallocated budget.

---

## 10. Evaluation Methodology

`code/evaluation/main.py` (`SolutionEvaluator`) independently audits every generated row against the SQLite databases and saved execution traces:
1. **Evidence & Cutoff Audit:** Confirms traces exist with retrieved tools (`get_case_evidence`, `get_campaign_brief`), `evidence_refs_json` is populated, and every cited `outcome-report_*`, `secondary-report_*`, `ad-limit_*`, and `ab-test_*` satisfies `reported_on <= as_of` and `effective_on <= as_of`.
2. **Reasoning Audit:** Recomputes secondary metric values from raw reports to verify `decision_metrics_json` and checks that completed `ab_tests` (by `as_of`) appear in `comparisons_json`.
3. **Decision & Constraint Audit:** Runs `verify_plan_constraints` to confirm JSON schema, budget reconciliation, scope eligibility, spend caps, and guardrail compliance.
4. **Optional LLM Judge:** When a funded OpenAI key is available (and `--no-llm` is not set), runs an additional LLM review; otherwise automatically falls back to deterministic auditing.

---

## 11. Installation Instructions

> **Note:** Challenge datasets (`dataset/`) are excluded from this repository. Provide compatible inputs under `dataset/` or set `DATASET_DIR` before running.

```bash
git clone https://github.com/Piyush-Jha-09/Marketing-Budget-Allocation-Agent.git
cd Marketing-Budget-Allocation-Agent

python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

For local Ollama inference, install [Ollama](https://ollama.com/), pull the model (`ollama pull qwen2.5-coder:3b`), and keep the Ollama server running on `http://localhost:11434`.

---

## 12. Execution Commands

Run from the repository root:

```bash
# Run all requests in dataset/marketing_requests.csv -> output.csv + code/evaluation/usage_report.md
python code/main.py

# Force local Ollama hybrid backend
python code/main.py --backend ollama

# Run on sample requests (dataset/sample_marketing_requests.csv -> sample_run_output.csv)
python code/main.py --sample

# Run independent deterministic evaluator -> code/evaluation/evaluation.md
python code/evaluation/main.py --no-llm
```

---

## 13. Results and Limitations

### Verified Results
- **Syntax & CLI Checks:** All 7 Python files pass `python -m py_compile`, and `--help` exits cleanly for `code/main.py` and `code/evaluation/main.py`.
- **Sample Benchmark (`sample_marketing_requests.csv` vs. `sample_output.csv`, 37 cases):** **37 / 37** exact match on allocations, unallocated budget, decision metrics, and constraint validation.
- **Full Scored Run (500 requests, Ollama `qwen2.5-coder:3b` hybrid mode):**
  - Validated `output.csv`: 500 / 500 rows (UTF-8, LF, exact header, compact JSON arrays).
  - Independent evaluator (`python code/evaluation/main.py --no-llm`): **500 / 500 PASS**, **0 WARN**, **0 FAIL**.
  - Token usage (`code/evaluation/usage_report.md`): **500** model calls, **98,633** input tokens, **15,983** output tokens (**114,616** total, **229.2** avg/request), **$0.0000** API cost.

### Limitations
- Not a deployed or production-hardened service; built for offline batch CSV/SQLite evaluation.
- In Ollama hybrid mode, `qwen2.5-coder:3b` is constrained to single-sentence takeaway synthesis under `_is_rationale_grounded`; core allocation and metric logic are handled deterministically in Python.
- Without active OpenAI quota, cloud vision inspection (`inspect_creative_media`) fell back to OpenCV frame metadata and ad copy, and the evaluator ran in deterministic-only (`--no-llm`) mode.

---

## 14. Future Improvements

- Add a `pytest` unit test suite using small synthetic SQLite fixtures included in the repository.
- Support local multimodal vision models (e.g., via Ollama) for offline image and video-frame creative analysis.
- Replace question-text heuristic triggers in `code/evidence_solver.py` with structured request schema flags or larger tool-calling models.
