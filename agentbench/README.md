# Reproduce the agent benchmarks

Run the harness on a non-root Linux Docker host with Git, Bash, uv, npm and Node 22+. Docker must be able to mount the checkout and /tmp. The published runs used ARM64. Keep one vLLM instance idle except for the test. The agent containers have no network access and receive a fresh home directory and a local dummy credential. No global CLI installation or account is required.

## Setup and offline checks

From the repository root, run the following commands. Setup needs internet access for the pinned Aider fixtures, npm packages, Python packages and base image. It stages Three.js r160, OrbitControls and the MIT notice in the starter directory. Additional Three.js modules are deliberately absent to match the original fixture.

```bash
cd agentbench
./setup.sh
for config in ../results/agents/sessions/polyglot/*; do
  .venv/bin/python grade_polyglot.py "$config" --check || exit 1
done
RESULTS_DIR=../results/agents/sessions .venv/bin/python summarize.py
cmp summary/polyglot.csv ../results/agents/polyglot.csv
.venv/bin/python stats.py summary/polyglot.csv
```

These checks use no model. The grader copies the solution files, restores the original tests from Aider Polyglot revision `7e0611e77b54e2dea774cdc0aa00cf9f7ed6144f` and runs unittest in a read-only container. A failed session can leave passing code. The archived `final/` directories contain final submissions. New runs keep snapshots after each turn. Cache totals cover only sessions with usable server counters.

## Run a small comparison

Prepare the model on the GPU host as in the main README. In the repository root there, run one server at a time. For Spark replace `thor` with `spark`.

```bash
./muse thor vision
PROFILE=long BATCH_TOKENS=2048 KERNEL=dual BF16_PREFILL=0 FA4=0 ./muse thor serve
# Stop the first server after the first harness run, then start the second.
PROFILE=long BATCH_TOKENS=2048 KERNEL=marlin ./muse thor serve
```

On a separate harness host, forward the loopback endpoint with `ssh -N -L 18003:127.0.0.1:18003 user@gpu-host`. For local runs no tunnel is needed. From `agentbench/`, run the matching command while each server is active.

```bash
export RUN_ID=matched
./orchestrate.sh stock-dual-claude polyglot affine-cipher bottle-song dominoes
# Switch the server to Marlin first.
./orchestrate.sh stock-marlin-claude polyglot affine-cipher bottle-song dominoes
.venv/bin/python stats.py summary/polyglot.csv
```

Omit the exercise names for all 34. Each configuration name ends in `-pi` or `-claude`. For the original stock Muse Pi run use `stock-dual-pi`. The runner checks the model ID and saves model metadata. The model ID cannot distinguish kernel or cache settings, so keep the launch arguments with your results. Set a new `RUN_ID` when changing a setting. The same ID resumes by skipping completed and failed sessions. Summaries in `summary/` and `summary.md` describe the latest selected run. Raw data stays in `results/$RUN_ID/` and CLI logs in `logs/$RUN_ID/`.

| Configuration prefix | GPU host settings for the published agent runs |
|---|---|
| stock-dual | `MODEL=stock PROFILE=long KV_GIB=18 KERNEL=dual BATCH_TOKENS=2048 BF16_PREFILL=0 FA4=0` |
| stock-marlin | `MODEL=stock PROFILE=long KV_GIB=18 KERNEL=marlin BATCH_TOKENS=4096` |
| abl-dual | `MODEL=abl PROFILE=long KV_GIB=18 KERNEL=dual BATCH_TOKENS=2048 BF16_PREFILL=0 FA4=0` |
| abl-nocache | Same as abl-dual with `PREFIX_CACHE=0` |
| qwen | Supply the separately hosted Qwen4 endpoint on port 18002. See `../results/agents/servers/qwen.json`. |

Use `BENCH_PORT` to change the local port. Server manifests record historical arguments and, where available, host-specific mounts. The launcher manages Muse only. Edited weights require `python3 fetch.py --abl` and `MODEL=abl ./muse thor vision`. Leave `KV_GIB` unset to use the current profile defaults.

## Multi-turn tasks

With the mixed stock server running, try the following commands. Supply an absolute Chromium executable path in `CHROME` for screenshots and render checks. Without it, visual tasks still generate the code. Inspect generated code before opening it outside isolation.

```bash
./orchestrate.sh stock-dual-pi boxoffice
CHROME=/usr/bin/chromium ./orchestrate.sh stock-dual-pi visual-three
CHROME=/usr/bin/chromium ./orchestrate.sh stock-dual-pi visual-ui
```

Each session has a 75-call limit. Each turn has a 600 s timeout for Polyglot, 900 s for visual tasks or 420 s for box office. The harness reuses the CLI session across turns. The 11 s counter collection delay after each session and post-run grading are outside the reported task time. Pi uses Chat Completions. The included Claude Code adapter translates Messages requests to Chat Completions and translates the resulting non-streaming replies back to the client. This differs from the direct Messages path in the deployment example.

## Long-context retrieval

The separate Pi client uses the server's tokenizer. It checks the exact arguments of a tool call, then asks the model to repeat the tool's receipt. A budget includes room for output and the follow-up. The original 262,144 and 409,600 runs used a different KV reservation from the current defaults. A 1,048,576-token run is opt-in and can take much longer. Run only the line matching the active profile, using a fresh output label starting with `abl` for edited weights or `stock` for original weights.

```bash
cd ../benchmarks
npm install --no-audit --no-fund --no-package-lock
../agentbench/node_modules/node/bin/node agent.mjs abl-long 409600
# With PROFILE=max running, six tickets extend through roughly one million tokens.
../agentbench/node_modules/node/bin/node agent.mjs abl-max 1048576
```

## DFlash2 draft-length experiment

Use a dedicated GPU host and an idle endpoint. From the repository root on Thor, prepare the edited weights with `python3 fetch.py --abl` and `MODEL=abl ./muse thor vision`. Start one server per draft length. The runner expects the same number in its argument and the server configuration. Check the actual launch command because the API model name does not include the draft length.

```bash
MODEL=abl PROFILE=parallel KERNEL=dual BATCH_TOKENS=2048 DRAFT_TOKENS=15 ./muse thor serve
```

On the harness host in `agentbench/`, after setup, use the commands below. A run executes six sessions sequentially, then eleven with four workers. Grading uses the same restored tests as the main benchmark. The runner refuses to reuse an existing phase directory. Prepare a fresh server for each value.

```bash
.venv/bin/python dflash.py --run 15
# Repeat with 4, 7 and 10, changing the server setting as well.
.venv/bin/python dflash.py --report results/dflash
```

To check the published data without a GPU, use the following commands in `agentbench/`. Regrading needs Docker and the setup fixtures. Reporting uses only Python.

```bash
.venv/bin/python dflash.py --report ../results/dflash
.venv/bin/python dflash.py --regrade ../results/dflash
```
