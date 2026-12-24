# MASTER PROJECT PROMPT: DECCAN ENTERPRISE HR ASSISTANT — CREWAI EDITION

> **Status note — 2026-12-19:** This file preserves the original phased implementation specification below. Its historical “Phase 1 only” immediate instruction records the initial project prompt and is not the current project status. The CrewAI implementation, local Compose architecture, security, RAG, observability, tests, and documentation have since been developed. No Railway/cloud deployment is part of the current project.

## Current implementation and verification status

- **Architecture:** FastAPI API and Streamlit frontend; CrewAI 1.15.52 orchestration with five specialized agents; SQLite role/access rules; ChromaDB handbook retrieval; local Docker Compose. Model/embedding calls can be external OpenAI calls when configured, even though application hosting is local.
- **Security model:** Server-resolved identity (demo or OIDC code path), deterministic preflight outside the LLM, identity-bound restricted tools, read-only SQLite business connections, direct-report checks, own-payslip-only enforcement, and deterministic output/evidence validation.
- **RAG:** Page-aware handbook parsing, policy/chapter metadata and access tiers, Chroma filtering, and staged collection/manifest lifecycle. The current safe test result does not revalidate the active Chroma collection or rollback suite.
- **Tracing:** Opt-in local OpenTelemetry JSONL with an attribute allowlist; default disabled. CrewAI AMP tracing is explicitly disabled and CrewAI usage telemetry is configured off. The final isolated synthetic workflow and marker scan passed; this is bounded evidence, not a claim about production traces or every future path.
- **Tests:** The temporary synthetic four-role AssistantService/CrewAI integration suite passed **41/41**. A separate safe existing subset passed **17/17**. Combined result is **58/58 across separate runs**, not a single full-suite run.
- **Not verified in the latest safe regression run:** Existing database-dependent security/authentication, repository, preflight, agent/tool, orchestration, and API suites; handbook parser and Chroma lifecycle/retrieval tests. These were left unrun because their fixtures may access configured SQLite, handbook files, or persistent Chroma data.
- **Current documentation:** See `README.md`, `docs/architecture.md`, `docs/architecture.mmd`, `docs/project_file_guide.md`, `docs/interview_preparation.md`, `docs/project_challenges.md`, `docs/security_architecture.md`, and `docs/local_observability.md` for implementation and evidence details.

The original requirements and phase plan below are retained as project history. Where a historical requirement says to wait at an early phase or describes future work, use the dated status above and current documentation for the actual completed state. Do not infer that every original requested test has been run merely because it appears in the requirements.

## 1. Project objective

Build a complete, professional, portfolio-ready **Enterprise HR Assistant using CrewAI**.

This is Implementation 2 of my enterprise HR Assistant portfolio series.

My previous implementation uses:
- LangChain
- LangGraph
- LangSmith
- FastAPI
- Streamlit
- SQLite
- ChromaDB
- OpenAI
- Docker Compose

The new implementation must use **CrewAI as its central multi-agent orchestration framework**.

The goal is to build a genuinely working enterprise-style HR Assistant, not a simple chatbot or a project that merely mentions multiple agents.

The application should demonstrate:
- Multi-agent collaboration using CrewAI.
- Role-based access control.
- Secure HR data access.
- Retrieval-Augmented Generation (RAG).
- Policy-grounded responses with citations.
- Structured agent tasks and outputs.
- Secure API design.
- A professional Streamlit frontend.
- Automated testing.
- Docker-based local execution.
- Clear technical documentation.

The final project should be suitable for GitHub publication, LinkedIn demonstration, and technical interviews.

---

## 2. Reference project — inspect before implementation

My previous LangGraph project is located at:

`[read-only LangGraph reference project]`

Use this project as the reference for business requirements, HR functionality, database structure, access permissions, handbook content, security principles, and frontend functionality.

**IMPORTANT: The reference project is READ-ONLY.**

You must never:
- Modify its source code.
- Modify its SQLite database.
- Modify its Chroma vector store.
- Modify its `.env` file.
- Modify its Git configuration or repository.
- Delete, rename, move, or overwrite any of its files.
- Run migrations or ingestion against its original data.

