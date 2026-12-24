# Local benchmark

PostgreSQL 19 on Windows, seed 42, 100,000 orders and 199,642 order items. The initial ETL transaction on the local service processed 502,707 input rows in 19.516 seconds including validation, staging and audit finalization. Six rows entered quarantine.

The following observations came from single EXPLAIN (ANALYZE, BUFFERS) executions on an isolated database loaded with the same dataset. Times are server execution times and exclude planning. Cache state and concurrent activity were uncontrolled.

| Lookup | Rows returned | Without secondary index | With secondary index |
|---|---:|---:|---:|
| Orders for customer 17 | 11 | 5.920 ms, sequential scan | 0.735 ms, bitmap heap scan |
| Lines for order 425 | 2 | 14.332 ms, sequential scan | 0.102 ms, index scan |

Run database/benchmark.sql with psql on a disposable loaded database. The script temporarily drops and rebuilds the two indexes in one transaction and rolls it back. Index operations acquire table locks.
