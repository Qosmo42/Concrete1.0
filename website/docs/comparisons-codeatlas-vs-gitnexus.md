/comparisons/codeatlas-vs-gitnexus/
CodeAtlas vs GitNexus
How indexing configuration affected a comparison with GitNexus 1.6.12 on React applications.

## Repeat on Shadcn Admin and Jira Clone

CodeAtlas 0.5.0 used 296,894 tokens and GitNexus used 655,882. Agents passed 8/8 and 7/8 behavioral stages respectively. The final edits passed all checks. CodeAtlas was developed with knowledge of those tasks. GitNexus used CPU embeddings and exact scanning.

## Why the Memos and Outline comparison is limited

On the new projects, all eight GitNexus lookups exited successfully but returned empty results. Full-text and vector extensions were unavailable. The final indexes contained 10,363 and 11,791 embeddings, above the 10,000 exact scan limit.

Replaying all titles on the last indexed state with `GITNEXUS_SEMANTIC_EXACT_SCAN_LIMIT=20000` returned results for all eight queries. This local diagnostic did not repeat the editing sessions. We cannot infer agent cost or latency with corrected settings.

[Download the local diagnostic](/diagnostic.json) or [compare the repeat study](/benchmarks/).
