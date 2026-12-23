# Sensor Lifecycle Management

## Implemented service operations

`backend/app/sensor_lifecycle.py` provides transaction-scoped administrative
operations:

- activate or deactivate a sensor and its non-revoked credentials;
- rotate a credential by revoking the selected old credential and staging a
  replacement verifier;
- revoke one credential without affecting other credentials or the sensor;
- write a minimal audit record for each successful operation.

The functions are scoped by both tenant ID and sensor ID. They return no secret
material, store no presented secret, and never commit the caller's transaction.
The caller must commit or roll back the complete operation.

## Rotation behavior

A rotation stages the new salted verifier and revokes the old credential in
one transaction. If any later step fails, the caller must roll back so the old
credential remains valid and the replacement is not partially installed.
The new secret must be supplied by a secure provisioning workflow outside this
repository; it must not be printed, logged, or included in audit metadata.

## Audit data

Audit entries record the action, target identifier, outcome, and timestamp.
They deliberately omit secrets, hashes, salts, and credential contents.
The current scaffold uses a generic administrator actor label; a production
admin identity and authorization check must be supplied by a trusted admin
authentication boundary before exposing these functions through an API.

## Not production-ready

No public administrative endpoint or enrollment route is enabled. Before
deployment, add strong administrator authentication, role-based authorization,
CSRF protection where relevant, rate limiting, secure secret delivery, HTTPS,
database-backed integration tests, and a reviewed operational recovery plan.
