# Deccan Enterprise HR Assistant — CrewAI Edition

An enterprise-style HR Assistant built independently with **CrewAI** as its multi-agent orchestration framework, backed by **FastAPI**, **Streamlit**, **SQLite**, **ChromaDB**, and **OpenAI**.

---

## 1. Project Overview & Problem Statement

Organizations need an HR assistant that answers employee policy questions and returns structured HR data (profiles, leave balances, payslips, direct-report status, and training compliance) **without leaking cross-employee records, restricted salary bands, or ungrounded policy claims**.

This implementation (**Implementation 2 — CrewAI Edition**) enforces deterministic, fail-closed server-side authorization *before* any CrewAI agent, tool, SQL query, ChromaDB search, or OpenAI call executes.

This is a **local-first project**. Docker Compose runs the API and frontend on loopback. There is no Railway deployment or cloud-hosting configuration in this implementation.

The packaged employee, payroll, leave, and audit data is fictional demo data, not real HR data. The SQLite database contains 100 synthetic employee/user mappings and 255 historical audit rows; the audit `question` field is NULL in all of them. The historical rows include both the LangGraph and CrewAI implementation labels. The handbook and database are approved for publication as project data; generated Chroma storage and local trace files are excluded.

## 2. Features

- **Five-Agent CrewAI Orchestration:** HR Request Classifier, HR Policy Researcher, HR Data Analyst, HR Response Coordinator, and HR Response Validator with Pydantic structured outputs (`output_pydantic`), explicit `context` dependencies, and `allow_delegation=False`.
- **Server-Side Identity & Fail-Closed Security:** Supports local demo persona login (`DEMO_AUTH_ENABLED=true`) and OIDC/JWT JWKS validation (`RS256`/`ES256`), `access_rules`-driven authorization, deterministic `AuthorizationPreflight`, and read-only SQLite business connections (`?mode=ro`). OIDC capability is implemented; this documentation does not claim a live identity-provider deployment.
- **Four Enterprise Roles:** `EMPLOYEE`, `MANAGER`, `HR_ADMIN` (own payslip only), and `PAYROLL_ADMIN` (own payslip only without an assignment source).
- **Tier-Filtered RAG Pipeline:** PyMuPDF page-aware PDF parser (`88` pages, `203` policies), `ALL`/`MGR`/`HR` access-tier separation enforced inside ChromaDB `where` queries, staged ingestion + atomic `active_collection.json` manifest promotion and rollback.
- **FastAPI Backend & Navy/Blue Streamlit Portal:** Service-layer separation, structured error schemas, and graceful handling when the vector store is unavailable.
- **Local-only observability:** Opt-in OpenTelemetry spans are exported to local JSONL through an attribute allowlist. Local tracing defaults off; CrewAI AMP tracing and CrewAI usage telemetry are separately disabled. See [local observability](docs/local_observability.md) for scope and privacy limits.

## 3. Technology Stack

| Component | Technology |
|---|---|
| Multi-Agent Orchestration | CrewAI (`1.15.52`) |
| Backend API | FastAPI (`0.168.3`), Uvicorn |
| Frontend UI | Streamlit (`1.68.0`) |
| Validation & Config | Pydantic v2, Pydantic Settings |
| Database | SQLite (read-only business queries + isolated audit writes) |
| Vector Database & RAG | ChromaDB (`1.5.9`), PyMuPDF (`2.2`), OpenAI `text-embedding-3-small` |
| Auth | `PyJWT[crypto]` (OIDC/JWKS) + Demo persona auth |
| Testing | Pytest (`9.2.0`), FastAPI `TestClient`, Streamlit `AppTest` |
| Containers | Docker & local Docker Compose |

## 4. Architecture Overview

See [docs/architecture.md](docs/architecture.md) and [docs/architecture.mmd](docs/architecture.mmd) for full request sequences and the Mermaid diagram.

## 5. Installation & Environment Setup

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Edit `.env` if enabling live OpenAI embeddings/chat (`OPENAI_API_KEY=...`). Never commit `.env`.
3. Install dependencies with `uv`:
   ```powershell
   uv sync --frozen --dev
   ```
4. Verify database integrity:
   ```powershell
   .\.venv\Scripts\python.exe scripts\validate_db.py data\database\deccan_hr.sqlite
   ```
5. *(Optional, requires `OPENAI_API_KEY`)* Stage, validate, and promote the handbook vector store:
   ```powershell
   .\.venv\Scripts\python.exe scripts\ingest_handbook.py parse
   .\.venv\Scripts\python.exe scripts\ingest_handbook.py ingest
   ```

## 6. Local Execution

