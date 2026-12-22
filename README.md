<p align="center">
  <img src="assets/banner.svg" alt="ugos-custom-llm banner" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/UGOS_Pro-AI_Console_%2F_Uliya-0284c7?style=for-the-badge" alt="UGOS Pro AI Console">
  <img src="https://img.shields.io/badge/Models-Qwen_3.6_%2F_Qwen_4_%2F_Remote-10b981?style=for-the-badge" alt="Qwen 3.6 Qwen 4 Remote">
  <img src="https://img.shields.io/badge/Modes-native_%7C_warm_%7C_ondemand_%7C_remote-8b5cf6?style=for-the-badge" alt="native warm ondemand remote">
  <img src="https://img.shields.io/badge/Rollback-100%25_Reversible-334155?style=for-the-badge" alt="100% Reversible">
</p>

Upgrade the bundled `Qwen3.5-35B-A3B` inside **UGREEN UGOS Pro AI Console / Uliya** (`infer_gateway_serv`) to **Qwen 3.6 (`Qwen3.6-35B-A3B`)** **natively without Docker**, run **Qwen 4 (`Qwen4-35B-A3B`)** or any modern GGUF in **Docker**, or **offload inference completely to a fast LAN GPU or any OpenAI-compatible API endpoint** (vLLM, Ollama, remote `llama.cpp`, OpenAI, etc.) — without losing Uliya's built-in Vision, Tool-Calling, Web UI, or smaller UGOS models (`2B`/`4B`).

---

## ✨ Why This Exists

UGREEN ships an internal `.llama-server` build with Intel-tuned `llama.opt.so` kernels (`RunFfnMoeFusion`) hardcoded around `Qwen3.5-35B-A3B`'s `qwen35moe` architecture:

- **Big Discovery for Qwen 3.6:** `Qwen3.6-35B-A3B` keeps the `qwen35moe` architecture, so compatible `UD-Q4_K_M` / `UD-Q4_K_XL` quantizations run **natively** on UGOS's own tuned engine with **zero Docker**, hitting **`399.5 tok/s` prefill**, **`11.8–12.0 tok/s` decode**, **`0.94s` warm TTFT**, and **`1.84–2.26s` Vision**!
- **Qwen 4 & Custom Architectures:** Newer architectures like `Qwen4-35B-A3B` (with Engram / Per-Layer Embeddings) require upstream `llama.cpp` inside Docker (`warm` or `ondemand` mode).
- **LAN GPU / Cloud API Offload:** If you have a dedicated GPU server or OpenAI-compatible endpoint, `remote` mode offloads all 35B requests at **0 GiB NAS RAM**.

`ugos-custom-llm` intercepts **only** the target 35B model launch inside `infer_gateway_serv`'s existing `llama-server` launcher and routes it cleanly to one of four modes:

- **Mode 1 (`native` ★ Recommended Local — Zero Docker):** Rewrites `-m`, `--mmproj`, isolates `--slot-save-path`, and reuses UGOS's `chat_template.jinja` (`NATIVE_CHAT_TEMPLATE_FILE=auto`) directly onto UGOS's own `.llama-server` + `llama.opt.so`. **No Docker required, 399.5 tok/s prefill, 11.8–12.0 tok/s decode, ~2s Vision, 20.8 GiB free RAM.**
- **Mode 2 (`warm`):** Local always-on Docker container (`ghcr.io/ggml-org/llama.cpp:server-intel` or `server-vulkan`), **0 ms cold start**. Unlocks `Qwen4-35B-A3B` and any upstream GGUF architecture.
- **Mode 3 (`ondemand`):** Ephemeral local Docker container bound directly to UGOS's Unix socket, **0 GB idle RAM** between tasks.
- **Mode 4 (`remote`):** HTTP-aware Unix-to-HTTP/HTTPS proxy forwarding Uliya's requests to a separate LAN GPU server or OpenAI-compatible cloud API — **0 GB NAS RAM, zero Docker required on the NAS, 41+ tok/s measured over LAN!**
- **Selective passthrough & 100% reversible:** Smaller UGOS models (`qwen35_2b`, `Qwen3.5-4B`) pass untouched to `.llama-server`, and `llama-server.ugos.bak` is saved automatically.

---

## 📋 Prerequisites & Verified Hardware

