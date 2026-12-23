# DocuMind AI v2
**Agentic document intelligence for everyday users.** Upload supported documents, search across them, ask follow-up questions and inspect the source evidence behind every response.

DocuMind is a runnable hybrid RAG portfolio project. It starts in an offline, extractive mode with no API key or model download. Configure local Ollama for semantic embeddings and generated answers, Gemini for opt-in cloud generation, and Qdrant for an optional secondary vector index.

## Streamlit quick start (recommended for portfolio deployment)

```bash
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

Open http://localhost:8501. The Streamlit UI uses the same retrieval engine and a separate
in-memory index for each session. It runs without FastAPI or a separate database.
See [Streamlit Community Cloud deployment](docs/streamlit-deployment.md) for GitHub, configuration
and optional Gemini secrets. Cloud defaults to keyless lexical retrieval; local Ollama supports semantic embeddings.

## FastAPI quick start (Ubuntu / WSL / macOS)
Prerequisites: Python 3.12+ and a browser. From the extracted project directory:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**. Click **Explore with sample files**, then send the prefilled comparison question. Or upload your own searchable PDF, DOCX, TXT, Markdown, CSV or XLSX. Select the files you want to search, send a question, click the citation, and inspect **Agent activity**. You can switch between Agentic and Traditional retrieval.

Windows PowerShell: use `py -3.12 -m venv .venv` and `.venv\Scripts\Activate.ps1`, then the same pip and uvicorn commands. Prefer WSL if PowerShell execution policy blocks activation.

## What changed in v2
- Section-aware parsing of PDF, DOCX and text/Markdown; project and list enumeration uses explicit titles and citations rather than forcing every word of a question to match. Existing v1 page chunks are supported.
- Short selected documents (up to 8,000 characters and 24 chunks) can be read in full by the configured local/cloud model. Larger documents use hybrid retrieval, related terminology, and a bounded model-generated query rewrite when initial evidence is weak.
- Model candidates can be considered even when keyword overlap is low; offline answers still require independent evidence. Exact source quotes and numeric-literal validation remain mandatory.
- Upload survives semantic embedding outages with a visible fallback warning, and retrieval failures are distinguished from successful steps in the activity panel.

To upgrade, extract this release to a new directory, install dependencies and re-upload your files. No database migration is required for an existing v1 database; a fresh upload gives you the new section-aware index. Stop the old server first if you use the same port.

## Hybrid configuration
### Local Ollama (optional)
Start Ollama on your computer, then:
```bash
ollama pull qwen2.5:7b
ollama pull nomic-embed-text
export OLLAMA_URL=http://127.0.0.1:11434
export OLLAMA_MODEL=qwen2.5:7b
export OLLAMA_EMBED_MODEL=nomic-embed-text
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
The Ollama model option becomes selectable when configured. On limited RAM, a smaller installed chat model can be set via OLLAMA_MODEL. Ingestion uses batch embeddings (32 chunks/request) when OLLAMA_EMBED_MODEL is set. If embedding is not set, local hashed vectors are used. If the configured embedding service fails during ingestion, DocuMind indexes with local hash vectors and displays a warning. Existing hashed documents can still be queried; delete and re-upload to get semantic embeddings. The Ollama context window defaults to 8192 tokens (set OLLAMA_NUM_CTX=4096 to reduce memory pressure, or choose a smaller installed chat model). Actual LLM performance depends on hardware.

### Gemini (optional)
Set environment variables in your terminal, keeping the key on the server:
```bash
read -rsp "Gemini API key: " GEMINI_API_KEY; export GEMINI_API_KEY; echo
export GEMINI_MODEL=gemini-2.5-flash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Select Gemini and explicitly consent before each request. Only the question, selected document names and selected source excerpts (potentially the full indexed text of a short document) are sent to Gemini for generation; cloud use may incur charges. Model availability depends on your account. The UI never receives the API key. Errors or invalid citations automatically fall back to offline excerpts.

### Docker Compose + Qdrant
```bash
cp .env.example .env
# Optional: set OLLAMA_URL=http://host.docker.internal:11434 in .env.
# Ensure the host's Ollama endpoint is reachable from the container, if used.
docker compose up --build
```
The Compose configuration runs the app and an internal Qdrant service. SQLite still stores source text and authoritative document metadata. Qdrant stores vectors scoped by workspace and document; its scores supplement local retrieval when available. SQLite local ranking remains available if Qdrant fails. For a local non-Docker Qdrant service set QDRANT_URL=http://localhost:6333 and optionally QDRANT_API_KEY. Docker volumes persist data. Do not expose the unprotected Qdrant port publicly.

## Architecture
```mermaid
flowchart TD
  U[Browser workspace] -->|Upload| P[Bounded file parsing]
  P --> C[Source-aware chunking]
  C --> E[Batch embedding / local hash]
  E --> S[(SQLite source of truth)]
  E --> Q[(Optional Qdrant)]
  U -->|Question + file scope| A[Agent planner]
  A --> H{Section or short document?}
  H -->|Explicit list| V
  H -->|Short document context| M
  H -->|Large or factual retrieval| R[Hybrid retrieval: BM25 + cosine]
  S --> R
  Q --> R
  R --> G{Evidence gate}
  G -->|Insufficient, retry budget| A
  G -->|Weak evidence, configured model| M
  G -->|No support after retry| X[Abstain]
  G -->|Evidence found| M[Offline excerpts / Ollama / Gemini]
  M --> V[Source ID + exact quote checks]
  V -->|Supported| U
  V -->|No support| X
