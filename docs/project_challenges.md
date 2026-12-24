# Project Challenges and Engineering Lessons

This is a repository-grounded account of problems observed during implementation, verification, or review. It separates confirmed resolutions from design choices and work that remains unverified. A verification result applies only to the stated environment and tests; it is not a blanket production-security claim.

## 1. Keeping four-role authorization deterministic

1. **Original problem:** The assistant must answer useful HR questions while separating Employee, Manager, HR Admin, and Payroll Admin scopes.
2. **Why it was difficult:** Role names alone do not encode row relationships, permitted columns, or special rules such as own-payslip-only. The LLM receives untrusted text and cannot be trusted to enforce policy.
3. **Root cause / design pressure:** Any authorization decision made only in prompts would be probabilistic and susceptible to user instructions. Data paths also exist outside the chat flow, such as portal endpoints and tools.
4. **Investigation:** The implementation separates server-resolved identity, deterministic preflight, `access_rules`, repository enforcement, tool binding, and post-validation. The new temporary integration database explicitly seeds all four roles and tests allowed and denied requests.
5. **Resolution:** Authorization remains in Python and the database access layer, before and at protected operations. The new suite passed 41 synthetic service/CrewAI cases.
6. **Lesson:** Agents can classify, retrieve within scope, and draft; they must not grant themselves or the user permission.
7. **Remaining limitation:** The existing DB-backed security and API suites were not run in the latest safe run. The 41 cases cover a defined matrix, not every possible intent or policy combination.

## 2. Binding identity to tools; Manager and payroll boundaries

1. **Original problem:** Prevent client or model claims from changing the authenticated employee, role, or access tier; enforce Manager direct-report scope and own-only payslip access.
2. **Why it was difficult:** A target ID can arrive through a question or tool argument, and a valid role does not automatically imply permission to every record in that role's domain.
3. **Root cause / design pressure:** Trusting prompt text, token role claims, or a freely supplied employee ID could turn a query into cross-employee access.
4. **Investigation:** The new suite resolved identities through the real `AuthService` against synthetic SQLite, tested four client override fields, created local signed JWTs with forged privilege claims, and seeded two reports plus one non-report. Authorized tool observations and recorded repository rows were checked against synthetic scope and column sets.
5. **Resolution:** Server-side identity is passed to services and bound to tools. Direct-report IDs come from the trusted mapping. Payroll access has an explicit own-employee rule; the own-payslip tool does not accept a foreign target. The new suite passed its positive and negative cases.
6. **Lesson:** Keep identity resolution separate from untrusted request content; test both successful and denied paths at the service/tool boundary.
7. **Remaining limitation:** The OIDC cases use synthetic JWTs and a fake JWKS resolver; no live identity provider or key-rotation scenario was tested. Expense access was checked with synthetic own/foreign claim cases, not a full business-policy review.

## 3. Independent CrewAI implementation alongside LangGraph

1. **Original problem:** Demonstrate CrewAI independently rather than renaming or embedding the existing LangGraph implementation.
2. **Why it was difficult:** Both projects solve related HR workflows, so shared concepts can obscure meaningful framework differences and accidental coupling.
3. **Root cause / design pressure:** Reusing the LangGraph runtime would not demonstrate CrewAI agents, tasks, task contexts, or native tool dispatch.
4. **Investigation:** The CrewAI project has its own package structure, orchestrator, Pydantic task outputs, tools, tests, Docker Compose setup, and project data. The LangGraph project remains a conceptual reference only.
5. **Resolution:** CrewAI uses a classifier crew followed by a conditional execution crew with explicit task context. It is separately runnable locally; the architecture docs compare the two designs.
6. **Lesson:** Framework comparisons are clearest when each implementation has its own entrypoint and then compares orchestration concepts explicitly.
7. **Remaining limitation:** This documentation does not claim the original project was re-audited in this documentation task or that both implementations run together.

## 4. CrewAI tool protocol and harness debugging

1. **Original problem:** An isolated end-to-end tracing test stalled before it could prove a successful CrewAI tool workflow.
2. **Why it was difficult:** CrewAI 1.15.52's tool-enabled agent uses a text ReAct parser. A response that looks visually correct can fail parsing if it contains literal backslash-n sequences instead of actual newline characters, or if arguments/output do not match the installed parser and task schema.
3. **Root cause:** Parser-only checks identified the exact protocol requirement: `Thought`, `Action`, and JSON `Action Input`, followed on the next LLM call by `Thought` and `Final Answer` with schema-valid JSON. A later harness also had a syntax error before imports; that was a harness defect, not an application defect.
4. **Investigation:** The team validated the installed parser and Pydantic schema separately, then used bounded unbuffered child processes, phase markers, a hard timeout, synthetic dependencies, a fake retriever, temporary SQLite, and a network-disabled disposable container. CrewAI's native dispatcher remained in the path.
5. **Resolution:** The corrected harness passed syntax validation, executed the actual service/orchestration, and verified native `handbook_search` dispatch. No production code change was needed for the harness syntax/protocol corrections.
6. **Lesson:** Separate parser validation, import diagnosis, and orchestration execution; use phase markers and a hard stop rather than retrying a hung test indefinitely.
7. **Remaining limitation:** A scripted LLM proves the deterministic workflow and dispatcher path, not model quality or every provider's live function/tool behavior.

