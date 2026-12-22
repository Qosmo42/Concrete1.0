# Exposure Stage 2 acceptance

Run from the result repository with Python 3.9+. The HTTP cases use the standard library and share the frozen Stage 1 acceptance transport from the same repository. Use disposable services with retained storage and record the exact integrated SHA, commands, exit codes and probe output outside the repository. Run each command after Planner releases the machine. Use new output directories and run one check at a time.

## HTTP and load

Launch the Stage 2 image according to its RUN.md with `PORT`, 2 vCPU, 3 GiB, retained disk and no outbound networking. Use a separate probe process on the same internal Docker network and address the service by its internal IP for timed runs. Mount the entire `acceptance/` directory read-only into a probe container. Substitute the actual reachable URL in all commands.

```sh
python -B acceptance/stage-2/probes.py --url http://127.0.0.1:8082 --timed --case core --case load
```

## Migration and crash recovery

Provide a separate Stage 1 instance built from the approved Stage 1 folder. The migration case seeds that instance over HTTP, exports its actual state, then imports the opaque document into Stage 2. Both services are reset by the probes. The command below assumes the URL is already bound to a stopped container named `exposure-stage2`. Adapt names and ports to the actual services.

```sh
python -B acceptance/stage-2/probes.py \
  --url http://127.0.0.1:8082 --stage1-url http://127.0.0.1:8081 --timed \
  --startup-command 'docker start exposure-stage2' \
  --case migration --case crash-recovery \
  --crash-restart-command 'docker kill --signal KILL exposure-stage2 && docker start exposure-stage2'
```

Run crash recovery from the host shell controlling Docker and keep the service's storage directory mounted throughout. If the internal network has no host route, use separate loopback relays for the two service URLs in this command. Record that route separately from the direct-network timing run. For diagnostic host mode, use a stable URL and stop the exact service process before relaunching with its original database directory, including WAL files. Supply `--stage1-url` to include the forced restart immediately after a real Stage 1 import.

## Browser

Install Chromium and Playwright into the probe environment before the offline run. For a WSL probe environment with a virtualenv already active:

```sh
python -m pip install playwright
python -m playwright install chromium
python -B acceptance/stage-2/probes.py --url http://127.0.0.1:8082 --case dashboard
```

If Chromium lacks system libraries, install them in the probe environment with Playwright's `install-deps chromium` command. An existing compatible Chromium binary can be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. The browser service uses the same Stage 2 URL as the test setup calls. It can use the Runner's loopback relay when the Docker internal network is unreachable from its host. Record the browser version and route. The dashboard probe blocks and records off-origin traffic and runs the actual page in headless Chromium.

## Coverage and expected outcomes

| Requirement | Cases | Observable expectation |
| --- | --- | --- |
| Stage 1 §§1–2 and 10, updated plan rules | `aliases-and-yanks`, `plan-cases`, `races`, `load`, `--timed`, `--startup-command` | Latest scans govern installed software and exposures. Check windows, released newer versions, one assignment per deployment/package, shared slots by equivalent version, individual plain slots, and required filling. Crash and startup check the retained service and the 60s readiness limit. |
| Stage 1 §§3–5, inherited runtime | `inherited-and-auth`, `invalid-versions`, `aliases-and-yanks`, `risk-boundaries`, `races` | Verify invalid fields and numeric inputs, error format, auth/permission/path/body/key/clock/state order, caller permissions, hidden teams, reset atomicity and stale days. Token rotation retains caller-scope responses and reserves past tokens. |
| Stage 1 §§6–8, updated release/advisory/scan records | `aliases-and-yanks`, `version-order`, `invalid-versions`, `inherited-and-auth` | Check default plain, coexistence and sorting, equivalent releases, package identity, original release/range/scan spelling, unknown releases, duplicate scan packages, eligibility changes, and the advisory flag. |
| Stage 1 §§9 and 11, updated exposure records | `aliases-and-yanks`, `risk-boundaries`, `load`, `dashboard` | Check ecosystem and team visibility, exact version text, cursor filtering and boundaries, severity deadlines, strict overdue transitions and risk arithmetic, including concurrent snapshots. |
| Stage 1 §§12–13, updated retries and transfer | `inherited-and-auth`, `aliases-and-yanks`, `plan-cases`, `races`, `migration`, `crash-recovery` | Same-body replay and conflict semantics, first refusals, post-rotation and stale replay, race isolation, import validation, restart durability and portable state. |
| Ecosystems | `aliases-and-yanks`, `invalid-versions`, `load` | Same names can coexist across ecosystems, missing ecosystems mean plain, every new package record carries ecosystem, package sorting and exposure filtering match the spec. |
| Versions | `version-order`, `invalid-versions`, `aliases-and-yanks`, `plan-cases` | Check plain numeric order, wren prerelease rules and metadata aliases, heron suffix/epoch/padding order, crane epoch/parts/revision/zero rules, original spelling, illegal grammars, 64-character limit and equal range bounds. |
| Grouped plans | `plan-cases`, `races`, `load` | An underfilled fixture forces three heron upgrades sharing one slot. Saturation, duplicate plans, cross-ecosystem identities, plain slots and 1,000 grouped slots are checked without prescribing a policy. |
| Yanks | `aliases-and-yanks`, `plan-cases`, `crash-recovery` | Alias request replies with released spelling, unknown and already-yanked refusals, no plans to yanked releases, successful scans of yanked versions, and durable yank replay. |
| Freezes | `plan-cases`, `crash-recovery` | Enforce own-team and ops access, idempotency, day validation, overlap, inclusive boundaries, windows, and retained exclusions after restart. |
| Upgrades from Stage 1 | `migration`, `crash-recovery` with `--stage1-url` | Import actual Stage 1 state as plain, preserve exact historic response bodies and statuses including old plans and refusals, and continue with new Stage 2 requests. Re-export and re-import retain legacy replies. |
| Dashboard | `dashboard` | Public page, empty pre-auth view, correct bad-token and wrong-role errors, five summary values, ecosystem selector/filter, first 50 rows in order, exact row text and state precedence, refresh/update and clearing of previously authorized data when a token is rejected. |
| Resource limits | `--timed`, `--startup-command`, `races`, `load`, `crash-recovery` | One-second request limit and ten-second reset/import limit, 50 simultaneous requests, 20 teams, 300 deployments, 100 package identities, 3,000 releases, 600 advisories, 30 packages per deployment, 180 days of data, 54,000 open exposures and restart at multiple acknowledged points. |
| Planner baseline and score | Planner's paired runs | Quarter loss and starting-policy parity use Planner evidence. Acceptance checks legal plan invariants across policies. |

Runner supplies build, CPU/memory, network isolation and official-check evidence. The crash probe samples the latest acknowledged refusal, plan and imports. Crash points inside transactions and partially transmitted responses remain unverified. The browser probe verifies the specified controls and presentation fields at Chromium's default viewport. Load uses one full-size fleet distribution.
