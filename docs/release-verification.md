# Final submission release verification

**Market Pulse | نبض السوق**  
Release prepared on Windows, December 19, 2026.

## Release contents

The distribution includes the runnable Streamlit application, all four optimized AI agents, the local Ollama client, report generation, the 100-comment synthetic reference dataset and sample Excel workbook, automated tests, actual evaluation and performance benchmark JSON, Windows setup and startup scripts, documented hardware guidance, Arabic user guide, application screenshots and an Arabic sample PDF.

The pinned dependency manifest records the exact Python package versions used for testing. The setup script creates its own virtual environment after extraction. Ollama itself and Qwen3 8B must be installed on the destination computer for live inference. The initial installation downloads Python packages and the model separately. The demonstration dashboard remains available with the Python environment alone.

## Portable-copy validation

The release source was copied to a fresh temporary directory outside its original workspace, with spaces and Arabic characters in the path. The Windows setup and start scripts were invoked from a different current working directory.

| Check | Observed result |
| --- | --- |
| Fresh setup | Local virtual environment created; all pinned dependencies installed |
| Dependency integrity | `pip check` reported no broken requirements |
| Ollama and default model | Qwen3 8B detected through the local API |
| Deliberately missing model | Correctly reported the missing selected tag, listed installed models, preserved demo availability; no model was downloaded |
| Automated tests | 48 passed in the portable copy |
| Startup script | Successfully launched the app on an alternate loopback port |
| Demonstration dashboard | 100 comments, 40 positive, 30 neutral, 30 negative |
| Excel upload | Recognized the included sample workbook with 100 rows |
| Live smoke analysis | Actual local model analyzed two synthetic comments (one neutral, one negative) |
| Measured live smoke duration | Approximately 61 seconds, including model loading |
| Live progress | Agent name, progress percentage and elapsed timer displayed |
| Responsive layout | Desktop and mobile screenshots captured; no horizontal overflow on mobile |
| PDF export | Both demonstration and live reports successfully downloaded |
| Sample report | Six-page Arabic demonstration report exported from the running app and visually inspected |

Tests cover missing Ollama installation, inaccessible local server, missing and unverified models, missing dependencies, exact evidence IDs, bounded re-analysis, privacy masking, report generation and the progress display. The missing-install and stopped-server conditions were exercised with test doubles to avoid interrupting the installed local service.

## Screenshot provenance

All five images are actual browser captures from the portable application. The screenshots named `demo` display the labeled, curated synthetic reference results. `03-live-progress.png` and `04-live-result.png` show real Qwen3 inference on two synthetic test comments. `sample-report.pdf` is the exported demonstration report, visibly labeled on each page.

## Measured evaluation evidence

- [Original evaluation of 100 reference comments](../evaluation-results.json)
- [Optimized full evaluation of the same 100 comments](../benchmarks/full-optimized-evaluation.json)
- [Controlled 18-comment before-and-after comparison](../benchmarks/comparison.json)
- [GPU tuning probe](../benchmarks/inference-probe.json)
- [Detailed performance documentation](performance.md)
- [Agent architecture](agents.md)

The optimized full reference evaluation measured 90% sentiment accuracy, 90.15% macro-F1 and 100% coverage. Its 18-comment profiling benchmark measured a 73.55% elapsed-time reduction. These figures describe recorded experiments on synthetic examples and the tested laptop. The performance report includes class-specific differences and the discarded initial optimization trial.