## 5. Chroma metadata and handbook citation accuracy

1. **Original problem:** PDF page/chapter/policy references must stay accurate through parsing, storage, retrieval, and citation.
2. **Why it was difficult:** A cover or front-matter page may lack a printed page number; PDF index and printed page number are different coordinates. Vector metadata also has storage constraints.
3. **Root cause:** A ChromaDB 1.5.9 probe showed that `None` metadata values are omitted on insert/readback. A validator that requires a `printed_page_number` key for every page would reject valid cover-page chunks or compare inconsistent metadata.
4. **Investigation:** The parser and evidence path were reviewed against an isolated metadata round-trip; the guide records page number, PDF index, printed number, chapter, policy, version, effective date, and access tier separately.
5. **Resolution:** `printed_page_number` is omitted when unavailable and treated as optional by chunk/evidence validation. Tier and citation metadata remain validated.
6. **Lesson:** Test persistence behavior of the actual vector database instead of assuming nullable metadata round-trips unchanged.
7. **Remaining limitation:** The latest safe regression run did not run handbook parser or Chroma lifecycle/retrieval suites, so those tests remain unverified in that run.

## 6. Safe Chroma collection promotion and rollback

1. **Original problem:** Handbook re-ingestion must not replace a good active collection with a partial or invalid one.
2. **Why it was difficult:** Embedding, metadata, and vector writes can fail mid-ingestion; deleting or resetting the active collection would lose the working retrieval data.
3. **Root cause / design pressure:** In-place mutation couples the active service to an incomplete write. The project therefore uses separate staging and an active manifest.
4. **Investigation:** The lifecycle implementation and documentation describe staged collection creation, validation, active manifest promotion, backup, and rollback. The active Chroma collection was not used by the synthetic four-role tests.
5. **Resolution:** The code uses a staged collection and manifest-oriented promotion/rollback path rather than intentionally resetting the active store.
6. **Lesson:** Rebuild data out of place and promote only after integrity and retrieval checks.
7. **Remaining limitation:** The exact outcome of the previously observed rollback test issue is not established by the 58 tests documented here. The Chroma lifecycle suite was deliberately not run in the latest safe verification; do not claim rollback behavior was revalidated by that run.

## 7. Tracing span hierarchy and call-count semantics

1. **Original problem:** Verify local request, preflight, CrewAI, tool, and validation spans without exporting HR content.
2. **Why it was difficult:** The execution crew contains multiple tasks; task-level callbacks could change workflow behavior. Also, a request aggregate and a tool-span count are measured at different instrumentation boundaries.
3. **Root cause:** In the isolated run, `tool.execution` recorded `tool.call_count=1`, while `assistant.request` recorded `tool.call_count=0`. The test initially treated the request aggregate as a required total and failed its own expectation.
4. **Investigation:** Source and tests were reviewed to identify the intended scope: the tool span records its own invocation; request-level aggregate remains a diagnostic observation. Trace hierarchy was checked separately.
5. **Resolution:** The final verification asserted one `tool.execution` span with `tool.name=handbook_search` and count one, but did not require the request aggregate to equal one. All six expected spans and relationships passed.
6. **Lesson:** Define metric scope before writing an assertion; a correct local event does not imply a separate aggregate counter is wired to observe it.
7. **Remaining limitation:** The request aggregate remains zero in that observed dispatch context. Instrumentation was not changed as part of test verification.

## 8. Trace privacy and redaction boundaries

1. **Original problem:** Add useful local observability without putting questions, identity, payroll, retrieved content, tool payloads, or exceptions into traces.
2. **Why it was difficult:** Automatic tracing can capture broad framework inputs and exception details; a local file is still readable by local users and backed up by local tooling.
3. **Root cause / design pressure:** Span attributes need a strict schema and the exporter must reject unknown fields rather than serialize arbitrary attributes.
4. **Investigation:** Tests exercise the sanitizer, unknown-attribute rejection, generic exception category, local exporter, trace correlation, and synthetic marker scans. A final isolated end-to-end test scanned trace text immediately after reading it, before other assertions.
5. **Resolution:** Tracing defaults off; private SDK and local JSONL exporter use a strict allowlist; AMP tracing is explicitly disabled and CrewAI usage telemetry is disabled. The tested synthetic scan found none of its identity/question/prompt/tool/retrieval/credential markers.
6. **Lesson:** Privacy is a data-flow property. Test both allowed envelope structure and forbidden content; never assume that “local” makes telemetry safe.
7. **Remaining limitation:** No production traces or real HR request were inspected. The scan covered listed markers and one synthetic workflow, not every future path. Filesystem access and retention still need operational controls.

