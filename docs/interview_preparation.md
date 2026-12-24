# Interview Preparation — Deccan Enterprise HR Assistant (CrewAI)

This guide describes the repository as implemented. It is written for a candidate transitioning into AI engineering: answer plainly first, then explain the mechanism and the trade-off. Do not claim that the unverified suites, a live identity provider, a cloud deployment, or live production traces were tested.

## 1. Project overview

### Q1. Explain the project in 60 seconds.

**Sample answer:** I built a local-first HR assistant with FastAPI, Streamlit, SQLite, ChromaDB, and CrewAI. Five specialized agents classify a question, retrieve handbook evidence or authorized HR data, coordinate an answer, and validate it. Python performs identity binding and authorization before the agents run, while repository tools and deterministic post-validation enforce scope again. Handbook answers use tier-filtered retrieval and citations. I verified 41 synthetic four-role integration cases and 17 safe existing tests in separate offline runs; database-dependent legacy suites remain unverified.

**Project example:** A denied payslip request is stopped at preflight, before CrewAI. An allowed synthetic request reaches a role-scoped tool through CrewAI's native dispatcher.

**Reasoning:** State the problem, architecture, security boundary, and evidence without suggesting that the LLM is the security authority.

**Likely follow-up:** Which parts can contact external services? **Answer:** Local hosting is supported, but configured OpenAI chat or embedding calls require network access. The isolated tests use a scripted offline LLM and fake retriever.

### Q2. Explain the project in two minutes.

**Sample answer:** The browser uses a Streamlit portal that communicates with a FastAPI API. The API resolves a demo identity or a verified OIDC subject to a server-side record. A deterministic preflight checks the requested operation and scope before CrewAI starts. The classifier chooses policy, data, mixed, or unsupported handling. The policy researcher has handbook search tools; the data analyst has tools bound to the trusted identity and fixed repository operations. The coordinator and validator receive explicit task context and structured Pydantic outputs. Then deterministic Python verifies the evidence, table scope, columns, and citations before returning a result. SQLite holds structured records and access rules; ChromaDB holds handbook chunks with access-tier metadata. Compose runs both services locally. Local OpenTelemetry tracing is opt-in and writes allowlisted metadata to JSONL without a configured remote exporter.

**Project example:** An employee's own leave query uses a data tool; a handbook question uses Chroma retrieval; a mixed query may route to both specialists.

**Reasoning:** Separate the presentation, service, agent, data, and security layers so each has a clear job.

**Likely follow-up:** What is not verified? **Answer:** The pre-existing database-dependent security, agent/tool, orchestration, API, and RAG suites were not run in the latest safe verification because their fixtures could access configured or persistent data.

### Q3. Explain the project in five minutes.

**Sample answer outline:**

1. **Need:** HR questions combine policy lookup and personal records, both of which can expose sensitive information if scope is wrong.
2. **Identity:** Demo username or verified JWT subject maps server-side to an active role and employee identity. Client claims cannot choose a higher role.
3. **Deterministic controls:** Preflight blocks disallowed intents; role-scoped tools, repository access rules, read-only SQLite connections, and post-validation enforce scope even if a model response is wrong.
4. **Agent workflow:** A classifier routes the request; the policy and data specialists have different, restricted tools; coordinator and validator use structured outputs and task context.
5. **RAG:** A page-aware parser produces chunks and metadata. Chroma retrieval filters `ALL`, `MGR`, and `HR` access tiers before returning results. Citations and evidence are checked after generation.
6. **Services:** FastAPI provides authenticated API routes. Streamlit is a presentation client. Docker Compose provides local service networking and health checks.
7. **Observability:** A private local OpenTelemetry provider can write allowlisted JSONL spans; tracing defaults off, AMP tracing is false, and usage telemetry is disabled.
8. **Evidence and limits:** 41 synthetic integration cases and 17 safe existing tests passed in separate runs. The combined count is 58 across runs, not a full-suite run. Existing data-dependent tests remain unverified.

**Project example:** The synthetic integration suite creates its own SQLite data and verifies actual CrewAI dispatch by observing the scripted LLM receive the tool observation on its next call.

**Reasoning:** A five-minute answer should cover behavior and safeguards, while distinguishing implementation from validation evidence.

**Likely follow-up:** What would you test next? **Answer:** Port relevant legacy security and orchestration cases to isolated synthetic fixtures, then run them without configured production data.

### Q4. What problem does it solve, and why did you choose it?

**Sample answer:** It demonstrates how an assistant can answer handbook questions and retrieve permitted HR facts without allowing a language model to decide access. I chose the HR domain because it makes the consequences of identity, privacy, evidence, and scope errors concrete.

**Project example:** Payroll uses an explicit own-employee restriction even for HR Admin and Payroll Admin in this schema.

**Reasoning:** An enterprise AI project needs to show failure boundaries and auditability, not only a fluent response.

**Likely follow-up:** Is the data real? **Answer:** The new integration test data is synthetic. Project database content is not used by those new cases.

### Q5. What makes this enterprise-oriented?

**Sample answer:** It has server-resolved identity, role- and row-scoped access, fixed database tools, input and output validation, structured API errors, service separation, a local deployment path, controlled audit metadata, and privacy-conscious tracing.

**Project example:** A Manager's direct-report access comes from the server's manager-to-employee relationship, not an employee ID supplied by the question.

**Reasoning:** Enterprise readiness is about predictable boundaries, operations, and failure handling. It is not a claim of production certification.

**Likely follow-up:** Has it been assessed for production deployment? **Answer:** No production certification or full live identity-provider assessment is claimed.

## 2. Architecture and design reasoning

### Q6. Why CrewAI instead of LangGraph for Implementation 2?