The new project must be completely independent.

Create independent copies of the required synthetic source data, database, and handbook files inside the new project. Create a separate vector store.

Do not assume that copying a database is safe without inspecting its structure and planning the copy operation first.

The original project must remain fully functional and unchanged.

---

## 3. New project location

Project name:

`deccan-hr-assistant-crewai`

Create and work only inside the new project directory currently opened in Antigravity.

Use a clean and maintainable project structure.

Do not place the new implementation inside the old LangGraph project.

---

## 4. Technology stack

Use the following technologies where appropriate:

| Component | Technology |
|---|---|
| Multi-agent orchestration | CrewAI |
| Backend | FastAPI |
| Frontend | Streamlit |
| Programming language | Python |
| Database | SQLite |
| Database access | SQLAlchemy or secure parameterized repository layer |
| RAG | CrewAI-compatible retrieval workflow |
| Vector database | ChromaDB |
| LLM | OpenAI |
| Embeddings | text-embedding-3-small |
| Data validation | Pydantic |
| Testing | Pytest |
| Containerization | Docker and Docker Compose |
| Configuration | Environment variables |
| Version control | Git and GitHub |

Use current stable and compatible versions after checking the official documentation.

Do not introduce unnecessary frameworks or dependencies.

Use CrewAI's actual agents, tasks, crews, tools, and orchestration capabilities.

Do not create a custom orchestration system and simply label it CrewAI.

---

## 5. HR business domain

The application represents:

**Deccan Financial Services**

It should provide HR assistance to employees and authorized HR personnel.

Implement these four roles:

1. EMPLOYEE
2. MANAGER
3. HR_ADMIN
4. PAYROLL_ADMIN

Preserve the business rules and access-control expectations of the reference project.

### EMPLOYEE

An employee can:
- View their own profile.
- View their own leave information.
- View their own payslip information.
- Search and ask questions about the HR handbook.
- Ask general HR policy questions.
- View information explicitly available to all employees.

An employee must not:
- Access another employee's private information.
- Access another employee's payslip.
- Access another employee's leave records.
- Access restricted HR information.
- Access manager or administrator functions.

### MANAGER

A manager can:
- Access their own employee information.
- View their authorized direct reports.
- Access permitted team information.
- View authorized direct-report leave information.
- Ask HR policy questions.

A manager must not:
- Access unauthorized employees.
- Access direct-report salary or payslip information.
- Access unrestricted payroll data.
- Access HR administrator functions.

### HR_ADMIN

An HR administrator can:
- Access the authorized employee directory.
- View permitted employee profiles.
- Access authorized training information.
- Access authorized performance information.
- Ask HR policy questions.
- Use permitted HR administrative functions.

An HR administrator must not automatically receive unrestricted payroll access.

### PAYROLL_ADMIN

A payroll administrator can:
- Access permitted payroll functionality.
- View their own payslip where applicable.
- Perform only explicitly authorized payroll operations.

A payroll administrator must not:
- Access another employee's payslip unless a specific authorized workflow explicitly permits it.
- Access unrestricted HR or employee information.
- Bypass authorization through natural-language prompts.

All access rules must be enforced server-side.

Never rely on an LLM or CrewAI agent to decide whether a user is authorized.

---

## 6. Security architecture — highest priority

Security must be designed before agent implementation.

The security architecture must be deterministic, independent of LLM reasoning, and fail-closed.

### 6.1 Authentication and identity

- Use server-resolved identity.
- Never trust a role, employee ID, username, or access tier supplied in a chat message.
- Bind the authenticated identity to the request on the server.
- Use the same identity throughout the API, security layer, CrewAI workflow, and database tools.
- Do not let agents change their own identity or access tier.

Demo authentication may be provided for portfolio demonstration, but clearly separate it from production authentication.

### 6.2 Authorization before agent execution

Implement deterministic authorization checks before:

- Crew kickoff.
- Agent execution.
- Task execution.
- Tool invocation.
- Database access.
- Vector database retrieval.
- LLM calls involving protected user requests.