- **Verified hardware:** **UGREEN NASync iDX6011 Pro** (Intel Core Ultra 7 255H, Intel Arc 140T iGPU, **64 GB** LPDDR5X RAM) running UGOS Pro.
- **Other UGOS Pro models (e.g. 32 GB `iDX6011` with Core Ultra 5 125H):** **Untested** for local 35B models; **Mode 4 (`remote`)** works independently of NAS RAM or iGPU.

1. **AI Console initialized:** Open **AI Console (Uliya)** in UGOS and download the built-in `Qwen3.5-35B-A3B` model once so UGOS creates its internal slot routing. (Stop/unload any running 35B instance in AI Console before switching.)
2. **SSH enabled:** Go to **Control Panel -> Terminal & SNMP -> SSH** and sign in with a `sudo`-capable admin account.
3. **For `native` Mode (Zero Docker — Best for `Qwen3.6-35B-A3B`):**
   - **No Docker needed!** Only ~21.5 GiB disk for `Qwen3.6-35B-A3B-UD-Q4_K_M.gguf` + `mmproj-F16.gguf`, leaving ~20.8 GiB free host RAM on a 64 GB iDX6011 Pro.
4. **For Docker Modes (`warm` / `ondemand` — Intended for `Qwen 4` or other GGUF architectures):**
   - Install **Docker** from **UGOS App Center** on an x86_64 Intel Core Ultra / Arc NAS.
   - **RAM & Disk:** **64 GB RAM (verified on iDX6011 Pro)** — `~40–44 GiB` disk (`MEM_LIMIT=48g`) for `Qwen4-35B-A3B` + Engram, or `~22 GiB` disk (`MEM_LIMIT=32g` Vulkan / `48g` SYCL) for upstream Docker builds of `Qwen3.6-35B-A3B`. (On a 64 GB iDX6011 Pro, **Mode 1 `native`** is strictly faster for `Qwen 3.6` than Docker.)
5. **For Remote Mode (`remote`) only:**
   - **No Docker or large NAS RAM needed** — only an OpenAI-compatible endpoint reachable over LAN or HTTPS.

> **UGOS Folder Permission Tip:** Never run `chmod` on UGOS's ACL-managed `/volume*/docker` root directory. Store models in a dedicated subfolder (e.g. `/volumeX/docker/ugos-custom-llm/models`).

---

## 🚀 3-Command Quickstart

```bash
git clone https://github.com/masewo/ugos-custom-llm.git
cd ugos-custom-llm
./setup.sh
```

The interactive wizard guides you through choosing **Mode (`native` / `warm` / `ondemand` / `remote`)**, selecting a verified model & quantization (`Qwen3.6-35B-A3B-UD-Q4_K_M` or `Qwen4-35B-A3B`), downloading files via resumable `curl`, and installing the reversible UGOS hook.

Check status or roll back cleanly anytime:

```bash
./setup.sh --status      # Inspect wrapper, Docker container, proxy & gateway API
./setup.sh --uninstall   # Restore original UGOS launcher (100% rollback)
```

---

## 🌐 Mode 4: `remote` — LAN GPU & OpenAI API Offload (0 GB NAS RAM, 41+ tok/s)

If you already run a GPU server on your LAN (NVIDIA RTX 3090/4090/5090, DGX Spark, Mac Studio, or a remote workstation) — or want to use an OpenAI-compatible cloud API key — `remote` mode lets UGOS Uliya run at full GPU speed while keeping **0 GiB** of your NAS RAM occupied.

How `scripts/remote-http-proxy.py` bridges UGOS (`infer_gateway_serv`) to any OpenAI-compatible server:

- **Rewrites `"model"` ID** on `/v1/chat/completions` (Uliya keeps requesting `Qwen3.5-35B-A3B-GGUF/Qwen3.5-35B-A3B-GGUF` while your server runs any model you choose).
- **Strips `llama.cpp`-only parameters** (`id_slot`, `cache_prompt`, `slot_id`, `n_predict`, etc.) by default so vLLM / Ollama / OpenAI endpoints never reject requests with HTTP 400.
- **Emulates UGOS gateway endpoints** (`/health`, `/v1/models`, `/props`, `/slots`) cleanly when the remote API only exposes OpenAI routes, with fast **5s probe timeout** (`--probe-timeout 5`) and optional `--health-always-ok` (`REMOTE_HEALTH_ALWAYS_OK=true`) for strict cloud APIs without `/health` or `GET /v1/models`.
- **Zero-buffering SSE streaming** (`text/event-stream`) and root-only `0600` config storage when using an optional `REMOTE_API_KEY`.

