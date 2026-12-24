# Project File Guide

This guide maps the main runtime and verification files. The request path is `api -> auth/service -> services -> security / crews -> tools -> database or RAG`; the frontend calls the API instead of opening data stores directly. The implementation is locally hosted through Docker Compose and has no Railway deployment configuration. A configured OpenAI provider may still make external chat or embedding requests.

| File / Directory | Purpose | Used By |
|---|---|---|
| `src/hr_assistant/config/settings.py` | Pydantic settings, path resolution, production demo-auth guard, `redacted_summary()` | All backend, RAG, and service modules |
| `src/hr_assistant/config/logging.py` | `SecretRedactingFilter` & `redact_sensitive_text()` masking keys, tokens, emails, payroll figures | Logging handlers & `HRRepository.audit()` |
| `src/hr_assistant/security/identity.py` | Immutable `Identity` dataclass and auth/authz exception classes | Auth, security, tools, API, services |
| `src/hr_assistant/security/authorization.py` | `Authorizer` enforcing SQLite `access_rules`, allowlists, handbook tiers, and own-only payroll | Repository, preflight, retriever, evidence guard |
| `src/hr_assistant/security/preflight.py` | Deterministic `AuthorizationPreflight` executed before any CrewAI/DB/RAG/LLM call | `AssistantService` |
| `src/hr_assistant/security/evidence.py` | `validate_handbook_evidence()` and `validate_database_records()` | `HRCrewOrchestrator`, `ChromaHandbookRetriever` |
| `src/hr_assistant/auth/service.py` | `AuthService` for demo login, OIDC/JWT JWKS validation, and override rejection | FastAPI `dependencies.py` and `app.py` |
| `src/hr_assistant/database/connection.py` | Read-only SQLite URI connection (`?mode=ro`) and isolated `connect_audit()` | Repository, parser, retriever, API DI |
| `src/hr_assistant/database/repository.py` | Parameterized, role-scoped SQL queries and redacted `audit()` | Tools, `AuthService`, `HRPortalService` |
| `src/hr_assistant/rag/embeddings.py` | `EmbeddingProvider` protocol and `OpenAIEmbeddingProvider` (`text-embedding-3-small`) | `store_lifecycle.py`, `retriever.py` |
| `src/hr_assistant/rag/parser.py` | Page-aware PyMuPDF PDF extractor and tier-homogeneous chunk validator | `store_lifecycle.py`, `scripts/ingest_handbook.py` |
| `src/hr_assistant/rag/store_lifecycle.py` | Staged ChromaDB ingestion, manifest pointer, backup, promotion, and rollback | `scripts/ingest_handbook.py`, `HRPortalService`, tests |
| `src/hr_assistant/rag/retriever.py` | `ChromaHandbookRetriever` enforcing Chroma `where` tier filters and SQLite ACL checks | `HandbookSearchTool`, `PolicyLookupTool`, `HRPortalService` |
| `src/hr_assistant/tools/handbook_tools.py` | CrewAI `BaseTool`s (`handbook_search`, `policy_id_lookup`) bound to `Identity` | `HR Policy Researcher` |
| `src/hr_assistant/tools/hr_data_tools.py` | Role-scoped read-only CrewAI `BaseTool`s wrapping `HRRepository` | `HR Data Analyst` |
| `src/hr_assistant/tasks/schemas.py` | Pydantic structured output models for all 5 CrewAI tasks + `AssistantResponse` | `hr_tasks.py`, `hr_crew.py`, `assistant_service.py` |
| `src/hr_assistant/agents/hr_agents.py` | Five CrewAI agent factories (`allow_delegation=False`, `memory=False`) | `HRCrewOrchestrator` |
| `src/hr_assistant/tasks/hr_tasks.py` | CrewAI `Task` definitions with explicit `context` dependencies | `HRCrewOrchestrator` |
| `src/hr_assistant/crews/hr_crew.py` | `HRCrewOrchestrator` and deterministic `validate_orchestration_outputs()` | `AssistantService` |
| `src/hr_assistant/services/assistant_service.py` | Controlled workflow entrypoint (`preflight -> CrewAI -> post-validation`) | FastAPI `/chat` |
| `src/hr_assistant/services/hr_portal_service.py` | Portal service layer for profile, leave, payslip, directory, team, HR, and handbook routes | FastAPI `app.py` |
| `src/hr_assistant/api/app.py` & `dependencies.py` & `schemas.py` | FastAPI app, exception handlers, dependency injection, and HTTP endpoints | Uvicorn (`hr_assistant.main:app`) & Streamlit |
| `src/hr_assistant/frontend/app.py`, `client.py`, `navigation.py` | Navy/blue Streamlit portal calling FastAPI exclusively via HTTP | Streamlit UI (`API_URL`) |
| `scripts/validate_db.py` & `scripts/ingest_handbook.py` | 38-check SQLite validator and staged handbook RAG CLI | Local admin & CI verification |

