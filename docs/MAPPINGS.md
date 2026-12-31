# Interpreting a mapping

A mapping is a question about one source feature and one target feature. It is not a connector or a migration plan. Reverse mappings require their own evidence. Combining two rules does not establish a third.

## Worked example: two integer domains

1. Resolve the exact versions and type spellings. Compare SQL Server 2022 `tinyint` to MySQL 8.0.43 `TINYINT` and `TINYINT UNSIGNED`.
2. Inspect [Microsoft's range](https://learn.microsoft.com/en-us/sql/t-sql/data-types/int-bigint-smallint-and-tinyint-transact-sql?view=sql-server-ver16) and [MySQL's signed and unsigned ranges](https://dev.mysql.com/doc/refman/8.0/en/integer-types.html).
3. At this snapshot, rule 80 requires the signed target to reject values over 127. Rule 85 contains the full source range. Both are model-only checks.
4. Inspect the transfer path, null handling, overflow behavior and actual bindings before approving a separate implementation.

```sql
SELECT r.id, r.condition_text, r.strategy, r.risk, r.alternative, r.testing,
       c.method, c.samples, c.details
FROM rule_review AS r LEFT JOIN checks AS c ON c.mapping_id = r.id
WHERE r.id IN (80, 85);

SELECT reason, grade, locator, selector FROM rule_sources WHERE mapping_id = 80;
```

## Decisions

| Risk | Review action |
| --- | --- |
| contained | The integer interval fits. Check non-range behavior separately. |
| range-check | Validate each input, reject out-of-domain values and review widening. |
| conditional | Establish all preconditions or use a separately reviewed alternative. |
| lossy | Quantify what would be lost. Preserve an exact representation where required. |
| blocked | Do not use this direct conversion. A version token is not a date. |
| unknown | Collect documentation or experiments; no compatibility conclusion is justified. |

All rules carry `STOP_AND_REVIEW`; `auto_approved` is always zero. The conditions are prose, not an expression language.

## How the rules are produced

- **8,614 integer-domain rules.** Compare closed intervals using Python integers. Bounds are stored as decimal strings for widths up to 256 bits. Do not coerce them to SQLite REAL or compare them lexicographically. The model checks boundary points by converting to a signed or unsigned byte representation and back.
- **588 text contracts.** Each endpoint supplies its own read or write requirements, loss mode and fallback. The [policy table](../inputs/text-contracts.tsv) distinguishes byte strings from Unicode, counts UTF-8 bytes versus UTF-16 code units, and preserves missing, null and empty-string semantics. For example, [Oracle's empty-string behavior](https://docs.oracle.com/en/database/oracle/oracle-database/19/sqlrf/Nulls.html) matters independently of encoding.
- **32 review rules.** Decimal precision, date and time resolution, JSON, character counts, encodings and version tokens have additional conditions.
- **59 legacy rules.** Historic type, constraint, collation, function, index and default-expression mappings retain their original review status. An old claim of exactness is not promoted to approval.

## What tests establish

`integer-model` tests a mathematical range, not a driver. `scalar-roundtrip` and `narrowing-boundary` describe archived samples for specific builds. The latter checks rejection of out-of-range values, not successful transport of every value. Review [the original scalar expressions](../inputs/roundtrips.json). No sample tests bulk loading, CDC, schema migration, concurrency or application-specific invariants.

A semantic binding (for example, two types both classified as TEXT) is only a research lead. The 27,427 candidates are not part of the 9,293 rule count.