| Remote Server | Example `REMOTE_BASE_URL` | `REMOTE_STRIP_LLAMACPP_FIELDS` | `REMOTE_HEALTH_ALWAYS_OK` |
|---|---|---|---|
| **vLLM / SGLang** | `http://gpu-host.local:8000` | `true` (default) | `false` |
| **Ollama** | `http://gpu-host.local:11434` | `true` (default) | `false` |
| **Remote `llama-server`** | `http://gpu-host.local:8080` | `false` | `false` |
| **Cloud OpenAI-compatible API** | `https://api.example.com/v1` | `true` (default) | `true` |

---

## 📊 Real Hardware Benchmarks & Model Comparison

Measured end-to-end on an Intel Core Ultra 7 255H NAS (Intel Arc 140T iGPU, 64 GB LPDDR5X RAM) across **22 measured runs** plus **NAS -> LAN GPU remote offload**:

<p align="center">
  <img src="assets/benchmarks.svg" alt="Real NAS Benchmarks Chart" width="100%">
</p>

| Option / Quant | Where | Cold Start | 2.7k Prefill | Warm TTFT | Decode | Vision | Host MemAvail / RAM | Disk |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Mode 4: `remote` (vLLM GPU Server) ★** | **LAN GPU via NAS Unix Proxy** | **0s** | **1,300+ tok/s** | **0.317s** | **41.49 tok/s** | Backend-dep. | **0 GiB NAS** | **0 GiB NAS** |
| **Stock `Qwen3.5-35B-A3B`** | NAS Native (UGOS OpenCL) | — | 365.6 tok/s | 1.128s | **14.98 tok/s** *(11.4 @ 2.7k)* | **2.02s** | 19.0 GiB free | ~21 GiB |
| **Mode 1: `native` `Qwen3.6` `UD-Q4_K_M` (`chat_template.jinja`) ★** | **NAS Native via `:62891` (Zero Docker)** | **20–22s** | **399.5 tok/s** | **0.938s** | **11.81 tok/s** *(peak 12.44)* | **2.26s** | **20.8 GiB free** | **21.5 GiB** |
| Mode 1: `native` `Qwen3.6` `UD-Q4_K_M` (`rb=0` via `:62891`) | NAS Native via `:62891` (Zero Docker) | 22s | 399.5 tok/s | 0.971s | **11.96 tok/s** | **1.84s** *(with `</think>`)* | **20.8 GiB free** | 21.5 GiB |
| **Mode 1: `native` `Qwen3.6` `UD-Q4_K_XL` (`rb=0`)** | NAS Native (Zero Docker) | 45s | — | 1.216s | 10.21 tok/s | 3.01s | 20.2 GiB free | 21.7 GiB |
| Mode 1: `native` `Qwen3.6` `UD-Q4_K_XL` (`level_zero:0`) | NAS Native (Zero Docker) | 40s | 257.5 tok/s | 1.605s | 9.42 tok/s | 3.61s | 20.1 GiB free | 21.7 GiB |
| `Qwen3.6` `UD-Q4_K_XL` (`rb=0`) | NAS Docker (Vulkan) | — | — | 1.019s | 8.90 tok/s | 11.78s | **24.4 GiB free** | 21.7 GiB |
| `Qwen3.6` `UD-Q4_K_XL` *(thinking ON)* | NAS Docker (Vulkan) | 59s | 82.6 tok/s | **0.803s** | 9.10 tok/s | 26.66s *(thinking)* | 23.9 GiB free (25.9G ctn) | 21.7 GiB |
| `Qwen3.6` `UD-Q4_K_XL` (`rb=0`) | NAS Docker (Intel SYCL) | 54s | 49.4 tok/s | 1.048s | 8.45 tok/s | 3.98s | 14.2 GiB free (37.3G ctn) | 21.7 GiB |
| `Qwen3.6` `UD-IQ4_XS` (`rb=0`) | NAS Docker (Intel SYCL) | 49s | 48.6 tok/s | 0.951s | 7.17 tok/s | 4.18s | 18.5 GiB free (40.3G ctn) | 17.4 GiB |
| **`Qwen4` `UD-IQ4_XS` ★ (Best Local Qwen 4)** | NAS Docker (Intel SYCL) | 49s | **277.8 tok/s** | **0.725s** | 7.08 tok/s | 9.76s | 16.5 GiB free (41.2G ctn) | 40.2 GiB |
| `Qwen4` `UD-IQ4_XS` + MTP-2 + `mmproj-F16` | NAS Docker (Intel SYCL) | 55s | 177.7 tok/s | 0.805s | 7.38 tok/s | **9.39s** | 14.5 GiB free (36.5G ctn) | 40.2 GiB |
| `Qwen4` `UD-Q4_K_XL` | NAS Docker (Intel SYCL) | 50s | 233.1 tok/s | 0.736s | 6.87 tok/s | 10.51s | 12.3 GiB free (42.5G ctn) | 44.1 GiB |
| `Qwen4` `UD-Q3_K_XL` | NAS Docker (Intel SYCL) | 49s | 205.3 tok/s | 0.729s | 5.97 tok/s | 13.58s | 17.0 GiB free (39.6G ctn) | 39.1 GiB |
| `Qwen4` `UD-Q4_K_XL` | NAS Docker (Vulkan) | **19–31s** | 60.4 tok/s | 0.785s | **9.65 tok/s** | 15.33s | 21.6 GiB free (**27.0G ctn**) | 44.1 GiB |