## Runtime and local operations

| File | What it does and why it exists | Connections |
|---|---|---|
| `src/hr_assistant/main.py` | Exposes the ASGI application entry point used by Uvicorn. | `api/app.py` and Compose `api` command |
| `src/hr_assistant/observability/local_tracing.py` | Implements the private local OpenTelemetry provider, lifecycle spans, strict attribute sanitizer, and JSONL exporter. | FastAPI startup/shutdown; controlled instrumentation in services, CrewAI orchestration, and tools |
| `Dockerfile` | Builds the shared Python application image used by both local Compose services. | `docker-compose.yml` |
| `docker-compose.yml` | Defines local `api` and `frontend` services, health checks, loopback ports, API dependency, and the `./data:/app/data` bind mount. | Docker Engine; API and Streamlit |
| `.env.example` | Lists safe configuration names and placeholders for local setup. | Pydantic Settings and Compose; copy to an ignored `.env` for local configuration |
| `.gitignore` | Excludes `.env`, local databases, Chroma runtime files, local traces, caches, and virtual environments. | Git working tree hygiene |
| `pyproject.toml` / `uv.lock` | Declares dependencies and locked versions used by the Python environment. | `uv sync --frozen` |

## Tests and what they exercise

| Test file | Scope | Data boundary / verification status |
|---|---|---|
| `tests/security/test_four_role_crewai_integration.py` | Four-role service authorization, identity binding, OIDC claim handling, and allowed/denied CrewAI data-tool flows. | Creates synthetic temporary SQLite fixtures; tests actual service/orchestrator and native tool dispatch. **41/41 passed.** |
| `tests/observability/test_local_tracing.py` | Tracing defaults, allowlist, local exporter, correlation, and generic error recording. | Uses pytest temporary directories and a network guard for exporter operation. Included in the **17/17** safe existing-test run. |
| `tests/test_foundation.py` | Settings, config validation, and secret-redaction cases; also contains a configured-database integrity test. | Only selected non-database cases were run in the safe regression run. Do not run the database integrity case without explicit approval/isolation. |
| `tests/security/test_auth_identity.py` | Auth and identity mapping. | Fixtures connect to configured SQLite; not run in safe existing-suite verification. |
| `tests/security/test_authorization_and_repository.py` | Access rules and repository scopes. | Uses configured SQLite; includes a read-only write rejection attempt. Not run. |
| `tests/security/test_phase4_service_security.py` | Service preflight, failure handling, and output-validation behavior. | Identity fixture resolves through configured SQLite. Not run. |
| `tests/security/test_preflight_and_logging.py` | Preflight and redaction. | Most cases use configured SQLite; the audit test copies the configured database. Not run. |
| `tests/agents/test_agents_and_tools.py` | Agent configuration and tools. | Identity fixture connects to configured SQLite; some tool tests query through the configured database. Not run. |
| `tests/tasks/test_tasks_and_crew_orchestration.py` | Task routing, CrewAI execution, and output validation. | Uses configured SQLite identity and preflight fixtures. Not run. |
| `tests/api/test_api_endpoints_and_security.py` | FastAPI endpoint and role behavior. | Client setup uses application services that rely on configured data and handbook status. Not run. |
| `tests/rag/test_handbook_parser.py`, `tests/rag/test_chroma_lifecycle_and_retrieval.py` | PDF parsing and vector-store lifecycle/retrieval. | May access handbook, configured SQLite, or Chroma. Not run in safe regression verification. |

### Current test evidence

The **41/41** synthetic integration result and **17/17** safe existing-test result came from separate pytest runs, for **58/58 combined across those runs**. The database-dependent security, agent/tool, orchestration, and API suites and handbook/Chroma tests remain unverified. Do not interpret this status as a full-suite pass.

The 17 safe existing tests were four selected cases from `tests/test_foundation.py` (settings defaults/redaction, production mode validation, empty required path validation, and secret filter behavior) plus all tests in `tests/observability/test_local_tracing.py`. Pytest cache was disabled and CrewAI telemetry was disabled during that run.
