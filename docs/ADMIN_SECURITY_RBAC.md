# Administrator Security and RBAC

## Scope

This milestone adds a tenant-scoped administrator record, explicit custom
permission grants, an audit-record reference to an administrator, and a
small deny-by-default authorization policy helper.

## Roles

- `tenant_admin`: user and sensor administration plus event/audit read access.
- `security_analyst`: read-only access to sensors, events, and audit records.
- `read_only`: read-only access to sensors, events, and audit records.
- Unknown roles receive no role permissions.

Custom grants can add only permissions from the fixed application allowlist.
They cannot introduce arbitrary permission names.

## Trust boundary

The `AdminPrincipal` must be built by trusted server code after authenticating
the administrator and loading the administrator's tenant, role, active state,
and custom grants from the database. Never construct it from client-supplied
role or tenant fields.

This milestone does not implement login, password storage, session issuance,
MFA, an identity-provider integration, user provisioning, or admin HTTP routes.
No admin route should be enabled until those controls and route-level
authorization are implemented and reviewed.

## Tenant isolation and audit

Administrator identities and custom permission grants are tenant-scoped.
Composite foreign keys prevent a grant or administrator audit reference from
being attached across tenant boundaries. The new audit reference is nullable
to preserve existing sensor/system audit records.

## Transaction and deployment

Migration `0004_admin_rbac` follows `0003_sensor_scope_grants`.
Apply migrations deliberately in a test database before any deployment.
The migration and authorization tests have not yet been confirmed by CI.

## External identity integration boundary

Administrator records are bound to a tenant membership plus an immutable
external identity pair (`identity_provider`, `subject_id`). The same external
identity may have a separate membership in another tenant. Email is retained
as a contact/display attribute and is not used as the authentication key.

`load_admin_principal` accepts only issuer and subject values supplied by
trusted authentication middleware after full OIDC token validation. It does
not validate tokens itself. Before calling it, the integration must validate
signature against trusted issuer keys, exact issuer, audience, expiry, and
nonce/state as appropriate. Unknown subjects are not auto-provisioned.

## Permission-checked operations and audit attribution

Internal sensor lifecycle operations now accept an optional administrator ID
for audit attribution. The `admin_operations` service is the guarded entry
point: it checks `sensors.manage` before invoking a lifecycle change and
passes the trusted principal's administrator ID into the audit record.
Read-only and inactive administrators are denied before mutation. The caller
still owns transaction commit/rollback.

The lower-level lifecycle functions remain internal service primitives and
must not be exposed directly as HTTP handlers. Any future route must resolve
the principal through the verified identity integration and call the guarded
service only.

## Audit history access

The `admin_audit` query service requires `audit.read`, limits page size to
100 entries, applies tenant filtering in the database query, and orders results
deterministically. It returns a deliberately narrow metadata projection rather
than arbitrary event payloads or the unrestricted JSON metadata column.


## Administrator lifecycle and custom permission management

The internal `admin_management` service supports tenant-scoped activation and
deactivation of another administrator, plus granting and revoking custom
permissions from the fixed `KNOWN_PERMISSIONS` allowlist. Every successful
change records the acting administrator, target administrator, action, and
only the minimal safe metadata in the tenant's audit history.

An administrator cannot deactivate their own account through this service,
which reduces accidental tenant lockout. Inactive actors and actors without
`admin.users.manage` are denied. Cross-tenant targets are not modified.
Repeated requests that would make no change do not create duplicate audit
entries. The caller owns the transaction and must commit or roll back.

These are service-layer functions only: no public admin API, login/session
flow, OIDC token validation, MFA, or self-service account recovery is enabled.
