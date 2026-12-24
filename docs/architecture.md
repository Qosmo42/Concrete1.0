# System Architecture — CrewAI Edition

This implementation is an independent CrewAI application with local FastAPI and Streamlit services. It is intended to run on a developer machine or local Docker Compose network; it has no Railway deployment configuration. Local hosting does **not** mean fully offline model execution: configured OpenAI chat or embedding calls require network access and credentials. Synthetic regression tests inject an offline LLM and fake retriever instead.

```mermaid
flowchart TD
    Person["User / Browser"] --> UI["Streamlit frontend"]
    UI -->|"HTTP; demo identity or bearer JWT"| API["FastAPI API"]
    subgraph Local["Local process or Docker Compose network"]
        API --> Auth["AuthService: server-resolved identity"]
        Auth --> DB["SQLite business data: read-only URI"]
        API --> Portal["HRPortalService"]
        API --> Svc["AssistantService"]
        Svc --> Pre["Deterministic preflight"]
        Pre -->|"Denied: fail closed"| Deny["Safe response; no CrewAI kickoff"]
        Pre -->|"Allowed"| Crew["HRCrewOrchestrator"]
        Crew --> Class["Classifier"]
        Class --> Research["Policy Researcher"]
        Class --> Analyst["Data Analyst"]
        Research --> HTool["Identity-bound handbook tools"]
        HTool --> Retriever["Tier-filtered retriever"]
        Retriever --> Chroma["ChromaDB active collection"]
        Analyst --> DTool["Role-scoped data tools"]
        DTool --> Repo["HRRepository + Authorizer"]
        Repo --> DB
        Research --> Coord["Response Coordinator"]
        Analyst --> Coord
        Coord --> Validator["Response Validator"]
        Validator --> Post["Deterministic evidence & scope validation"]
        Post -->|"Valid"| Result["Grounded response + citations"]
        Post -->|"Invalid"| Deny
        API -. "if enabled: allowlisted spans" .-> Trace["Local JSONL trace file"]
        API -. "redacted operational metadata" .-> Audit["SQLite audit log"]
        PDF["Handbook PDF"] --> Parse["Page-aware parser and metadata validation"]
        Parse --> Stage["Staged Chroma collection; manifest promotion/rollback"]
        Stage --> Chroma
    end
    OpenAI["Configured OpenAI chat / embedding API"] -. "external when configured" .-> Crew
    OpenAI -. "external when configured" .-> Stage
```

An editable source diagram is in [architecture.mmd](architecture.mmd).

## Request lifecycle

1. **Identity resolution:** `AuthService` resolves a demo username or validates an OIDC JWT and maps its subject to an active server-side identity. Request-supplied role, employee ID, user ID, or access tier overrides are rejected. The role and scope are not inferred from the question.
2. **Direct portal routes:** FastAPI delegates profile, leave, payslip, directory, manager, HR, and handbook endpoints to `HRPortalService`, repository methods, and (for handbook retrieval) the retriever. Route and repository authorization apply independently of Streamlit page visibility.
3. **Assistant preflight:** `AssistantService.handle_question` runs deterministic `AuthorizationPreflight` before constructing or starting the CrewAI orchestration. A denied/unsupported request returns without CrewAI kickoff. The preflight is a gate, not the only authorization layer.
4. **Classification crew:** The HR Request Classifier emits a Pydantic `ClassificationOutput` and routes a request to policy, data, mixed, or unsupported handling.
5. **Execution crew:** Only needed specialist tasks are created. The Policy Researcher can use `handbook_search` and `policy_id_lookup`; the Data Analyst receives identity-bound, role-scoped repository tools. CrewAI's normal dispatcher executes tool calls. Coordinator and Validator consume upstream task outputs using explicit task context. The execution tasks run within the execution crew kickoff; they are not individually timed as independent task spans.
6. **Deterministic post-validation:** Python validates approval, citation consistency, handbook tier/metadata, database table/scope/projection, and output shape before returning a response. Agent output does not grant access.
7. **Audit and traces:** The audit path stores redacted operational metadata when enabled. Optional local OpenTelemetry tracing records allowlisted lifecycle metadata to JSONL; it has no configured external exporter. Both features are separate from business records.

