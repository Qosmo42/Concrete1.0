---
license: apache-2.0
tags:
- vllm
- jetson
- dgx-spark
- nvfp4
- benchmarking
- agents
- muse-glimmer
---

# Muse Glimmer 1.5 on Jetson Thor and DGX Spark

A launcher, vLLM patches and an agent benchmark for Meta's Muse Glimmer 1.5 30B NVFP4 on 128 GB unified-memory machines (Jetson AGX Thor, DGX Spark). It serves up to a 1M-token context with DFlash2 speculative decoding. No weights or NVIDIA binaries are bundled.

[GitHub](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark) · [Hugging Face](https://huggingface.co/pribeiro99/muse-glimmer-thor-spark) · [Raw results](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/tree/main/results) · [Gallery](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/tree/main/gallery)

[![The same three.js build by Muse and Qwen4 at each reasoning effort](gallery/three-effort.gif)](gallery/three-effort.mp4)

*One three.js island built over three turns with the Pi agent. Top: Muse at low, medium, high and xhigh reasoning effort. Bottom: Qwen4 35B-A3B with thinking off, low, high and xhigh. Click for the MP4.*

## The setup

`./muse thor serve` starts the fastest configuration measured. `./muse spark serve` uses the same kernels, cache and drafting with FA2 attention.

* **FlashAttention 4 with FP8 attention and FP8 KV cache** (Thor). vLLM only picks FA4 on compute capability 10.x, so Thor would fall back to FA2. The launcher widens that check. FP8 KV doubles the cache to 4.89M tokens in a 32 GiB pool.
* **Mixed MLP kernels.** NVFP4 feed-forward layers run on Marlin for up to 64 rows (decode) and on CUTLASS above that (prefill).
* **BF16 prefill copies** of the attention and draft weights, with 1,024-token prefill chunks.
* **DFlash2** drafts 15 tokens per step and accepts 5.8 to 8.1 per verification step in agent sessions.
* **Prefix caching.** Agents resend most of the prompt on every call, and turning the cache off made 3-turn builds 1.9x to 3.0x slower.

## Results

All results come from one Jetson AGX Thor 128 GB (MAXN). The agents ran on a separate host in network-isolated containers at temperature 0, with a 75-call budget and 8,192 output tokens per call. Unless noted, Muse used low reasoning effort and Qwen4 had thinking off. Qwen4 is Qwen4 35B-A3B NVFP4 with 3-token MTP on the same vLLM image. Muse rows use the [edited checkpoint](#install).

### Long context

One 383,399-token prompt with four records hidden in it:

| Attention | First request (prefill + answer) | 256-token follow-up | Records recovered |
|---|---:|---:|---:|
| FA2 (vLLM's default on Thor) | 511.9 s | 13.2 tok/s | 4/4 |
| FA4 FP8 (this setup) | 218 s | 31.5 tok/s | 4/4 |

The FA4 FP8 row is the median of four runs over three different documents (215.6 to 218.7 s, 27.3 to 33.5 tok/s). All four recovered every record.

### Agent work on a long archive

Claude Code gets an operations archive as its first prompt, then makes a change over three turns. The first call reads the whole archive cold.

| Archive | Cold first call | Turns 1 / 2 / 3 | Prefix cache hits | Tests and policy checks |
|---|---:|---:|---:|---|
| 409,600 tokens | 243.6 s | 282 / 42 / 27 s | 94.7% | pass, every turn |
| 262,144 tokens | 131.5 s | 169 / 46 / 23 s | 95.6% | pass, every turn |

With BF16 attention the same cold calls took 310.2 s and 152.9 s ([data](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/blob/main/results/thor/archive-fp8.json)).

### Aider Polyglot, Python

The 34 Python exercises of [Aider Polyglot](https://github.com/Aider-AI/polyglot-benchmark) (commit `7e0611e`), one session each with a 600 s limit. Grading restores the original tests and runs them offline.

| Model · agent | Passed | Total time | Median per exercise | Model calls |
|---|---:|---:|---:|---:|
| Muse · Pi 1.10.0 | 34/34 | 11.4 min | 17.3 s | 146 |
| Muse · Claude Code 2.1.353 | 34/34 | 13.9 min | 22.4 s | 147 |
| Qwen4 35B-A3B · Pi 1.10.0 | 26/34 | 54.4 min | 51.6 s | 708 |

On the same exercises Muse passed 8 more (exact McNemar p = 0.008) and finished about 4.1x faster ([stats](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/blob/main/results/agents/stats.txt)). Under Claude Code, Qwen4 used up the call budget on 8 of the first 19 exercises, so it is compared on Pi only.

### Multi-turn builds

Each build is three user turns in one session, run before FP8 attention (prompts here are short, so FP8 changes little).

| Build | Muse · Pi | Muse · Claude Code | Qwen4 · Pi |
|---|---:|---:|---:|
| 3D island in three.js: scene, then day/night animation, then orbit controls | 153 s | 154 s | 147 s |
| Weather dashboard: page, then saved dark mode and SVG chart, then 390 px layout | 211 s | 202 s | 199 s |
| Box-office app: seat holds, then confirm/cancel, then races and a report | 123 s | 110 s | not run |

Every Muse box-office submission passed 27/27 acceptance checks. Short builds without tests come out close. On tasks with tests Qwen4 tends to loop.

### Reasoning effort

The three.js build with Pi at each reasoning level (the video above):

| Effort | Muse time | Muse output tokens | Qwen4 time | Qwen4 output tokens |
|---|---:|---:|---:|---:|
| off | | | 147 s | 8,310 |
| low | 152 s | 9,471 | 135 s | 9,470 |
| medium | 379 s | 22,543 | | |
| high | 620 s | 34,513 | 148 s | 10,402 |
| xhigh | 831 s | 45,006 | 278 s | 17,508 |

Every scene rendered all three turns with no console errors. Muse spends more on thinking as effort rises and the scenes get richer: high and xhigh add a stream, pond, rocks and lit windows. Qwen4 changes little between levels. Qwen4 has no medium level and Muse no off. The xhigh runs used a 128K output limit, because at 8,192 tokens both models ran out mid-thought before writing any files.

![three.js island after each turn, one row per model and effort](gallery/three-effort-sheet.png)

![Weather dashboard in light and saved dark mode](gallery/ui-desktop.png)

## Install

You need one Linux ARM64 GPU host with Docker, the NVIDIA Container Toolkit, Python 3.11+, curl, patch and unzip. Allow about 20 GB for one model plus its draft model. Use a checkout path without spaces or colons.

* **Thor:** JetPack 7.1, driver 580 and the host CUDA 13.0 toolkit. `prepare.sh` mounts three extensions from an official ARM64 CUDA 13.0 vLLM wheel, because the pinned image's CUDA 13.2 PTX fails on this driver.
* **DGX Spark:** Docker GPU passthrough and the image's own CUDA 13.2 libraries.

```bash
git clone https://github.com/pauloacribeiro92/muse-glimmer-thor-spark.git
cd muse-glimmer-thor-spark
export DEVICE=thor    # or spark
./prepare.sh "$DEVICE"
python3 fetch.py --abl
export MODEL=abl
./muse "$DEVICE" vision
PROFILE=parallel ./muse "$DEVICE" serve
```

The server listens on loopback port 18003. Keep it private. `python3 benchmarks/smoke.py` checks a tool call and its follow-up.

`fetch.py` without `--abl` (and without `MODEL=abl`) gets [Meta's checkpoint](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-NVFP4) and its [assistant](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-NVFP4-assistant). `--abl` gets the [community edit by Bzzimmy](https://huggingface.co/Bzzimmy/Muse-Glimmer-1.5-30B-NVFP4-Uncensored), which was used for the results above and changes model behavior, so read its model card. Both runs scored the same on Polyglot. Every download is pinned and hash checked.

### Profiles

| `PROFILE=` | Context | KV cache | Use |
|---|---:|---:|---|
| `short` (default) | 32,768 | 2 GiB | text only, 2 requests |
| `long` | 409,600 | 6 GiB | one long session, one image |
| `max` | 1,048,576 | 15 GiB | one 1M session |
| `parallel` | 1,048,576 each | 32 GiB shared | up to 4 agent sessions |

Run `./muse "$DEVICE" vision` once before `long`, `max` or `parallel`. Every speed-up has an off switch: `FA4=0` (also turns FP8 off), `FP8_ATTN=0`, `BF16_PREFILL=0`, `KERNEL=marlin` (about 11 GiB less memory, 1.3x slower agent runs) and `BATCH_TOKENS=2048`.

### Claude Code

The server speaks the Anthropic Messages API. Run this from the project you want to edit:

```bash
model=muse-glimmer-1.5-30b-abl-nvfp4  # muse-glimmer-1.5-30b-nvfp4 for Meta's checkpoint
CLAUDE_CONFIG_DIR="$HOME/.claude-muse" \
ANTHROPIC_BASE_URL=http://127.0.0.1:18003 ANTHROPIC_AUTH_TOKEN=local \
ANTHROPIC_DEFAULT_HAIKU_MODEL="$model" ANTHROPIC_DEFAULT_SONNET_MODEL="$model" \
ANTHROPIC_DEFAULT_OPUS_MODEL="$model" CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=1 ENABLE_TOOL_SEARCH=false \
CLAUDE_CODE_MAX_CONTEXT_TOKENS=1048576 CLAUDE_CODE_MAX_OUTPUT_TOKENS=8192 API_TIMEOUT_MS=1800000 \
CLAUDE_CODE_EXTRA_BODY='{"temperature":0,"chat_template_kwargs":{"reasoning_effort":"low"}}' \
MAX_THINKING_TOKENS=0 claude --strict-mcp-config --model "$model"
```

Set `reasoning_effort` to `low`, `medium`, `high` or `xhigh`. The server has no authentication or sandbox for client-side tools.

## Reproduce

`python3 -m unittest discover -s tests -v` checks the launcher arguments and that the tables above match the raw data. No GPU needed. The [agent benchmark](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/blob/main/agentbench/README.md) runs Pi or Claude Code in a network-isolated container against a server you start, and records wall time and vLLM counters. Sessions, final code and transcripts are in `results/agents/`. Earlier configurations and ablations are kept in `results/`.

## Credits and scope

Exercise stubs and tests come from [Exercism Python](https://github.com/exercism/python) via Aider Polyglot, under the MIT notices in [licenses](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/tree/main/licenses). See the [upstream Muse changes](https://github.com/vllm-project/vllm/pull/75696) and the [vLLM recipe](https://recipes.vllm.ai/meta-models/Muse-Glimmer-1.5-30B). The project includes AI-assisted code and documentation. [Apache 2.0](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/blob/main/LICENSE), [NOTICE](https://github.com/pauloacribeiro92/muse-glimmer-thor-spark/blob/main/NOTICE).
