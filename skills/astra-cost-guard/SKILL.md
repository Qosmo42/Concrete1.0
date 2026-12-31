---
name: astra-cost-guard
description: Keep GPT-6.3 Astra runs fast and low-cost by staying under the 272K context cliff, maximizing prompt cache hits, and picking the right effort tier.
---

# Astra Cost Guard

Apply these four rules whenever working with GPT-6.3 Astra over API or long Codex sessions:

1. **Stay under 272K input tokens.** Above 272,000 input tokens, the entire request flips from $8/$40 to $16/$60 per 1M tokens. Never paste entire lockfiles, build folders, or raw multi-megabyte logs into context — grep or slice first.
2. **Keep prefixes static for 95% cache savings.** Cached input drops from $8.00 to $0.40 per 1M. Avoid editing system instructions mid-session or injecting timestamps at the top of prompts.
3. **Default to `medium` effort.** Only escalate to `high` / `xhigh` / `max` when `medium` actually fails a verification check.
4. **Prefer Batch API for async jobs.** Bulk evals, codebase audits, and doc generation cost 50% less ($4/$20) on `v1/batches`.
