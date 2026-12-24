# LLM Quality Grader leaderboard

![Leaderboard](leaderboard.png)

Generated 2026-12-22 12:13. One row per model configuration. Scores, output tokens (reasoning included) and time are averages over all runs.

| Rank | Model | Effort | Score | Each run | Core | Hard | Ultra | Output tokens | Time | Runs | Items | Concurrency | Errors | Hit token limit | Notes |
|---:|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | claude-opus-5-5 (Claude Code) | default | **99.5** | 99.7 · 98.9 · 100.0 | 99.8 | 100.0 | 98.1 | 121,850 | 5m 16s | 3 (2 sessions) | 92 | 4 | 0 | 0 |  |
| 2 | claude-sonnet-5-5 (Claude Code) | default | **96.3** | 96.6 · 95.5 · 96.7 | 100.0 | 99.5 | 81.5 | 116,582 | 4m 11s | 3 | 92 | 4 | 0 | 0 |  |
| 3 | claude-haiku-5-5 (Claude Code) | default | **95.8** | 93.7 · 97.4 · 96.3 | 99.2 | 99.5 | 81.5 | 399,764 | 9m 46s | 3 | 92 | 4 | 0 | 1 |  |

## Score by category

Average over all runs, 0–100. **Bold** = best in the category.

| Rank | Model | Effort | A. Electrical / circuit design | B. Automotive diagnostics | C. Software: write code | D. Software: find the bug | E. Business math | F. Technical writing & instruction following | G. Rules, lookup & honesty |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | claude-opus-5-5 (Claude Code) | default | **100.0** | **100.0** | **100.0** | **100.0** | **100.0** | **95.4** | **100.0** |
| 2 | claude-sonnet-5-5 (Claude Code) | default | 93.3 | 97.2 | **100.0** | **100.0** | 87.9 | 95.2 | **100.0** |
| 3 | claude-haiku-5-5 (Claude Code) | default | 91.5 | 99.7 | **100.0** | 97.2 | 99.1 | 88.9 | 91.7 |
