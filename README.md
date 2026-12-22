# One Memory, Two Assistants

ContextCon: Remember Everything entry. Two different assistants share one
Meko datapack: Assistant A learns a fact once, Assistant B — never told —
answers from the same memory. Nobody repeats themselves.

**Live demo:** https://pianku.go.altare.global/contextcon/ (real Meko Cloud backend)
**Source:** https://github.com/guhui-1995/one-memory-two-assistants

## Run the demo (mock memory, no key needed)

```sh
python3 app.py            # http://127.0.0.1:8765/
```

Teach Assistant A a fact (or tap a sample chip), then ask Assistant B
about it. The centre panel shows the shared memory and live counters:
recalls, repeat questions avoided, facts learned, estimated context size.

## Run against live Meko Cloud

1. Create a free account at https://cloud.mekodata.ai and a datapack.
2. Settings → API Keys → Generate API key (shown once; keep it secret).
3. Run with the key in the environment only — never commit it:

```sh
MEKO_API_KEY=... MEKO_DATAPACK_ID=... python3 app.py
```

The backend then calls the hosted MCP endpoint
`https://mcp.mekodata.ai/mcp` (`Authorization: Bearer …` + `User-Agent`,
per Meko docs) using `memory_add`, `context_search` and
`memory_get_all`, with a distinct `agent_id` per assistant. Free-tier
allowances are lifetime (1,000 context searches, 10,000 memory adds,
1,000 conversation turns), so the demo is frugal by design.

## Experiment

```sh
python3 experiment.py        # mock simulation -> results.json
python3 experiment_live.py   # live Meko -> results_live.json
                             # (30 memory_add + 30 context_search)
python3 smoke_test.py        # 1 add + 1 search sanity check
python3 -m unittest discover -s tests
```

## Live results (real Meko Cloud, 2026-12-20)

30 synthetic facts taught to Agent A only; Agent B asked all 30
questions cold: **30/30 resolved first try** (found in top-5,
22/30 top-1), 0 clarifying questions, avg context_search 1.39s.
Private-memory baseline: 0/30, 30 clarifying questions.
Full per-question detail in `results_live.json`.

30 synthetic support facts. Baseline: each assistant keeps private notes,
so every repeat question costs a clarifying turn. Shared: A learns once,
B resolves on the first try. Agents are deterministic, so the numbers
measure workflow steps and context size, not LLM quality; mock-store
results are labelled simulation, live-Meko results come from re-running
with the environment variables above.

All demo data is synthetic. No real personal memory is stored or shown.
