# Exposure Stage 1 acceptance

The probes use Python 3.9+ and its standard library. They contact the service through its HTTP API and reset its data. Run them on a disposable Stage 1 service at a URL the probe process can reach. Use one service and one probe run at a time. Coordinate the run with Planner and Runner so it does not overlap measurements or the official harness.

From the result repository, with the server built and ready according to the stage's RUN.md:

```sh
python -B acceptance/stage-1/probes.py --url http://127.0.0.1:8080 --timed --case core --case load
```

Use a new log file outside the result repository. For local Docker startup and restart evidence, substitute the container name and published port. Create the stopped container using the stage's image with `PORT` set, the port published, storage retained across restart, 2 vCPU, 3 GiB, and no outbound network. Build time is outside the startup timer.

```sh
python -B acceptance/stage-1/probes.py --url http://127.0.0.1:8080 --timed \
  --startup-command 'docker start exposure-s1-acceptance' \
  --case crash-recovery \
  --crash-restart-command 'docker kill --signal KILL exposure-s1-acceptance && docker start exposure-s1-acceptance'
```

Record the actual launch configuration, Git SHA, command, exit code, and PASS or FAIL lines. The crash command must force-stop the process and start it again on the same retained disk. The startup command must start the service and return promptly. Both commands execute in the Runner's shell. The probe prints one result per case and reports the slowest standard and reset/import requests when timed. A nonzero exit means a probe failed. To isolate a case, pass its name once via `--case`.

| Spec | Probe | Observable expectation |
| --- | --- | --- |
| §1 scope and five invariants | `exposure-lifecycle`, `plan-invariants`, `load` | Scans alone change installed software. Open exposures follow the installed version and ranges. Plans respect windows, releases, numeric version order, uniqueness, capacity and required filling. An exposure retains its fix-by day until it closes. |
| §2 delivery, resources and durability | Startup command, `--timed`, `concurrency`, `load`, `crash-recovery` | First healthy response within 60s. Requests complete within 1s or 10s for reset/import. Fifty concurrent requests work. A full-size fleet reaches 20 teams, 300 deployments, 100 packages, 3,000 releases, 600 advisories, 30 packages per deployment, and 180 days. A forced restart preserves acknowledged state and replies. |
| §3 days, versions, ranges and names | `validation-and-clock`, `exposure-lifecycle`, `risk-boundaries`, `concurrency` | Reject malformed names, versions and ranges. Accept boundary lengths and integer days. The last accepted day is monotone and refusals leave it unchanged. Numeric comparison, inclusive introduction, exclusive fix, disjoint ranges, null bounds, and day modulo seven govern results. |
| §4 runtime, precedence and reset | `reset-and-permissions`, `validation-and-clock`, `token-and-replay` | Health and reset work without credentials. Error bodies use the required envelope. Auth and permission precede path validation, then body validation, replay and stale time precede the dependent state check. Invalid reset preserves state. Valid reset clears state and the day. |
| §5 caller permissions and tokens | `reset-and-permissions`, `token-and-replay`, `transfer`, `crash-recovery` | Enforce the endpoint role matrix and team ownership. Support feed, scanner and team rotation and immediate revocation. Reject conflicting caller fields, unknown teams, and active or retired tokens. Keep replies and former token reservations across rotation, import and restart. |
| §6 releases | `validation-and-clock`, `concurrency`, `transfer` | New releases return the specified records. Duplicate releases fail without advancing the day. A race creates each pair at most once. |
| §7 advisories and flags | `validation-and-clock`, `risk-boundaries`, `exposure-lifecycle`, `transfer` | An advisory can precede its package. Validate range, severity and likelihood bounds. Return the stored advisory and one exploitation flag. Reject duplicate IDs and flags. |
| §8 deployments, scans and changes | `validation-and-clock`, `exposure-lifecycle`, `plan-invariants` | A scan replaces the complete package list and sorts it. Verify last scan day, duplicate or unknown releases, and empty scans. Changes affect only the supplied configuration and take effect in reads, risk and subsequent plans. |
| §9 exposures and pagination | `exposure-lifecycle`, `risk-boundaries`, `load` | Open on publication or scan, keep the opening day through vulnerable-version changes, close when the predicate stops holding, and reopen with a fresh age. Check all severity bands, strict overdue crossing, team and deployment filters, ordering, cursor behavior, default limit and maximum limit. |
| §10 plans | `validation-and-clock`, `token-and-replay`, `plan-invariants`, `concurrency`, `load` | Reject invalid slots. Check zero slots, maximum slots and underfilled plans without prescribing a policy. One plan is created per day even under concurrent requests. A later scan applies upgrades. |
| §11 risk and loss | `exposure-lifecycle`, `risk-boundaries`, `load` | Check exact counts and integer weights with criticality, exploitation and overdue multipliers. Advisory likelihood has no effect on stage 1 risk. |
| §12 retries | `token-and-replay`, `concurrency`, `transfer`, `crash-recovery` | Enforce key length and caller scope, compare body and path, preserve success and refusal responses before stale time, and replay after rotation, export/import and forced restart. Identical races share one result. Different bodies using one key conflict. |
| §13 state transfer | `transfer` | Export an opaque JSON document and import it after replacing the live state. Restore observable data, token history, day, plans and retries. A bad import preserves the previous state. |
| §14 starting policy | `plan-invariants`, `load` | Check the required plan rules across different legal outputs. Planner's quarter measurements cover baseline and policy loss. |

Runner records Docker build/start, isolation, the runtime CPU/memory and network configuration, and official harness results. The crash case samples durability immediately after an acknowledged mutation and verifies replay of responses for all seven mutation endpoints. Interrupted responses and other crash points remain unverified. Load covers one full-size fleet distribution and one set of concurrent reads. Planner owns quarter loss measurements.