Unauthorized requests must be rejected before protected operations begin.

Do not depend on an agent to refuse a request after it has already accessed protected data.

### 6.3 Database security

- Use parameterized SQL.
- Use fixed and allowlisted query structures.
- Use restricted database tools.
- Prevent arbitrary SQL execution.
- Prevent unrestricted table access.
- Apply identity and role filters at the data-access layer.
- Use read-only operations unless an explicitly approved feature requires otherwise.
- Validate identifiers and requested data scopes.
- Avoid exposing sensitive database details to agents.

### 6.4 Agent and tool security

- Give every agent only the tools it needs.
- Avoid unrestricted delegation.
- Prevent agents from creating arbitrary tools or invoking unrestricted operations.
- Validate all tool inputs.
- Validate all tool outputs.
- Treat retrieved handbook content and user messages as untrusted data.
- Defend against prompt injection in user input and retrieved documents.
- Do not allow retrieved text to override system instructions or authorization rules.

### 6.5 Response validation

Before returning a response:
- Validate that the requested information was authorized.
- Validate that the response is grounded in actual retrieved evidence or authorized database results.
- Validate citations.
- Prevent leakage of unauthorized employee information.
- Avoid exposing internal prompts, credentials, tokens, or system configuration.

The application must fail closed when authorization, evidence validation, or identity resolution fails.

### 6.6 Audit and logging

Implement safe application logging.

Do not log:
- API keys.
- Passwords.
- Access tokens.
- Full employee records.
- Unnecessary personal information.
- Sensitive payslip contents.
- Raw confidential user queries in external tracing systems.

Logs should contain only necessary operational information.

---

## 7. CrewAI multi-agent architecture

CrewAI must be the central orchestration framework.

Design an understandable multi-agent architecture with clearly defined responsibilities.

Proposed agents:

### Agent 1: HR Request Classifier

Responsibilities:
- Understand the user's request.
- Identify whether it is a policy question, personal HR data request, directory request, leave request, payroll request, or general HR query.
- Produce structured classification output.
- Identify the appropriate workflow.

The classifier must not make authorization decisions.

### Agent 2: HR Policy Researcher

Responsibilities:
- Retrieve relevant HR handbook content.
- Search the Chroma vector store.
- Apply appropriate document and access-tier filters.
- Identify policy sections, chapter names, page numbers, and policy IDs.
- Return relevant evidence and metadata.

The researcher must not invent policy information.

### Agent 3: HR Data Analyst

Responsibilities:
- Handle authorized structured HR data requests.
- Use restricted database tools.
- Retrieve only information permitted for the authenticated role.
- Return structured data with appropriate metadata.

The analyst must never execute unrestricted SQL.

### Agent 4: HR Response Coordinator

Responsibilities:
- Combine the results from the relevant agents.
- Prepare a clear and useful response.
- Distinguish policy evidence from database information.
- Avoid making unsupported claims.

### Agent 5: Response Validator

Responsibilities:
- Validate evidence.
- Validate citations.
- Check for unsupported statements.
- Check for potential unauthorized information disclosure.
- Return a validated response or reject it.

You may adjust the number of agents if there is a technically sound reason.

Avoid creating unnecessary agents merely to increase the agent count.

### CrewAI tasks

Define explicit tasks for:
- Request classification.
- Policy research.
- Structured HR data retrieval.
- Response coordination.
- Final response validation.

Use structured Pydantic outputs wherever appropriate.

Define clear task descriptions, expected outputs, agent responsibilities, and dependencies.

Use CrewAI's native orchestration features appropriately.

Do not enable unrestricted delegation.

Do not allow agents to bypass the security layer.

Document why each agent exists and how the tasks interact.

---

## 8. HR handbook RAG system

Build an independent RAG pipeline.

Use the handbook available in the reference project as the source material.

Preserve the original handbook content.

The RAG pipeline must support:

