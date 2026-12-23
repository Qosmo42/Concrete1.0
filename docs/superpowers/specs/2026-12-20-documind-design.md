# DocuMind AI design
A general-purpose document intelligence application for a portfolio demonstration: upload multiple documents, index them quickly, and ask grounded questions across selected files.

## Approach
- Local-only: private and inexpensive, but model latency depends on the machine.
- Cloud-only: simpler hosted generation, but sends selected evidence to a provider and requires credentials.
- Chosen: hybrid, with offline extractive mode, optional local Ollama, optional explicitly selected Gemini, and optional Qdrant dense indexing. SQLite is the durable source of truth.
## Scope
Supported searchable PDFs, DOCX, TXT, MD, CSV and XLSX; reject unsupported, oversized, encrypted or non-extractable files. Separate random browser workspace cookies, dedupe by content within each workspace, bounded input and chunks. Do not persist original uploads, only extracted chunks. Provide deletion, source excerpts, latency metrics and a comparison between traditional and bounded agentic retrieval. Agent plans direct, rewrite, multi-document, follow-up and summary searches, checks evidence and retries once before abstaining. Model output must use valid source identifiers; document content is untrusted. Extractive mode has no API calls. Optional cloud generation requires a per-request confirmation. Local demo and Docker setup, tests, reproducible synthetic evaluation and clear limitations.
## Non-goals
Production identity/account management, guaranteed factual correctness, image OCR, internet searching, arbitrary executable tools, unrestricted spreadsheet calculation and autonomous external actions. No claims of live-provider or performance testing without evidence.
## Implementation choices
Self-contained responsive browser UI (no npm/build needed), FastAPI, Python, SQLite, hashed lexical vectors + BM25-style token scoring by default, optional Ollama semantic embeddings and optional Qdrant, explicit bounded Python orchestration rather than a framework. External provider URLs and credentials are server configuration only.
