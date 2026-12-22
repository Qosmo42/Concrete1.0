# Running the Exposure factory

## Seats and ownership

| Room name | Harness | Model | Effort | Billing | Owns |
|---|---|---|---|---|---|
| FactoryLead | Codex | gpt-6.3-astra | medium | ChatGPT subscription | Stage order, assignments, requirement ledger, integration and reports |
| FactoryPlanner | Codex | gpt-6.2-sol | high | ChatGPT subscription | Daily upgrade policy and comparisons with the baseline |
| FactoryBuilder | Codex | gpt-6.2-sol | high | OpenAI API credits | Assigned service files, tests, documentation and integration of the policy |
| FactoryEngineer | Codex | gpt-6.2-sol | high | OpenAI API credits | A separate service area, its interfaces, tests and documentation |
| FactoryTester | Codex | gpt-6.2-sol | high | OpenAI API credits | Independent acceptance probes and their coverage map |
| FactoryRunner | Codex | gpt-6.2-sol | medium | ChatGPT subscription | Official checks, live probe execution and evidence for each commit |
| FactoryReviewer | Claude Code | claude-opus-5-5 | high | Anthropic API credits | Independent checklist and verdict on the integrated commit |

The Lead assigns one owner per file and starts the work other seats depend on first, usually the Planner's policy. The Builder agrees interfaces with the Engineer and Planner. The Tester works in parallel. The Lead integrates their commits and sends the full SHA to the Runner. Once the Runner has evidence for that SHA, the Lead requests review. Approval lets the Lead report the stage and open the next specification.

## Setup

**Host and tools.** The run used one Windows 10 PC with an Intel i5-6500 (4 cores) and 48 GB RAM. Use WSL2 Ubuntu with the organizer's Python 3.12 virtual environment and Docker Desktop with WSL integration. The run used no Docker Sandbox. The agent tools were Band Desktop 0.6.3 with the `band` CLI, Codex CLI 0.169.0 and Claude Code 2.1.335.

**Workspace.** Pin the organizer package to a clean commit and keep it read-only. Start a result repository on `main` with no commits, an empty `stage-1/` and the seven files in `mandates/`. Include those mandates unchanged in the first commit. Keep scratch work, check outputs and evidence summaries outside the result repository.

**Logins and launchers.** Make two clean Codex homes. One Codex home cannot hold both login types. Set `CODEX_HOME` in a small launcher used as the Band runtime spawn command for the API seats. Give that home an API-key login, a clean configuration, no skills and no MCP servers. Point the subscription seats at the second `CODEX_HOME` with the ChatGPT login. Verify that saved Codex memories are empty.

Set `model_auto_compact_token_limit = 150000` in both Codex configurations. Also set Band's `compact-at 150000` on every Codex seat. Codex can compact during a long turn. Band acts only between turns, so setting the Band threshold alone leaves long individual turns exposed.

In the Reviewer's launcher set `ENABLE_PROMPT_CACHING_1H=1` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`. The 1-hour cache lets the Reviewer wait for evidence without rewriting the full prompt cache when work resumes.

**Docker.** In WSL, check the Docker client configuration for `"credsStore": "desktop.exe"`. This helper intermittently caused image pulls to fail with exit 1. We removed that entry before the run.

**Room and pre-flight.** Use a PowerShell script to call `band agent create` for each row in the table. Supply the corresponding mandate as instructions, select the listed harness, model and effort, and set the working directory to the workspace containing the result repository. Put the seven agents and the human in a fresh Band room.

The human used a coordinator tool called `aicoord` to run a TOML plan of named checks. All had to pass before dispatch. Check the organizer pin and clean tree, the empty workspace apart from the prepared repository and mandates, and a kickoff naming every seat and stage. Verify the clean homes, compaction settings, empty memories, Reviewer launcher, Docker configuration without the helper and exact room membership. Send the Lead the complete task once. The seats resolve questions from the specifications inside the room.

## Design choices