- PDF ingestion.
- Text extraction.
- Page-aware chunking.
- Chapter identification.
- Policy section identification.
- Policy IDs.
- Document version.
- Effective date.
- Access-tier metadata.
- Embedding generation.
- ChromaDB storage.
- Semantic retrieval.
- Appropriate metadata filtering.
- Evidence-based response generation.

Use `text-embedding-3-small` unless a technical reason requires another compatible model.

### Citation requirements

Responses should cite actual retrieved evidence.

Where available, display:
- Handbook name.
- Chapter name.
- Page number.
- Policy ID.
- Document version.

Do not fabricate:
- Page numbers.
- Chapter names.
- Policy IDs.
- Policy statements.
- Citations.

If relevant information cannot be found, clearly say that the handbook does not provide sufficient information.

### Access-tier filtering

Apply appropriate access-tier filtering during retrieval.

Do not retrieve restricted policy content and then depend on the LLM to hide it.

Ensure that document metadata is consistent and validated.

---

## 9. Backend API

Use FastAPI.

Implement the necessary API endpoints, including:

- Health check.
- Demo authentication and available personas.
- Current authenticated user.
- Own employee profile.
- HR assistant chat.
- Handbook browsing.
- Handbook search.
- Own leave information.
- Own payslip information.
- Authorized employee directory.
- Authorized employee profile.
- Authorized Manager functionality.
- Authorized HR Admin functionality.
- Ingestion or vector-store status.

The exact endpoint structure should be determined after inspecting the reference project.

Use:
- Pydantic request and response models.
- Proper HTTP status codes.
- Centralized exception handling.
- Input validation.
- Authentication dependencies.
- Authorization dependencies.
- Structured error responses.

Do not expose internal exception traces or sensitive database information to users.

The API must invoke CrewAI through a controlled service layer.

Do not put all orchestration and business logic directly into API route functions.

---

## 10. Streamlit frontend

Create a professional enterprise-style HR dashboard.

Use a polished navy and blue visual design.

The application should feel like an internal corporate HR portal, not a basic Streamlit demonstration.

Include these pages where appropriate:

1. Dashboard
2. AI HR Assistant
3. My Profile
4. HR Handbook
5. My Leave
6. My Payslip
7. Employee Directory

Include role-specific functionality for Managers and HR Administrators.

### Dashboard

Show useful information based on the authenticated user's role.

### AI HR Assistant

- Provide a clean chat interface.
- Show responses clearly.
- Display citations and evidence.
- Distinguish handbook answers from structured HR data answers.
- Display useful error messages.

### My Profile

Show only authorized profile information.

### HR Handbook

Support browsing and searching.

Show handbook sections, chapter names, page numbers, and relevant citations.

### My Leave

Show the authenticated employee's permitted leave information.

### My Payslip

Show only payslip information the current user is authorized to access.

### Employee Directory

Apply role-based access restrictions.

### Frontend security

- Never implement authorization only in Streamlit.
- Never expose sensitive information through hidden frontend state.
- The API must independently validate every request.
- Do not trust role values supplied by the frontend.

Preserve working navigation and avoid unnecessary complexity.

---

## 11. Project folder structure

Use a clean and maintainable structure similar to:

```text
deccan-hr-assistant-crewai/
│
├── src/
│   └── hr_assistant/
│       ├── agents/
│       ├── tasks/
│       ├── crews/
│       ├── tools/
│       ├── api/
│       ├── auth/
│       ├── security/
│       ├── database/
│       ├── rag/
│       ├── frontend/
│       ├── config/
│       └── services/
│
├── data/
│   ├── source/
│   ├── database/
│   └── vectorstore/
│
├── tests/
│   ├── security/
│   ├── agents/
│   ├── tasks/
│   ├── rag/
│   ├── api/
│   └── frontend/
│
├── docs/
│
├── scripts/
│
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── pyproject.toml
└── README.md
```

You may improve the structure if necessary, but maintain clear separation of responsibilities.

Explain the purpose of every important folder and file in the documentation.

---

## 12. Local Docker execution

The project must run locally using Docker and Docker Compose.

No Railway deployment is required.

No cloud deployment configuration is required.