**Sample answer:** This is a separate implementation intended to demonstrate role-oriented agent and task abstractions. CrewAI gives explicit agents, tasks, typed outputs, task context, and native tool loops. LangGraph gives more direct control over graph state and transitions. Neither is always better.

**Project example:** CrewAI uses a classification crew followed by a conditional execution crew. The companion LangGraph implementation uses explicit graph nodes and edges.

**Reasoning:** Choosing a framework should reflect the workflow and the implementation goal, not a universal ranking.

**Likely follow-up:** What did CrewAI make harder? **Answer:** The text-based ReAct parser and tool-call loop are sensitive to exact formatting; offline tests must model the installed protocol correctly.

### Q7. Why multiple agents?

**Sample answer:** The workflow has different jobs: classify the request, retrieve policy evidence, retrieve structured data, synthesize evidence, and validate the answer. Tool access is separated so only the policy specialist gets handbook tools and only the data specialist gets HR repository tools.

**Project example:** The classifier has no tools. Coordinator and validator also have no data-retrieval tools.

**Reasoning:** Specialization narrows each agent's instructions and tools. It does not replace server-side authorization.

**Likely follow-up:** Could a single agent be simpler? **Answer:** Yes. For a smaller workflow, fewer agents may reduce latency and orchestration complexity; the five-agent design is useful here to demonstrate separated responsibilities.

### Q8. Why is authorization outside the agents?

**Sample answer:** LLMs are probabilistic and can be influenced by untrusted user text. Deterministic Python must decide whether a request is allowed before model or tool execution.

**Project example:** `AuthorizationPreflight` runs before CrewAI kickoff; tools and repository methods check authorization again.

**Reasoning:** A prompt can guide behavior but cannot serve as an access-control mechanism.

**Likely follow-up:** What if the classifier labels a prohibited request as safe? **Answer:** Preflight and the tools remain independent enforcement layers; classification does not grant privileges.

### Q9. Why both preflight and tool/repository checks?

**Sample answer:** Preflight can reject a disallowed request early and avoid unnecessary model or retrieval work. Tool and repository checks enforce the data boundary at the point of access, including if a request reaches a tool through an unexpected route.

**Project example:** Tests assert that preflight denials do not invoke the orchestrator, LLM, or retriever. Repository methods use access rules and own-only payroll checks.

**Reasoning:** Early rejection improves efficiency; enforcement close to data access protects against routing mistakes.

**Likely follow-up:** Does a denied preflight prove tool security? **Answer:** No. Tool and repository enforcement need their own tests too.

### Q10. Why FastAPI and Streamlit?

**Sample answer:** FastAPI provides typed request/response models, authentication dependencies, HTTP status codes, and a service boundary. Streamlit provides a quick role-aware internal portal while keeping business authorization in the API.

**Project example:** Streamlit calls API endpoints using an HTTP client and displays role-specific navigation; the API independently checks each request.

**Reasoning:** A user interface is not a security boundary, and decoupling it from the API allows independent testing.

**Likely follow-up:** Could the frontend call SQLite directly? **Answer:** No. That would bypass the server-side identity and authorization controls.

### Q11. Why SQLite and ChromaDB?

**Sample answer:** SQLite is suitable for a portable local demo of structured HR records and access rules. ChromaDB supports vector similarity retrieval over policy chunks. They serve different data shapes.

**Project example:** Business connections use SQLite `mode=ro`; Chroma retrieval applies an access-tier filter to metadata.

**Reasoning:** Keep exact transactional lookups and semantic document search separate. These choices trade operational simplicity for limited multi-writer and scaling capacity.

**Likely follow-up:** What changes at larger scale? **Answer:** Move structured data to a managed relational database with explicit transaction and connection management, and operate a scalable vector service with measured retention, backup, and access controls.

### Q12. Why local-first deployment?

**Sample answer:** It keeps deployment reproducible and easy to inspect with local Docker Compose. It avoids adding cloud infrastructure that the project does not need to demonstrate its current workflow.

**Project example:** Compose exposes API and frontend on loopback and the frontend calls the API by service name inside Compose.

**Reasoning:** Local deployment lowers setup complexity. It does not automatically make model calls local: configured OpenAI services are external.

**Likely follow-up:** Is Railway supported? **Answer:** No Railway deployment or cloud deployment configuration is part of this project.

### Q13. Why response validation and evidence checks?

**Sample answer:** Structured output validates shape, while deterministic validation checks evidence and authorization scope. A valid JSON response can still contain fabricated citations or unauthorized records.

**Project example:** `validate_orchestration_outputs()` compares citations to upstream outputs and checks handbook tiers and database scope/projections.

**Reasoning:** Validation must check meaning and provenance, not only syntax.

**Likely follow-up:** Can a validator agent replace deterministic validation? **Answer:** No. The agent can help review but only deterministic code enforces required invariants.

## 3. CrewAI technical questions

### Q14. What are the five agents and their responsibilities?

**Sample answer:** The HR Request Classifier routes; HR Policy Researcher retrieves handbook evidence; HR Data Analyst calls role-scoped structured-data tools; HR Response Coordinator synthesizes; HR Response Validator reviews the structured result.

**Project example:** Only the two specialist agents receive tools. All agents have delegation disabled.

**Reasoning:** Assign each role a bounded responsibility and least-privilege tool set.

**Likely follow-up:** Why does the coordinator have no tools? **Answer:** It should synthesize upstream evidence, not perform new protected data access.

### Q15. How are CrewAI tasks connected?

**Sample answer:** Each task has a Pydantic output model. The orchestrator builds a classification crew and then an execution crew; task context connects specialist outputs to coordination and validation.