```

The bounded agent is implemented as a transparent Python decision workflow, not a LangGraph dependency. It routes direct queries, synonym rewrites, decomposed questions, multi-document comparisons, follow-ups and representative summaries. The traditional baseline does direct vector ranking with an evidence threshold. Hash vectors are lexical representations, not pretrained semantic embeddings. Ollama embeddings switch the relevant document groups to semantic retrieval. No arbitrary code execution, web search, external tools or autonomous side effects are exposed to the model.

## Features
- Source-aware extraction from six formats, preserving PDF page, DOCX paragraph/table, plain text paragraph, CSV row and XLSX sheet/row references.
- Content-hash deduplication, bounded chunks and file limits, per-workspace selection and deletion.
- BM25 and cosine score fusion, optional Qdrant, deterministic reranking and bounded lexical/model query rewriting.
- Model-independent exact-quote and source-ID checks, numeric-literal checks against exact quotes and offline fallback.
- Per-browser isolated workspaces, cross-origin rejection, no client-side keys, restricted browser content policies, upload limits and suspicious imperative filtering.
- Agent decision trace, response latency, citations, excerpt inspector and sample documents.

## Verification
```bash
python -m unittest discover -s tests -v
python -m scripts.evaluate
```
The included synthetic evaluation script measures expected answer substrings, abstention and document coverage. It creates a 100-page synthetic PDF and makes real in-process API calls. See `docs/evaluation-results.json` for the captured run. This is a small constructed fixture, **not** a statistically representative benchmark, and it does not measure live semantic embedding or LLM quality.

Optional interactive web test:
```bash
pip install -r requirements-dev.txt
python -m playwright install chromium
# Start the server on port 8765 in another terminal
python tests/browser_smoke.py http://127.0.0.1:8765
```
Set CHROMIUM_PATH to the executable of a custom Chromium distribution if needed.

## API
Machine-readable OpenAPI schema: http://127.0.0.1:8000/openapi.json (interactive CDN-based Swagger UI is disabled to keep the frontend offline and CSP strict).

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Configured providers and embedding mode |
| POST | /api/documents | Multipart field `file`: ingest and index |
| GET | /api/documents | List workspace documents |
| GET | /api/documents/{id}/sources | Paginated source excerpts |
| DELETE | /api/documents/{id} | Delete indexed document |
| POST | /api/chat | JSON question, strategy, provider, document_ids, cloud_consent |
| DELETE | /api/chat | Clear stored follow-up question context |

Cookie-backed session isolation requires maintaining the cookie across requests. Personal documents stay on the app host unless cloud mode is explicitly selected or a remote vector service is configured.

## What this release does not promise
- Searchable text PDFs only; no native OCR, image understanding, handwriting or complex layout/table reconstruction. DOCX headers/footers and PDF image data are not extracted. CSV/XLSX rows are searchable, not an unrestricted calculation engine. Section detection is heuristic; lists may be incomplete for unusual layouts, and explicit enumeration is capped at 60 items with a visible notice. Long documents are searched under a finite retrieval/context budget.
- Offline answers are selected extracts, not generative summaries or semantic reasoning. Exact quote and numeric checks do not prove semantic entailment. Never rely on answers for important decisions without checking the source.
- Maximum 20 MB/file, 500 PDF pages, 1,800 chunks per document, 30 documents/4,000 chunks/100 MB per browser workspace. Larger tables should be split. Ingestion is synchronous per upload with visible progress text; there is no durable background job queue.
- The browser cookie is a prototype session boundary, not account authentication. Do not expose publicly without authentication, HTTPS, authentication-aware authorization, quotas/rate limits, malware scanning/sandboxed parsing, cleanup policies and monitoring.
- Extracted chunks are held persistently in SQLite, not encrypted by this app. Original uploaded files are not retained by the application. Deletion removes SQLite rows; remote Qdrant cleanup failures are explicitly reported and require administrator cleanup. Browser conversation display is not stored; recent questions are retained server-side for follow-ups until chat clear or document delete.
- Docker and live Ollama/Gemini/Qdrant integration require local verification. Provider API contracts have been implemented, but no API keys or live services were used during the build.

## Repository layout
```
app/        API, parsers, retrieval, agent, storage, providers and static UI
docs/       design, implementation plan, security and evaluation
examples/   sample input files
scripts/    offline evaluation utility
tests/      backend test suite and browser smoke scenario
```

## Provider API references
- Ollama: https://docs.ollama.com/quickstart and https://docs.ollama.com/capabilities/embeddings
- Gemini: https://ai.google.dev/gemini-api/docs
- Qdrant: https://api.qdrant.tech/api-reference/search/query-points

## Portfolio description
Designed and built a hybrid, multi-format document intelligence application with adaptive retrieval, evidence gating, source-linked responses, a comparative baseline, and a reproducible offline evaluation workflow.
