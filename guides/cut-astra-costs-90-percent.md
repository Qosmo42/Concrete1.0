# Cut GPT-6.3 Astra API Costs by Up to 90%

Standard `gpt-6.3-astra` pricing is **$8.00 / 1M input** and **$40.00 / 1M output** — already up to **10x cheaper per task** than rival flagship models on Terminal-Bench 4.1 ($4.40 vs $49.98). With six concrete habits, you can cut your real-world bill by another 70–90%.

---

## 1. Exploit Prompt Caching (95% Off Input Tokens)

| Token Type (≤ 272K context) | Price / 1M tokens | Savings vs Standard |
|---|---:|---:|
| Standard uncached input | $8.00 | — |
| **Cached input** | **$0.40** | **95% off** |
| Cache write (30-min retention) | $10.00 | Pays back after 2nd call |
| Cache write (12-hour retention) | $20.00 | Pays back after 3rd call |

**How to maximize cache hits:**
- Put static content **first**: system prompt, repo architecture summary, schemas, and tool definitions.
- Put dynamic content **last**: current diff, error message, or user question.
- Never inject timestamps or random IDs at the top of your system prompt — one changed byte invalidates the entire prefix cache.

---

## 2. Never Accidentally Cross the 272K Long-Context Cliff

Above **272,000 input tokens**, OpenAI applies long-context rates to the **entire request**, not just the tokens above 272K:

| Tier | Input | Cached Input | Output |
|---|---:|---:|---:|
| Standard (≤ 272K input) | **$8.00** | **$0.40** | **$40.00** |
| Long Context (> 272K input) | **$16.00 (2x)** | **$0.80 (2x)** | **$60.00 (1.5x)** |

A 275K-token prompt costs **more than double** a 270K-token prompt. Always trim old terminal logs, lockfiles, and build artifacts before sending.

---

## 3. Use the Batch API for Async Work (Flat 50% Off)

If a job does not need a live response (codebase audits, eval runs, doc generation, bulk migrations, video/audio analysis), submit it to `v1/batches`:

- **Batch Input:** $4.00 / 1M (50% off)
- **Batch Cached Input:** $0.20 / 1M (50% off)
- **Batch Output:** $20.00 / 1M (50% off)

---

## 4. Stay on `medium` Reasoning Effort by Default

OpenAI's official launch benchmarks confirm that **`medium` effort achieves the highest scores and lowest cost per task** across key coding and professional benchmarks.

| Effort Setting | When to Use |
|---|---|
| `low` | Quick edits, formatting, simple Q&A |
| **`medium` (default)** | **90% of daily coding, PR reviews, UI builds** |
| `high` / `xhigh` | Tricky concurrency bugs, complex refactors |
| `max` | Single-shot hard math, security audits, architecture proofs |
| **Persistent (`24h`)** | Multi-hour migrations, test-driven builds, research loops (omit fixed effort) |

---

## 5. Skip Fast Mode Unless Latency Actually Matters

- **Standard mode** on GPT-6.3 Astra is already **25% faster** than GPT-6.2 Astra.
- **Fast mode** doubles the price (**$16 / $80** per 1M tokens) and **Ultrafast mode is not supported**.
- Keep `service_tier` at default (`auto` / Standard) unless you are streaming interactive UX where every second matters.

---

## 6. Hybrid Routing: Free / Cheap Models First, Astra Second

Don't burn flagship tokens on commit messages, boilerplate, or file summaries:
1. Route easy tasks to **$0 OpenRouter `:free` models** or **OpenAI's complimentary daily `gpt-6-luna` / `gpt-6.1-sol` quota** (if opted into data sharing on non-sensitive work).
2. Escalate complex reasoning, multimodal audio/video, and hard debugging to **`gpt-6.3-astra`**.

Run the included estimator to model your own workload:

```bash
python3 scripts/cost_calculator.py --input 80000 --cached 60000 --output 4000
```