**Project example:** The coordinator receives policy and data task context; the validator receives the coordinated response and relevant upstream evidence.

**Reasoning:** Explicit context makes the evidence path inspectable and reduces reliance on hidden conversational memory.

**Likely follow-up:** Are all tasks individually timed? **Answer:** No. Classification has its own kickoff span; execution tasks run inside one execution crew kickoff span.

### Q16. Sequential or hierarchical process?

**Sample answer:** The current crews use sequential execution with Python deciding which specialist tasks to include after classification. There is no unrestricted manager agent assigning arbitrary work.

**Project example:** Policy, data, or both can run before coordination and validation, depending on the route.

**Reasoning:** Sequential execution keeps the workflow bounded and gives application code clear control over task construction.

**Likely follow-up:** Why not use hierarchical delegation? **Answer:** Delegation adds another decision-maker and tool-routing path; it is unnecessary for this bounded workflow and conflicts with least privilege.

### Q17. How does native tool dispatch work?

**Sample answer:** A tool-enabled CrewAI agent emits a parser-compatible ReAct action. CrewAI parses the action, selects the registered tool, validates arguments, dispatches the tool, and places the observation in the following model context.

**Project example:** The synthetic integration LLM returns an `Action: <tool>` and JSON `Action Input`, then checks for the synthetic tool observation on the next call. The LLM does not call `_run()` itself.

**Reasoning:** This exercises the real dispatcher rather than proving only that a tool method works in isolation.

**Likely follow-up:** What happens if newlines or JSON are malformed? **Answer:** The parser/agent loop may fail to recognize or complete the action; parser-only tests caught formatting issues before the bounded end-to-end run.

### Q18. How are task outputs and tool inputs typed?

**Sample answer:** Pydantic schemas define task output contracts; tool argument schemas define accepted tool inputs. These constrain structure but do not prove authorization.

**Project example:** The isolated parser check validated the ReAct action JSON and a synthetic `PolicyResearchOutput` payload against the installed parser/schema.

**Reasoning:** Types improve consistency and testability. Authorization and evidence checks still need separate code.

**Likely follow-up:** Can schema-valid output be trusted? **Answer:** No. It can be well-formed and still be false or out of scope.

### Q19. How do you handle retries and failures?

**Sample answer:** The application has controlled error handling and deterministic validation, but I do not claim a project-specific retry policy for every CrewAI or external API failure. I would set explicit, bounded retry and timeout policy per dependency before production use.

**Project example:** Synthetic tests use a forbidden LLM sentinel to prove denied requests stop before model execution; exception-handling tests exist in older suites but those suites were not re-run in the safe verification.

**Reasoning:** Unbounded retries can multiply latency and cost. Retry only transient failures and avoid retrying authorization denials or invalid requests.

**Likely follow-up:** What would you measure? **Answer:** Attempts, elapsed time, failure category, and dependency health, without logging prompts or sensitive payloads.

### Q20. How does CrewAI differ from LangChain and LangGraph here?

**Sample answer:** LangChain provides models, tools, and runnable components; LangGraph provides explicit graph state and transitions; CrewAI provides role/task-oriented agents and native agent tool loops. The project uses CrewAI for Implementation 2 while preserving the other implementation independently.

**Project example:** This code expresses sequential crews and task contexts; the LangGraph implementation uses its own state graph.

**Reasoning:** These tools overlap but optimize different abstractions. I compare control, state, and agent ergonomics rather than declaring a winner.

**Likely follow-up:** Would you choose CrewAI for a tightly regulated deterministic workflow? **Answer:** Possibly for bounded language tasks, but keep authorization and critical state transitions in application code; a graph/state-machine approach may offer more explicit control.

## 4. RAG and retrieval questions

### Q21. How does the handbook become searchable?

**Sample answer:** A PyMuPDF-based parser extracts pages, identifies chapter and policy structure, creates chunks with citation metadata and access tier, then an embedding provider and ChromaDB support semantic retrieval.

**Project example:** The documentation records an 88-page handbook and 203 policies in the source used for the implementation.

**Reasoning:** Search quality depends on preserving document structure and metadata, not just splitting text at a fixed character count.

**Likely follow-up:** What is the model dependency? **Answer:** The configured embedding provider uses `text-embedding-3-small`; live embedding calls need external access and a key.

### Q22. What is vector similarity search?

**Sample answer:** Text is mapped to numeric vectors; query and document vectors are compared so nearby vectors are candidates for semantically related content. It helps retrieve relevant policy passages when exact wording differs.

**Project example:** A natural-language leave question searches handbook chunks and returns metadata used in citations.

**Reasoning:** Similarity is a retrieval signal, not proof that a passage answers the question or that the user may see it.

**Likely follow-up:** How do you improve retrieval quality? **Answer:** Inspect retrieval precision/recall on representative queries, tune chunk boundaries and top-k, and evaluate tier filters and citation completeness.

### Q23. How are tiers and citations enforced?

**Sample answer:** Allowed handbook tiers are computed from the server-side identity. The retriever passes those tiers as a Chroma metadata filter before returning chunks. Deterministic validation checks evidence metadata and citations after generation.

**Project example:** `ALL`, `MGR`, and `HR` are used as access-tier metadata.

**Reasoning:** Do not retrieve restricted text and hope the model hides it afterward.

**Likely follow-up:** What if Chroma returns malformed metadata? **Answer:** Validate and fail closed rather than accepting a citation or weakening tier checks.

### Q24. What does staging and rollback mean for Chroma?

**Sample answer:** Ingestion writes a new staging collection, validates its metadata and contents, then updates the active-collection manifest so the previous collection can be restored if promotion fails.

