# Measured performance optimization

Market Pulse continues to use all four local AI agents and the primary Qwen3 8B model. The profiling benchmark runs the full workflow from validated comments through recommendation verification.

## Test environment and method

- Windows laptop with Intel Core i7-12650H, 10 physical cores, 16 logical processors, 32 GB RAM, and NVIDIA GeForce RTX 3050 Laptop GPU with 4 GB VRAM.
- Ollama 0.40.23 and qwen3:8b (model ID 500a1f067a9f) were used throughout. Each 18-comment benchmark began with the existing model unloaded, to include cold-start loading.
- A fixed 18-comment subset of the included synthetic reference CSV contains six positive, six neutral and six negative examples. Both runs have the same SHA-256 input fingerprint. The archived reports record request timings from Ollama's API, token counts, model and VRAM size, reference and predicted labels, recommendation evidence, and sampled GPU utilization.

## Before and after

| Measurement | Original pipeline | Optimized pipeline | Change |
| --- | ---: | ---: | ---: |
| End-to-end elapsed | 1,091.29 s | 288.63 s | 73.55% less time |
| Model requests | 16 | 9 | 43.75% fewer |
| Input tokens | 14,104 | 8,136 | 42.31% fewer |
| Generated tokens | 4,514 | 2,465 | 45.39% fewer |
| Sentiment accuracy | 88.89% | 100.00% | +11.11 pp |
| Sentiment macro-F1 | 88.57% | 100.00% | +11.43 pp |
| Topic micro-F1 | 77.42% | 97.14% | +19.72 pp |
| Classification coverage | 100% | 100% | maintained |
| Released grounded recommendations | 6 | 6 | maintained |
| Semantic re-analysis rounds | 1 | 0 | one fewer round |

The measured wall-time speedup was **3.78×**. The original run included two unusually slow verification requests (214.90 and 232.46 seconds), with no proven cause. Wall time therefore reflects the actual run on this laptop, and some variability may be attributable to the environment. Request and token reductions and the controlled inference probe give independent evidence of optimization.

### Per-agent request wall time

The verification agent includes both classification and strategy verification. Times include model loading, prompt evaluation, generation and structural retries.

| Agent | Original | Optimized | Time reduction |
| --- | ---: | ---: | ---: |
| Data preparation | 66.51 s | 23.46 s | 64.72% |
| Market analysis | 189.75 s | 111.64 s | 41.16% |
| Marketing strategy | 254.19 s | 121.67 s | 52.13% |
| Verification | 580.79 s | 31.63 s | 94.55% |

### GPU and inference probe

Four identical reference comments were classified using each setting. All four sentiments were correctly classified by every candidate. Decode rates use Ollama's reported generated-token count and generation duration, excluding model loading.

| Context / GPU configuration | Generation tokens/s | Model memory on GPU |
| --- | ---: | ---: |
| 6144, automatic layers and threads | 6.27 | 36.0% |
| 4096, automatic layers and threads | 7.07 | 38.7% |
| 4096, 20 GPU layers, automatic threads | 9.39 | 54.5% |
| 4096, 20 GPU layers, 10 threads | 9.48 | 54.5% |

The selected configuration generated tokens about **51.2% faster** than the original setting on the probe. Ollama loaded a larger portion of the model into VRAM while the remaining layers ran on the CPU. The full benchmark recorded peak GPU VRAM usage of 2,283 MiB before and 3,233 MiB after, within the 4 GB limit. Sampled GPU utilization averaged 29.34% and 33.64%, with peaks of 97% and 98% respectively. These are sampled device utilization measurements (126 and 132 samples), distinct from the proportion of model memory offloaded to the GPU.