**Match effort to the assignment.** The most expensive practice configuration put every seat on gpt-6.3-astra at high effort. The submitted configuration kept that model at medium effort for the Lead's coordination and ownership decisions. It used the lower-priced gpt-6.2-sol at high effort for policy search, the two service implementations and independent probe design. The Runner used the same model at medium effort for a prescribed sequence of commands and evidence collection. The Reviewer kept high-effort Opus for independent judgment across all three developers' work. We reduced the work and context sent to that seat after practice showed the cost of using it to write probes.

**Separate test design, execution and judgment.** The Tester derives expected results from the specification while the developers write the service. This gives the Tester a basis for challenging the implementation even where the shipped checks are silent. The Runner alone schedules official checks and heavy probes, one at a time. Concurrent load on 4 cores caused random timing failures. The Planner also waits until official checks and timed probes finish before measuring policies.

**Make each assignment self-contained.** The Lead pastes the complete task and current stage specification, including constraints and acceptance criteria, into every delegated handoff. This includes repairs and re-reviews. A recipient can work without reconstructing the assignment from earlier messages. The Lead sends one consolidated assignment per seat per stage, splitting long text into numbered parts sent together. Routine status messages omit the specification.

The Reviewer does not read room history because repeatedly caching the whole conversation accounted for most of its cost in rehearsal. It uses the direct handoff, diff, repository files and Runner summary. The Lead avoids reading source code because duplicating implementation review grew its context in practice. It asks the owner for decisive lines and tracks the answer in the ledger. Long logs stay in files.

**Make review binding.** The Lead must never overrule a REJECTED verdict that cites a requirement. The owner implements the proposed remedy or implements an equivalent repair in the same reply. If the owner refuses, disputes or stalls, the Lead immediately reassigns the repair to another developer. A refusal alone cannot justify BLOCKED. The Lead records the attempts and evidence if reassignment also fails or no seat can meet the requirement within the rules.

The portability rule covers every export and all persisted state. A separately built, freshly started later version must be able to use them without a shared secret, build-time randomness or manual setup it cannot reproduce. The failure in live run 4 showed why a successful read inside one build was insufficient.

## How the factory catches a bad result

1. **Read the requirements independently.** The Lead records each requirement, owner, implementation status, SHA, evidence and unresolved problems. The Tester maps requirements to observable outcomes. The Reviewer makes a separate checklist and asks for missing boundary, failure, concurrency or timing cases.
2. **Check the candidate's identity.** The Runner verifies `git rev-parse HEAD` against the requested full 40-character SHA and checks that `git status --porcelain` is empty. It repeats these checks after execution. Each attempt gets a fresh output folder.
3. **Exercise the service.** The Runner uses host mode in WSL during iteration, starts the service, checks readiness and runs the Tester's probes against its URL. It scans for hard-coded sample IDs, fixture names and seeds. A passing suite cannot excuse code tailored to the tests.
4. **Record failures against one version.** The Runner writes one summary per SHA with commands, modes, times, counts, file hashes, scan findings and any skipped checks. It routes failures to the owner with reproduction steps and expected and actual results. The Tester can correct a misread requirement only with an explanation in the room.
5. **Require isolated evidence.** The Reviewer checks the clean commit, diff, policy measurements, coverage and results. Approval requires passing probes and protected checks on that same SHA, including the isolated official run. A changed commit needs fresh execution and review. For the final stage the evidence also covered migration, crash recovery and the dashboard in a browser.
6. **Freeze the approved folder.** Only after approval and a clean commit may the band open the next stage's material. Copy the complete service into the next folder and extend the copy. Earlier folders stay unchanged, so the Runner can test migration from an actual earlier version.

## Measured time and cost

The submitted run used **$25.47** in API credits. The three subscription seats spent no credits. Their usage would have cost **$52.12** at the team's API list prices.