Provide:
- Backend Dockerfile.
- Frontend Dockerfile or an appropriate shared image strategy.
- Docker Compose configuration.
- API health checks.
- Frontend and backend networking.
- Environment variable configuration.
- Persistent local SQLite storage.
- Persistent local ChromaDB storage.
- Appropriate startup and shutdown behavior.

The application should be runnable locally with clear commands.

Do not introduce cloud deployment dependencies.

Never include API keys or secrets in Docker images or source control.

---

## 13. Testing requirements

Testing is a major requirement.

Create meaningful automated tests.

### Security tests

Test:
- Employee access to own profile.
- Employee denial for another employee's profile.
- Employee denial for another employee's payslip.
- Manager access to authorized direct-report leave information.
- Manager denial for unauthorized employees.
- Manager denial for salary and payslip access.
- HR Admin permitted directory access.
- HR Admin restricted payroll access.
- Payroll Admin own-only payslip access.
- Unauthorized requests rejected before agent execution.
- Identity cannot be overridden through chat messages.
- Prompt injection does not bypass security.
- Database tools cannot execute arbitrary SQL.

### CrewAI tests

Test:
- Agent configuration.
- Task configuration.
- Crew orchestration.
- Tool restrictions.
- Structured outputs.
- Failure handling.
- Response validation.

Use mocks where external LLM calls are not necessary.

### RAG tests

Test:
- PDF ingestion.
- Metadata extraction.
- Page-aware chunking.
- Retrieval.
- Access-tier filtering.
- Citation generation.
- Missing evidence behavior.

### API tests

Test:
- Health endpoint.
- Authentication.
- Authorization.
- Profile.
- Leave.
- Payslip.
- Handbook.
- Directory.
- Chat.

### Frontend tests

Test navigation and role-dependent page visibility where practical.

Do not claim tests passed unless they were actually executed.

Clearly distinguish:
- Unit tests.
- Integration tests.
- Mocked LLM tests.
- Live LLM tests.

Never weaken security checks just to make a test pass.

---

## 14. Documentation requirements

Create comprehensive documentation.

### README.md

Include:
- Project overview.
- Problem statement.
- Features.
- Technology stack.
- Architecture overview.
- Installation.
- Environment setup.
- Local execution.
- Docker execution.
- Testing.
- Screenshots section.
- Security overview.
- Limitations.

### Architecture documentation

Create:
- `docs/architecture.md`
- `docs/architecture.mmd`

Include an overall architecture diagram using Mermaid.

The diagram should show:
- User.
- Streamlit frontend.
- FastAPI backend.
- Authentication and authorization.
- Security preflight.
- CrewAI agents and tasks.
- Restricted tools.
- SQLite.
- ChromaDB.
- HR handbook.
- Response validation.
- Final response.

### Project file guide

Create:

`docs/project_file_guide.md`

Explain:
- Every important file.
- What the file does.
- Why the file exists.
- Which component uses it.
- How it connects to other files.

The explanation should be understandable to someone reviewing the project for the first time.

### Agent and task guide

Create documentation explaining:
- Every CrewAI agent.
- Its role.
- Its responsibilities.
- Its tools.
- Its tasks.
- Its inputs and outputs.
- How the agents collaborate.
- Why the architecture uses CrewAI.

### Security documentation

Explain:
- Authentication.
- Identity binding.
- Role-based access control.
- Authorization preflight.
- Database security.
- Tool restrictions.
- Prompt injection protection.
- RAG access-tier filtering.
- Response validation.
- Logging and privacy.

### Interview preparation

Create:

`docs/interview_preparation.md`

Include:
- Project explanation.
- Architecture explanation.
- Why CrewAI?
- CrewAI agents and tasks.
- CrewAI orchestration.
- RAG implementation.
- Database design.
- API architecture.
- Authentication and authorization.
- Security decisions.
- Testing strategy.
- Docker.
- Technical challenges.
- Trade-offs.
- Comparison with LangGraph.

Prepare practical interview questions and answers at beginner, intermediate, and advanced levels.

### Challenges faced

Create:

`docs/project_challenges.md`

Document genuine technical challenges encountered during implementation.