Start the FastAPI backend and Streamlit frontend in two terminals:

```powershell
# Terminal 1 — FastAPI backend (port 8000)
.\.venv\Scripts\uvicorn.exe hr_assistant.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Streamlit frontend (port 8501)
$env:API_URL = "http://127.0.0.1:8000"
.\.venv\Scripts\streamlit.exe run src\hr_assistant\frontend\app.py --server.address 127.0.0.1 --server.port 8501
```

Open `http://127.0.0.1:8501`. The application starts cleanly even when `OPENAI_API_KEY` is unset or `data/vectorstore/chroma` has not been ingested yet.

## 7. Local Docker Compose Execution

Ensure `.env` exists (can use safe local defaults from `.env.example` for offline browsing, or add `OPENAI_API_KEY` for live chat/RAG):

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Stop containers while preserving `./data`:

```powershell
docker compose down
```

Services bind strictly to `127.0.0.1:8000` (API) and `127.0.0.1:8501` (Streamlit).

Compose starts the `api` and `frontend` services; the frontend reaches the API over the Compose network at `http://api:8000`. Both mount `./data:/app/data`, so local SQLite/vector-store and opt-in trace files persist under the project data directory. Do not treat loopback binding as a substitute for identity and authorization controls.

## 8. Testing and current verification status

The repository includes offline tests, but not every existing test is isolated: several security, agent, orchestration, and API fixtures connect to the configured SQLite database, and RAG tests can read persistent handbook/Chroma data. Review fixtures before running those suites against a working data directory. Do not run them against production records merely because they are marked offline.

The following tests were actually executed in separate runs:

- Four-role AssistantService/CrewAI integration suite: **41 passed**. It used synthetic identities and a temporary SQLite fixture, a scripted offline LLM, and the real CrewAI dispatcher. The test suite itself enforces that service/tool connections target the temporary fixture.
- Safe existing regression tests: **17 passed**: selected database-independent settings/redaction tests and the local tracing tests. Pytest cache was disabled and CrewAI telemetry disabled.
- Combined across those separate runs: **58 passed, 0 failed, 0 skipped**. This is not the result of one full-suite run.

The existing database-dependent security, orchestration, agent/tool, and API suites, and the RAG tests remain **unverified** in a safe isolated run. The results above do not claim those suites passed.

Run the same safe existing subset (17 tests):

```powershell
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:CREWAI_DISABLE_TELEMETRY = "true"
$env:CREWAI_TRACING_ENABLED = "false"
$env:LOCAL_TRACING_ENABLED = "false"
$env:OPENAI_API_KEY = ""
.\.venv\Scripts\python.exe -m pytest -p no:cacheprovider -q tests/test_foundation.py::test_settings_defaults_and_redacted_summary tests/test_foundation.py::test_production_forbids_demo_auth tests/test_foundation.py::test_empty_required_paths_rejected tests/test_foundation.py::test_secret_redacting_filter_masks_sensitive_values tests/observability/test_local_tracing.py
```

An opt-in live RAG test exists, but it was **not run** in the verification above. It requires network access and an OpenAI key. The containing test module also has identity fixtures that connect to configured SQLite; do not run the whole module until it is isolated from configured data. The live test uses a temporary Chroma path, but that alone does not make the module safe.

## 9. Security Overview & Known Limitations

- Detailed security controls are documented in [docs/security_architecture.md](docs/security_architecture.md).
- Known schema boundaries: `v_headcount_by_department` has no `access_rules` entry, POSH/medical/EAP tables do not exist in the sample schema, and no payroll-assignment table exists (`HR_ADMIN` and `PAYROLL_ADMIN` payroll access is restricted to own payslip).
- Local trace privacy was checked with allowlist rejection tests and an isolated synthetic workflow marker scan. Those checks do not prove the absence of sensitive values in every future runtime path or in traces made from production traffic. Traces are local files and still require filesystem access and retention controls. No external trace exporter is configured.
- The 41 new role integration cases exercise the real service, orchestration, and native CrewAI tool dispatcher on synthetic data; they do not replace the unverified existing suites or a production identity-provider assessment.
- Additional documentation:
  - [docs/architecture.md](docs/architecture.md) & [docs/architecture.mmd](docs/architecture.mmd)
  - [docs/project_file_guide.md](docs/project_file_guide.md)
  - [docs/agents_and_tasks.md](docs/agents_and_tasks.md)
  - [docs/api_reference.md](docs/api_reference.md)
  - [docs/security_architecture.md](docs/security_architecture.md)
  - [docs/interview_preparation.md](docs/interview_preparation.md)
  - [docs/project_challenges.md](docs/project_challenges.md)
