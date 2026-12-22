# CoreInt-Lite evaluation notes

[中文](../../zh/product/coreintnpu_evaluation.md) · v0.1

- [Hardware and data supply](#eval-hardware)
- [Process evidence](#eval-process)
- [Activation operators](#eval-activation)
- [Models and quantization](#eval-models)
- [Simulator baseline](#eval-simulator)
- [Reproducing the review](#eval-reproduce)

<a id="eval-hardware" name="eval-hardware"></a>

## Hardware and data supply

| Item | Available evidence | 256 and 512 PE checks |
|---|---|---|
| Array and decode | [Parameters](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/coreintnpu/Parameters.scala#L181), [front end](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/design/RvvFrontEnd.sv#L156) and [array macros](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/inc/rvv_backend_define.svh#L199-L224) use VLEN=128, TE=16 and 64 PEs | VLEN=256, TE=32, ratios 1/4 and 1/2 respectively. Check ports, dispatch, masks and tails. |
| Numerics | INT8 accumulates into INT32. [BF16 mode](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/design/Zvt/zvt_pe_array.sv#L279-L281) accumulates into FP32. | Compare final ELF and RTL. For RVV fallback, extend both operands to 16 bits, handle zero points and use widening MACs into 32 bits. |
| Memory | [Memory map](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/coreintnpu/Parameters.scala#L74-L106) defaults to 8 KiB ITCM and 32 KiB DTCM. The reference SoC has a separate [4 MiB SRAM](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/soc/CrossbarConfig.scala#L108-L138). | A 4 KiB stack and 4 KiB reservation leave 24 KiB or 1016 KiB from 32 KiB or 1 MiB DTCM. Check linker maps and peak workspace. |
| Compiler | [Matrix codegen](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUMatrixCodegen.cpp) and [placement costs](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUAffinityAnnotation.cpp#L165-L171) depend on current tiling and assumptions including 64 PEs, 800 MHz and 16 B/cycle. | Align target, tiling, accumulator layout, tails and Roofline inputs. Verify actual device and Zvt/RVV instructions. |
| DMA | A [driver](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/dma.md) exists. [DTCM copy lowering](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPULowerDTCMCopies.cpp#L29-L50) lists DMA generation as pending. | Test alignment, queues, waits, timeouts, double buffering and copy fallback. |

**Local input.** A BF16 2×2 accumulator grid with TE=32 and tk=2 consumes 512 B per step for 16,384 FLOP, or 32 FLOP/B. At 256 and 512 PEs the ideal step takes 16 and 8 cycles respectively, requiring 32 and 64 B/cycle. A 128-bit external port at 800 MHz supplies at most 12.8 GB/s, so reuse matters. See [theoretical peaks](coreintnpu_product.md#spec-peak).

**Dispatch.** With 16 loads and 16 matrix micro-operations per step, 512 PEs require four issues per cycle. Three-wide issue caps utilization at 8/11 ≈ 72.7% for an isolated step or 75% across steps. Use waveforms to verify overlap and stalls.

**Sustained throughput.** A 64×64×64 BF16 GEMM performs 262,144 MACs. Ideal cycles are 512 and 256 respectively. An 80% engineering target allows up to 640 and 320 cycles in the K loop including loads and stalls. Report initialization and writeback separately. Moving 16 KiB each of inputs and results through one shared 64 B/cycle port takes at least 512 cycles.

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-hardware)

<a id="eval-process" name="eval-process"></a>

## Process evidence

The [SRAM wrapper](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/Sram.v#L33-L179) and [clock gating](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/ClockGate.sv#L30-L44) include 12 nm support. [Early synthesis](https://github.com/CoreIntuition/CoreIntNPU/commit/e06c575e5795330d9e0b04ad155fa545931fd436) and [GF12 LSU records](https://github.com/CoreIntuition/CoreIntNPU/commit/3f22e191b9b4eed3c3e955ed88849b16d5ea114c) cover specific designs and constraints. The [GF12 characterization](https://github.com/CoreIntuition/CoreIntNPU/commit/86379dcde8c51da43eb7b8ec5d0b3d9ef387b74b) reports 1,688 cycles including writeback for 64-PE INT8 GEMM 32×256×32, about 155.3 MAC/cycle or 60.7% utilization. This microbenchmark cannot establish full-network performance or scaling.

Full-core timing, area and power for both target arrays at both clocks remain unverified. Use matched libraries, memory capacity, temperature and workloads.

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-process)

<a id="eval-activation" name="eval-activation"></a>

## Activation operators

The matrix unit handles MACs. Activation evidence includes compiler generation tests, standalone RVV kernels, lookup tables and graph patterns. Verify placement and fusion independently. P0 denotes initial acceptance scope and P1 later compatibility work.

| Operator | INT8 evidence or candidate | BF16 evidence or candidate | Acceptance focus |
|---|---|---|---|
| ReLU / ReLU6 / Clamp | Two MatMul + Bias + ReLU truncation tests. MobileNetV1 has 27 fused ReLU6 nodes. | Three StableHLO Clamp tests plus Max/Min | P0. Zero points, quantized 6, rounding and saturation |
| Sigmoid / Logistic | 256-entry LiteRT Micro LUT and RVV gather | 12 StableHLO Logistic tests, RVV kernel with FP32 computation | P0. Change scale and zero point, test tails and extrema |
| SiLU / Swish | Evaluate LUT or multiply after Sigmoid and requantize | x × sigmoid(x) | P0. Check fusion and intermediate stores. YOLOv8n has 57 FP32 patterns. |
| GELU | Fixed-point graph pending, evaluate LUT or floating point | Gemma gated Tanh-GELU kernel, Erf/Erfc expansion | P0. Test exact and approximate forms, gated and standalone |
| Tanh / Erf / Exp | Evaluate piecewise or LUT implementations | Three Linalg cases each, 12 StableHLO cases each for Tanh and Exp. FP32 approximation. | P0. Compare fast math, near-zero values and saturation |
| Softmax | MobileNetV1 quantized graph with table, shifts and reductions | Three Linalg cases and standalone RVV kernel. Host fallback possible. | P0. Row lengths, masks, extreme logits, row sum and placement |
| LeakyReLU / PReLU | Compare, fixed slope and Select | Multiply and Select | P1. Broadcast and rounding |
| HardSigmoid / HardSwish | Linear transform, Clamp, multiply and requantize | Linear transform, Clamp and multiply | P1. Check slope, offset and bounds |
| Abs / Neg / Ceil / Floor | Abs and Negate cases | All four have cases | P1. Minimum integer, negative zero and overflow |
| Generic LUT | Specialized Logistic kernel, TOSA Table nodes | Evaluate FP32 approximation and BF16 writeback | P1. Index width, interpolation and lifetime |

1. **Generated code.** Compare [fast math](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUApproximateMath.cpp#L113-L247) against `--coreintnpu-fast-math=false` and an independent high-precision reference. Include NaNs, infinities and tiny values. Clamp can return the upper bound for NaN.
2. **Standalone kernels.** [Sigmoid](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/bf16_activations/sigmoid_bf16_cocotb_test.py#L25) and [Softmax](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/bf16_activations/softmax_bf16_cocotb_test.py#L25) use 3 and 4 ULP respectively with tiny absolute-error exceptions. These limits apply to those tests only. Verify whether generated code follows the [Gemma GELU](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/gemma_kernels/rvv_tanh_gelu_mul.cc) path.
3. **Tables and fusion.** [INT8 Logistic](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/sw/opt/litert-micro/logistic.cc#L32-L83) splits a static table into two 128-entry parts. Exercise multiple quantization settings in one process. Extend [fused ReLU tests](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/models/linalg/check_gen_templates/matmul_bias_relu_trunc_i8.mlir) to zero points, double rounding and saturation.

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-activation)

<a id="eval-models" name="eval-models"></a>

## Models and quantization

JAX enters via StableHLO and quantized TFLite via TOSA. Regular contractions and some convolutions can match [Zvt](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/matrix_codegen.md#L143-L161). Inspect RVV and [host placement](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/affinity_placement.md#L98-L121) for depthwise, zero points, dynamic shapes and irregular reductions. A single target cannot assume host fallback. ONNX and PyTorch need independent end-to-end validation.

The records below use `tosa_converter_for_tflite 2026.02.0` and stop at import. SHA-256 identifies each original file.

| Sample and SHA-256 | FlatBuffer | TOSA import | Implication |
|---|---|---|---|
| [MobileNetV1 0.25 INT8 dummy](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/tutorial/tfmicro/models/mobilenet_v1_0.25_224_int8_dummy.tflite) · `7ed91e83b0c7892de252109e7dd6045ee2632f25dd80523cbefebabcb86e36d1` | 38 nodes, 15 Conv2D and 13 depthwise layers with 14 + 13 fused ReLU6. All 28 use multiple weight scales with zero weight offsets and single-scale inputs with nonzero offsets. | 33 Rescale (28 per-channel, 5 per-tensor), 27 Clamp, 4 Table with 513-entry i16 tables. Bytecode 242547 B. | Test asymmetric activations, symmetric weights, depthwise and quantized Softmax. Dummy data only supports pipeline and numerical checks. |
| [YOLOv8n-160](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/examples/yolo-tflite-aot/yolov8n_160.tflite) · `d4a103289b8d1cc00fb86dea7a9318b60a3d7090e0a4ecabc1af5e80d8624252` | 254 nodes, 64 convolutions, 58 Logistic and 57 x × Logistic(x) patterns | 64 Conv2D, 58 Sigmoid, 60 Mul, Exp, reductions and reciprocals. FP32 compute tensors. | Check SiLU fusion. Export separate INT8 and BF16 models for detection accuracy and latency. |

All 27 Clamp nodes use the full i8 range. Inspect output scale, zero point and preceding Rescale to establish ReLU6 semantics. Confirm actual instructions and placement separately.

[RaiseApplyScale](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPURaiseApplyScale.cpp) handles some requantization patterns. Retain activation offsets, weight axes and per-channel scales. Check bias, rounding and saturation. Standalone PTQ needs representative calibration, separate validation data and layer sensitivity analysis. BF16 speech and Transformer reports also need accuracy, sequence length, KV cache, external traffic and latency.

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-models)

<a id="eval-simulator" name="eval-simulator"></a>

## Simulator baseline

[CoreIntNPU-MPACT](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/README.md) supports functional simulation and co-simulation. [Vector length](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/sim/coreintnpu_v2_state.h#L66) is 16 bytes. Moving to 32 bytes requires checking [M4 semantics](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/sim/coreintnpu_m4_instructions.cc), matrix state, firmware ABI and tests. Use RTL for cycles and stalls.

The [six compiler examples](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/CMakeLists.txt) target VLEN=128. The JSON fields `cycles.total` and `mem_traffic.ddr` support regression comparisons at a fixed version. Do not convert these counts to chip latency at 800 MHz or 1 GHz or compare precisions across different inputs and pipelines.

| Example and baseline | MPACT total | DDR read bytes | DDR write bytes |
|---|---:|---:|---:|
| [ToyADMOS · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/anomaly_detection_test.baseline.json) | 44,418 | 1,105,088 | 6,688 |
| [KWS · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/keyword_spotting_test.baseline.json) | 247,060 | 4,189,728 | 288,304 |
| [MobileNetV1 · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/mobilenetv1_test.baseline.json) | 1,109,994 | 13,247,904 | 1,651,616 |
| [MobileNetV1 · TFLite INT8](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/mobilenetv1_tflite_test.baseline.json) | 2,161,790 | 3,912,307 | 803,988 |
| [Person Detection · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/person_detection_test.baseline.json) | 676,293 | 8,199,680 | 927,240 |
| [ResNet8 CIFAR-10 · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/resnet8_cifar10_test.baseline.json) | 318,356 | 5,534,976 | 344,360 |

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-simulator)

<a id="eval-reproduce" name="eval-reproduce"></a>

## Reproducing the review

| Repository | Revision | Review scope |
|---|---|---|
| [CoreIntNPU](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/README.md) | `faab982c` | RTL, memory map, kernels and physical implementation history |
| [CoreIntNPU-Compiler](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/README.md) | `73420ffc` | Transforms, placement, HAL, DMA, models and baselines |
| [CoreIntNPU-MPACT](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/README.md) | `391b2efc` | Simulation, instruction semantics and vector length |

The three reviews were independent. The compiler pins hardware at `2877b354`. Record actual submodules, tools, build flags, firmware and model hashes before a joint run.

Configure the dev build first. Run the following from the compiler repository root. Discovery found 38 + 3 + 12 = 53 model tests, 3 transform tests and 6 examples. Build the compiler, backends and test artifacts before replacing `-N` with `--output-on-failure --no-tests=error` per group. Examples may download dependencies.

```bash
ctest --preset dev -N -R '^tests/transforms/(approximate_math|raise_apply_scale|matrix_codegen)'
ctest --preset dev -N -R '^tests/models/(linalg|stablehlo)/(matmul_bias_relu_trunc_i8|logistic_.*bf16|softmax_bf16|tanh_.*bf16|erf_bf16|clamp_.*bf16)'
ctest --preset dev -N -R '^tests/models/linalg/exp_bf16_'
ctest --preset dev -N -R '^tests/models/stablehlo/exponential_rank[0-9]+_bf16_'
ctest --preset dev -N -R '^tests/examples/'
```

Discovery alone establishes no passing tests. Full model, RTL, board and commercial process validation remain pending.

[中文 ↗](../../zh/product/coreintnpu_evaluation.md#eval-reproduce)
