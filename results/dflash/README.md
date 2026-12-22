# DFlash2 draft lengths on Jetson AGX Thor

[Summary](summary.md) · [Reproduction instructions](../../agentbench/README.md#dflash2-draft-length-experiment)

The server used edited Muse 1.5 NVFP4, mixed kernels with the 64-row cutoff, prefix caching, a 2,048-token scheduler budget, four slots and 32 GiB of shared KV. Each session ran Claude Code 2.1.353 at temperature zero via the Chat Completions adapter. The maximum graph size was 32, 32, 44 and 64 for draft lengths 4, 7, 10 and 15 respectively. The graph cap therefore changed with the draft setting.

Each `kN` folder contains the six serial exercises in `c1` and eleven different exercises scheduled on four workers in `c4`. The same sets were used for all four draft lengths. Only compare runs within the same set. Each directory contains the submitted Python solutions and a `measurements.json` file. Each call is recorded as a pair of prompt and output token counts. The original tests and instructions are available from the pinned Aider Polyglot checkout described in the runner instructions. See the Exercism attribution in [NOTICE](../../NOTICE).

- Agent time sums CLI turns and includes model requests, file operations and agent-initiated tests. Concurrent agent times overlap.
- Phase time measures elapsed wall time from starting the workers to finishing the last session. It includes container setup, teardown and an 11-second metrics wait per session. It excludes server startup and offline grading.
- Counters are server-wide differences taken once per phase. Generated tokens match the sum of the recorded call outputs. Acceptance is accepted draft tokens divided by drafted tokens. Tokens per step is one plus accepted tokens per draft step.
- The first parallel attempt at 15 hit a single-client idle check. A subsequent attempt had two startup failures. Only the complete fresh 11-session retry is included. It began on a restarted server. The other parallel phases followed the serial phase on the same server, so initial cache state could differ. Per-session timings and task output lengths also vary. One run per cell cannot establish an optimal draft length.
- The largest prompt across all 68 sessions was 25,926 tokens. These runs do not measure million-token retrieval.
