# Stage 4 acceptance

Run from the result repository with Python 3.9 or later and the entire `acceptance/` tree available. The probes use the public HTTP contract and frozen helpers from previous stages. They reset the supplied services. Give each stage a distinct disposable service and disk.

## Runner commands

Use the exact integrated SHA after Planner releases the machine. Start the Stage 4 image with 2 vCPU, 3 GiB, a retained disk, and no outbound network access. Run the timed API probes from its direct internal network.

```sh
python -B acceptance/stage-4/probes.py --url "$S4" --timed --case core --case load
python -B acceptance/stage-4/probes.py --url "$S4" --timed --case migration --case crash-recovery \
  --stage1-url "$S1" --stage2-url "$S2" --stage3-url "$S3" \
  --crash-restart-command "$RESTART_S4"
python -B acceptance/stage-4/probes.py --url "$S4_BROWSER" --case dashboard
```

`RESTART_S4` must force-stop only the disposable Stage 4 service and start it again at the same URL with the same disk. Each invocation must return control so the probe can poll health. Add `--startup-command "$START_S4"` to time a cold launch, including the command, against the 60-second deadline. Run startup and timed checks in the exclusive Runner window.

The dashboard case requires Python Playwright and Chromium in the probe environment. Install them before running in a network-restricted environment. To use an existing Chromium executable, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. The browser URL can use a local relay when the probe environment cannot directly reach the internal network.

## Evidence map

| Case | Contract and expected evidence |
|---|---|
| `inherited-and-auth` | Roles, token rotation, body validation and error precedence, idempotency and stale time. |
| `aliases-and-yanks`, `version-order`, `invalid-versions` | Ecosystem and version grammar, ordering, alias identity, original scan spelling, package sort, release and yank rules, filter validation. |
| `risk-boundaries`, `plan-cases` | Severity bands, exploited and overdue weights, exposure open/close, plan capacity, shared and plain slots, windows, freezes, yanks and retry identity. |
| `requirements`, `reachability`, `simultaneous` | Requirement shape, alias bounds, multiple roots, cycles and disconnected graph paths, both edge directions, frozen deployments, and legal simultaneous additions. |
| `histories`, `history-errors`, `historical-race` | End-of-day deployment and exposure records, historical weights, pagination, team scope, day validation, and same-day concurrency. |
| `revisions` | Full advisory and exposure records, amendment and withdrawal permissions/shape/keys, severity changing due without reopening, range changes closing and reopening on one day, since validation and pre-publication refusal, retroactive flag under both historical views, withdrawn refusals and exact retry status/body. |
| `scans-and-knowledge`, `late-scan-race` | Fourteen-day acceptance, fifteen-day refusal, monotone clock, same-effective-day order, past packages/via/opened day and protection of later scans. Independent known cutoffs cover gaps and before/after the first higher-day request. Also tests response validation, team visibility, filters/cursor and fifty in-flight reads and same-key writes. |
| `acceptances` | Deployment ownership, missing/non-exposed advisories, validation, exact replay of refusals and successes, caller-specific keys, overlapping intervals, inclusive expiry, pair identity across close/reopen, and exploited counts during zero risk. |
| `failed-and-simultaneous` | Enumerates allowed additions in a small two-package cycle. Checks no partial sets, shared-cost saturation and spare-slot obligations for unaccepted risk, including a required accepted dependency and an expired acceptance. Withheld scans model failed upgrades. A subsequent scan changes the plan and replays preserve the original. |
| `migration` | Real Stage 1, 2 and 3 exports, prior responses including refusals, Stage 3 response bytes, original version and graph, native Stage 4 round trip, Stage 3 scan and knowledge floors, and an inherited Stage 2 history floor through Stage 3. |
| `crash-recovery` | Force-stop after acknowledged refusal, late scans and withdrawal, plus restart after restored export. Historical cutoff, latest corrected history, acceptances and responses survive. Invalid import leaves state intact. |
| `load` | 20 teams, 300 deployments, 100 packages, 3,000 releases, 600 advisories, 30 packages per deployment, days 0–179 and 54,000 exposures. Checks a 1,000-slot plan and simultaneous reads, including historical knowledge before and after a late scan. |
| `dashboard` | Offline browser asset loading, initial hidden fleet, rejected tokens, summary fields, filtering/order, first 50 rows, refresh, and stale data clearing. |

Validation failures with the same prescribed status and error code have no separately observable ordering. The suite checks precedence where responses differ. Transfer contents are opaque and exchanged through the API. It verifies preserved behavior and compares wire replies from Stage 3 without interpreting the export format.

Capture per-case results, slowest standard and transfer requests, cold startup, crash points, and the exact SHA in the Runner evidence summary. The timed client enforces 1 second per standard request and 10 seconds per reset/import. CPU, memory, retained disk, network isolation and the official isolated suite are verified by Runner.
