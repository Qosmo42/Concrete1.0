# Technical Notes & Empirical Findings (`ugos-custom-llm`)

This document captures the low-level behavior, empirical benchmark findings, and failure boundaries discovered on a **UGREEN NASync iDX6011 Pro** (Intel Core Ultra 7 255H, Intel Arc 140T iGPU, 64 GB LPDDR5X RAM running UGOS Pro AI Console) so future contributors can build directly on verified evidence.

---

## 1. UGOS Pro AI Console (`infer_gateway_serv`) Internals

- **Supervisor:** Managed by systemd unit `llama_serv_sycl@aiconsole.service` (`MemoryHigh=80%`, `CPUQuota=800%`, `UMask=0007`), launched via `/etc/sysconfig/llama_serv_sycl.sh`.
- **Gateway daemon:** `infer_gateway_serv` (Go/Gin HTTP service bound to `127.0.0.1:62891`), configured via environment variables (`INFERENCE_GATEWAY_LLAMACPP_SERVER_BINARY`, `INFERENCE_GATEWAY_LLAMACPP_MODEL_DIR`, `INFERENCE_GATEWAY_LLAMACPP_UNIX_SOCKET_DIR=/run/ugreen/llama-gw-socks`, `INFERENCE_GATEWAY_LLAMACPP_MAX_INSTANCES=3`).
- **Transport & HTTP surface:** Spawns model backends bound to Unix domain sockets (`/run/ugreen/llama-gw-socks/gw-*.sock`, permissions `0660`) and communicates over standard `llama.cpp` HTTP routes:
  - `GET /health`
  - `GET /props`
  - `GET /slots`
  - `GET /v1/models`
  - `POST /v1/chat/completions` and `POST /completion`
- **UGOS 35B launcher arguments (observed):**
  - `-ngl 999 -t 4 --no_mmap --no-warmup -fa off -b 4096 -np 7`
  - Per-slot context & micro-batch lists: `-c 51200,5120,4096,5120,5120,5120,5120` and `-ub 4096,1024,1024,1024,1024,1024,1024`
  - Dedicated checkpoint caching flags: `--slot-save-path ... --fixed-system-checkpoint-slots 1,2,3,4,5,6 --fixed-system-auto-capture`
  - Expected model ID: `Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF`
- **Hook entry point:** The default launcher `/volume*/@aiconsole/llamacppSycl/llama-sycl/llama-sycl/llama-server` is already a short shell wrapper around the internal `.llama-server` binary (setting `OCL_ICD_VENDORS`, `OCL_ICD_FILENAMES`, and `LD_LIBRARY_PATH`). Replacing only that wrapper while backing up `llama-server.ugos.bak` keeps smaller models (`2B`/`4B`) untouched via 1:1 passthrough.

---

## 2. Why `native` Beats Upstream Docker SYCL (`RunFfnMoeFusion` vs. Issue #32322)

Docker GPU passthrough (`/dev/dri`) itself adds near-zero overhead. The large local performance difference comes from the **inference binary** inside vs. outside the container:

| Engine | Backend Path | Qwen 3.6 `UD-Q4_K_M`/`XL` 2.7k Prefill | Decode | Vision |
|---|---|---:|---:|---:|
| **UGOS `.llama-server` (`llama.opt.so`)** | Proprietary Intel OpenCL + `RunFfnMoeFusion` | **399.54 tok/s** | **11.81–11.96 tok/s** *(peak 12.44)* | **1.84–2.26s** |
| **UGOS `.llama-server` (`level_zero:0`)** | Forced Level Zero selector | 257.47 tok/s | 9.42 tok/s | 3.61s |
| **Upstream `llama.cpp:server-vulkan`** | Generic Vulkan0 (`-fa on`, `q8_0` KV) | 82.59 tok/s | 8.90–9.10 tok/s | 11.78s *(rb=0)* / 26.66s *(thinking ON)* |
| **Upstream `llama.cpp:server-intel`** | Generic SYCL (`-fa off`, `f16` KV) | 49.37 tok/s | 8.45 tok/s | 3.98s *(rb=0)* |

