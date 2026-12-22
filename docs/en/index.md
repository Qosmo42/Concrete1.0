# CoreInt-Lite single-core NPU

[中文](../zh/index.md) · v0.1 design review

**RISC-V NPU IP for edge vision and speech inference.** The Zvt matrix unit handles dense multiply-accumulate operations. RVV handles activations, reductions and requantization.

[Product specification](product/coreintnpu_product.md) · [Evaluation notes](product/coreintnpu_evaluation.md)

<a id="home-status" name="home-status"></a>

## Choosing a configuration

The public RTL baseline has 64 PEs. The 12 nm design targets **256 PEs**, with **512 PEs** under evaluation. Both configurations target 800 MHz and 1 GHz. Compare [theoretical peak throughput and bandwidth](product/coreintnpu_product.md#spec-peak) by precision and target clock.

| Status | Scope in v0.1 |
|---|---|
| **Verified** | [Two model hashes](product/coreintnpu_evaluation.md#eval-models) and [six baseline records](product/coreintnpu_evaluation.md#eval-simulator) checked against the reviewed revisions. This covers files and records only. |
| **Implemented** | [64-PE RTL with VLEN=128](product/coreintnpu_evaluation.md#eval-hardware) |
| **Design target** | [12 nm single core with 256 PEs](product/coreintnpu_product.md#spec-overview), clock sign-off pending |
| **Under evaluation** | [512-PE option](product/coreintnpu_product.md#spec-acceptance), pending data supply, dispatch and network comparisons |

<a id="home-architecture" name="home-architecture"></a>

## System architecture

![Single-core design target. Dashed blue lines show host and RV32 control. Solid green lines show the AXI4 and DMA data path between DRAM, SRAM, RVV and Zvt.](../assets/coreint-lite.svg)

The RV32 scalar core schedules work. The proposed data path uses DMA to move data from AXI4 into on-chip memory for RVV and the matrix unit. On-chip reuse determines the [external bandwidth requirement](product/coreintnpu_product.md#spec-integration).

<a id="home-validation" name="home-validation"></a>

## From model to verification

Import a quantized TFLite or JAX model into IREE / MLIR and compile the firmware. Check functional results with MPACT and measure cycles in RTL. Initial evaluation focuses on [MobileNetV1 INT8](product/coreintnpu_evaluation.md#eval-models) and [BF16 activations](product/coreintnpu_evaluation.md#eval-activation).

<a id="home-progress" name="home-progress"></a>

## Development progress

[Milestones](https://github.com/CoreIntuition/CoreIntNPUDocs/milestones) · [M1 Single-core verification](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/1) · [M2 Multi-core requirements](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/2)

Each tracking issue links to the engineering tasks and verification evidence across repositories.

[Hardware](https://github.com/CoreIntuition/CoreIntNPU) · [Compiler](https://github.com/CoreIntuition/CoreIntNPU-Compiler) · [Simulator](https://github.com/CoreIntuition/CoreIntNPU-MPACT)
