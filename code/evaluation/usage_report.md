# Token Usage and Cost Report

- **Run:** Full Scored Dataset Run (`dataset/marketing_requests.csv`)
- **Requests in Run:** 500
- **Generated (UTC):** 2026-12-13 08:39:25 UTC

## Breakdown by Provider and Model

| Provider | Model | Model Calls | Input Tokens | Cached Input Tokens | Output Tokens | Total Tokens | Estimated Cost (USD) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ollama (local) | `qwen2.5-coder:3b` | 500 | 98,633 | 0 | 15,983 | 114,616 | $0.0000 |

## Overall Totals and Per-Request Averages

| Metric | Value |
| --- | ---: |
| Total Model Calls | 500 |
| Total Input Tokens | 98,633 |
| Total Cached Input Tokens | 0 |
| Total Output Tokens | 15,983 |
| Total Tokens | 114,616 |
| Average Tokens per Request | 229.2 |
| Estimated Total Cost (USD) | $0.0000 |
| Estimated Cost per Request (USD) | $0.000000 |

## Pricing Basis

Estimated costs use published per-1M token rates configured in `code/config.py` (accounting for cached vs. non-cached input tokens and output tokens).