- **Root cause in upstream `llama.cpp` SYCL:** Upstream `ggml-sycl` MoE decoding is heavily **host/launch-bound** due to ~90 un-fused `MUL_MAT_ID` dispatches per generated token (tracked publicly in [ggml-org/llama.cpp#32322](https://github.com/ggml-org/llama.cpp/issues/32322): *"Perf: SYCL MoE decode is host/launch-bound on Arc A770 — 90 MUL_MAT_ID/token"*). Because dynamic expert routing breaks full end-to-end graph capture, driver submission latency bottlenecks iGPU utilization.
- **Why Qwen 3.6 benefits for free in `native` mode:** `Qwen3.6-35B-A3B` retains `general.architecture = qwen35moe`, allowing UGOS's `llama.opt.so` fused MoE OpenCL kernel (`RunFfnMoeFusion`) to execute Qwen 3.6 directly — beating even stock `Qwen3.5-35B-A3B` in 2.7k prefill (`399.54` vs `365.56 tok/s`), warm TTFT (`0.938s` vs `1.128s`), Vision (`1.84–2.26s` vs `2.02s`), and free RAM (`20.8` vs `19.0 GiB`).
- **Selector caveat:** **Do NOT set `ONEAPI_DEVICE_SELECTOR=level_zero:0` in `native` mode**; UGOS's default OpenCL path outperformed Level Zero across every metric.

---

## 3. Empirically Verified `RunFfnMoeFusion` Quantization Matrix (`native` Mode)

UGOS's `RunFfnMoeFusion` kernel only supports standard `Q4_K` / `Q6_K` / `Q8_0` weight layouts. Every Qwen 3.6 quantization tested directly on UGOS `.llama-server`:

| Quantization | Cold Start | 2.7k Prefill | Decode | Vision | Outcome & Observed Root Cause |
|---|---:|---:|---:|---:|---|
| **`unsloth/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf` ★** | **20–22s** | **399.54 tok/s** | **11.81–11.96 tok/s** | **1.84–2.26s** | **PASS (Verified clean)** with `NATIVE_CHAT_TEMPLATE_FILE=auto` |
| `unsloth/Qwen3.6-35B-A3B-UD-Q4_K_XL.gguf` | 45s | — | 10.21 tok/s | 3.01s | **PASS** |
| `unsloth/Qwen3.6-35B-A3B-UD-IQ4_XS.gguf` | — | *(~830)* | — | FAIL | **FAIL (HTTP 500):** `RunFfnMoeFusion warning: unsupported weight format` -> corrupted garbage tokens (`TTgALLOC...`) |
| `unsloth/Qwen3.6-35B-A3B-UD-IQ4_NL.gguf` | 14s | *(970)* | *(6.73)* | FAIL | **FAIL (HTTP 500):** `RunFfnMoeFusion warning: unsupported weight format` -> garbage tokens (`TTgALLOC...`) |
| `unsloth/Qwen3.6-35B-A3B-MXFP4_MOE.gguf` | 19s | *(914)* | — | FAIL | **FAIL (HTTP 500):** `RunFfnMoeFusion warning: unsupported weight format 39` -> garbage tokens |
| `unsloth/Qwen3.6-35B-A3B-UD-Q4_K_S.gguf` | — | — | — | ABORT | **CRASH:** `ggml_backend_sycl_buffer_clear` (`UR_RESULT_ERROR_OUT_OF_RESOURCES` / `DEVICE_LOST`) |
| `ggml-org/Qwen3.6-35B-A3B-Q4_K_M.gguf` | — | — | — | ABORT | **CRASH:** `ggml_backend_sycl_buffer_clear` (`UR_RESULT_ERROR_OUT_OF_RESOURCES`) |

> **Takeaway for `native` mode:** Stick strictly to `unsloth/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf` (recommended) or `UD-Q4_K_XL.gguf`. Non-`Q4_K` formats (`IQ4_XS`, `IQ4_NL`, `MXFP4_MOE`) and non-`qwen35moe` models (`Qwen4-35B-A3B`) require upstream Docker `warm`/`ondemand` mode or `remote` offload.

---

## 4. Chat Template, `enable_thinking`, and Slot Isolation Mechanics

### Why `NATIVE_CHAT_TEMPLATE_FILE=auto` Solves Two Bugs at Once

1. On normal chat and agent steps, `infer_gateway_serv` sets `chat_template_kwargs: {"enable_thinking": false}` in the JSON payload forwarded to `.llama-server`.
2. Qwen 3.6's embedded GGUF template uses a thinking-first structure that ignores `enable_thinking=false` and leaves a thinking block open. When combined with `--reasoning-budget 0`, `.llama-server` injects `</think>` at token 0, causing a literal `</think>\n\n` prefix in `choices[0].message.content` and breaking multi-agent delegation parsing (observed when the Uliya photo-agent emitted `delegate --target photo-agent ...` as plain text instead of a structured tool call).
3. UGOS's stock `Qwen3.5-35B-A3B-GGUF/chat_template.jinja` explicitly checks:
   ```jinja2
   {%- if enable_thinking is defined and enable_thinking is false %}
       {{- '<think>\n\n</think>\n\n' }}
   ```
   When `NATIVE_CHAT_TEMPLATE_FILE=auto` passes that sibling `chat_template.jinja` via `--chat-template-file` and leaves `REASONING_BUDGET` empty:
   - Standard/Vision requests (`enable_thinking=false`): **0 `</think>` artifacts**, `2.26s` Vision, clean German/English output, and working multi-agent Uliya delegation (verified 3-step photo-agent run).
   - Explicit Deep Thinking (`chat_template_kwargs: {"enable_thinking": true}`): still works on demand, cleanly separating reasoning into `message.reasoning_content` at **12.27 tok/s**.

### Checkpoint Slot Isolation

When running `native` mode, UGOS passes `--slot-save-path <dir>` together with `--fixed-system-checkpoint-slots 1,2,3,4,5,6`. The wrapper appends `/ugos-custom-llm` to `--slot-save-path` (creating the directory if needed) so Qwen 3.6 KV checkpoints never overwrite or corrupt stock Qwen 3.5 checkpoints, ensuring instant, artifact-free rollback via `./setup.sh --uninstall`.

---

## 5. Upstream Docker SYCL & Vulkan Findings (`Qwen4-35B-A3B` & Bandwidth Limits)

- **Why Qwen 4 requires Docker (`warm`/`ondemand`):** `Qwen4-35B-A3B` introduces a new model architecture with Hyper-Connections and a 20.5B Engram / Per-Layer Embedding (PLE) table (`--ple`, `--load-mode mmap`, `--lazy-mode on`, `-ot per_layer_token_embd=CPU`) not supported by UGOS's older `.llama-server`.
- **Empirical iGPU memory-bandwidth ceiling on Qwen 4:**
  - Best balanced config: **`UD-IQ4_XS` + `engram-Q8_0` + `server-intel` (`SYCL0`)** (`277.8 tok/s` prefill, `0.725s` TTFT, `7.08 tok/s` decode, `9.76s` Vision, `41.19 GiB` peak). Also see [ggml-org/llama.cpp#33940](https://github.com/ggml-org/llama.cpp/issues/33940) for BF16 batched `MUL_MAT` slowdowns affecting `Qwen4-35B-A3B` on Intel Arc SYCL.
  - Adding MTP-2 (`--spec-type draft-mtp --spec-draft-n-max 2`) + `GGML_SYCL_ENABLE_GRAPH=1` + `GGML_SYCL_PRIORITIZE_DMMV=1` + `mmproj-F16.gguf` achieved **100% draft acceptance (`17/17`, `mean len = 2.55`)**, yet decode only rose from `7.08` to **`7.38 tok/s`** while prefill dropped from `277.8` to `177.7 tok/s` (because `PRIORITIZE_DMMV=1` penalizes prompt processing). Moreover, upstream [ggml-org/llama.cpp#34222](https://github.com/ggml-org/llama.cpp/issues/34222) documents intermittent mid-decode stalls with SYCL + `--spec-type draft-mtp`, which is why MTP is left disabled by default in Docker SYCL. Overall, Qwen 4 decode speed on Arc 140T remains bounded by shared ~120 GB/s LPDDR5X memory bandwidth + CPU Engram lookups.
- **SYCL stability flags in Docker:**
  - Never set `SYCL_CACHE_PERSISTENT=1` with large MoE + `--kv-unified` on Level Zero (causes `SIGSEGV` exit 139).
  - Always set `UR_L0_ENABLE_RELAXED_ALLOCATION_LIMITS=1` (`ZES_ENABLE_SYSMAN=1`, `ONEAPI_DEVICE_SELECTOR=level_zero:0`).
  - Level Zero SYCL buffer preallocation for `Qwen3.6` + unified 64k KV + FP16 Vision peaks around **37.31 GiB** (fails at `--memory 32g` with `UR_RESULT_ERROR_OUT_OF_HOST_MEMORY`; requires `MEM_LIMIT=48g` on a 64 GB NAS). Vulkan fits cleanly under `32g` (**25.91 GiB**).
  - Always publish host `127.0.0.1:18080` -> container **`8080`** (upstream `llama.cpp` images set `LLAMA_ARG_PORT=8080` / healthcheck against `8080`).
  - `--kv-unified --ctx-checkpoints 32 --cache-ram 8192` prevents UGOS's `4k–5k` secondary slot truncation (`slot 1..6` in `-c 51200,5120,...`) and sustains **98.9% multi-turn cache hits (`2691/2720` tokens)** across Vision interruptions.

---

## 6. Hardware Scope & Future Contributor Roadmap

- **Verified hardware:** UGREEN NASync **iDX6011 Pro** (Intel Core Ultra 7 255H, Arc 140T iGPU, 64 GB LPDDR5X).
- **Untested hardware:** Other UGOS Pro models — in particular the **32 GB iDX6011** (which ships a different CPU/iGPU tier, Intel Core Ultra 5 125H, 33 TOPS, 32 GB RAM) — have **not** been tested for local 35B execution. For 32 GB NAS units, **Mode 4 (`remote`)** is the safe, zero-RAM option.
- **High-impact future work:**
  1. Contributing fused Intel SYCL MoE `MUL_MAT_ID` / SwiGLU kernels to upstream `llama.cpp` ([ggml-org/llama.cpp#32322](https://github.com/ggml-org/llama.cpp/issues/32322)) and resolving Qwen 4 BF16 batched `MUL_MAT` / MTP issues ([ggml-org/llama.cpp#33940](https://github.com/ggml-org/llama.cpp/issues/33940), [ggml-org/llama.cpp#34222](https://github.com/ggml-org/llama.cpp/issues/34222)) so `Qwen 3.6`, `Qwen 4`, and future MoE architectures get `llama.opt.so`-class speed inside open-source upstream builds without relying on proprietary UGOS binaries.
  2. Testing newer `qwen35moe`-compatible fine-tunes (`Q4_K_M` / `Q6_K`) against `native` mode.
  3. Collecting community validation reports on other x86_64 UGOS Pro NAS hardware revisions.
