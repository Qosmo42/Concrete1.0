---
name: astra-prompt-trim
description: Strip outdated over-prompting and deprecated GPT-6.2 flags when migrating prompts and agents to GPT-6.3 Astra.
---

# Astra Prompt Trim & Migration

Per OpenAI's official GPT-6.3 migration guide:

1. **Remove unsupported flags:** Delete `reasoning.mode: "pro"` and replace `service_tier: "ultrafast"` with `"fast"` or omit it (Standard).
2. **Cut redundant style lectures.** Remove broad boilerplate instructions ("always include a summary and next steps", generic coding-style essays) one at a time.
3. **Keep hard contracts.** Retain exact JSON schemas, domain conventions, safety boundaries, and output constraints your app actually depends on.
4. **A/B test on representative evals** at your production reasoning effort (`medium` by default) before shipping.
