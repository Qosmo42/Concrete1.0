# Initial Architecture

## System context

MITMA LAB DZ is planned as a defensive platform with a clear separation between telemetry collection, validation, analysis, evidence management, identity, and response governance.

```text
Authorized network sensors
        |
        v
Authenticated ingestion gateway
        |
        v
Schema validation + privacy filtering
        |
        v
Event normalization and correlation
        |
        +------> Evidence and audit services
        |
        v
Explainable detection engines
        |
        v
Risk assessment (separate from confidence)
        |
        v
Analyst review and policy evaluation
        |
        v
Human-approved response workflow
```

The diagram is a target architecture, not a statement that these services are already implemented.

## Current implementation

The first scaffold contains:
- FastAPI application and health endpoint.
- Strict Pydantic schema for a small set of synthetic indicators.
- A separate defensive event envelope with an allowlisted event family, UUID event ID, bounded asset reference, timezone-aware observation time, and no arbitrary payload field.
- Transparent demonstration rule function.
- Tests for API behavior and rejection of unexpected fields.

It intentionally has no live sensor ingestion, sensor enrollment, credential handling, database, packet capture, or network response capability. The event envelope is validation-only and does not authenticate a source.

## Planned trust boundaries

1. Sensor-to-platform: authenticated sensor identity; tenant identity must be derived from verified credentials, not trusted from request JSON.
2. Tenant-to-tenant: all database access must be tenant-scoped and tested.
3. Analyst-to-evidence: role-based access, immutable audit trail, and provenance.
4. Detection-to-response: detections cannot directly trigger disruptive actions.
5. External integrations: explicit scopes, minimal permissions, and revocable credentials.

## Design constraints

- Use separate confidence and risk dimensions.
- Treat missing telemetry and missing baselines as uncertainty, not as evidence of safety.
- Use idempotent event identifiers and server-generated receipt timestamps.
- Apply event-family-specific schemas and payload size limits.
- Never persist passwords, private keys, or session tokens.
- Use database migrations rather than runtime schema creation in production.
- Require human approval for high-impact response actions.