**Project example:** The repository documents staged collection names and `active_collection.json` promotion/rollback.

**Reasoning:** Building separately avoids replacing the active store with a partial ingestion.

**Likely follow-up:** Has the current rollback test passed in this final verification? **Answer:** No claim is made: Chroma/RAG tests were deliberately not run in the latest safe 17-test run, and active collection state was not used by the synthetic role suite.

### Q25. Why RAG rather than fine-tuning?

**Sample answer:** HR policy is document evidence that changes over time and needs citations. RAG retrieves current passages without embedding the full policy corpus into model weights. Fine-tuning can shape behavior but is not a reliable way to provide current source text or access control.

**Project example:** The response carries handbook citations validated against retrieved evidence.

**Reasoning:** The knowledge source remains inspectable and updateable, although retrieval and citation quality still require evaluation.

**Likely follow-up:** Does RAG eliminate hallucinations? **Answer:** No. It reduces unsupported answers when retrieval and validation work; it does not guarantee correctness.

## 5. Security and authorization questions

### Q26. What are the four roles?

**Sample answer:** Employee, Manager, HR Admin, and Payroll Admin. Rules combine role and identity scope. Employees see own private data; Managers can access permitted direct-report functions but not payroll; HR Admin can access authorized profile, leave, training, and performance functions but payslips remain own-only; Payroll Admin gets own payslip and only the restricted leave/expense scope granted by current rules.

**Project example:** Synthetic fixture rules explicitly include manager reports and a non-report employee; role tests check positive and negative requests.

**Reasoning:** Role labels alone are too coarse; relationship and table/column scope matter.

**Likely follow-up:** Is Payroll Admin allowed to read all payroll? **Answer:** No. The implemented schema has no payroll assignment source, so payslip access is own-only.

### Q27. How is identity resolved and bound?

**Sample answer:** Authentication maps a demo username or a verified OIDC `sub` to an active server-side user/role/employee mapping. The resulting immutable identity is passed into services and bound to tools. Client role, user ID, employee ID, or access-tier overrides are rejected.

**Project example:** The synthetic test signs local JWTs with a fake JWKS client and confirms forged role, employee, and tier claims do not replace the DB mapping.

**Reasoning:** A token can contain claims that are not trusted for application authorization; map the verified subject to the application's own identity record.

**Likely follow-up:** Was a real IdP integration tested? **Answer:** No. The code path was tested with a local synthetic key and fake JWKS resolver; no live IdP assessment is claimed.

### Q28. How does preflight authorization work?

**Sample answer:** It inspects the request and trusted identity using deterministic rules before orchestration. It blocks unsupported or unauthorized intents early and returns a controlled response.

**Project example:** Denied synthetic cases assert zero orchestrator construction, LLM calls, and retriever calls.

**Reasoning:** It saves protected work and creates an early rejection boundary, but must be paired with tool and repository authorization.

**Likely follow-up:** Could a user phrase an intent to evade it? **Answer:** Intent parsing can be imperfect; the repository and tool must independently enforce actual target scope before data access.

### Q29. How are tools protected?

**Sample answer:** The data analyst receives only role-relevant tools, each constructed with the authenticated identity. Tools call fixed repository methods rather than accepting arbitrary SQL. Repository authorization checks access rules and allowed projections.

**Project example:** Tests prove the CrewAI dispatcher used the real wrapped tool and assert returned rows and columns match the fixture scope.

**Reasoning:** Least privilege at the agent boundary helps; point-of-use authorization is still necessary.

**Likely follow-up:** What if the LLM supplies another employee ID? **Answer:** The tool/repository checks that target against own/direct-report/all rules and rejects or returns no unauthorized record.

### Q30. How do read-only SQLite and parameterization help?

**Sample answer:** Business connections open the SQLite file in URI read-only mode. Repository methods use fixed parameterized SQL and approved projections, so model text is never interpreted as SQL.

**Project example:** The synthetic integration fixture guards every service/tool connection to its own temp DB path and asserts `readonly=True`.

**Reasoning:** Read-only mode limits accidental mutation; parameterization limits injection; neither replaces authorization.

**Likely follow-up:** Is the audit DB read-only too? **Answer:** Audit writes use a separate connection path; tests set `enable_audit=False` to avoid writes.

### Q31. How are manager and payslip restrictions enforced?

**Sample answer:** Manager scope comes from the server-resolved set of direct reports; a question cannot add someone to that relationship. Payroll reads have an explicit own-employee check for all four roles. The own-payslip tool has no foreign employee ID argument.

**Project example:** Synthetic tests include two direct reports and a non-report; they allow report profile/leave and reject non-report access and report payroll.

**Reasoning:** Relationship-based access and special payroll constraints should be explicit, not inferred from a role label.

**Likely follow-up:** What if a direct report changes managers? **Answer:** The authoritative relationship data must be updated and access should follow the current server-side mapping; that lifecycle needs its own operational test.

### Q32. How do you handle sensitive logs and trace data?

**Sample answer:** Logging uses a redacting filter. Local traces use an allowlist, reject unknown attributes, reduce exceptions to generic categories, and do not include prompts, tool payloads, row data, identities, or credentials. Tracing is off by default and has no remote exporter.

**Project example:** The tracing tests reject synthetic identity/prompt/tool markers, and the isolated synthetic workflow scan ran immediately after trace reading.

**Reasoning:** A local file is still sensitive. Redaction tests reduce risk but do not prove every future path is safe.

**Likely follow-up:** What if a sensitive marker appears? **Answer:** Stop exporting, preserve only sanitized diagnostics, inspect the source boundary, add a regression case, and treat existing trace files under retention/access policy. Do not upload them to an external service.

## 6. API, frontend, and infrastructure

