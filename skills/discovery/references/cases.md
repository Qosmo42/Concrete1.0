# Choosing a test that can change the decision

## Exact dashboard counts

Replay every edit, rebuild only the affected partition, or maintain a count
using the previous state of each key. The last approach needs increasing versions
per key and a persistent record of deletions. Deliver delete v2 before create v1.
If the result becomes one, the proposed optimization resurrects stale data.
If version history is unavailable, keep replay or supply a source of truth.
Count memory for deleted keys before recommending this design.

## Bulk reads

Parallel requests overlap waiting. Deduplication eliminates repeated reads.
Batching amortizes request overhead. Compare a repeated-key trace with all unique
keys. Reverse the response order and check every output position. A shared
snapshot and authorization scope are required for coalescing. Include the
batch fill delay if measuring latency.

## Two workers

Assign the longest remaining job to the less busy worker, or enumerate reachable
loads for one worker and take the complement. On 3, 3, 2, 2, 2 the former
finishes in 7 units and the latter in 6. The total load proves 6 optimal.
The set of reachable integer loads can be expensive for large durations.
If both finish together on the actual workload, prefer the simpler scheduler.
