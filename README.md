# Voice PDF Agent

A turn-based, multilingual customer-support voice agent that answers questions from an uploaded PDF. Speak or type in English, Hindi, or Hinglish, hear the response, and inspect how long each stage took.

The demo includes a fictional three-page Sunrise Bank home-loan FAQ. It does not represent a real bank or provide financial advice.

```
┌───────────────────────────┬───────────────────────────────────────┐
│ Document                  │ Voice PDF Agent                       │
│ Upload PDF / Sample FAQ   │ PDF loaded · Web search off · Hindi   │
│ Reply language / Voice    │ Talk | Benchmarks                     │
│ New conversation          │ Customer question                     │
│                           │ Agent answer + audio + latency        │
│                           │ Record a question / Type a question   │
└───────────────────────────┴───────────────────────────────────────┘
```

## Why it matters

Support teams repeatedly answer questions about policies, eligibility, fees, and application procedures. A document-grounded voice agent can answer those questions in a customer's language and flag requests that need human support. This demonstrates the basic workflow of a customer-support voice AI system without requiring telephony infrastructure.

## Architecture

```mermaid
flowchart LR
    A[Microphone] --> B[Sarvam Saaras STT]
    T[Text input] --> C[Gemini Flash-Lite]
    B --> C
    P[PDF + conversation history] --> C
    C --> D[Sarvam Bulbul TTS]
    D --> E[Audio player]
    C --> F[Escalation tool]
    C -.-> G[Web search interface - provider pending]
    F --> H[Escalation banner]
```

### Features

- Upload PDFs up to 10 MB or use the sample FAQ.
- Record a question (up to 30 seconds) or type it.
- English, Hindi, and Hinglish replies with selectable voices.
- Conversation history with PDF grounding and automatic speech playback.
- Simulated human escalation using Gemini function calling.
- Per-turn STT, LLM, and TTS latency.
- Benchmark dashboard with real evaluation results.
- Pluggable search interface; live web search is not yet enabled.

### Stack

| Component | Technology |
|---|---|
| UI | Streamlit |
| Speech recognition | Sarvam `saaras:v4` |
| Speech synthesis | Sarvam `bulbul:v4-flash` |
| LLM and function calling | Google `gemini-3.5-flash-lite` |
| PDF validation and generation | PyPDF, FPDF2 |
| Environment and dependency management | uv, Python 3.13 |
| Evaluation and testing | RapidFuzz, pytest, pytest-cov |

## Quick start