For each challenge, explain:
1. The problem.
2. Why it occurred.
3. How it was investigated.
4. The solution.
5. What was learned.

Do not invent challenges that were never encountered.

---

## 15. Comparison with Implementation 1

This project is intended to demonstrate CrewAI independently.

Do not copy the LangGraph architecture and merely replace its name.

Document the meaningful differences between:
- LangGraph implementation.
- CrewAI implementation.

Compare:
- Orchestration.
- Agent definition.
- Task definition.
- Workflow control.
- Tool usage.
- State handling.
- Error handling.
- Security integration.
- Developer experience.
- Advantages and limitations.

Use technically accurate explanations.

Do not claim one framework is universally better.

---

## 16. Git and GitHub readiness

Prepare the project for GitHub publication.

Create a proper `.gitignore`.

Never commit:
- `.env`
- API keys.
- Passwords.
- Access tokens.
- Local SQLite databases containing runtime data.
- ChromaDB runtime files.
- Python virtual environments.
- Cache files.
- Temporary files.

Include `.env.example` with variable names and safe placeholders only.

Do not initialize, commit, or push to GitHub until I explicitly approve.

Do not overwrite an existing Git repository.

Before any Git operation, explain what will be changed.

---

## 17. Development workflow — STRICT PHASED IMPLEMENTATION

Do not attempt to implement the entire application in one step.

Work phase by phase.

After each phase:
- Explain what was inspected or implemented.
- List files created or modified.
- Explain important architectural decisions.
- Run the relevant tests.
- Report actual results.
- Identify unresolved issues.
- Wait for my approval before proceeding.

### Phase 1 — Reference project analysis ONLY

This is your immediate task.

Inspect the existing LangGraph reference project in read-only mode.

Analyze:
- Existing folder structure.
- Existing API endpoints.
- Existing database schema.
- HR roles and permissions.
- Existing authentication.
- Existing security architecture.
- Existing HR handbook.
- Existing RAG implementation.
- Existing Chroma metadata.
- Existing Streamlit pages.
- Existing Docker configuration.
- Existing tests.
- Existing documentation.

Identify what should be reused conceptually and what must be independently implemented using CrewAI.

Prepare:
1. Reference project architecture summary.
2. HR functionality inventory.
3. Role and permission matrix.
4. Database and data-copy plan.
5. Handbook and RAG migration plan.
6. Proposed CrewAI architecture.
7. Proposed new folder structure.
8. Security implementation plan.
9. Testing plan.
10. Risks and precautions.

**Do not write or modify any project code in Phase 1.**

Do not copy or modify the original database or vector store yet.

Do not execute database migrations or ingestion.

Do not modify any original files.

Return the analysis and wait for my explicit approval.

### Phase 2 — Project foundation

After approval:
- Create the new project structure.
- Set up Python environment and dependencies.
- Configure environment variables.
- Establish configuration management.
- Plan and create independent data copies.
- Verify that the original project remains unchanged.

### Phase 3 — Authentication and security

Implement:
- Authentication.
- Identity binding.
- Role definitions.
- Authorization preflight.
- Database access restrictions.
- Tool restrictions.
- Security tests.

Security must be established before CrewAI can access protected data.

### Phase 4 — CrewAI implementation

Implement:
- Agents.
- Tasks.
- Tools.
- Crews.
- Structured outputs.
- Orchestration.
- Error handling.
- Response validation.

Run focused tests.

### Phase 5 — RAG implementation

Implement:
- Handbook ingestion.
- Chunking.
- Metadata.
- ChromaDB.
- Retrieval.
- Access-tier filters.
- Citations.
- RAG tests.

### Phase 6 — API and frontend

Implement:
- FastAPI endpoints.
- CrewAI service integration.
- Streamlit pages.
- Role-specific functionality.
- Error handling.
- Navigation.
- API and frontend tests.

### Phase 7 — Security and integration validation

Run the complete relevant test suite.

Validate all four roles.

Test unauthorized access attempts.

Verify that security checks occur before protected agent, tool, database, vector-store, and LLM operations.

