# Validation results

## Build matrix

| Platform | Backend | Checks completed |
|---|---|---|
| Windows x64, RTX 5070 Ti SM120 | Pinned source, CPython 3.12, PyTorch 2.10.0+cu128 | Native build with existing matching EXL3 extension, model streaming, video order and cache replay |
| Windows x64, SM120 | Official 1.7.5 wheel, same environment | Built all project modules from a clean source tree in the existing Python environment. Native, EXL3, HTTP, decoder and video layout checks passed |
| Linux x86-64, Tesla T4 SM75 | Official 1.7.5 wheel, CPython 3.13, PyTorch 2.10.0+cu128 | Fresh environment, host and all project modules built. CLI, HTTP, GPU, EXL3 and video tests passed without weights |
| Linux x86-64, Tesla T4 SM75 | PyTorch 2.14.1+cu130 | Host and project modules compiled. Native GPU tests and CPU video layout tests passed. Full development EXL3 build stopped early |

### Linux verification

The Linux validation machine ran Ubuntu 24.04.5, GCC 13.3, CPython 3.13.18, driver 580.82.07 and FFmpeg 6.1.1. The GPU reported 15,360 MiB. The release build used CUDA Toolkit 12.8.1 components and the CUDA library headers from the PyTorch environment. The native-only CUDA 13 build used the system toolkit. The upstream source build reached 16 of 212 translation units on a two-vCPU instance before the test instance was released. It had reported no compiler error at that point. Its final link and runtime are unverified.

The release build passed the executable's version and help commands, loopback response and shutdown, CUDA sample staging, synthetic DFlash2 acceptance/rejection and two-page cache rewind, fused normalization against PyTorch, an EXL3 RMSNorm CUDA operation, DFlash2 hook installation, reversed FFmpeg clips and video layout checks. No model weights were transferred. These checks do not establish full Glimmer inference, throughput, memory fit or quality on the T4.

## First Windows model run

Windows x64, RTX 5070 Ti 16 GB, 32 GB system RAM, i7-8700K. The target was a Muse Glimmer 1.5 30B OpenUncensored EXL3 3.0 bpw quant with 6-bit head and vision tower. The assistant was a 4-bit mixed EXL3 Glimmer DFlash2 quant. All runs used Q6 target KV, 4 GiB RAM prompt cache, 1 GiB media cache, vision RAM offload and final-layer FP32. Draft KV was Q8 when enabled.

The host, C++ HTTP module, target, verification, paired normalization and QKV CUDA modules were built locally. The environment used CPython 3.12.10 and PyTorch 2.10.0+cu128. The EXL3 extension was reused from a build with matching compiled sources. Its SHA-256 was `8a142dc4c8024ba858de8d36c92d9efbf56c5e120119a5d194e3854975df60fe`.

## Synthetic tests

For each configuration, a fresh server received one arithmetic prompt, two four-second videos in opposite color order and an exact replay of the first video. The color clips use 384 × 224 H.264 at eight source fps and two sampled fps. Timings are client wall seconds including vision, generation and streaming. Each cell is one observation. Prompt length and reasoning can affect latency.

| Profile | First order | Reversed | Replay | Board memory |
|---|---:|---:|---:|---|
| 256K, DFlash2 15 | 2.97 s | 1.55 s | 0.58 s | 15,719 MiB observed during test |
| 32K, DFlash2 7 | 1.78 s | 1.64 s | 0.62 s | 14,886 MiB sampled peak, 1,448 MiB before launch |
| 32K, assistant off | 3.30 s | 3.08 s | 2.19 s | 13,072 MiB sampled peak, 1,421 MiB before launch |

All three configurations returned the expected text and both orders, terminated normally and recorded media-cache misses for distinct clips followed by a hit. The replay skipped vision encoding. Both draft runs reported native verification and target rounds. The separate CUDA test matched the EXL3 reference in 80 pointer-table comparisons.

## Interpretation

The two compact runs sampled total GPU memory with NVML at roughly 150 ms intervals on the same 16 GB card. The peak above pre-launch usage fell from 13,438 MiB to 11,651 MiB with the assistant disabled, a difference of about 1.75 GiB. Other GPU activity and short peaks can affect those estimates. The default run used spot readings. None of these measurements establish residency or speed on a physical 12 GB board. A lower-bitrate model or more offloading needs evaluation there.

The first tests establish basic integration and order sensitivity. They do not establish long-context retrieval, tool accuracy, sustained generation speed, scene-level understanding or parity across GPU architectures. Repeat the tests with the exact upstream pins after any dependency change.
