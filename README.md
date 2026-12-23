# MITMA LAB DZ

**A defensive network-security research and engineering project** focused on identifying, correlating, and helping investigate Man-in-the-Middle (MITM) risks.

> **Status:** Early development scaffold with an experimental explainable anomaly-scoring prototype. This repository does not yet provide production network monitoring, packet interception, or automatic network countermeasures.

## Mission

Build a privacy-conscious, explainable platform that helps authorized network owners detect suspicious network identity changes and related indicators, preserve trustworthy evidence, and make controlled response decisions.

## Defensive scope

The research programme covers ten related threat families:

1. ARP spoofing / ARP cache poisoning
2. Rogue DHCP services
3. DNS spoofing and cache poisoning
4. LLMNR, NBT-NS, and mDNS poisoning
5. Evil-twin and rogue Wi-Fi access points
6. TLS downgrade and certificate-validation failures
7. SMB authentication relay
8. BGP route hijacking and route leaks
9. Unauthorized traffic capture and exposure
10. Session-token theft and session hijacking

These are related but not all direct MITRE ATT&CK T1557 sub-techniques.

## MITM detection coverage

A defensive coverage catalogue tracks ten related threat families. All ten currently have synthetic metadata prototypes for engineering tests; none has field-validated detection. Real telemetry integration remains pending authorization and independent evaluation. This is a research roadmap, not a claim that all ten are detected today. See [MITM threat-family coverage](docs/AI_DETECTION_ENGINE.md#mitm-threat-family-coverage-catalogue).

## Design principles

- **Defensive by design:** authorized assets and networks only.
- **Offline-first:** analysis should remain useful when external connectivity is unavailable.
- **Explainable detection:** findings should include reasons and data-quality limitations.
- **Separate confidence and risk:** confidence in a finding is not the same as its potential impact.
- **Privacy by design:** do not collect passwords, session tokens, private keys, or unnecessary payload content.
- **Human-governed response:** high-impact actions require explicit authorization.
- **Forensic integrity:** evidence handling must record provenance and integrity checks.

## Repository layout

```text
backend/       Python API and defensive analysis core
docs/          Architecture, scope, and security notes
.github/       Continuous integration
```

## Quick start

Requirements: Python 3.11 or newer.

```bash
python -m venv .venv
# Windows PowerShell:
.venv\\Scripts\\Activate.ps1
# Linux/macOS:
source .venv/bin/activate

python -m pip install -r backend/requirements.txt
uvicorn app.main:app --app-dir backend --reload
```

Open the interactive API documentation at `http://127.0.0.1:8000/docs`.

Run tests:

```bash
python -m pip install pytest httpx
pytest -q backend/tests
```

## Current API

- `GET /health` — service health.
- `POST /api/v1/analysis/preview` — evaluates a synthetic, non-operational indicator record using transparent demonstration rules.
- `POST /api/v1/ai/analyze-synthetic` — experimental explainable anomaly scoring for a bounded synthetic feature summary. Returns a score, evidence-quality confidence, an itemized score breakdown, reasons, and limitations. It does not inspect live network traffic.
- `GET /api/v1/ai/evaluation-synthetic` — returns reproducible global, per-scenario, and six-point threshold-sweep metrics for 100 built-in synthetic samples only.
- `GET /api/v1/ai/research-model` — publishes the defensive research model card: implemented offline logistic-regression baseline, its four allow-listed metadata inputs, dataset admission gates, and explicit non-operational status. It does not load or claim to provide a trained field model.

### AI engine status

The first AI-oriented component is `backend/app/ai_engine.py`. Version 0.5 includes per-scenario and threshold-sensitivity synthetic benchmark diagnostics; the original scorer remains a deterministic weighted anomaly scorer. A separate dependency-free logistic-regression training component now exists for governed labelled metadata, but it has only been exercised with small software-test fixtures and is **not a field-trained or validated operational model**. Real-world dataset authorization, labelling, and governance are prerequisites for training; see [AI Dataset Governance](docs/AI_DATASET_GOVERNANCE.md). The loader accepts only the privacy-minimized schema and is not a network collector. An offline JSONL/CSV governed-dataset loader, leakage-resistant splits, dataset-quality audits, a fail-closed release evidence gate, deterministic metadata-only training-run fingerprints, a fail-closed metadata-only model registry, independent-review state transitions, artifact digest tracking, and a train-only logistic-regression research baseline with separate validation/holdout evaluation are now implemented; none of these claims that a learned model has been trained. It is deliberately limited to synthetic inputs and fails closed when source authorization or baseline quality is insufficient. Its score is a review-priority signal, not an attack probability.

See [AI Detection Engine — Prototype v0.5](docs/AI_DETECTION_ENGINE.md) for the formula, auditable score breakdown, thresholds, validation boundaries, and next research steps.

## Development roadmap

1. Establish validated schemas, tests, and safe synthetic fixtures. (In progress.)
2. Add authenticated sensor identity and tenant isolation. (Authorization policy helper, salted credential verification, tenant-scoped credential storage, explicit asset/event-family grants, database-backed principal construction, audited lifecycle operations, migrations, and tests added; HTTP endpoints and secure provisioning remain out of scope.)
3. Add event persistence, migrations, and idempotent ingestion. (Tenant-scoped SQLAlchemy models, PostgreSQL/SQLite engine factory, initial Alembic migration, and a metadata-only ingestion service with tests added; CI and PostgreSQL integration remain unverified; no public ingestion route is enabled.)
4. Build explainable detection engines. (Synthetic anomaly-scoring baseline, explainable score breakdown, per-scenario evaluation, and threshold sensitivity checks added; authorized dataset governance, calibration, drift analysis, and a separately evaluated trained model remain future work.)
5. Add evidence provenance, access controls, and audit trails.
6. Add administrator identity and RBAC. (Tenant-scoped admin records, role allowlist, custom permission grants, audit linkage, deny-by-default authorization, external OIDC subject mapping after trusted token validation, guarded sensor lifecycle operations with admin-attributed audit records, tenant-scoped audit history queries, administrator activation/deactivation and allowlisted custom permission grant/revocation services with audit attribution, hashed server-side session records with idle/absolute expiry and revocation, migrations, and tests added; OIDC token validation, cookie/CSRF middleware, and admin HTTP routes remain out of scope; the integration contract and release gates are documented in [Administrator OIDC Integration Plan](docs/ADMIN_OIDC_INTEGRATION.md) and [CSRF Protection](docs/CSRF_PROTECTION.md).)
7. Add analyst dashboard and controlled response workflows.

## Safety and responsible use

Use this project only for defensive research and systems/networks for which you have explicit authorization. The initial version deliberately excludes packet interception, credential collection, exploit execution, stealth, and automatic disruptive actions. Synthetic test data is preferred.

See [Security Policy](SECURITY.md), [Architecture](docs/ARCHITECTURE.md), [Research Scope](docs/RESEARCH_SCOPE.md), [Database Configuration](docs/DATABASE_CONFIGURATION.md), [Migration Guide](backend/migrations/README.md), [Event Ingestion Design](docs/EVENT_INGESTION.md), [Sensor Authentication Design](docs/SENSOR_AUTHENTICATION.md), [Sensor Lifecycle Design](docs/SENSOR_LIFECYCLE.md), [Administrator Security & RBAC](docs/ADMIN_SECURITY_RBAC.md), [Administrator Session Security Design](docs/ADMIN_SESSION_SECURITY.md), and [AI Detection Engine](docs/AI_DETECTION_ENGINE.md).

## Language

Project documentation will progressively be available in Arabic, French, and English.

- **OIDC transaction primitives:** short-lived state/nonce digests, encrypted nonce and PKCE verifier, browser binding, one-time state consumption, and PKCE S256 support. See [OIDC integration plan](docs/ADMIN_OIDC_INTEGRATION.md).
- **OIDC provider configuration validation:** strict HTTPS issuer/callback checks and exact post-login redirect allowlisting. This is configuration validation, not token validation.
- **OIDC post-verification claim checks:** issuer, subject, audience/authorized-party, time claims, and nonce checks that run only after a vetted relying-party library verifies the token signature. No token parsing or signature verification is implemented by this helper.
- **Authlib OIDC client registration:** a configured relying-party client can be constructed from trusted deployment settings. This does not enable login routes or browser sessions; see the OIDC integration plan for the required server-side transaction/session adapter.
- **Server-side OIDC authorization URL adapter:** builds the authorization URL using the persisted state, nonce, and PKCE S256 challenge; validates the provider endpoint and exact security parameters without using browser session storage.
- **OIDC callback parameter parser:** rejects duplicate/malformed callback parameters and validates an optional response issuer before the server-side state/browser-binding checks.
- **Authlib OIDC callback verification adapter:** performs a route-free authorization-code exchange with the server-side PKCE verifier, exact discovery-issuer checks, HTTPS endpoint validation, advertised PKCE/client-auth capability checks, a strict signing-algorithm allowlist, and Authlib ID-token verification. It returns only a verified issuer/subject identity; browser routes, cookie wiring, session issuance, and CSRF middleware are not enabled.
- **OIDC verified identity resolution:** post-verification claims are checked before resolving an active administrator by exact issuer/subject within the selected tenant. This adapter accepts only claims already verified by Authlib or another maintained relying-party library; it does not implement token verification or login routes.


- Unified offline research evaluation report: combines validation and paired holdout metrics with manifest fingerprints; aggregate-only and explicitly not operationally validated.

- Deterministic JSON research-report export with SHA-256 integrity verification (checksum only, not a digital signature).


- Persistent AI research experiment history: verified aggregate-only storage,
  append-only database controls, same-holdout comparison, and bounded
  newest-first pagination that re-checks report digests on every read. No
  unauthenticated history API is exposed; the research engine remains
  synthetic-fixture based and is not operationally validated.


- Append-only experiment lifecycle audit: experiment creation and its audit
  event are committed or rolled back together. Events contain aggregate report
  references and caller-supplied actor attribution only; authentication and
  HTTP exposure are deliberately not implied.

- End-to-end administrator OIDC callback service: consumes state before provider exchange, verifies identity through the Authlib adapter, and creates a session only for an active pre-provisioned tenant administrator. It remains route-free pending HTTP boundary review.
- Fail-closed OIDC runtime configuration: required deployment values, exact redirect and Origin allowlists, HTTPS in staging/production, and secret-safe representations. No live provider secrets are committed.
- Public synthetic research dashboard served at `/`: health, benchmark metrics, per-scenario results, and a synthetic-only explainable analysis form. It is not an admin console.
- Tenant-scoped research audit reader: requires the `audit.read` permission,
  filters events by the authenticated administrator's tenant, and excludes
  historical unscoped events rather than guessing their ownership. No HTTP
  route is enabled.

- Governed offline AI training pipeline: validates reviewed metadata datasets, rejects conflicting or severely imbalanced labels, creates leakage-resistant partitions, and evaluates a logistic-regression baseline against the weighted rule.
- Integrity-checked JSON model artifact: strict non-executable serialization of allow-listed model parameters, schema validation, and SHA-256 tamper detection. Research-only; not approved for production inference.

## AI training (offline research)

From the `backend/` directory, use an explicitly authorized governed metadata file:

```bash
python train_ai.py --input ./authorized-metadata.jsonl --format jsonl --dataset-id lab-study-01 --output ./research-report.json --model-output ./research-model.json
```

The command creates an aggregate report and a separate JSON model artifact. It does not capture network traffic, inspect payloads, collect credentials, or activate production detection. See [AI Detection Engine](docs/AI_DETECTION_ENGINE.md) for the dataset contract, limitations, and validation rules.

## Dashboard and deployment

- The public synthetic research dashboard is served from `/` by FastAPI.
- Build the non-root container with `docker build -t mitma-lab-dz:local .`.
- Apply database migrations as a separate reviewed release step; the web
  container does not migrate the database automatically.
- See [Deployment Guide](docs/DEPLOYMENT.md) for required environment settings,
  migration order, and post-deployment checks.
