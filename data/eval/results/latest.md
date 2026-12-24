# Evaluation results

Run 2026-12-20 22:40 · chapter `cbse10_science_life_processes` · answer model `gemini-3.5-flash-lite` · top-k 5 · refusal threshold 0.61

## Answering

| Metric | Result |
|---|---|
| Retrieval hit rate (expected section in top-5) | 18/18 (100%) |
| ... of which Hinglish/Hindi | 6/6 (100%) |
| In-chapter questions answered | 18/18 (100%) |
| **Off-syllabus questions refused** | **10/10 (100%)** (layer 1 retrieval: 10, layer 2 LLM: 0) |
| ... of which other-biology-chapter questions (hardest) | 4/4 (100%) |
| Correct answer/refuse decisions overall | 28/28 (100%) |
| Answers citing an expected section | 18/18 (100%) |
| Service errors | 0 |
| Latency, all questions | mean 3355 ms · p50 2674 ms · p95 8818 ms |
| Latency, answered | mean 4822 ms · p95 9198 ms |
| Latency, refused | mean 714 ms · p95 2804 ms |
| Cost per answer | 2.33 API calls · 2578 tokens |
| Cost per refusal | 1.1 API calls |

## Answer cache

| Metric | Result |
|---|---|
| Re-typed repeats served from cache | 5/5 (100%) · 0.0 API calls each |
| Paraphrases reused | 5/10 (50%) |
| **Near-misses wrongly reused** (xylem vs phloem...) | **0/12 (0%)** |
| Latency, exact hit (no API call) | mean 11 ms · p95 17 ms |
| Latency, similar-question hit (retrieval only) | mean 955 ms · p95 2844 ms |
| Latency, cache miss | mean 2766 ms · p95 6923 ms |