## 9. Isolated regression fixtures and unverified legacy tests

1. **Original problem:** Add meaningful four-role service tests without accessing configured business records.
2. **Why it was difficult:** Several existing fixtures call `connect(readonly=True)` without an explicit fixture path. Read-only still accesses the configured data. One logging test copies that database to a temporary file, which still reads the configured source.
3. **Root cause:** The legacy fixtures predate the new explicit temporary-database integration harness and rely on configured settings for identity lookup.
4. **Investigation:** The new fixture creates synthetic schema/records under pytest temporary storage, uses real `AuthService`, `AssistantService`, orchestrator, tools, and dispatcher, and guards connection paths. The old tests were reviewed before execution; no attempt was made to run unsafe fixtures.
5. **Resolution:** Forty-one new synthetic integration cases passed. A separate safe run of selected foundation checks and local tracing tests passed 17 cases. Together they are 58 passes across separate runs.
6. **Lesson:** “Offline” describes network/model use, not data isolation. Verify paths and fixture setup before running a test.
7. **Remaining limitation:** Existing configured-database security, agent/tool, task/orchestration, API, and RAG suites remain unverified. Port their cases to isolated fixtures before claiming broader regression coverage.

## 10. Windows import diagnosis and Linux image check

1. **Original problem:** A bounded Windows diagnostic of `import crewai` stalled during CrewAI writable-config path initialization; a redirected diagnostic then raised a `pywintypes.com_error`.
2. **Why it was difficult:** CrewAI package initialization reached temporary-file/configuration-path code on Windows, and the COM exception traceback was not retained with enough detail to establish the exact underlying COM operation.
3. **Root cause:** The exact Windows COM call site was not conclusively identified from retained evidence. It should not be reported as a CrewAI application bug or a confirmed source-code defect.
4. **Investigation:** The installed source call chain was followed to writable config path and `tempfile.mkstemp`; a separate import-only test in a disposable Linux container using the exact API image completed in 3.2339 seconds with CrewAI 1.15.52 and Python 3.12.16.
5. **Resolution / mitigation:** The Linux image import was confirmed independently without starting the application or mounting data. No Windows registry, permissions, or project configuration workaround was applied.
6. **Lesson:** Compare bounded, isolated environments and preserve sanitized tracebacks; do not infer a Linux container failure from a Windows-only import diagnostic.
7. **Remaining limitation:** Windows COM root cause remains unresolved. The import result does not prove full application startup or all container dependencies.

## 11. Dependency and Docker compatibility

1. **Original problem:** Maintain a reproducible Python dependency set and validate container behavior without leaking secrets or disturbing the active services/data.
2. **Why it was difficult:** CrewAI has version-specific parser/configuration behavior and deprecation warnings; Windows and Linux package initialization can differ. Docker rebuild/recreate work can affect running services if scoped incorrectly.
3. **Root cause:** The project is pinned to a concrete CrewAI version (1.15.52); installed API behavior must be checked rather than inferred from different releases. A previous generic build failure was not captured with an established root cause in the documentation evidence reviewed here.
4. **Investigation:** The lockfile consistency was checked offline in the earlier verification; the exact API image was used for a network-disabled disposable import and end-to-end trace check. Current test output includes CrewAI deprecation warnings, not test failures.
5. **Resolution:** Use the project lock and exact image for reproducible local checks; keep deprecation warnings visible and avoid broad rebuilds during read-only diagnostics.
6. **Lesson:** Record exact command, environment, image, and first failing stage. Do not assign blame to application code until the actual output supports it.
7. **Remaining limitation:** The generic build-error history has no documented exact failure/cause here; no claim is made that every platform build issue is resolved. Deprecation warnings remain for CrewAI fields/APIs.

## Status summary

| Area | Status from documented evidence |
|---|---|
| Four-role isolated service integration | Resolved for the 41 synthetic scenarios; **41/41 passed** |
| Safe existing regression subset | **17/17 passed** in a separate run |
| Combined test evidence | **58/58 across separate runs**, not a full suite |
| Native CrewAI dispatch in isolated flows | Verified through the actual dispatcher in successful synthetic workflows |
| Local trace allowlist and synthetic privacy scan | Passed for tests and one isolated workflow; bounded evidence only |
| Existing DB-backed security/API/orchestration tests | Not run in latest safe verification |
| Handbook/Chroma lifecycle and rollback suite | Not run in latest safe verification; prior rollback issue not resolved by these 58 tests |
| Windows `pywintypes` import exception | Exact COM call remains undetermined; Linux image `import crewai` passed |
| CrewAI deprecation warnings | Still present; no failure in latest test runs |
