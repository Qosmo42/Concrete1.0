# Sensor Identity and Enrollment Design

## Status

Design specification only. No sensor enrollment endpoint, token issuance,
credential storage, or live ingestion route is implemented yet.

## Trust model

A sensor is an explicitly registered software or appliance identity belonging
to one organization (tenant). A sensor-provided JSON field must never be used
to choose its tenant or grant access.

The platform must derive the following from a successfully verified credential:
- sensor identity;
- tenant identity;
- permitted event families and asset scope;
- credential status and expiry.

The request body is data, not proof of identity.

## Enrollment lifecycle

1. An authorized tenant administrator requests enrollment.
2. The platform creates a pending sensor record with a narrow scope.
3. A high-entropy, one-time enrollment secret is delivered through a protected
   channel; it is never placed in source control or ordinary application logs.
4. The sensor proves possession during enrollment.
5. The platform activates the sensor and records the issuing administrator,
   time, scope, and policy version.
6. Credentials can be rotated, suspended, or revoked. Revocation takes effect
   before further events are accepted.

This lifecycle is a future design, not an implemented workflow.

## Credential handling requirements

- Use TLS for transport and protect credentials at rest.
- Never store or log a reusable plaintext sensor secret.
- Use a vetted password/secret-storage construction appropriate for
  high-entropy credentials; do not rely on an unkeyed fast hash alone.
- Keep signing/encryption keys outside the repository in a managed secret
  store or protected deployment environment.
- Support expiry, rotation, revocation, and incident-driven invalidation.
- Apply rate limits and generic authentication failures.
- Never put secrets in URLs, telemetry, exception messages, or test fixtures.

## Authorization boundaries

- Tenant ID is derived from verified server-side identity, never from a
  caller-controlled field.
- A sensor may report only registered assets and approved event families.
- Every database query and object lookup must be tenant-scoped.
- Administrative enrollment and credential rotation require explicit
  authorization and audit records.
- Sensor credentials must not grant analyst dashboard access.

## Safe implementation gates

Before enabling live ingestion, tests must demonstrate:
- missing, invalid, expired, and revoked credentials are rejected;
- one tenant cannot read or write another tenant's records;
- sensor scope is enforced server-side;
- rotation invalidates the prior credential;
- secrets never appear in logs or API responses;
- request size and request rate limits are enforced.

## Current limitation

The repository currently has no live sensor ingestion endpoint. This document
must not be interpreted as evidence that authentication or tenant isolation
is already operational.
