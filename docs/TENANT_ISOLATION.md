# Tenant Isolation and Sensor Authorization

## Status

The repository contains a pure authorization policy helper and synthetic unit tests. There is no credential verifier, tenant database, enrollment API, or live event ingestion endpoint yet.

## Security rule

Tenant identity must come from verified server-side authentication context. Never accept a tenant identifier from a request body as proof of ownership. A sensor principal is scoped to one tenant, registered assets, permitted event families, and an active or inactive state.

## Authorization sequence

1. Verify the presented credential using a dedicated authentication component.
2. Resolve the sensor record from trusted server-side storage.
3. Construct the principal from that verified record, not request fields.
4. Validate the event envelope.
5. Check tenant, asset, event-family, and active-state constraints.
6. Only then may a future ingestion service persist the event.
7. Record a minimal audit outcome without logging secrets or payloads.

## Database requirements

- Use tenant-scoped primary and foreign-key relationships.
- Include tenant identity in uniqueness constraints where appropriate.
- Apply tenant filters to every read, update, and delete path.
- Consider PostgreSQL row-level security as defense in depth.
- Test cross-tenant access for every resource type.
- Use migrations and review schema changes.
- Never rely on a user-interface filter to enforce isolation.

## Fail-closed behavior

Unknown or inactive sensors, mismatched tenants, unregistered assets, disallowed event families, and missing identity context must be rejected.

## Implementation limitation

The identity module is a pure policy helper. Its principal must only be created after real credential verification is implemented. It is not connected to an HTTP endpoint.