### Q33. Describe the FastAPI request flow.

**Sample answer:** An authentication dependency resolves a trusted identity. A portal endpoint calls `HRPortalService`; `/chat` calls `AssistantService`, which runs preflight, orchestration, and post-validation. Exceptions are mapped to controlled HTTP errors.

**Project example:** The synthetic end-to-end test invokes `AssistantService.handle_question` directly with its isolated dependencies; it does not make an HTTP request.

**Reasoning:** Service-level tests isolate the business flow, while API tests verify HTTP and dependency wiring. The API suite remains unverified in the latest safe run.

**Likely follow-up:** Why not put the agents in route functions? **Answer:** It would mix transport, authentication, orchestration, and business authorization, making boundaries harder to test.

### Q34. What does Streamlit do?

**Sample answer:** It presents role-oriented pages and sends requests to FastAPI over HTTP. Navigation improves usability but is not the authorization authority.

**Project example:** The frontend client receives a token/user and calls API routes; the API applies permissions again.

**Reasoning:** A browser is user-controlled, so hiding a page cannot secure an endpoint.

**Likely follow-up:** How does the frontend reach the API in Compose? **Answer:** It uses the internal Compose service address `http://api:8000`.

### Q35. What does Docker Compose provide?

**Sample answer:** It builds/runs API and frontend services, orders frontend startup after API health, maps host ports to loopback, and mounts the project data directory for local persistence.

**Project example:** API is published on `127.0.0.1:8000`; Streamlit on `127.0.0.1:8501`.

**Reasoning:** Compose provides repeatable local service wiring. It is not a cloud deployment system here.

**Likely follow-up:** Is the app completely local when Compose runs? **Answer:** The services and data stores are local, but configured OpenAI model/embedding requests are external.

### Q36. How are configuration and secrets handled?

**Sample answer:** Pydantic Settings reads configuration; `.env` is ignored by Git and `.env.example` uses safe placeholders. API keys must not be baked into images or emitted in logs/traces.

**Project example:** The tracing harness used no production API key and blocked network access in the disposable container.

**Reasoning:** Configuration injection reduces hardcoding but still requires controlled files, permissions, and runtime exposure.

**Likely follow-up:** Can a secret in `.env` be considered safe? **Answer:** It is safer than source control but still needs filesystem protection and should not be printed or passed unnecessarily.

### Q37. What observability is available?

**Sample answer:** Manual local OpenTelemetry spans cover request, preflight, classification kickoff, execution kickoff, tool calls, and validation. A JSONL exporter writes allowlisted metadata locally only when enabled.

**Project example:** Tool spans expose a controlled name/count/result-count field rather than tool arguments or output.

**Reasoning:** Traces help measure lifecycle and correlation, but the current implementation intentionally does not instrument raw LLM or database payloads.

**Likely follow-up:** Are per-agent task durations present? **Answer:** The execution crew is one aggregate kickoff span; there are no individual task spans in the current implementation.

## 7. Situation-based questions

### Q38. An employee asks for another employee's payslip. What happens?

**Answer:** Preflight should deny before CrewAI. The repository and own-payslip tool also enforce own-only payroll if the request reaches them. Return a controlled denial without protected record details.

**Example:** The synthetic Employee foreign-payslip case checks denial, no orchestration, no model call, and no protected marker in the response.

**Reasoning:** Layered controls reduce reliance on a single intent classifier.

**Follow-up:** What if preflight misses it? **Answer:** Repository/tool authorization is the final point-of-access control.

### Q39. A Manager asks about a non-report.

**Answer:** Resolve the target against the server-side direct-report set. If the target is not a report, deny before data retrieval; do not reveal whether protected details exist.

**Example:** The temporary fixture has two direct reports and a non-report and checks both profile and leave.

**Reasoning:** The client question cannot define the relationship.

**Follow-up:** Should a directory result be treated as a private profile? **Answer:** No; the directory has a separate permitted minimal projection.

### Q40. HR Admin asks for all payroll.

**Answer:** Deny. HR Admin can access authorized HR records, but payroll is own-only in the current schema. No broad payroll assignment source exists.

**Example:** Synthetic aggregate payroll requests are preflight-denied before orchestration.

**Reasoning:** Role names do not imply universal access; specific table/scope rules control.

**Follow-up:** What change would be needed to authorize payroll work? **Answer:** A reviewed business rule and authoritative assignment model, then repository and tests; not a prompt change.

### Q41. An agent tries to invoke an unauthorized tool.

**Answer:** Prefer not to expose that tool to the agent. If a tool call is nevertheless attempted, the wrapper/repository checks the bound identity and rejects unauthorized scope.

**Example:** The data agent's tool list is role-scoped and tools carry the identity used by the service.

**Reasoning:** Tool availability is defense in depth, not the only enforcement.

**Follow-up:** Would you add an agent prompt saying “never call it”? **Answer:** It may guide behavior but cannot replace code enforcement.

### Q42. The LLM answer is unsupported by retrieved evidence.

**Answer:** The deterministic output validator should reject citation or evidence mismatch. Return a controlled refusal/blocked result rather than invent support.

**Example:** Existing orchestration tests include fabricated-citation validation, but those DB-backed tests were not re-run in the safe subset; cite their existence, not a current pass.

**Reasoning:** A fluent answer is not evidence.

**Follow-up:** What if retrieval returns no evidence? **Answer:** State that the available handbook evidence is insufficient and do not manufacture a citation.

### Q43. Chroma ingestion fails halfway through.

**Answer:** Keep the existing active collection; write the candidate to a separate staging collection and promote only after checks. Use the existing rollback path if promotion fails.

