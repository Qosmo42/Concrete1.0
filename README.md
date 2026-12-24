# glimmer-exl3-cpp

[![Source checks](https://github.com/snirjhar-colab/glimmer-exl3-cpp/actions/workflows/checks.yml/badge.svg)](https://github.com/snirjhar-colab/glimmer-exl3-cpp/actions/workflows/checks.yml)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg)](LICENSE)

Local CUDA inference for **Muse Glimmer 1.5 30B** with EXL3 weights, DFlash2 and native temporal video. Windows x64 and Linux x86-64 builds are available from source.

**[Build on Windows or Linux](docs/build.md)** · **[Run the server and video client](docs/usage.md)** · **[Test coverage and memory measurements](docs/results.md)**

> [!IMPORTANT]
> **RTX 50 series (Blackwell, SM120) — use `--backend src`.** This is the build used for the RTX 5070 Ti performance results. Follow the [Windows and Linux build instructions](docs/build.md) and keep the default `--engine native`.

The executable embeds CPython. C++ and CUDA handle the HTTP bridge, eligible target and verification loops, fused normalization and projection pointer tables. ExLlamaV3, PyTorch and TabbyAPI provide the model, vision, scheduling, sampling and tool parsing. See [how inference works](docs/architecture.md).

## Choose a build

| Feature | Source (`--backend src`) | Release (`--backend release`) |
|---|:---:|:---:|
| Blackwell M16 GEMM kernels | Yes | No |
| CUDA QKV pointer tables | Yes | No |
| Native C++ target loop | Yes | No |
| Native DFlash2 verification | Yes | Yes |
| Native temporal video | Yes | Yes |

The table shows the default native engine with one visible SM120 GPU, a compatible DFlash2 assistant and vision enabled. The C++ target loop runs on eligible verification rounds. Other cases fall back to EXL3.

[dev-gvs](https://github.com/dev-gvs) developed the Blackwell M16 GEMM kernels in [ExLlamaV3 PR #817](https://github.com/turboderp-org/exllamav3/pull/817). The source build fetches [the pinned revision](https://github.com/dev-gvs/exllamav3/commit/7304fe3df2c7d61881d5774115d79545abb439ce). For other GPUs or a shorter build, `--backend release` uses the official EXL3 1.7.5 wheel and compiles the project's native modules locally.

Windows on SM120 has passed streamed model tests. Linux on SM75 has passed native module, CUDA, EXL3, HTTP and decoder checks without weights. **12 GiB remains a development target.** See [source provenance](docs/sources.md).

## Checkpoints

Choose one target. Add a DFlash2 assistant for speculative decoding.

| Model | Hugging Face links |
|---|---|
| OpenUncensored by snirjhar-colab | [2.5 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-2.5bpw-H6-V6) · [3.0 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.0bpw-H6-V6) · [3.5 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.5bpw-H6-V6) · [4.0 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-4.0bpw-H6-V6) · [4.5 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-4.5bpw-H6-V6) |
| Stock by Honkware | [2.5 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-2.5bpw) · [3.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-3.0bpw) · [3.5 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-3.5bpw) · [4.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-4.0bpw) · [4.5 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-4.5bpw) |
| Stock by aktor-lab | [3.0 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-3.0bpw) · [3.5 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-3.5bpw) · [4.0 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-4.0bpw) |
| Stock by SharkQuant | [5.0 bpw](https://huggingface.co/SharkQuant/Muse-Glimmer-1.5-30B-EXL3-5.0bpw) |
| DFlash2 assistants | [aktor-lab 4.0 bpw mixed](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-assistant-EXL3-4.0bpw-mixed) · [Honkware 3.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-assistant-exl3-3.0bpw) |

The Windows tests used OpenUncensored 3.0 bpw and the 4.0 bpw mixed assistant. See [model sizes, credits and pinned download commands](docs/models.md).

## Run after building

Set GLIMMER_MODEL and GLIMMER_DRAFT to local directories or pass the directory arguments directly. The examples use the OpenUncensored target from the [model guide](docs/models.md). For stock weights, replace `models/openuncensored` with your chosen target directory.

```powershell
.\glimmer-exl3-cpp.exe -m .\models\openuncensored --draft-model .\drafts\assistant --profile compact
```

```bash
./glimmer-exl3-cpp -m ./models/openuncensored --draft-model ./drafts/assistant --profile compact
```

Use `--check` to check metadata and build files without loading the model. Stop with Ctrl+C.

| Profile | Context | DFlash2 proposals | Prefill chunk | Target / draft KV |
|---|---:|---:|---:|---|
| `16gb` (default) | 262,144 | 15 | 512 | Q6 / Q8 |
| `compact` | 32,768 | 7 | 256 | Q6 / Q8 |
| `compact --draft 0` | 32,768 | Off | 256 | Q6 / Off |

Each profile keeps the vision tower in RAM between uses, enables FP32 on the final vision MLP, and reserves a 4 GiB RAM prompt cache plus 1 GiB of media cache. Explicit flags override profiles. Use `--help` for context, KV, vision, draft, port and reasoning controls. `--engine reference` skips the native scheduling, target and pointer hooks while retaining the selected EXL3 backend.

## Video and tools

Connect an OpenAI-compatible client to `http://127.0.0.1:8099/v1` and use the generated **api_key** from `.work/tabby/api_tokens.yml`. Keep that file private. The chat endpoint accepts inline `video_url` parts. A client must forward these parts for native video to work.

In a second terminal with the same Python environment activated, run a short MP4 or the synthetic test.

```text
python -B scripts/ask_video.py clip.mp4 "What changed first?" --fps 2
python -B tests/smoke.py
```

The server processes temporal frame pairs and timestamps up to 120 sampled frames. Audio is ignored. Typical inputs are short 480p or 540p clips. [Decoder limits and preprocessing](docs/architecture.md) cover variable-rate inputs, temporary file use and memory ceilings.

## Verification

- `tests/native_smoke.py` checks HTTP, acceptance, rollback and fused CUDA normalization without a model.
- `tests/backend_smoke.py` runs EXL3 RMSNorm on the GPU and checks the video and round hooks plus real FFmpeg decoding.
- `tests/video_units.py` checks temporal order, duplicate frames, pixel pooling, image regression and URL rejection without model weights.
- `tests/qkv.py` compares CUDA pointer tables against EXL3 on a single SM120 GPU. Run while the server is stopped.
- `tests/smoke.py` exercises streamed text, opposite color sequences and a replay against a running instance. It generates its own four-second clips. Look for two media misses and a hit on a fresh server.

## Contributing

See [contribution guidelines](CONTRIBUTING.md) for formatting, test coverage and performance reports. For sensitive issues, see [security and privacy](SECURITY.md).

## License and credits

Released under the [GNU Affero General Public License v3.0 only](LICENSE). Upstream code retains its original notices. See the [source inventory](docs/sources.md) for ExLlamaV3, TabbyAPI, cpp-httplib and model credits.

This independent project builds on work by Meta, Turboderp, dev-gvs, the TabbyAPI contributors, yhirose and the llama.cpp community. Model weights and third-party binaries are distributed separately by their respective publishers.