All passing runs verified **Vision**, **Tool-Calling** (`get_disk_usage`), and **German Arithmetic** (`42 + 10 = 52`).

### Honest Pros & Cons (Which Option Should You Pick?)

| Choice | Pros | Cons | Best For |
|---|---|---|---|
| **Mode 4: `remote` (LAN GPU / Cloud API)** | **0 GiB NAS RAM**, `0.32s` TTFT, **41+ tok/s** measured over LAN | Needs a LAN GPU server or API key; Vision depends on remote model | **Best speed overall** if you have a GPU server or API |
| **Mode 1: `native` `Qwen3.6-35B-A3B` `UD-Q4_K_M` ★** | **Zero Docker**, **399.5 tok/s prefill**, **11.8–12.0 tok/s decode**, **~2s Vision**, **20.8 GiB free RAM**, keeps UGOS native checkpoint slots | Only supports `qwen35moe` + `Q4_K`/`Q6_K`/`Q8_0` weights (cannot run `IQ4_XS`/`MXFP4`/`Qwen4`) | **Best local NAS upgrade overall** |
| **Stock `Qwen3.5-35B-A3B` (UGOS)** | Slightly higher short-context decode (**14.98** vs **11.96 tok/s**; ties at 2.7k context: `11.4` tok/s) and `2.02s` vision; zero setup | Older model generation; slower 2.7k prefill (`365.6` vs `399.5 tok/s`) | Users who want zero changes at all |
| **`Qwen4-35B-A3B` `UD-IQ4_XS` + Docker `SYCL`** | Smartest local reasoning; **277.8 tok/s prefill** in Docker; **98.9% cache hits** on multi-turn chats | Decode capped at **~7.1–7.4 tok/s** by iGPU LPDDR5X bandwidth; ~41 GiB RAM; requires Docker | Users wanting **Qwen 4 quality** locally on a 64 GB NAS |

### Key Empirical Discoveries Behind the Defaults

