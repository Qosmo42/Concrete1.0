# Defensive Event Ingestion Service

## Current scope

`backend/app/ingestion.py` provides a metadata-only service function. It is
not exposed as an HTTP endpoint and does not authenticate sensors itself.
Callers must supply a `SensorPrincipal` created only after server-side
credential verification.

## Processing contract

1. Parse the strict `DefensiveEventEnvelope` before calling the service.
2. Obtain the principal from a trusted authentication boundary, never from
   request JSON or caller-controlled headers.
3. Derive tenant and sensor IDs exclusively from that principal.
4. Check active status, tenant consistency, asset scope, and event-family scope.
5. Check whether the event ID already exists within that tenant.
6. Stage the minimal event metadata and flush within the caller-owned
   transaction. The caller decides commit or rollback.

## Idempotency and concurrency

The service returns `duplicate` when an earlier event with the same tenant
and external event ID is visible in the current database transaction. The
database unique constraint remains the final concurrency guard. A concurrent
insert can still raise `IntegrityError`; callers must roll back the failed
transaction and then re-check the event key before deciding whether it was a
retry. Do not treat every integrity error as a duplicate.

## Deliberate exclusions

- No unauthenticated public ingestion route.
- No request-body tenant override.
- No packet payload, passwords, cookies, session tokens, or private keys.
- No automatic commit, rollback, migration, or countermeasure.
- No claim that the event is factually true merely because it passed schema
  and authorization checks.

## Tests

`backend/tests/test_ingestion.py` covers accepted metadata, duplicate handling,
asset-scope rejection, inactive sensors, and malformed principal IDs using
an isolated SQLite database with foreign-key enforcement enabled. CI and
PostgreSQL concurrency behavior still require execution and verification.