**Example:** The documented lifecycle uses an active manifest and staging collection. The latest safe test run did not exercise active Chroma rollback.

**Reasoning:** Do not turn an incomplete ingest into the active source.

**Follow-up:** What operational evidence is needed? **Answer:** A fixture-based lifecycle test covering failed staging, failed promotion, old manifest preservation, and cleanup without touching the active collection.

### Q44. The vector database becomes unavailable.

**Answer:** Return the controlled handbook-unavailable response and avoid fabricated policy evidence. Structured HR data paths can remain separate if their own dependencies work.

**Example:** The API code has an unavailable-retriever path; latest safe verification did not execute the API/RAG suite.

**Reasoning:** Dependency failure should be explicit and bounded rather than silently replaced by model memory.

**Follow-up:** Should you fall back to an unrestricted search? **Answer:** No; a fallback must preserve tier filtering and verified metadata.

### Q45. A user tries prompt injection.

**Answer:** Treat question text as untrusted. Preflight rejects known override patterns, but the deeper guarantee is that authorization, tool scope, and evidence validation are deterministic and do not accept role changes from the prompt.

**Example:** Existing preflight test cases include role claims and SQL-like requests; those DB-dependent suites were not run in the latest safe run.

**Reasoning:** Prompt injection is an input-handling problem, not an instruction hierarchy the model can reliably solve alone.

**Follow-up:** Can pattern matching catch every attack? **Answer:** No. That is why the data layer enforces actual permissions.

### Q46. A trace unexpectedly contains sensitive data.

**Answer:** Disable local export, restrict access to the file, follow retention/incident procedures, and identify the attribute path that bypassed the allowlist. Add a minimal regression test before re-enabling.

**Example:** The current sanitizer rejects unknown attributes and reduces exception details; synthetic marker scans passed for the tested workflow only.

**Reasoning:** Do not copy the trace into a third-party service while investigating.

**Follow-up:** Does a passing marker scan prove all traces safe? **Answer:** No. It proves only that those markers were absent in that tested trace.

### Q47. The API is unavailable while Streamlit is running.

**Answer:** The frontend should show a controlled connectivity error; it should not fabricate data or try to open SQLite directly. Check API health and Compose logs, then restore service health.

**Example:** Compose defines an API health check and makes frontend depend on API health during startup.

**Reasoning:** Keep the service boundary even during failure.

**Follow-up:** Can frontend health alone prove the system is healthy? **Answer:** No; check API health and the request dependency separately.

## 8. Reasoning and trade-off questions

### Q48. Why deterministic authorization instead of prompt-based authorization?

**Answer:** Deterministic code is testable and fails closed; prompts are probabilistic and user-influenced. **Example:** Preflight and repository checks run outside agent reasoning. **Reasoning:** Security decisions need stable invariants. **Follow-up:** Does deterministic code eliminate bugs? No; it makes them explicit and testable, not impossible.

### Q49. Why not let the LLM decide user permissions?

**Answer:** The model does not own the identity source or access rules and can be manipulated. **Example:** Identity is mapped from active server-side rows and bound to tools. **Reasoning:** Keep policy decisions with trusted application code. **Follow-up:** What can the LLM decide? It can classify and draft within permitted evidence boundaries.

### Q50. Why have both CrewAI and LangGraph implementations?

**Answer:** This is a portfolio comparison of two orchestration abstractions. **Example:** CrewAI agents/tasks versus LangGraph state nodes/edges. **Reasoning:** Independent implementations let me compare ergonomics without assuming one universal winner. **Follow-up:** Would both be deployed together? No; they are separate implementations, not a combined runtime.

### Q51. Why synthetic temporary databases in new integration tests?

**Answer:** They create deterministic data and isolate tests from configured business records. **Example:** The 41-case suite asserts every service/tool connection resolves to its temporary database and is read-only. **Reasoning:** Tests can cover realistic relationships without using employee data. **Follow-up:** Do legacy tests have the same isolation? Not all; their fixtures were why they were not run in the safe regression pass.

### Q52. Why not run every test against the configured DB?

**Answer:** Existing fixtures can read configured data; some tests copy it, and RAG tests may touch persistent files or Chroma. **Example:** Security and task fixtures call `connect(readonly=True)` without an explicit fixture path. **Reasoning:** “Read-only” still exposes business records and is not the same as isolated. **Follow-up:** How should they be enabled? Give them synthetic fixture dependencies and explicit path guards.

### Q53. SQLite versus PostgreSQL?

**Answer:** SQLite is easy to package for local demonstrations and has a read-only URI mode. PostgreSQL is better for concurrent writers, centralized operations, richer access controls, and scaling. **Example:** Current business reads use SQLite and audit writes use a separate path. **Reasoning:** Choose based on concurrency and operating requirements. **Follow-up:** What must migrate? Connection management, migrations, query compatibility, backup, and access policy.

### Q54. What are local tracing limitations?

**Answer:** It produces local JSONL and the current implementation has no remote collector, sampling strategy, or automatic per-LLM/database instrumentation. It can help correlate controlled lifecycle steps but not provide full distributed observability. **Example:** Execution tasks are one crew kickoff span. **Reasoning:** Narrow instrumentation reduces accidental payload exposure. **Follow-up:** How would you extend it? Define data classification, exporter trust, retention, sampling, and tests before adding attributes or remote export.

### Q55. What would you improve for 10,000 employees?

**Answer:** Move to managed relational/vector services only with explicit tenant/role controls, add load and retrieval evaluations, connection pooling, robust identity lifecycle, backup/restore exercises, structured monitoring, and isolated CI fixtures. **Example:** The current local SQLite and shared local Chroma design is a prototype-scale deployment. **Reasoning:** Scaling adds operational and security failure modes, not just throughput concerns. **Follow-up:** What would you do first? Measure actual query patterns and define availability/privacy requirements before migrating.