> Deep-dive reverse-engineering logs, failure matrices, and upstream tracking are documented in [docs/TECHNICAL_NOTES.md](docs/TECHNICAL_NOTES.md) — relevant upstream Intel Arc / SYCL issues:
> - [ggml-org/llama.cpp#32322](https://github.com/ggml-org/llama.cpp/issues/32322) — SYCL MoE decode host/launch-bound on Intel Arc (~90 `MUL_MAT_ID`/token, graph replay only +9.7%)
> - [ggml-org/llama.cpp#33940](https://github.com/ggml-org/llama.cpp/issues/33940) — SYCL BF16 batched `MUL_MAT` fallback slowing `Qwen4-35B-A3B` on Intel Arc
> - [ggml-org/llama.cpp#34222](https://github.com/ggml-org/llama.cpp/issues/34222) — SYCL + `--spec-type draft-mtp` intermittent mid-decode stall on Intel Arc (why MTP is left disabled by default in Docker SYCL)

1. **Why Mode 1 `native` (`Qwen3.6` `UD-Q4_K_M`) beats even Stock Qwen 3.5 on key metrics:** `Qwen3.6-35B-A3B` uses the same `qwen35moe` model family as `Qwen3.5`, so UGOS's proprietary `.llama-server` (`llama.opt.so`) executes it natively via OpenCL `RunFfnMoeFusion` at **`399.5 tok/s` prefill** (beating Stock Qwen 3.5's `365.6 tok/s`, and 8× faster than upstream Docker SYCL, which currently dispatches un-fused `MUL_MAT_ID` ops per token — see [ggml-org/llama.cpp#32322](https://github.com/ggml-org/llama.cpp/issues/32322)), **`11.8–12.0 tok/s` decode** via `:62891`, **`0.938s` warm TTFT**, and **`1.84–2.26s` Vision** — while keeping UGOS's `--fixed-system-checkpoint-slots 1,2,3,4,5,6` intact.
2. **CRITICAL `NATIVE_CHAT_TEMPLATE_FILE=auto` discovery (`</think>` leak fix):** `infer_gateway_serv` sends `chat_template_kwargs: {"enable_thinking": false}` on standard requests. Because Qwen 3.6's embedded GGUF chat template ignores `enable_thinking=false` and forces a thinking turn, combining it with `--reasoning-budget 0` leaked a literal `</think>\n\n` prefix into `content`. Setting `NATIVE_CHAT_TEMPLATE_FILE=auto` reuses UGOS's sibling `Qwen3.5` `chat_template.jinja`, eliminating the `</think>` prefix completely, restoring clean Vision & Tool-Calling, and still allowing Deep Thinking whenever `enable_thinking=true` is explicitly requested.
3. **CRITICAL `native` mode quant compatibility (`RunFfnMoeFusion`):** UGOS's `llama.opt.so` MoE fusion kernel **only** supports standard `Q4_K` / `Q6_K` / `Q8_0` weights (`unsloth/Qwen3.6-35B-A3B-UD-Q4_K_M.gguf` and `UD-Q4_K_XL.gguf`). Tested failures on `.llama-server`:
   - `UD-IQ4_XS`, `UD-IQ4_NL`, and `MXFP4_MOE`: print `RunFfnMoeFusion warning: unsupported weight format` and output **corrupted garbage tokens** (`TTgALLOC...`) causing HTTP 500 errors.
   - `UD-Q4_K_S` and `ggml-org/Qwen3.6-35B-A3B-Q4_K_M`: abort in `ggml_backend_sycl_buffer_clear` (`UR_RESULT_ERROR_OUT_OF_RESOURCES` / `DEVICE_LOST`).
   - Do **not** force `ONEAPI_DEVICE_SELECTOR=level_zero:0` in `native` mode — UGOS's default OpenCL path beat `level_zero:0` across prefill (`399.5` vs `257.5 tok/s`), decode (`10.61` vs `9.42 tok/s`), and Vision (`2.69s` vs `3.61s`).
4. **Isolated slot checkpoints in `native` mode:** The wrapper appends `/ugos-custom-llm` to UGOS's `--slot-save-path` so Qwen 3.6 KV checkpoints never collide with or overwrite Stock Qwen 3.5 checkpoints.
5. **`REASONING_BUDGET=0` for Docker `Qwen3.6` Vision:** Inside upstream Docker containers (where UGOS's `chat_template.jinja` isn't applied automatically unless mounted), leaving thinking enabled caused a **26.7s** Vision delay (Docker Vulkan); setting `REASONING_BUDGET=0` cut Docker Vulkan Vision to **11.78s** and Docker SYCL to **3.98s**.
6. **Why Docker SYCL needs `MEM_LIMIT=48g` (even for `Qwen3.6`):** `qwen36-sycl-q4kxl` failed with `UR_RESULT_ERROR_OUT_OF_HOST_MEMORY` at `32g` because Level Zero SYCL buffers peak around **37.3 GiB** (`25.9 GiB` on Vulkan). Also `UR_L0_ENABLE_RELAXED_ALLOCATION_LIMITS=1` without `SYCL_CACHE_PERSISTENT=1` prevents `SIGSEGV` exit 139.

---

## 🏗️ How It Works

<p align="center">
  <img src="assets/architecture.svg" alt="Architecture diagram" width="100%">
</p>

| Mode | Cold Start | NAS RAM | Requirements | Best When |
|---|---|---|---|---|
| **`native` ★** | ~20s (idle unload by UGOS) | **~20.8 GiB free** (shared) | None (**0 Docker**) | **Best local Qwen 3.6 speed (`399.5` prefill, `~2s` Vision)** |
| **`warm`** | **0 ms** | ~26–42 GiB | Docker + `/dev/dri` | Running **Qwen 4** or arbitrary GGUFs with instant response |
| **`ondemand`** | ~20–55s | **0 GiB** when idle | Docker + `/dev/dri` | Occasional Docker usage; reclaim NAS RAM between tasks |
| **`remote`** | **0 ms** | **0 GiB** always | `python3` + LAN GPU / API | Best speed (**41+ tok/s**) + zero NAS load |

---

<details>
<summary><strong>🛠️ Manual Installation & Switching Models</strong></summary>

1. Copy `.env.example` to `.env` (defaults to **`native` mode** with `Qwen3.6-35B-A3B-UD-Q4_K_M.gguf` and `mmproj-F16.gguf`):
   ```bash
   cp .env.example .env
   ```
2. Download **Qwen 3.6** (`q4km` default for `native`, or `q4kxl`) or **Qwen 4** (`iq4xs` / `q4kxl` for Docker `warm`/`ondemand`) via resumable `curl`:
   ```bash
   ./scripts/download-model.sh --family qwen36 --quant q4km --dir ./models
   # or Qwen 4 (requires Docker warm/ondemand mode + --engram):
   ./scripts/download-model.sh --family qwen4 --quant iq4xs --engram q8 --dir ./models
   ```
3. *(Skip if using `native` or `remote`!)* For `warm` Docker mode only, start the container and verify health:
   ```bash
   docker compose -f docker-compose.warm.yml up -d
   curl -fsS http://127.0.0.1:18080/v1/models
   ```
4. Install the hook and restart UGOS AI gateway:
   ```bash
   sudo ./scripts/install.sh
   sudo systemctl restart llama_serv_sycl@aiconsole.service
   ```

</details>

<details>
<summary><strong>📦 Surviving UGOS AI Console Updates & Uninstalling</strong></summary>

An **AI Console update** inside UGOS App Center overwrites `/volume*/@aiconsole/llamacppSycl/llama-sycl/llama-sycl/llama-server`. Re-apply anytime with:

```bash
sudo ./scripts/install.sh
```

To permanently revert to stock UGOS behavior:

```bash
./setup.sh --uninstall
```

</details>

<details>
<summary><strong>🩺 Troubleshooting</strong></summary>

- **Native mode outputs a leading `</think>\n\n` before replies:** Keep `NATIVE_CHAT_TEMPLATE_FILE=auto` and leave `REASONING_BUDGET=` empty in `.env` so the wrapper automatically reuses UGOS's sibling `chat_template.jinja`.
- **Native mode outputs corrupted tokens (`TTgALLOC...`) or HTTP 500:** Ensure `MODEL_FILE` in `native` mode uses `UD-Q4_K_M` or `UD-Q4_K_XL` (standard `Q4_K`/`Q6_K`/`Q8_0` formats). `UD-IQ4_XS`, `UD-IQ4_NL`, `MXFP4_MOE`, and `Qwen4` are incompatible with UGOS's `RunFfnMoeFusion` kernel — use Docker `warm` mode for those instead.
- **Container exits with `UR_RESULT_ERROR_OUT_OF_HOST_MEMORY` or `139` on Intel SYCL:** Raise `MEM_LIMIT=48g` (for 64 GB NAS), ensure `UR_L0_ENABLE_RELAXED_ALLOCATION_LIMITS=1` is set, and ensure `SYCL_CACHE_PERSISTENT` is **not** set.
- **HTTP 400 from remote vLLM / Ollama / OpenAI server:** Keep `REMOTE_STRIP_LLAMACPP_FIELDS=true` so `id_slot` and `cache_prompt` are stripped cleanly.
- **Remote cloud API returns `GET /health -> {"status":"error"}`:** Set `REMOTE_HEALTH_ALWAYS_OK=true` in `.env` and re-run `sudo ./scripts/install.sh`.
- **Inspect live status:** Run `./setup.sh --status`.

</details>

---

## 📄 License

[MIT](LICENSE)
