# Defensive Event Model

## Purpose

Define a small, validated event envelope for defensive analysis. The model
records metadata and observed state changes; it is not a packet-capture format.

## Fields

| Field | Meaning | Constraint |
|---|---|---|
| event_id | Unique event identifier | UUID |
| event_family | Approved defensive event category | Fixed allowlist |
| asset_ref | Registered asset reference | 1–64 safe characters |
| observed_at | Sensor observation time | Timezone required |
| sequence_number | Sensor-local ordering hint | Non-negative bounded integer |
| change_observed | Whether a relevant change was observed | Boolean |
| trusted_baseline_available | Whether a trusted comparison baseline exists | Boolean |

The server must add its own receipt timestamp after authentication. Sensor
timestamps are useful evidence but are not trusted as server time.

## Excluded data

Do not submit or persist:
- passwords, API keys, private keys, cookies, or session tokens;
- packet payloads or message bodies;
- personal data not required for the defensive purpose;
- arbitrary command strings or executable content;
- caller-selected tenant or authorization claims.

## Validation and processing rules

1. Reject unknown fields.
2. Reject event families outside the explicit allowlist.
3. Require timezone-aware timestamps and apply a documented clock-skew policy
   when ingestion is implemented.
4. Enforce HTTP body-size limits before parsing.
5. Derive tenant and sensor identity from verified authentication context.
6. Verify that the sensor is authorized for the referenced asset and event family.
7. Make retries idempotent using tenant-scoped event identifiers.
8. Preserve the original observation and server receipt times separately.
9. Treat missing baselines and missing telemetry as uncertainty, not proof of safety.
10. Record validation failures without copying sensitive request contents into logs.

## Current implementation status

The backend app event schemas define strict Pydantic models and tests for
synthetic records. They do not provide persistence, authentication, tenant
isolation, or an ingestion API. The existing preview endpoint remains the only
analysis endpoint and accepts synthetic indicators only.
