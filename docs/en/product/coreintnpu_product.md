# CoreInt-Lite product specification

[中文](../../zh/product/coreintnpu_product.md) · v0.1

- [Product scope](#spec-overview)
- [Peak throughput and bandwidth](#spec-peak)
- [Memory and integration](#spec-integration)
- [Compiler and models](#spec-compiler)
- [Process and acceptance](#spec-acceptance)

<a id="spec-overview" name="spec-overview"></a>

## Product scope

The public RTL baseline is a single 64-PE core. CoreInt-Lite targets edge vision, keyword spotting, speech and lightweight Transformer inference. Test 800 MHz first, then 1 GHz. The 512-PE design is an evaluation option.

| Parameter | Product target | Expansion study |
|---|---|---|
| Process and core count | 12 nm FinFET, single core | Same process and core count |
| Execution | RV32 scalar core, 256-bit RVV, Zvt matrix unit | Same software interface |
| Matrix array | **256 PE**, TE=32, COMPRATIO=1/4 | **512 PE**, TE=32, COMPRATIO=1/2 |
| Matrix registers | 16 tiles of 32×32 bytes, 16 KiB total | Same capacity, check port throughput |
| Target clocks | 800 MHz, 1 GHz | 800 MHz, 1 GHz |
| INT8 × INT8 → INT32 | 1,024 MAC/cycle | 2,048 MAC/cycle |
| BF16 × BF16 → FP32 | 512 MAC/cycle | 1,024 MAC/cycle |
| Local input target | 32 B/cycle | 64 B/cycle, evaluate dual 256-bit writeback |
| Planned on-chip SRAM | 0.5–1 MiB | 1–2 MiB, plus an equal-capacity comparison |
| Interfaces | 128-bit AXI4 data master, DMA, interrupt and control slave | Evaluate a second 128-bit data master |

INT32 and FP32 serve as accumulators or intermediates. Matrix peaks exclude RVV and scalar operations.

[中文 ↗](../../zh/product/coreintnpu_product.md#spec-overview)

<a id="spec-peak" name="spec-peak"></a>

## Peak throughput and bandwidth

| Array | Target clock | INT8 TOPS | BF16 TFLOPS | Local input GB/s | One AXI4 port GB/s | Two ports GB/s |
|---|---:|---:|---:|---:|---:|---:|
| **256 PE** | **800 MHz** | **1.6384** | **0.8192** | 25.6 | 12.8 | 25.6 |
| **256 PE** | **1 GHz** | **2.0480** | **1.0240** | 32.0 | 16.0 | 32.0 |
| 512 PE | 800 MHz | 3.2768 | 1.6384 | 51.2 | 12.8 | 25.6 |
| 512 PE | 1 GHz | 4.0960 | 2.0480 | 64.0 | 16.0 | 32.0 |

Dense theoretical peak = PE count × MACs per PE per cycle × 2 × GHz ÷ 1000. Each PE performs four INT8 or two BF16 MACs per cycle. Each MAC counts as two operations.

For 256 PEs, reaching both 2 INT8 TOPS and 1 BF16 TFLOPS requires at least 976.5625 MHz in theory. Only the 1 GHz target clears both thresholds.

[Local input rates](coreintnpu_evaluation.md#eval-hardware) assume continuous full tiles and reuse. External peaks assume one-way transfers on synchronous 128-bit ports. The second port is an option. Sustained throughput depends on protocol overhead, contention, writeback and external memory.

[中文 ↗](../../zh/product/coreintnpu_product.md#spec-peak)

<a id="spec-integration" name="spec-integration"></a>

## Memory and integration

- **Storage** includes ITCM, DTCM and the allocated shared region. Matrix registers are separate. One 512 KiB example uses 64 KiB ITCM, 256 KiB DTCM and 192 KiB shared memory.
- **Addressing** in Highmem places DTCM at `0x0010_0000` below the CSR base `0x0020_0000`. Map capacity above 1 MiB separately. Subtract stack and reserved space before tiling.
- **SoC** validation starts with a single AXI4 data port and interrupts. Select 32-bit APB or AXI-Lite for control. Test boot, address windows, cache synchronization, completion and recovery from errors and timeouts.
- **Transfers** compare synchronous copies and double-buffered DMA. Measure effective bandwidth, bank conflicts and overlap. Compiler DMA generation, dual ports and memory controller integration require verification.

[中文 ↗](../../zh/product/coreintnpu_product.md#spec-integration)

<a id="spec-compiler" name="spec-compiler"></a>

## Compiler and models

| Scope | Initial target | Validation |
|---|---|---|
| Front ends | Quantized TFLite via TOSA, JAX via StableHLO | Pin model, shapes and converter |
| Code generation | IREE / MLIR, LLVM, RVV and Zvt for RV32 firmware | Inspect placement, matrix instructions, tails and memory per layer |
| INT8 | Convolution, fully connected, matrix multiply, pooling and requantization | Check per-channel weights, activation zero points, rounding and saturation |
| BF16 | Matrix multiply, attention, reductions and normalization | Check accumulation, error and conversion overhead |
| Activations | ReLU, ReLU6, Clamp, Sigmoid, SiLU, GELU, Tanh and Softmax | Test fusion, tables, approximation and host fallback per precision |
| Models | MobileNetV1 and KWS, then YOLOv8n and BF16 speech or Transformer examples | Measure accuracy on real data, end-to-end latency, energy and host time |

Only a subset of operators and examples has implementation evidence. See [activation coverage](coreintnpu_evaluation.md#eval-activation) and [external quantization and PTQ gaps](coreintnpu_evaluation.md#eval-models).

[中文 ↗](../../zh/product/coreintnpu_product.md#spec-compiler)

<a id="spec-acceptance" name="spec-acceptance"></a>

## Process and acceptance

Area, typical power and sign-off clocks are pending. See [process evidence](coreintnpu_evaluation.md#eval-process).

| Milestone | Acceptance |
|---|---|
| 256 PE functional validation | Match RTL, simulator, compiler target and firmware. Compare INT8 and BF16 full tiles, tails, unaligned shapes and activations against reference outputs. |
| Independent 800 MHz and 1 GHz sign-off | Provide multi-corner post-route timing at 1.25 ns and 1.00 ns, area with real memory macros and power at matched load. Publish only validated clocks as achieved. |
| Software delivery | Pin versions and models. Report accuracy, P50/P95 latency, energy per inference, peak memory, placement and fallback share. |
| 512 PE review | Compare at equal clock, capacity and external bandwidth first. Evaluate dual ports separately and report network speedup, incremental area, power and energy per inference. |

[中文 ↗](../../zh/product/coreintnpu_product.md#spec-acceptance)