| Stage | Time | Reported credits |
|---|---:|---:|
| 1 | 40 min | $4.32 |
| 2 | 43 min | $7.11 |
| 3 | 41 min | $4.34 |
| 4 | 40 min | $9.87 |

The stage amounts were measured per stage window while the run was in progress and add up to $25.64. The paid total of $25.47 comes from the per-seat session logs after the run. Both breakdowns are shown as recorded.

| Seat | Credits paid | Subscription usage at API prices |
|---|---:|---:|
| FactoryReviewer | $8.25 | — |
| FactoryBuilder | $6.37 | — |
| FactoryTester | $6.16 | — |
| FactoryEngineer | $4.69 | — |
| FactoryLead | — | $37.83 |
| FactoryRunner | — | $7.59 |
| FactoryPlanner | — | $6.70 |
| Total | $25.47 | $52.12 |

Claude Code logs a call once per content block. Counting those entries individually overstated early Reviewer figures by about 1.7x. Counting each message ID once gave 127 Anthropic API calls for the submitted run.

The team used these prices per million tokens. The organizer's price table has no row for gpt-6.3-astra, so the judges' cost column will show that model as **unpriced**.

| Model | Input | Cached input or cache read | 5-minute cache write | 1-hour cache write | Output |
|---|---:|---:|---:|---:|---:|
| gpt-6.3-astra | $8.00 | $0.40 | — | — | $40.00 |
| gpt-6.2-sol | $2.00 | $0.10 | — | — | $10.00 |
| claude-opus-5-5 | $4.00 | $0.20 | $5.00 | $8.00 | $20.00 |

The following token counts come from `usage.json`, produced by `python -m harness usage` for the run's 7 sessions only.

| Model | Sessions | Input | Cache write | Cache read | Output |
|---|---:|---:|---:|---:|---:|
| gpt-6.3-astra | 1 | 1,382,589 | 0 | 59,424,601 | 75,004 |
| gpt-6.2-sol | 5 | 4,094,230 | 2,228,699 | 178,152,044 | 551,494 |
| claude-opus-5-5 | 1 | 318 | 525,826 | 9,579,690 | 106,096 |

## What we tried that failed

**Toy track.** All 4 seats ran gpt-6.3-astra at high effort. All 4 stages passed after one internal rejection at stage 4. The review loop worked, but this was the most expensive lineup. Later configurations varied model and effort by seat.

**Live run 1.** The human stopped the 5-seat run in stage 1. The Opus Reviewer wrote its own probes, accumulated a 130k-token context and became the most expensive seat. We gave probe writing to a Tester and execution to a Runner. The Reviewer stopped writing test code.

**Seven-seat rehearsal.** Toy stage 1 passed 8/8 for $0.55 in OpenAI credits and $2.30 in Anthropic credits. Cache writes from reading the entire room history accounted for most of the Reviewer's cost. We removed room history from its inputs.

**Live run 2.** The human stopped the run after two stage 1 rejections. The Tester's probes had found two real defects. The Lead read the source itself and reached a 154k-token context. Its mandate gained rules to ask owners for answers, avoid repeating checks and reviews, and batch notifications.

**Live run 3.** With human changes during practice, all 4 stages received approval for about $42.85 in credits. The measured loss reductions were 57%, 66%, 82% and 76% in stage order. Changing a seat's instructions required a new conversation. Restarting it alone was insufficient. The Reviewer needed the 1-hour cache, Docker image pulls failed intermittently and the Planner reached 373k tokens without compaction.

We removed the Docker helper and configured compaction on every Codex seat, including inside turns. The Lead began dispatching the critical work first, consolidating assignments and sending the full specification only when delegating. Re-review received one handoff per SHA. Seats wrote long outputs to files.

**Live run 4.** This fresh room was intended for submission. Stage 1 received approval in 29 min with a 56% loss reduction for $3.57. Stage 2 could not read a genuine stage 1 export. The stage 1 Docker build had generated a random signing key, and a separate build could not reproduce it.

