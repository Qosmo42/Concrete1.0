# Verification report — v2
## Executed checks
- 53 passing Python unittest cases (FastAPI in-process API and real extraction fixtures).
- Live local Uvicorn HTTP smoke: health, HTML, static JS, session cookie, upload and question/answer.
- Python compilation and JavaScript syntax check.
- Independent code review found misleading evidence after suspicious-sentence filtering and deduplication across formats. Regression tests reproduced both issues; fixes verified. Numeric quote verification was strengthened; broken CDN-based API docs were removed in favor of the local OpenAPI schema.
- Synthetic evaluation: 14/14 agentic vs 9/14 direct vector baseline. Reproducible results in evaluation-results.json.
- Added 15 v2 regressions: project-title extraction, old chunk compatibility, structural PDF/DOCX/Markdown ingestion, short-context generation, model rewrite for long documents, selected-document isolation, unsupported questions, embedding outages, filtered requests, output caps and prompt injection. Provider responses in tests are mocked.
- A separate private, one-page real resume regression returned all four project titles with citations from both an older page-chunk index and a fresh section-aware index. The source document is excluded from the release.
## Not executed / limitations
Chromium launcher points to a missing browser binary in this environment. Browser smoke test is included, but no successful UI browser execution is claimed. Docker is not installed in this environment. No Ollama, Gemini or Qdrant live services or credentials used. Provider behavior is covered by offline mock-generation contract tests; real integration needs local testing. No code coverage percentage is asserted.