The application uses 20 GPU layers and 10 CPU threads only on the detected matching RTX 3050 Laptop GPU hardware with a 4,096-token context. It uses larger, fixed-for-the-run contexts and automatic Ollama scheduling for long comments or untested hardware. GPU memory allocation failures fall back to automatic scheduling. Each request sets `keep_alive: "15m"` to retain the model across agent calls. Thinking is explicitly disabled, as it was in the baseline; no thinking tokens were returned in the measured runs. The output token reductions arise from compact structured responses and removal of redundant output. See [Ollama's local FAQ](https://docs.ollama.com/faq) for context windows, GPU allocation and model lifetime.

## Changes

- Privacy screening and verification account for every ID, using compact accepted/clear ID lists and records only where redaction or rejection is required. Exact ID coverage still rejects duplicates or missing records. Market analysis retains the full per-comment classification, topic codes, product details and rationale.
- Adaptive batches cap both record counts and content size. Up to 24 short comments can be screened or verified per request. Market analysis keeps up to 12 to manage classification quality. A stable context avoids repeated GPU model reloading and large requests.
- Independent verification receives the source comment, sentiment, topic codes and requested items. Compact JSON and omission of duplicate classification rationale reduce repeated prompt tokens.
- Precise, evidence-backed dialect distinctions reconcile explicit larger/smaller size requests, neutral prices, fit mismatches, service versus delivery complaints and loyalty cues before the verification agent reviews them. Every published topic remains associated with its accepted source ID.
- Marketing actions come from the strategy agent. Topic-specific KPI plans define the business outcome, numerator, denominator, store-record source, direction and before/after comparison period. They are proposed metrics; current values require actual business records. A targeted style repair rephrases drafts that contain numbers, and verification still reviews every new recommendation.
- On bounded re-analysis, accepted recommendations are reused only if the complete verified evidence ID set is unchanged. Changed or rejected recommendations are generated and verified again. The orchestrator continues to suspend unresolved cases after one semantic retry.
- The RTL dashboard displays current agent, genuine completed batch progress, elapsed time and completed agent durations. The PDF and recommendation cards retain supporting counts and IDs and include the enhanced KPI measurement plans.
- A live privacy smoke check revealed a missed synthetic first name and inconsistent grouped privacy coverage on pre-masked text. The final implementation includes narrow contextual name masking and uses explicit per-ID privacy records in any pre-masked batch. Automated checks confirm the 100 reference comments require no deterministic redaction, so this branch leaves both measured reference runs unchanged.

The first optimization trial was deliberately rejected: its faster 371.71-second runtime preserved sentiment accuracy but reduced topic F1 to 62.50% and suspended two recommendations. The corrections above were made before the final repeat, which restored topic quality and improved sentiment accuracy. The initial trial artifacts are retained for transparency.

## Full reference-set regression evaluation

The optimized pipeline was also run on all 100 comments from the original evaluation, with the same reference labels, input order, model and one permitted semantic re-analysis. This is a larger quality check on the curated dataset than the 18-comment profiling sample.

| Metric | Original 100-comment run | Optimized 100-comment run |
| --- | ---: | ---: |
| Elapsed | approximately 34 min | 14 min 18 s |
| Accuracy | 88.00% | 90.00% |
| Macro-F1 | 89.18% | 90.15% |
| Topic micro-F1 | 77.55% | 82.43% |
| Coverage | 97.00% | 100.00% |
| Positive F1 | 90.41% | 88.89% |
| Neutral F1 | 90.91% | 88.24% |
| Negative F1 | 86.21% | 93.33% |
| Unresolved comments | 3 | 0 |

The larger evaluation improved aggregate accuracy, topic F1 and coverage. Positive and neutral F1 decreased slightly, while negative F1 improved. The two 100-comment runs were performed in different sessions and the historical baseline time is approximate; the controlled cold-start comparison above is the primary speed measurement.

Full evaluation agent timings: preparation 77.90 s, market analysis 560.55 s, verification 117.89 s, marketing strategy 101.25 s. The final ten sentiment errors remain visible in the full evaluation JSON.

## Final regression checks

- 41 automated tests passed, including compact ID coverage, content-bounded batching, exact-evidence strategy reuse, GPU-memory fallback, measurable KPI plans, progress monotonicity, and contextual privacy masking.
- Live browser testing confirmed the elapsed timer and progress bar update during inference. The desktop and mobile KPI layouts rendered without horizontal overflow. A two-comment live inference completed with both original evidence IDs and a downloadable Arabic report.
- The final real-model privacy retest retained both comments, masked the synthetic personal name, classified both comments as neutral, verified the large-size recommendation with no suspended cases, and generated its PDF.

## Reproduce and inspect

From the project directory:

```powershell
.\.venv\Scripts\python.exe -m market_pulse.benchmark --label optimized --output benchmarks/repeat.json
.\.venv\Scripts\python.exe -m market_pulse.benchmark --probe --output benchmarks/repeat-probe.json
.\.venv\Scripts\python.exe -m market_pulse.benchmark --compare benchmarks/baseline.json benchmarks/repeat.json --output benchmarks/repeat-comparison.json
.\.venv\Scripts\python.exe -m pytest -q
```

The benchmark performs local inference and may take several minutes. The original baseline was captured before source changes. Results on the small, synthetic reference sample demonstrate measured performance and correctness for that input; they do not establish general real-world accuracy.

Actual evidence:

- [Original end-to-end profile](../benchmarks/baseline.json)
- [Optimized end-to-end profile](../benchmarks/optimized.json)
- [Measured comparison and grounding checks](../benchmarks/comparison.json)
- [GPU tuning probe](../benchmarks/inference-probe.json)
- [Rejected initial trial](../benchmarks/optimized-trial.json)
- [Original full reference evaluation](../evaluation-results.json)
- [Optimized full reference evaluation](../benchmarks/full-optimized-evaluation.json)
