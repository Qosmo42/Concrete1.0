# Market Pulse | نبض السوق

Arabic customer-comment analytics for small Palestinian shops, developed as an undergraduate Digital Marketing university project at Al-Quds Open University. The implementation follows the approved six-page Market Pulse proposal, including its four-agent architecture and clothing-store dashboard.

**Final university submission release.** Double-click [the Arabic user and installation guide](docs/USER-GUIDE-AR.html) to read it in a browser, or open its [editable Markdown version](docs/USER-GUIDE-AR.md). The archive contains the runnable source, pinned Python dependency manifest, sample data, tests, actual evaluation and benchmark evidence, screenshots, and an exported sample report.

## Implementation plan

| Phase | Deliverable |
| --- | --- |
| Requirements and environment | Approved proposal, local Python and Ollama compatibility |
| Data and agents | Validated ingestion, local privacy screening, structured classification and evidence aggregation |
| Strategy and verification | Evidence-linked actions, semantic review, bounded re-analysis, human review queue |
| Dashboard and reporting | Responsive Arabic RTL dashboard, interactive Plotly charts, embedded-font Arabic PDF |
| Demonstration and evaluation | 100-comment reference dataset, ready-to-upload workbook, automated tests, real-model accuracy evaluation |
| Delivery | Windows launcher, setup instructions, documented contracts and limitations |

## Quick start on Windows