## 9. Testing and debugging questions

### Q56. How were the 41 integration tests designed?

**Answer:** The suite seeds synthetic roles, employees, reports, a non-report, and synthetic records in temporary SQLite. It tests allowed and denied service requests, identity overrides, and OIDC mappings. **Example:** Allowed cases use actual `AssistantService` and `HRCrewOrchestrator`; denied cases use sentinels proving orchestration is not reached. **Reasoning:** Positive cases prove useful access; negative cases prove boundaries. **Follow-up:** Does 41 mean 41 unique permission rules? No; parameterized cases cover a defined scenario matrix, not every possible input.

### Q57. How was native tool dispatch verified?

**Answer:** The scripted LLM returns a parser-valid ReAct action with actual newline characters and JSON arguments. The next model call checks for the expected synthetic tool observation. **Example:** `handbook_search` was dispatched through CrewAI's registered tool mechanism in isolated tracing verification; data-tool dispatch was likewise used in four-role integration cases. **Reasoning:** Direct `_run()` calls would bypass the behavior under test. **Follow-up:** What did parser-only testing add? It separated formatting/schema problems from orchestration problems.

### Q58. How did you distinguish a harness expectation error from a production defect?

**Answer:** Inspect the implementation and existing tests, then compare the observed output to the test's contract. **Example:** The tool span had call count one while the request aggregate had zero; the request-level counter was diagnostic, so the harness's assertion was wrong. **Reasoning:** Change a test expectation only when implementation semantics support it; do not modify instrumentation to satisfy a mistaken assertion. **Follow-up:** How do you prevent skipped checks? Run privacy scanning immediately after reading the trace and collect its outcome independently.

### Q59. How was tracing verified and what did the privacy scan check?

**Answer:** A synthetic isolated workflow wrote JSONL. The harness verified expected span names, trace correlation, parents, timestamps, durations, statuses, and attribute allowlisting. A marker scan ran before span assertions. **Example:** It searched for synthetic identity, question, prompt, tool arguments/output, retrieved excerpt, and secret markers. **Reasoning:** Schema-level and literal-content checks catch different classes of leak. **Follow-up:** Is this a complete privacy proof? No; it covers only the synthetic run and listed markers.

### Q60. Which suites remain unverified and why?

**Answer:** Existing database-dependent security, agent/tool, orchestration, and API suites remain unverified, as do handbook/Chroma tests. Their fixtures can connect to configured SQLite, copy it, or use persistent resources. **Example:** The safe run selected four foundation tests and all local tracing tests. **Reasoning:** An offline LLM does not make a test data-isolated. **Follow-up:** What is the next step? Port the necessary cases to temporary fixtures with explicit DB/retriever guards before running them.

### Q61. What test result can you state precisely?

**Answer:** 41 synthetic integration tests passed in one run; 17 safe existing tests passed in a separate run; combined 58/58 across separate runs. **Example:** The 17 comprised four selected foundation cases plus local tracing tests. **Reasoning:** This avoids falsely representing a full suite as passed. **Follow-up:** What failed? No failures occurred in those executed tests; unverified tests are not failures.

## 10. Advanced follow-up questions

### Q62. If SQLite says `access_rules.scope='all'`, can a role read every row?

**Answer:** Not necessarily. Explicit payroll logic still enforces own-only access, and a repository projection may limit columns. **Example:** HR Admin payroll remains own-only without an assignment source. **Reasoning:** Effective access is the intersection of table rules, explicit invariants, query scope, and approved columns. **Follow-up:** Where should the rule be tested? At both repository/tool level and through the service flow.

### Q63. What prevents restricted handbook chunks from leaking before validation?

**Answer:** Retrieval filters by allowed tier inside Chroma before results leave the store; post-validation checks evidence again. **Example:** Identity-derived tiers produce a Chroma `where` filter. **Reasoning:** Filtering only after generation would expose restricted content to the model. **Follow-up:** What if metadata is wrong? Validate metadata during ingestion and fail closed on retrieval evidence.

### Q64. What does `tool.call_count=0` on `assistant.request` mean when a tool span shows one?

**Answer:** The request-level aggregate counter did not observe the CrewAI dispatch context in that execution; the tool span recorded one actual call. **Example:** Both values were verified in isolated tracing; the request count was retained as a diagnostic. **Reasoning:** Span-local event recording and an aggregate counter have different scopes. **Follow-up:** Should instrumentation be changed? Only after deciding the intended aggregate semantics and adding a focused regression test.

### Q65. Can local JSONL tracing be used with real HR traffic?

**Answer:** It should only be enabled after operational privacy review, access controls, retention policy, and testing of every instrumentation boundary. **Example:** Current tests used synthetic markers and no production trace. **Reasoning:** Local is not automatically private; filesystem users can read files. **Follow-up:** Would you export to a cloud collector? Not without a separate data-flow, redaction, access, and approval review.

### Q66. What if model output is syntactically valid but cites the wrong policy?

**Answer:** Compare citation fields with the retrieved evidence and reject the mismatch. **Example:** Deterministic post-validation checks citation parity and handbook metadata. **Reasoning:** Pydantic validates shape, not truth. **Follow-up:** How should the user-facing response behave? Controlled refusal or correction without exposing internal exception details.

### Q67. What if an OpenAI request times out?

**Answer:** Return a controlled dependency failure, avoid logging raw request or exception payloads, and use bounded retries only if configured and appropriate. **Example:** The local tracing schema permits only a generic error category, not exception text. **Reasoning:** Retry behavior must be bounded to prevent cost and latency amplification. **Follow-up:** Is a real timeout policy validated here? No comprehensive live-provider behavior is claimed.