## Authorization model summary

The exact permissions come from server-side identity and database `access_rules`, plus explicit own-payslip enforcement. This table is a high-level summary; endpoint/tool logic and current schema constrain the final result.

| Role | Permitted scope (summary) | Important restriction |
|---|---|---|
| `EMPLOYEE` | Own profile, leave, and payslip; permitted directory and `ALL` handbook content | No other employee's private profile, leave, or payroll |
| `MANAGER` | Own records and authorized direct-report profile/leave/team functions; `ALL` and `MGR` handbook tiers | No non-report private records or team/direct-report payroll |
| `HR_ADMIN` | Authorized employee profile, leave, training, performance, and HR handbook scope | Payslips remain own-only; aggregate/cross-employee payroll is not authorized |
| `PAYROLL_ADMIN` | Own profile and payslip; restricted leave balance columns; expense access as allowed by rules; handbook tiers from identity | No foreign payslip, leave history, employee profile, or HR reporting access |

Database connections for business reads use SQLite URI `mode=ro`. Repository methods use fixed parameterized queries and approved column projections. Tools are constructed with the authenticated identity; they do not accept identity claims from agent output.

## Handbook RAG and ChromaDB

The PDF parser extracts page-aware chunks and validates policy/chapter metadata and access tiers. Ingestion writes to a uniquely named staging collection, checks the staged data, then promotes the active collection through a manifest and retains rollback handling. Retrieval derives allowed tiers from the server-side identity and applies a Chroma `where` filter before documents leave the vector store; evidence is validated again before response delivery. Page index, printed page number, policy ID, chapter, version, effective date, source, and access tier support citations and authorization.

The RAG path can be unavailable before ingestion or if Chroma is unavailable. The API reports controlled availability errors; it does not create or ingest a collection during normal query handling. Embedding generation and live model responses can contact OpenAI when configured; the isolated offline test paths use fakes instead.

## Deployment and service boundaries

Docker Compose defines `api` and `frontend`; both bind published ports to host loopback. The frontend calls `http://api:8000` over the Compose network and waits for the API health check. Both services mount `./data:/app/data` for local persistence. This setup is for local use; there is no cloud deployment target or Railway configuration documented here.

| Service | Responsibility | Local interface |
|---|---|---|
| API | Auth, portal endpoints, assistant orchestration, health checks | `http://127.0.0.1:8000` |
| Streamlit | Role-aware presentation; calls API over HTTP | `http://127.0.0.1:8501` |
| SQLite | Source of roles/access rules and HR business data; read-only business connections | Project data directory |
| ChromaDB | Handbook embeddings and metadata-filtered retrieval | Project data directory |
| Local trace exporter | Optional allowlisted JSONL spans; no network exporter | `data/observability/traces/` |

## Observability boundary

Tracing is disabled by default. When enabled, a private OpenTelemetry provider exports only allowlisted operation metadata to local JSONL. AMP tracing is explicitly disabled and CrewAI usage telemetry is configured off. Prompts, questions, tool arguments/results, retrieved text, database rows, identity details, credentials, raw exception text, and stack traces are prohibited by the sanitizer/exporter. Privacy tests and one isolated synthetic workflow scan passed. That evidence is limited to the tested code paths and markers; it is not proof about future code changes or traces from every runtime path. See [local_observability.md](local_observability.md).

## Verification status

The newly added synthetic four-role service/CrewAI integration suite passed **41/41**. Separately, **17/17** selected safe existing tests passed (settings/redaction cases and local tracing). Combined: **58/58 across separate runs**, not a single full-suite run. Existing database-dependent security, authorization, agent/tool, orchestration, and API suites remain unverified; handbook/Chroma tests were not run as part of this safe regression verification. See [interview_preparation.md](interview_preparation.md) for the exact limitations.