1. Extract the entire ZIP to any writable folder, including paths with spaces. Install [Python 3.12 (64-bit)](https://www.python.org/downloads/) with the Python Launcher enabled.
2. Double-click `setup.bat` to create the local virtual environment, check or install the pinned dependencies, and check Ollama and the selected model. The first installation requires internet access to obtain Python packages; model weights are downloaded separately by Ollama.
3. Double-click `start.bat`. It repeats the readiness checks and starts the Streamlit dashboard. Open **http://127.0.0.1:8501** if your browser does not open automatically. The dashboard is available in labeled demonstration mode even when Ollama or the selected model is unavailable.

The launcher accepts `start.bat --model qwen3:8b --port 8502` from a command prompt if you need to select a model explicitly or avoid an occupied port. Qwen3 8B is the default.

Alternatively, run these commands in PowerShell from the project directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
.\.venv\Scripts\python.exe -m streamlit run app.py --server.address 127.0.0.1
```

No activation or PowerShell execution policy changes are needed. The Windows launcher binds to loopback and disables Streamlit usage statistics. After installing packages and a model, local analysis and reporting work offline.

## Cloud deployment

Market Pulse also supports a separate, optional cloud mode using Groq and Streamlit Community Cloud. It retains the four agents, Arabic dashboard and PDF reports. The public instance accepts only anonymized or synthetic comments, with two explicit privacy confirmations, a 12-comment free-tier analysis limit, and a server-wide request budget. Local Ollama remains the default for the Windows installation. See [cloud deployment and privacy instructions](docs/cloud-deployment.md).

The [public application](https://market-pulse-ramzi.streamlit.app/) and its [presentation view](https://market-pulse-ramzi.streamlit.app/?embed=true) use the same deployment. Streamlit's supported embed mode hides the creator photo and “Created by” badge. A generic Streamlit footer remains visible. The original public URL retains the hosting platform's creator overlay.

## Attribution

Ramzi Abu Falah ([RamziFalah5](https://github.com/RamziFalah5)) maintains the project repository. Individual source contributions are recorded in the [GitHub contribution history](https://github.com/RamziFalah5/market-pulse/graphs/contributors).

## Hardware requirements

| Resource | Practical guidance |
| --- | --- |
| Operating system | Windows 10/11, 64-bit; Windows and Python 3.12 x64 were used for the release verification |
| Python | 3.12, 64-bit; exact tested packages are pinned in `requirements.lock.txt` |
| Demonstration mode | Does not need Ollama or a GPU; 8 GB RAM is practical guidance |
| Live Qwen3 8B | 16 GB system RAM is a practical starting point; 32 GB was tested and is recommended for larger batches |
| GPU | Optional; Ollama supports local CPU inference. The measured machine has an RTX 3050 Laptop GPU with 4 GB VRAM and partial CPU/GPU offload |
| Free disk space | Allow approximately 15–20 GB for Python packages, Ollama, its runner files, and the 5.2 GB Qwen3 8B model |
| Internet | Required for initial installation and model download; subsequent analyses use the local model |

These are practical installation guidelines. Inference speed depends on hardware, available memory, thermal conditions and input length.

## Set up the local AI

1. Download [Ollama for Windows](https://ollama.com/download/windows). Run the installer and launch Ollama.
2. For strictly offline inference, disable Ollama cloud features by setting the Windows user environment variable `OLLAMA_NO_CLOUD` to `1` and restart Ollama. See the [Ollama local FAQ](https://docs.ollama.com/faq).
3. Choose **one** model based on your available memory and download it from a terminal:

   ```powershell
   ollama pull qwen3:8b
   ```

   [Qwen3 8B](https://ollama.com/library/qwen3:8b) is recommended for its multilingual instruction-following capabilities and local structured-output support. The quantized download is about 5.2 GB. For a less powerful computer, use `ollama pull qwen3:4b` (about 2.5 GB). Downloading a model requires disk space and internet. CPU-only inference may take several minutes, particularly for 100 comments.

4. Check availability with `ollama list`. If Ollama is not running, start it from the Start menu or use `ollama serve` in a terminal. Market Pulse uses only `http://127.0.0.1:11434`. The model must already be installed locally. If the command is outside PATH, `setup.bat` detects the standard Windows installation and prints a command with its path.
5. In Market Pulse, expand **إدخال التعليقات وبدء تحليل جديد**, click **تحديث الاتصال**, choose your installed model, enter or upload comments, and start the analysis.

The application works in clearly marked demonstration mode while Ollama is absent. No model downloads are performed automatically. Live model responses use Ollama's [structured outputs](https://docs.ollama.com/capabilities/structured-outputs); each agent has a distinct role prompt and a Pydantic JSON contract.

## Use the dashboard

- **Manual entry** — one comment per line.
- **Excel import** — upload an XLSX workbook with column headers on the first row and comments in the first worksheet. Select the comment column. The example workbook is [data/sample_comments.xlsx](data/sample_comments.xlsx). Other columns are ignored by the analysis. The maximum is 2,000 comments, 1,000 characters per comment, and a 10 MB workbook.
- Before input, remove customer names, contact details and addresses. The preparation agent cleans text, masks detected remaining personal information and deduplicates normalized comments.
- The result includes sentiment, demand, specific requested products and specifications, recurring complaints, opportunities, and actionable recommendations with supporting comment IDs, verified counts and success metrics. Comments with unsettled classifications are flagged for manual review and excluded from theme counts.
- While an analysis runs, a progress bar shows the current agent, actual batch progress and elapsed time. The completed analysis records its measured duration and individual agent timings.
- Recommendations include proposed business KPIs with explicit formulas, store-record data sources, and before/after measurement periods.
- Download a PDF report using the green button. Arabic fonts are embedded from Windows (Arial/Tahoma), with bidirectional shaping and RTL text layout. The app uses the existing fonts installed with Windows.
- The initial dashboard and sample Excel use **100 fictional comments** written in Palestinian Arabic. Its reference classifications and recommendations were curated in advance. The dashboard, report and test dataset are labeled as demonstration material. If the same sample is analyzed through Ollama, the report identifies it as actual model inference on synthetic data.

## Architecture and evaluation

Read [docs/agents.md](docs/agents.md) for structured contracts, agent communication, verification rules, failure behavior, and scope.

The [sample Arabic PDF](docs/sample-report.pdf) was exported from the application's demonstration dataset. [Screenshots](docs/screenshots/) show both the labeled demonstration dashboard and actual local inference on synthetic test comments.

Run the automated tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Evaluate **actual** local sentiment classification against the 100 manually curated reference labels:

```powershell
.\.venv\Scripts\python.exe -m market_pulse.evaluation --model qwen3:8b --output evaluation-results.json
```

The command runs the real pipeline and saves accuracy, per-class precision/recall/F1, macro-F1, prediction coverage and a confusion matrix. Missing and ambiguous predictions are included in the denominator. It requires an installed model and fails explicitly if the local AI is unavailable. The labels are synthetic reference examples; for a rigorous university evaluation, have independent reviewers label or validate 100 anonymized real store comments in a UTF-8 CSV with columns `comment` and `sentiment` (positive, neutral, negative, or ambiguous). Evaluate it using `--labels path-to-reference.csv` and record the model and results. A separate review by store owners can assess whether proposed actions are clear and practical, as the proposal specifies.

### Actual local-model evaluation

The original December 18, 2026 run is saved in [evaluation-results.json](evaluation-results.json). It used the pre-optimization four-agent pipeline, Ollama 0.40.23 and Qwen3 8B on the 100 synthetic reference comments, with one bounded re-analysis round. The optimization benchmark uses the same local model and a fixed balanced 18-comment input; see [the measured performance report](docs/performance.md).

| Metric | Observed result |
| --- | ---: |
| Accuracy | 88.00% |
| Macro F1 | 89.18% |
| Classification coverage | 97.00% |
| Positive F1 | 90.41% |
| Neutral F1 | 90.91% |
| Negative F1 | 86.21% |
| Correct classifications | 88 / 100 |
| Incorrect classified comments | 9 |
| Comments still requiring review | 3 |

The entire four-agent evaluation took approximately 34 minutes on the test laptop with 32 GB RAM and an RTX 3050 Laptop GPU (4 GB VRAM). A small five-comment live UI run previously took about four minutes. These results describe a curated synthetic sample and illustrate the evaluation process. Independent, anonymized real-world labels are needed before generalizing accuracy to real customer comments.

### Optimized pipeline

The final [18-comment benchmark](benchmarks/comparison.json) measured 4 min 49 s versus 18 min 11 s for the original pipeline, reducing elapsed time by 73.55% with sentiment accuracy of 100% versus 88.89% and topic F1 of 97.14% versus 77.42%. The [optimized full 100-comment regression evaluation](benchmarks/full-optimized-evaluation.json) finished in 14 min 18 s, with 90.00% accuracy, 90.15% macro-F1, 82.43% topic F1 and 100% classification coverage. Read the [performance report](docs/performance.md) for per-agent timings, GPU measurements, per-class tradeoffs and benchmarking commands.

## Project layout

```text
app.py                     Arabic dashboard and session state
market_pulse/
  domain.py                Typed agent outputs and aggregate statistics
  ingestion.py             Excel validation, cleaning, privacy filtering
  ollama_client.py         Loopback-only Ollama structured chat
  preflight.py             Ollama and selected local model readiness checks
  agents.py                Four specialized AI agents
  pipeline.py              Orchestration, retry and review policy
  charts.py                Plotly visualizations
  report.py                Arabic RTL PDF export
  demo.py                  Explicit curated demonstration
  evaluation.py            Sentiment evaluation CLI
  benchmark.py             Cold-start profiling and GPU tuning probe
  progress.py              Measured per-stage progress and timings
  kpis.py                  Topic-specific business outcome measurement plans
assets/style.css           Responsive visual identity
data/labeled_comments.csv  100 curated synthetic reference comments
data/sample_comments.xlsx  Ready-to-upload sample workbook
docs/agents.md             Workflow and limitations
docs/performance.md        Measured before/after optimization results
docs/USER-GUIDE-AR.html    Arabic guide, opens directly in a browser
docs/USER-GUIDE-AR.md      Editable Arabic guide
docs/sample-report.pdf    Exported Arabic demonstration report
docs/screenshots/         Actual application screenshots
docs/release-verification.md  Portable-copy verification results
benchmarks/               Measured model and performance evidence
tests/                     Unit and integration tests
start.bat                  Windows launcher
setup.bat                  Windows setup and AI readiness check
setup_windows.py            Portable dependency verification and launcher
requirements.txt           Python dependencies
requirements.lock.txt      Tested exact Windows dependency versions
```

## Troubleshooting

| Problem | Recovery |
| --- | --- |
| Ollama unavailable | `setup.bat` distinguishes a missing installation from an unreachable server. Launch or install Ollama, then refresh the connection. |
| Model missing | `setup.bat` reports the requested model and the installed local models. Pull the selected model after confirming the download size, then refresh. |
| Slow or truncated inference | Use the 4B model, fewer comments, or run a faster machine. The pipeline processes bounded batches. |
| Invalid Excel | Save as XLSX with headers in row one, then select the text column. Formulas and non-text cells are excluded. |
| Rejected analysis | Review flagged comments and retry after clarifying the text. No incomplete run replaces a previous complete result. |
| PDF unavailable | Check that Arial or Tahoma is installed in Windows Fonts. |

Customer comments and output are held in the running Streamlit session; files are downloaded only by explicit user action. No paid API, subscription, hosting account or database is required. The local model can make mistakes and privacy detection cannot guarantee anonymization of every possible name or address. Check the input and report before sharing.