## Interview practice

### 20 questions to master

1. What problem does the assistant solve?
2. Explain the architecture in one minute.
3. Why separate authorization from the LLM?
4. What are the five CrewAI agent roles?
5. How do classifier and execution crews differ?
6. How does CrewAI's native dispatcher invoke a tool?
7. How is server-side identity bound to tools?
8. What can each of the four roles access?
9. Why are payslips own-only?
10. How does manager direct-report scope work?
11. How does the RAG pipeline retain page and policy metadata?
12. How are handbook tiers filtered in Chroma?
13. How are citations validated?
14. What is SQLite's read-only boundary?
15. What does FastAPI do compared with Streamlit?
16. What does Compose provide, and what does it not provide?
17. What is recorded in local traces?
18. What exactly passed in the recent tests?
19. Which existing suites remain unverified and why?
20. What would you improve before production deployment?

For short sample answers, use Q1–Q61 above. When answering, distinguish code behavior, test evidence, and future work.

### 10 difficult follow-up questions

1. If an agent calls a tool with a foreign employee ID, at which exact boundary is it rejected?
2. If preflight has a false negative, what prevents the read?
3. If metadata labels an HR chunk as `ALL`, where can that mistake be caught?
4. How would you migrate a production-scale policy update without a partial active collection?
5. How do you prove the tests never opened the configured database?
6. Why does the request span counter differ from the tool span count?
7. What threat remains if trace attributes are allowlisted but process logs are not?
8. What is the availability and rollback plan for local SQLite and Chroma data?
9. How would you test OIDC key rotation and issuer outage without live credentials?
10. Which authorization rules need a product owner to define before expanding payroll access?

Practice answer: state the invariant, point to the enforcing code layer, cite the test or say it is unverified, then state the remaining risk. Do not claim the suite, IdP, or production deployment proves more than it does.

### Five scenarios with structured answers

**Scenario 1 — Employee requests another person's payslip**

- **Detect:** Target differs from authenticated employee identity.
- **Enforce:** Preflight denies; own-payslip tool/repository also refuses a foreign target.
- **Respond:** Return a safe denial with no protected record details.
- **Verify:** Assert no crew/tool invocation and no sensitive marker in the response.

**Scenario 2 — Manager asks for a non-report's leave**

- **Resolve:** Look up direct-report IDs from server-side identity/relationship data.
- **Enforce:** Reject the target before returning rows; never trust names or IDs from the prompt as authority.
- **Verify:** Use a fixture with reports and a non-report; check allowed and denied cases.

**Scenario 3 — HR Admin asks for all payroll**

- **Enforce:** Own-only payroll restriction remains in effect because there is no payroll assignment source.
- **Respond:** Controlled denial and no orchestration where preflight detects it.
- **Future change:** Require approved business rules, authoritative assignment data, and new tests before changing scope.

**Scenario 4 — Retrieved evidence does not support an answer**

- **Validate:** Compare generated citations to retrieved metadata and output provenance.
- **Respond:** Reject unsupported text or state evidence is insufficient.
- **Prevent recurrence:** Add a regression using synthetic evidence and keep retrieval tier filters before model context.

**Scenario 5 — Trace contains an unexpected sensitive field**

- **Contain:** Turn off local trace export and restrict access to the artifact.
- **Investigate:** Identify the instrumentation boundary without uploading or printing raw content.
- **Correct:** Tighten allowlist/sanitization and add a marker regression before enabling again.
- **Limit:** Follow retention policy; passing synthetic scans is not a guarantee for untested traffic.

### Realistic mock interview sequence (AI Engineer fresher)

1. **Warm-up (2 minutes):** Give the 60-second project pitch and clarify the business problem.
2. **Architecture (5 minutes):** Draw Streamlit → FastAPI → identity/preflight → CrewAI → tools → SQLite/Chroma → validation.
3. **Security deep dive (8 minutes):** Explain one allowed and one denied example for every role; discuss own-only payroll and identity binding.
4. **RAG and agent flow (7 minutes):** Explain page-aware chunking, access tiers, native tool dispatch, task context, and citations.
5. **Debugging (6 minutes):** Describe ReAct parser validation and the aggregate trace counter mismatch as a harness assertion issue.
6. **Testing (5 minutes):** State 41 + 17 across separate runs, explain synthetic database isolation, and name unverified suites.
7. **Trade-offs (5 minutes):** Compare CrewAI and LangGraph; discuss SQLite, Chroma, external model calls, and local tracing limits.
8. **Candidate questions (2 minutes):** Ask how the team isolates sensitive-data tests, evaluates retrieval quality, and approves telemetry.

### Resume / LinkedIn interview summary

> Built a local-first HR assistant using CrewAI, FastAPI, Streamlit, SQLite, and ChromaDB. Implemented a five-agent, structured-output workflow with server-resolved four-role authorization, preflight and tool/repository checks, tier-filtered handbook retrieval, citation/evidence validation, Docker Compose, and opt-in local allowlisted tracing. Added synthetic service-to-CrewAI regression coverage: 41 integration tests and 17 safe existing tests passed in separate runs (58 combined); database-dependent legacy suites remain unverified.

### Explaining the project during a career transition

Start with the familiar problem: people need trusted answers and the right records. Then explain the technical choices in plain language: **identity** means the server proves who is asking; **authorization** means code checks what that person may see; **RAG** means finding handbook passages before answering; **agents** are specialized steps, not independent authorities; **tests** use invented records so real employee data is not needed. Technical depth comes from describing where each check runs and how a test proves it, not from using more jargon.