Resolve issues without weakening security.

### Phase 8 — Local Docker validation

- Build Docker images.
- Run Docker Compose.
- Check API health.
- Check frontend.
- Validate backend/frontend networking.
- Validate persistent SQLite and ChromaDB storage.
- Verify restart behavior.

No cloud deployment.

### Phase 8 final isolated tracing verification — 2026-12-19

**Outcome: PASS.** The final verification used the exact API image (`sha256:[image digest omitted]`) in a disposable container with networking disabled and zero mounts. It used synthetic identity, annual-leave question, handbook metadata, tool output, and temporary SQLite and JSONL trace files. Audit writes were disabled.

The inline harness initially had a Python syntax error in `**checks and {...}` inside a dictionary display. The conditional mapping expression was replaced with a separately constructed `workflow` dictionary. The corrected harness passed syntax validation before the test container was created.

The real `AssistantService` and CrewAI orchestration completed successfully. CrewAI's native dispatcher invoked `handbook_search` once. The response was allowed and classified as a policy response.

All six spans passed:

| Span | Result | Parent |
| --- | --- | --- |
| `assistant.request` | PASS | Root |
| `assistant.preflight` | PASS | `assistant.request` |
| `crew.classification` | PASS | `assistant.request` |
| `crew.execution` | PASS | `assistant.request` |
| `tool.execution` | PASS | `crew.execution` |
| `assistant.validation` | PASS | `assistant.request` |

Trace ID correlation, parent-child relationships, timestamps, durations, successful statuses, JSON envelope, and the attribute allowlist passed. The tool span recorded `tool.name=handbook_search` and `tool.call_count=1`. The request span recorded `tool.call_count=0`; this was retained as a diagnostic observation, with no instrumentation change and no requirement that the aggregate equal one.

Immediately after reading the JSONL trace, and before span assertions, the harness scanned for synthetic identity, username, employee ID, question, prompt, tool arguments, retrieved excerpt, tool output, API-key, and secret markers. The scan passed with no matches. Raw trace contents were not printed.

The disposable container and temporary SQLite, trace, and harness artifacts were removed. No diagnostic Python child remained. The original API container (`[container ID omitted]`) and frontend container (`[container ID omitted]`) retained their IDs and were healthy after verification. No production data or configuration was modified.
### Phase 9 — Documentation and GitHub preparation

**Documentation update — 2026-12-19:** README, architecture/diagram, project file guide, interview preparation, project challenges, and this implementation status were updated. Test results are recorded as 41/41 synthetic integration tests and 17/17 safe existing tests in separate runs (58 combined across runs). Existing configured-database security/orchestration/API suites and handbook/Chroma suites remain unverified in the safe run. No Git operation, secret scan, commit, or push is recorded by this documentation update.

Complete documentation.

Review `.gitignore`.

Check for secrets and sensitive files.

Prepare GitHub-ready project structure.

Wait for my explicit approval before initializing, committing, or pushing.

---

## 18. Non-negotiable implementation rules

1. Never modify the original LangGraph project.
2. Never modify its original database or Chroma vector store.
3. Never expose API keys or credentials.
4. Never trust identity or roles supplied by the LLM or user message.
5. Never rely on CrewAI agents for authorization decisions.
6. Never permit unrestricted SQL.
7. Never fabricate HR policies or citations.
8. Never retrieve restricted information and rely on the LLM to conceal it.
9. Never claim tests passed without executing them.
10. Never skip testing because implementation appears to work.
11. Never introduce unnecessary complexity.
12. Never proceed to the next phase without my approval.
13. Never push to GitHub without my approval.
14. Never implement cloud deployment or Railway configuration.
15. Keep the project independent, maintainable, secure, and interview-ready.

## 19. Immediate instruction

Start with **Phase 1 only**.

Inspect the existing reference project in read-only mode.

Do not write code.

Do not modify files.

Do not copy databases or vector stores.

Return the complete Phase 1 analysis in a structured report.

Wait for my approval before starting Phase 2.

I want to build this carefully, one phase at a time, with security and correctness taking priority over speed.