Prerequisites: [uv](https://docs.astral.sh/uv/getting-started/installation/), Python 3.13, [Sarvam API key](https://dashboard.sarvam.ai/) and [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone <your-repository-url>
cd voice-pdf-agent
uv sync --locked
cp .env.example .env
```

Fill in the local `.env` file:

```dotenv
SARVAM_API_KEY=your_sarvam_key
GEMINI_API_KEY=your_gemini_key
```

Then verify and launch:

```bash
uv run python scripts/check_keys.py
uv run streamlit run app.py
```

Open http://localhost:8501.

The default credential check verifies the features used by the app. The optional `--check-google-search` diagnostic is for the deferred Gemini search integration and can fail due to provider quota without affecting the current app.

## How to use

1. Upload a PDF or click **Use sample Sunrise Bank FAQ**.
2. Choose a reply language and voice.
3. Record a question or type it. Follow-up questions retain conversation context.
4. Listen to the response, view the stage timings, or open **Benchmarks**.

For example, ask "What is the minimum loan tenure?" or "मुझे किसी मानव एजेंट से बात करनी है।" Escalations are recorded within the session; no external human agent is contacted.

## Benchmark results

Latest combined evaluation: December 20, 2026. All API calls used the models listed above.

| Evaluation | Passed | Pass rate |
|---|---:|---:|
| PDF grounding | 12/12 | 100% |
| Hallucination resistance | 5/5 | 100% |
| Web search off | 4/4 | 100% |
| Web search on | 0 executed / 4 planned | Blocked |
| Escalation requested | 4/4 | 100% |
| Normal questions not escalated | 4/4 | 100% |
| Multilingual | 5/5 | 100% |
| Speech round trip | 10/10 | 100% |

Mean word error rate: **1.4%** on synthetic English and Hindi speech. Speech tests pass when normalized WER is at most 25%.

| Pipeline stage | p50 (ms) | p95 (ms) |
|---|---:|---:|
| STT | 844.5 | 1,030.3 |
| LLM | 1,507.0 | 3,778.0 |
| TTS | 1,368.0 | 1,816.9 |
| Total | 3,740.0 | 6,220.2 |

Latency is based on 10 completed sequential voice turns. It excludes generating the synthetic microphone input and browser/network playback overhead. Numeric and keyword matching, language/script heuristics, and word edit distance are used; these small tests are not proof of real-world performance or semantic correctness.

The initial run encountered 11 API rate-limit errors, successfully retried with slower pacing. A spelled-number scoring false negative was corrected. Explicit Devanagari instructions improved multilingual results from 2/5 to 5/5. The final report combines earlier unaffected observations with the retried cases and rerun Hindi voice turns. Prior reports are preserved in `benchmarks/results/archive/`.

Full responses and criteria: [latest.json](benchmarks/results/latest.json), [latest.md](benchmarks/results/latest.md).

```bash
# Run a fresh evaluation (makes real API calls)
uv run python -m benchmarks.run_benchmarks

# Retry errored API cases, preserving prior results
uv run python -m benchmarks.run_benchmarks --retry-errors --delay 4

# Regenerate the sample PDF if needed
uv run python scripts/make_sample_pdf.py
```

## Tests

```bash
# Unit and Streamlit UI tests (no API charges)
uv run pytest -q

# Coverage of the application package
uv run pytest --cov=vpa --cov-report=term-missing -q

# Opt-in real API integration tests (requires credentials and API quota)
uv run pytest -m live -q
```

Latest verification: **74 unit tests passed**, **5 live integration tests passed**, **93% application statement coverage**. Live tests cover both voice languages, document grounding, follow-ups, unavailable information and escalation. The live web-search-on benchmark remains blocked.

## Deploy on Streamlit Community Cloud

1. Push the project to your GitHub repository, including `uv.lock`, `pyproject.toml`, the sample PDF, and benchmark results. Do not commit `.env` or `.streamlit/secrets.toml`.
2. Open [Streamlit Community Cloud](https://share.streamlit.io/) and create an app from the repository.
3. Set the main file path to `app.py`. In **Advanced settings**, select **Python 3.13**.
4. Add the following as root-level secrets in Advanced settings:

   ```toml
   SARVAM_API_KEY = "your_sarvam_key"
   GEMINI_API_KEY = "your_gemini_key"
   ```

5. Deploy and test a sample question.

Community Cloud automatically detects the committed `uv.lock`. No Docker, database, or separate server is required. See the [dependency guide](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/app-dependencies) and [secrets guide](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/secrets-management).

**Public deployment:** visitors use the server's API quotas. This demo has no user authentication, per-user quotas or persistent rate limiting. Restrict access if needed and set appropriate provider limits. Uploaded PDFs and prompts go to Gemini; audio and reply text go to Sarvam. Do not upload confidential documents or sensitive personal information.

## Project structure

```
voice-pdf-agent/
├── app.py                        # Streamlit entry point
├── src/vpa/
│   ├── config.py                 # Models, voices, limits
│   ├── agent.py                  # PDF context and tool-call loop
│   ├── tools.py                  # Escalation and search interface
│   ├── sarvam_io.py              # STT, TTS, retries and WAV handling
│   ├── pdf_utils.py              # PDF validation
│   ├── text_utils.py             # Language and text preparation
│   ├── sample_faq.py             # Fictional policy facts
│   └── ui.py                     # Streamlit UI and session state
├── scripts/                      # Credential check and PDF generation
├── tests/                        # Unit, UI and live tests
├── benchmarks/                   # Golden cases, runner and results
├── .streamlit/config.toml        # Light theme and server settings
├── .env.example
├── pyproject.toml
└── uv.lock
```

## Design decisions

- **Turn-based voice:** easier to test and deploy than streaming, with a clearly measurable request pipeline.
- **Direct Gemini SDK:** makes tool declarations, tool execution, and conversation context explicit without a framework.
- **Whole-PDF context:** preserves the original document structure and avoids maintaining an embedding index. For large or frequently queried documents, retrieval and caching would be more efficient.
- **Separate web-search provider:** avoids coupling search quota and custom function calling. The interface and gating are implemented; the live provider is still pending.
- **Sarvam speech models:** support Indian language speech recognition and synthesis, including code-mixed text.
- **Session state:** conversation history lives in memory, without storing uploaded files or audio recordings on disk.

## Limitations and future work

- Not real-time streaming; each recording is processed after it ends.
- Entire PDFs are sent to Gemini, adding latency and potentially cost.
- Hinglish language detection is heuristic; benchmark speech is synthetic rather than diverse human recordings.
- Human escalation is a demonstration, not a ticketing or telephony integration.
- Live web search is disabled until a replacement search API is connected.
- Public deployments need abuse protection and budget controls.

Future improvements: streaming audio over WebSockets, document retrieval for large PDFs, caching, telephony, real support-ticket handoff, alternative search integration, and Indian-language document parsing with Sarvam Document AI.

## Interview talking points

- Built a complete STT → document-grounded LLM → TTS pipeline using official SDKs.
- Implemented explicit function-call execution, preserving Gemini's model messages and gating tools.
- Used deterministic checks and recorded real API errors rather than reporting invented accuracy.
- Measured separate stage latencies and handled API failures without exposing provider exception bodies.
- Designed for reproducibility with locked dependencies, fictional fixtures, and opt-in live tests.
