# Data model

UDMSR uses a self-contained SQLite schema. The physical schema version is `PRAGMA user_version=1`. The dataset revision is `repository.revision`; the package version is independent. See the [DDL](../sql/schema.sql) for keys, checks and indexes.

```mermaid
erDiagram
    ENGINES ||--o{ VERSIONS : identifies
    ENGINES ||--o{ AFFILIATIONS : has
    ORGANIZATIONS ||--o{ AFFILIATIONS : participates
    VERSIONS ||--|{ VERSION_EVIDENCE : supported_by
    VERSIONS ||--o{ FEATURES : describes
    FEATURES ||--o| BINDINGS : classified_as
    CONCEPTS ||--o{ BINDINGS : groups
    FEATURES ||--o| INTEGER_DOMAINS : bounds
    FEATURES ||--o| TEXT_CONTRACTS : requires
    FEATURES ||--o{ MAPPINGS : source
    FEATURES ||--o{ MAPPINGS : destination
    MAPPINGS ||--|{ RULE_EVIDENCE : justified_by
    SOURCES ||--o{ RULE_EVIDENCE : supplies
    MAPPINGS ||--o{ CHECKS : tested_by
```

## 1. Engine identity and history

`engines.id` identifies a specific directory entry. The 1,238 entries have 1,227 distinct case-sensitive names. Do not infer identity from a shared name, brand or owner. `affiliations.role` separates reported vendors, developers, and repository namespaces. A project hosted by an organization need not be owned by it.

| Scope | Meaning |
| --- | --- |
| family | A release line, such as MySQL 8.4 |
| release | A specific published release or a release claim with its own provenance |
| build | A build identifier, such as SQL Server 16.0.1220.3 |
| reference | General, unversioned reference material |
| service | A service without a pinned public release number |

There are 1,843 family/release/build records and 13 general scopes. Count distinct version IDs rather than rows in `releases`, which preserves multiple attestations. A NULL date means unknown. The 14,197 Git tags are separate observations in `release_tags`, not proof of publication.

## 2. Native features

The unit of `features` is a source-backed record. Its uniqueness key includes version, kind, name, variant and source. A signature, source-level declaration and observed result may therefore coexist. The JSON object in `details` varies by source. For example, PostgreSQL's `prorettype` is an internal result type, not the SQL spelling of every alias. An absent field is unknown, not false.

| View | Use |
| --- | --- |
| `directory` | Names, reported origin, number of versions, Git tags and profile counts |
| `releases` | Native labels, dates, evidence grade, locator and selection criteria |
| `inventory` | Feature, scope, details and source in one row |
| `version_coverage` | Counts by kind for each scope, including those without facts |

Version coverage: **12** scopes sample all six areas, **23** are partial and **1,821** have no profile. The six areas are types, variables, encodings, properties (including limits, parameters and capabilities), constraints and functions. A single fact is sufficient to count an area as sampled. These indicators never claim full coverage.

## 3. Semantic links

Directional mappings reference concrete source and destination feature IDs. The feature IDs resolve the engine and scope. Conditions, risks, potential loss, alternatives and evidence are mandatory. Inspect the [mapping policy](MAPPINGS.md) before interpreting a result.

| View | Interpretation |
| --- | --- |
| `rules` | Endpoints, decision basis, review criteria and source IDs |
| `rule_review` | Rules with the strongest available test scope; a failed test takes precedence |
| `rule_sources` | Per-rule evidence chain including the decision policy |
| `candidates` | Same-concept research leads only; excludes already mapped feature pairs |
| `pair_coverage` | Computed cross-engine directions and their status. Filters by ID avoid homonym ambiguity. |

Across 1,531,406 possible directions between different directory entries, 380 have one or more review rules and 1,531,026 are unmapped. A direction is not an exhaustive type matrix. The cross-engine view excludes within-engine rules, such as a change of encoding within MySQL.
