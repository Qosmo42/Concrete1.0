# Discovery Skills

**Find a different way to solve a problem, then try to break it.** Six skills for Codex, Pi and Claude Code help an agent question assumptions, propose alternatives and test them against a baseline.

Use Discovery when a team keeps tuning the same design. Skip it for routine fixes or when the correct implementation is already specified.

[Quick start](#quick-start) · [Worked example](#worked-example) · [Benchmarks](#benchmarks) · [Client research and evaluation](CLIENTS.md)

## Worked example

> Our dashboard replays the entire history after each edit. Keep the count exact under retries and late deletions. Find a cheaper design and give me the smallest input that breaks it.

A faster replay still revisits history. Instead, keep the newest version and live status for each key. Change the total only when the status changes. The tricky part is remembering a deletion even when there is no live record.

~~~mermaid
flowchart LR
    A["Delete v2 arrives first"] --> B["Forget deleted key"]
    A --> C["Keep version 2"]
    B --> D["Create v1 arrives late"]
    C --> E["Create v1 arrives late"]
    D --> F["Count 1 · wrong"]
    E --> G["Count 0 · correct"]
~~~

Across 100 generated streams of 128 deliveries, incremental counts matched replay after **all 12,800 updates**. Forgetting deleted versions produced an error in **100 of 100 streams**. The cost is retained state per key. Without a safe cutoff for late deliveries, old deletion records may need to stay indefinitely.

Run `python3 cases.py` to reproduce this example and two more. These are operation counts on simulated workloads. Wall-clock time and production memory use were not measured.

| Decision | Baseline | Alternative | Where it stops helping |
|---|---|---|---|
| Refresh after each edit | 8,256 event visits per stream | 128 incremental updates | Requires ordered versions per key and retained state |
| Read 128 keys, 32 distinct | 128 single reads | 2 batches of 16 unique keys | Combining reads requires a common snapshot and access scope |
| Split five jobs across two workers | Longest job first | Exact partition wins in 360 of 3,125 inputs | 2,765 ties. Large integer durations can make exact search expensive |

[Source](cases.py) · [Output](study/cases.txt)

## Quick start

From a checkout, choose one destination in a trusted project. Use a clean destination to avoid mixing skill versions. The commands skip existing files.

~~~sh
git clone https://github.com/winchesterdeeplay/discovery-skills.git
cd discovery-skills
dest=../.agents/skills   # Codex and Pi
# dest=../.claude/skills # Claude Code
mkdir -p "$dest" && cp -Rn skills/discovery* "$dest/"
~~~

Open a fresh session in the parent project. Use `$discovery` in Codex, `/skill:discovery` in Pi or `/discovery` in Claude Code. Append a mode and the task.

> $discovery research. Our API makes one read per requested key. Some keys repeat. Preserve request order and access boundaries. Compare two alternatives and test them on duplicate and unique keys.

> /skill:discovery invent. Two workers keep finishing at different times. Can we change the assignment rule? Give a workload where the current rule loses and one where we should keep it.

> /discovery quick. We must cut refresh cost without losing late edits. Which assumption should we test first?

## How it works

Agents asked for something new tend to look up the nearest known solution and tune it. Discovery turns that
around with an idea board (`scripts/board.py`) that refuses to skip a step, and a hook that blocks lookup while
ideas are being generated.

~~~mermaid
flowchart TD
    A["Set up · own failures become TABOO"] --> B["Ideate · one blind generator per lens, lookup blocked"]
    B --> C["Classify · lookup open, a judge rejects repeats"]
    C -->|"lens repeats twice"| R["Lens retired"]
    C --> D["Test · falsifiers attack each survivor from different angles"]
    D --> E{"Survived its kill test?"}
    E -->|Yes| G["Recommend with limits"]
    E -->|No| H["FAIL becomes TABOO of the next round"]
    H --> B
~~~

| Phase | The board allows the next phase when | Refused |
|---|---|---|
| ideate (TABOO, IDEA) | enough new IDEA notes from at least two lenses | an idea without `kill_test`, a cell off the axes, a duplicate of a TABOO, an idea from a retired lens |
| classify (TABOO, VERDICT) | every idea has a VERDICT | a repeat that names neither a note (`with=`) nor a known work (`known=`) |
| test (CLAIM, FAIL, RESULT) | at least one survivor has a FAIL or RESULT | placeholder evidence such as `tbd`, `should work` |
| decide | back to ideate for the next round | — |

Each phase accepts only its own kinds of note. Parallel writers are serialized by a lock. Every command, refusal
and gate decision is logged to `runs/discovery/events.jsonl` under the run's id: read it to see what the agents
tried, for example how often a generator reached for lookup during ideation.

Ideas are placed on axes chosen at `init` (for example source of information × moment of action);
`board.py gaps` lists the cells nobody touched and the `gap` lens sends a generator there.
[Lenses](skills/discovery/references/lenses.md) · [Judge](skills/discovery/references/judge.md) ·
[Falsifiers](skills/discovery/references/falsifiers.md)

The controller selects the depth: **quick**, **creative**, **invent**, **research**, **evolve** (an
[optional external handoff](skills/discovery/references/integrations.md)) and **autonomous** (rounds within a
stated budget).

### Borrowed from Agensh

[Agensh](https://github.com/microsoft/Agensh) coordinates up to 1,024 coding agents through a shared board.
Four of its mechanisms carry over to a discovery run:

| Agensh | Here |
|---|---|
| Typed board notes (`FACT`, `FAIL`, `CLAIM`); a summary without `evidence=` or with a placeholder is refused | TABOO, IDEA, VERDICT, CLAIM, FAIL, RESULT; ideas need a kill test, FAIL and RESULT need real evidence |
| `adaptive_n_agent`: a worker whose claim repeats another's is stopped and not replaced | a lens judged to repeat known mechanisms twice is retired |
| Testers racing from angles of their own, then a judge merges them | generators per lens and falsifiers per angle, each blind to the others |
| Event hooks keep workers on protocol (`publish_nudge`, watchdogs) | `gate.py` blocks lookup in phase ideate; a generator ending without a note is asked once |

### Enforce ideation in Claude Code

Add to the project's `.claude/settings.json`:

~~~json
{"hooks": {"PreToolUse": [{"hooks": [{"type": "command",
  "command": "python3 \"$CLAUDE_PROJECT_DIR\"/.claude/skills/discovery/scripts/gate.py"}]}]}}
~~~

The hook finds the board from the session folder upwards, like `board.py`. Without a board in phase ideate it
does nothing. Codex and Pi follow the same phases from the text only.

## Benchmarks

### Does the skill help agents?

In a small [recorded pilot](study/README.md), three contexts per arm solved the same six portfolio tasks. Mean coverage moved from **94.92% to 95.97%** and invalid proposals fell from **5/90 to 1/90**. The original controller was used. This sample cannot establish a general creativity gain or rank clients.

Try the [four counterexample challenges](challenges.py). A passing answer must make a flawed implementation fail. The grader accepts JSON and never executes submitted code.

~~~sh
python3 challenges.py schedule
printf '[3,3,2,2,2]\n' > answer.json
python3 challenges.py schedule answer.json
~~~

The greedy schedule takes 7 time units. Splitting the jobs into groups of 3+3 and 2+2+2 takes 6, the lower bound. [Run your own paired comparison](CLIENTS.md#run-a-paired-evaluation).

### How much better is the search algorithm?

The bundled Python optimizer searches for useful trade-offs when two benefits compete for one budget. Coverage measures how much of the attainable two-objective area the returned options cover. Higher is better. These comparisons use **400 synthetic instances** and **64 evaluations per method per instance**. They measure software, independently of the agent pilot.

| Task | Cases | Baseline | Challenger | Gain in percentage points | Wins / ties / losses |
|---|---:|---:|---:|---:|---:|
| [Project selection](study/holdout.csv) | 100 | Archive 62.88% | Swap 88.53% | +25.65 | 98 / 0 / 2 |
| [Facility coverage](study/holdout.csv) | 100 | Archive 98.18% | Swap 99.94% | +1.75 | 34 / 65 / 1 |
| [Additive projects](study/validation.csv) | 200 | Swap 89.29% | Guided 98.75% | +9.46 | 178 / 15 / 7 |

Guided search sees individual costs and benefits up front. Swap only sees evaluation results. Equal trial counts do not equalize information or runtime. The last row uses new seeds. [Intervals, assumptions and a losing case](study/README.md#guided-search-on-additive-projects).

### Run the optimizer

~~~sh
python3 skills/discovery/scripts/frontier.py demo/projects.json --trials 64
~~~

Each [input row](demo/projects.json) contains cost, impact and resilience. With six items, 64 trials cover every subset. At budget 10 the exact frontier includes these choices among six outcomes.

| Zero-based items | Cost | Impact | Resilience |
|---|---:|---:|---:|
| 0, 3, 4 | 10 | 21 | 9 |
| 3, 4, 5 | 10 | 13 | 17 |
| 1, 5 | 9 | 6 | 19 |

Auto uses exhaustive search when affordable and swap otherwise. Use `--method guided` for larger additive examples with comparable objective scales. Only `exhaustive: true` certifies full enumeration. The facility benchmark uses a separate non-additive evaluator.

## Reproduce

Python 3.10+ and the standard library. CI uses Python 3.14 for the recorded data. No model calls or credentials are needed.

~~~sh
./e2e.sh
python3 bench.py packing examples/*.json
python3 experiment.py > study/summary.txt
python3 holdout.py > study/holdout.txt
python3 validate.py > study/validation.txt
python3 cases.py > study/cases.txt
git diff --exit-code -- study
~~~

The experiment rescoring step reads saved responses. It cannot regenerate the original conversations. See the [evaluation protocol](study/protocol.md), [holdout plan](study/holdout.md) and [guided search plan](study/validation.md).
