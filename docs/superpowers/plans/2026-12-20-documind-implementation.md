# DocuMind AI Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.
**Goal:** Deliver an installable document RAG app with local/cloud modes, an interactive UI and testable evidence retrieval.
**Architecture:** FastAPI owns parsing, metadata, indexed chunks, retrieval and a bounded agent state machine; the browser uses a same-origin API. SQLite is authoritative; optional remote vector retrieval is always scoped to the workspace.
**Tech Stack:** Python 3.12+, FastAPI, PyMuPDF, python-docx, openpyxl, SQLite, httpx, optional Ollama/Gemini/Qdrant.
**Spec:** docs/superpowers/specs/2026-12-20-documind-design.md
## Global constraints
Bound file, extraction and query sizes; default offline; never execute document instructions; verify citations and isolate sessions; don't claim untested provider behavior.
## Review Focus
Scanned/invalid documents; duplicate uploads; cross-workspace access; unsupported evidence; malicious markup/instructions.
### Task 1: Ingestion and persistent index
- [x] Write tests for parsing, chunk locations, deduplication, deletion and invalid inputs.
- [x] Observe missing implementation failure.
- [x] Implement parsers, storage, vectors and retrieval with scoped queries.
- [x] Run tests, commit changes.
### Task 2: Agent and API
- [x] Write tests for answer, abstention, multi-document comparison, traditional mode, follow-up, provider fallback and workspace isolation.
- [x] Observe failure; implement bounded agent, provider adapters and FastAPI API.
- [x] Run suite, commit.
### Task 3: UI, reproducibility and packaging
- [x] Build a responsive accessible dashboard and browser smoke test.
- [x] Run live HTTP workflow, evaluation with synthetic files, and archive validation.
- [ ] Run desktop/mobile browser smoke scenario (blocked here by missing Chromium executable; included for local verification).
- [x] Document limitations, setup and results.
