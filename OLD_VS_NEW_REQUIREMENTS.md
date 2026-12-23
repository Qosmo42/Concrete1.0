# Migration map · 16 December 2026

The original repository remains at checkpoint 94f1b0704ab737fe2d96dcfe526cd39f5b7bfee4 on master. The independent migration/mumbai repository starts with no inherited credentials, user data or deployment state. The revision changes the contract. Use a fresh data bucket. No implicit account migration or reuse of previous credentials is supported.

| Area | Previous release | Revised implementation | Tests affected |
|---|---|---|---|
| API | FastAPI, Pydantic, Mangum | HTTP API v2 event routing and validated JSON in lambdas/api_handler | Replace framework client fixtures with events and real HTTP |
| Identity | Cognito and local shortcuts | PBKDF2, normalized CSV, signed expiring JWT and rate limits | Replace token-context tests with signup, tamper, concurrent signup and isolation |
| Cloud runtime | Docker/ECR Python 3.13 API and worker | Python 3.12 ZIP workers with one managed layer and separate roles | Replace image smoke tests with ZIP root import and event tests |
| Storage | app/{subject}, CSV and JSON | Reuse conditional write principle, exact new prefixes, immutable versions and repairable name index | Update storage races, conflict and recovery tests |
| Upload | Per-part signing and completion | One initiation issues bounded links, local direct object endpoint and immutable version checks | Exercise size boundaries, abort and ownership |
| Parsing | engine.py with ijson and model library | Adapt CSV, spreadsheet and columnar readers and profiling. Bounded stdlib JSON | Five formats, malformed data, option checks |
| Rules | rules.py with compiled RE2 | Preserve numerical predicates and weights. Explicit parameter checks and bounded regular expressions | Retest all 25 and cross-chunk cases |
| Detection | Isolation Forest and heuristics | Replace scikit-learn with NumPy, MAD, PSI and previous-run drift | New labelled experiment and benchmark, no old measurements |
| Execution | Single work queue | Main, chunk and email handlers with dedicated DLQs and conditional finalization | Duplicate, interrupted, missing, terminal and mail paths |
| Results | Metrics and report | Row-level reasons, split CSVs and escaped certificate | Reconciliation, injection, authorized downloads |
| UI | Amplify and demo/guest access | Account portal, cyberpunk design, schema and rule studios, SES controls | Browser journeys from registration to logout |
| Delivery | Manual registry and separate web stack in US East | Mumbai only, native bootstrap and unified stack, main-only OIDC | Offline deployment simulation, static lint and workflow checks |

Historical files remain beside the new handover. Recheck SHA-256 before recovery.

- DataGuard_AI_Final.zip · ed3410e9ce0f2bf5387ff379737a43e2ccdb90883b64a423b32578a97fa6cce9
- DataGuard_AI_Lambda_amd64.tar.gz · 5a503dcd4659310ac2ce96c5ce1eeb940082c1219993d678864fd37c7965e6e1
- DataGuard_AI_Verification.txt · 90aa83454b1cf2256936d1e6a25e6ce72aa9a722e5fb2880fa1229926e265c43