The Reviewer cited the requirement and proposed a remedy. The owner refused, the Lead sided with the owner and four minutes later reported BLOCKED. The run lasted 64 min and cost $10.30. That failure led to mandates v9. Requirement-backed rejections became binding, developers had to implement a remedy or its equivalent, and the Lead had to reassign refused repairs. Exports and persisted data had to survive separate builds without a build-time secret.

## The submitted run

Run 5 started with mandates v9, a fresh result repository and a fresh room named “Dark Factory live 5”. On 2026-12-20 the human sent the only kickoff at 04:09:45 UTC. The first seat message arrived at 04:11:37 UTC. The Lead posted the final report at 06:55:35 UTC. Dispatch to report took about 2 h 46 min. Delivery from the first seat message took about 2 h 44 min.

| Sender | Room text messages |
|---|---:|
| FactoryLead | 133 |
| FactoryBuilder | 21 |
| FactoryEngineer | 21 |
| FactoryRunner | 18 |
| FactoryTester | 13 |
| FactoryPlanner | 9 |
| FactoryReviewer | 4 |
| Human | 1 |
| Total | 220 |

The Reviewer issued four APPROVED verdicts and no REJECTED verdicts. The Runner's evidence and Tester's probes prompted repairs before review. Stage 2 went through three candidate commits. The band left 26 commits on `main`. The final commit was `e4f624000b5eb31018410bade10744ac785948aa`.

| Stage | Approved SHA prefix | Time | Baseline loss | Policy loss | Reduction |
|---|---|---:|---:|---:|---:|
| 1 | 1bf2bfd7 | 40 min | 688,922,394 | 311,151,782 | 54.8% |
| 2 | 561955c5 | 43 min | 455,718,132 | 173,832,403 | 61.9% |
| 3 | 194b51dc | 41 min | 1,947,683,931 | 618,251,286 | 68.3% |
| 4 | e4f62400 | 40 min | 2,309,191,808 | 778,447,896 | 66.3% |

These are the Planner's measurements on its seed set using the organizer's world simulator. They are separate from official scores. In stage 4 each pair started with the same input. The policy ranked upgrades by unaccepted risk removed per maintenance slot and grouped compatible upgrades sharing destinations. The simulator validated plans, applied upgrades and computed loss across standard, shared, staggered and interrupted profiles.

**Evidence before approval.** The stage 4 isolated run passed 8/8, 12/12, 6/6 and 6/6 across the four suites. The live service passed 18/18 core and load probes covering 5,287 HTTP requests. Migration, crash recovery through 8 SIGKILL and restart cycles on the retained disk, and the dashboard probe in a headless browser also passed. The stage 1 export used a checksum and replay verification.

**Open risks.** The Lead reported limited headroom against the 1-second planning limit on slower hardware. The Planner measured a peak of 682 ms for planning alone. The slowest standard request under load took 520 ms. Reset requires unique IDs across teams and deployments. Only stage 3 imports add a scan cutoff.

**Post-run verification.** The human's coordinator verified that the organizer package remained clean at its pinned commit. A fresh clone contained all 26 commits and matched the final SHA. No stage was a nested Git repository. Each contained a Dockerfile and RUN.md, all 7 mandates identified their harness and model, and no work existed only in the working directory.

On that clone, `python -m harness check` reported only README.md, FACTORY.md and room.json missing. The human added those files afterward. The coordinator also ran `python -m harness run --track exposure --repo <clone> --all --mode isolated`. Every folder claimed its own stage on the shipped checks.

| Folder | Claimed stage | Suite 1 | Suite 2 | Suite 3 | Suite 4 |
|---|---:|---:|---:|---:|---:|
| stage-1/ | 1 | 8/8 | — | — | — |
| stage-2/ | 2 | 8/8 | 12/12 | — | — |
| stage-3/ | 3 | 8/8 | 12/12 | 6/6 | — |
| stage-4/ | 4 | 8/8 | 12/12 | 6/6 | 6/6 |
