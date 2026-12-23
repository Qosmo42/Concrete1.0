---
name: discovery
description: Explore original mechanisms for open-ended engineering or research problems, or explicit discovery requests, when agents keep converging on known solutions. Skip routine implementation and known fixes.
---
# Discovery
Use the user's language. Preserve constraints, tools and budget. Record the objective, a measurable baseline, invariants and a stop rule. If unspecified use creative mode and one round. Use sibling skills when available, otherwise follow the steps here.

The run moves through four phases on an idea board (`scripts/board.py`, an append-only ledger). Run it from the project folder, as `python3 <this skill folder>/scripts/board.py`: the board goes to the project's `runs/discovery/`, and later commands from any subfolder find it. The board refuses a phase change whose condition is not met, so the order holds without willpower. In Claude Code the hook `scripts/gate.py` blocks outside lookup during ideation.

## 1. Set up: what is already closed
`python3 scripts/board.py init "<problem>" --axis <name>=<v1,v2,...> ...` with two to four axes that describe where a mechanism lives (for example source of information, moment of action, kind of action). Read the local evidence: the project's own ledger of tried approaches, past verdicts, failed experiments. Write each as `TABOO mechanism=... | origin=... | cell=...`. Your own failures are shown to generators as forbidden ground. Outside solutions are not looked up yet: they anchor ideas instead of excluding them.

## 2. Ideate (phase ideate, lookup blocked)
Start independent generators, one per lens from [lenses](references/lenses.md), as separate agents that do not see each other. Without subagents, draft each lens in turn and do not reread earlier drafts. Each idea is `IDEA mechanism=... | cell=... | kill_test=...`: a mechanism without a test that could kill it on the data at hand does not count. Parameter tweaks of a TABOO are not ideas. Run `board.py gaps` and send a generator to an empty cell. A generator whose turn ends without a note on the board is asked once what it found, then released. The board allows `phase classify` after enough ideas from at least two lenses.

## 3. Classify (phase classify, lookup open)
Now look up prior art, for each idea, to label it, not to replace it. A newly found known mechanism can be added as TABOO. Judge every idea with [the judge](references/judge.md) and write a `VERDICT`. `large` or `complete` overlap discards the idea; a lens with two such verdicts is retired and gets no more budget. State the scope of any novelty claim: new to this board is not new to the world.

## 4. Test (phase test)
For each surviving idea, start falsifiers from different angles ([falsifiers](references/falsifiers.md)) and record `CLAIM`, then `FAIL` or `RESULT`. Lock input, metric, threshold and baseline before running (discovery-test). Evidence is what ran and what it printed; the board refuses placeholders. Keep a simple baseline eligible to win.

## 5. Decide (phase decide)
`board.py read` lists the survivors, the falsified, the retired lenses and the untested survivors. Recommend only what passed its kill test, name the remaining uncertainty and the next empty cell. Report only completed tests; label the rest untested. If nothing survived, the next round reopens `phase ideate` with the new FAILs as TABOO.

## Depth
- quick: two lenses, two ideas each, one kill test for the leader.
- creative: four lenses, a risky but falsifiable idea among them.
- invent: add transfer and adversary lenses; prior art in classify is mandatory.
- research: full phases with a controlled baseline comparison.
- evolve: only with an evaluator and authorized compute, follow references/integrations.md.
- autonomous: repeat rounds within an explicit time or trial budget. Stop on success, budget, or two rounds whose ideas were all judged repeats.

## Break a tie
Write a concrete input on which the two leading ideas predict different outcomes. If they agree on every available test, look for a resource they consume differently. If all ideas retain one operation, try removing it and state the weakest extra assumption that makes removal safe. Read [case notes](references/cases.md) only after ideation.

## When the user needs a portfolio
For conflicting objectives, build an anchor at each extreme, then deliberately fill the largest uncovered gap. For a binary portfolio with additive nonnegative integer costs and two benefits, from this skill directory run `python3 scripts/frontier.py input.json --trials 64` with input like `{"budget":4,"items":[[4,5,1],[3,2,6]]}`. Output indices start at zero. Label results as the observed frontier unless `exhaustive: true`.
