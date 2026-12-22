# CoreInt-Lite 评估记录

[English](../../en/product/coreintnpu_evaluation.md) · v0.1

- [硬件与供数](#eval-hardware)
- [工艺证据](#eval-process)
- [激活算子](#eval-activation)
- [模型与量化](#eval-models)
- [模拟器基线](#eval-simulator)
- [复核版本与测试](#eval-reproduce)

<a id="eval-hardware" name="eval-hardware"></a>

## 硬件与供数

| 检查项 | 当前证据 | 256 PE 和 512 PE 验证工作 |
|---|---|---|
| 阵列与译码 | [向量参数](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/coreintnpu/Parameters.scala#L181)、[前端](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/design/RvvFrontEnd.sv#L156)和[阵列宏](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/inc/rvv_backend_define.svh#L199-L224)对应 VLEN=128、TE=16、64 PE | VLEN 提升至 256，TE 提升至 32。256 PE 使用 1/4 比例，512 PE 需新增 1/2 比例。检查端口、派发、掩码与尾块 |
| 数值 | INT8 矩阵乘加累加至 INT32。[BF16 格式选择](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/rvv/design/Zvt/zvt_pe_array.sv#L279-L281)对应 BF16 输入、FP32 累加 | 对照最终 ELF 与 RTL 输出。RVV 回退需先扩展两侧整数到 16 位并处理零点，再以 SEW=16 加宽乘加至 32 位 |
| 存储与系统接口 | [存储映射](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/coreintnpu/Parameters.scala#L74-L106)默认配置之外另有 Highmem。默认 ITCM 8 KiB、DTCM 32 KiB。参考 SoC 的 [4 MiB SRAM](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/chisel/src/soc/CrossbarConfig.scala#L108-L138)为独立地址区 | 默认栈与保留区各 4 KiB，32 KiB 和 1 MiB DTCM 可分别预算 24 KiB 与 1016 KiB。按模型核对链接映射及峰值工作区 |
| 编译器 | [矩阵生成](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUMatrixCodegen.cpp)与[放置成本模型](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUAffinityAnnotation.cpp#L165-L171)依赖现有分块和 64 PE、800 MHz、16 B/拍等假设 | 统一目标描述、分块、累加器布局、尾块与 Roofline 参数。检查每个任务的实际设备以及 Zvt 和 RVV 指令 |
| DMA | [DMA 驱动](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/dma.md)和测试已存在，[DTCM 拷贝变换](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPULowerDTCMCopies.cpp#L29-L50)仍将 DMA 生成列为待办 | 验证对齐、异步队列、等待、超时、双缓冲和拷贝回退。区分可调用的驱动与自动生成的代码 |

**输入带宽推导**　以 BF16、2×2 累加网格、TE=32、tk=2 为例。每步读取 A 和 B 共 512 B，计算 16,384 FLOP，算术强度 32 FLOP/B。256 PE 理想用时 16 拍，需 32 B/拍。512 PE 理想用时 8 拍，需 64 B/拍。结果写回与 DMA 争用另计。800 MHz 下单路 128 位外口仅有 12.8 GB/s 理论带宽，必须依靠片上复用。

**派发限制**　按每步 16 个加载和 16 个矩阵微操作估算，512 PE 需每拍派发 4 个微操作。三发射时单步独立取整上限为 8/11 ≈ 72.7%，跨步连续派发上限为 75%。验证四发射或减少微操作数时，需用波形确认实际拆分、重叠和写回停顿。

**持续吞吐测量**　BF16 的 64×64×64 GEMM 共 262,144 MAC，256 PE 和 512 PE 理想用时分别为 512 拍和 256 拍。若沿用 80% 内核利用率的工程目标，K 循环含输入加载及停顿分别需 ≤640 拍和 ≤320 拍。另报含初始化及结果写回的端到端数据。单个共用 64 B/拍端口搬运 16 KiB 输入及 16 KiB 累加结果至少需要 512 拍。 参见[对应的理论峰值](coreintnpu_product.md#spec-peak)。

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-hardware)

<a id="eval-process" name="eval-process"></a>

## 工艺证据

[SRAM 封装](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/Sram.v#L33-L179)和[时钟门控](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/hdl/verilog/ClockGate.sv#L30-L44)包含 12 nm 适配。[早期综合记录](https://github.com/CoreIntuition/CoreIntNPU/commit/e06c575e5795330d9e0b04ad155fa545931fd436)与 [GF12 LSU 记录](https://github.com/CoreIntuition/CoreIntNPU/commit/3f22e191b9b4eed3c3e955ed88849b16d5ea114c)只覆盖相应设计和约束。现有 [GF12 表征记录](https://github.com/CoreIntuition/CoreIntNPU/commit/86379dcde8c51da43eb7b8ec5d0b3d9ef387b74b)中，64 PE 的 INT8 GEMM 32×256×32 含结果写回用 1,688 拍，约 155.3 MAC/拍，阵列利用率约 60.7%。该微基准无法直接外推到扩展阵列或整网。

两种目标阵列在两个频点的整核时序、面积与功耗均待验证。比较时需统一工艺库、存储容量、温度与负载。

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-process)

<a id="eval-activation" name="eval-activation"></a>

## 激活算子

矩阵单元主要处理乘加。激活通常由 RVV、定点查表或编译器展开的数值近似完成。下表的“用例”指编译仓库已有生成检查，“内核”指硬件仓库有独立软件实现，“组合”指可用现有基础运算表达、仍需打通目标模型。“模型”只确认模型文件含该结构。以上证据均不自动保证算子在目标 NPU 上执行或已与矩阵操作融合。P0 为首版验收项，P1 为后续兼容项。

| 激活或相关算子 | INT8 路径与证据 | BF16 路径与证据 | 产品验收重点 |
|---|---|---|---|
| **ReLU / ReLU6 / Clamp** | MatMul + Bias + ReLU + 截断有 2 个用例。MobileNetV1 含 27 处融合 ReLU6 | StableHLO 有 3 个 Clamp 用例及 Max/Min 用例 | P0。校验零点、6 的量化边界、舍入及饱和。截断用例不能替代重定标验证 |
| **Sigmoid / Logistic** | LiteRT Micro 有 256 项 INT8 LUT 和 RVV gather 内核 | 12 个 StableHLO Logistic 用例，另有 BF16 输入、FP32 计算的 RVV 内核 | P0。轮换多组 scale/zero point，检查表缓存、极值与尾部长度 |
| **SiLU / Swish** | 建议验证定点查表或 Sigmoid 后乘法、重定标 | 组合为 x × sigmoid(x)，可复用 Sigmoid 路径 | P0。YOLOv8n 样例检出 57 组 FP32 结构，优先验证 BF16 与 INT8 融合及中间写回 |
| **GELU** | 暂缺等价定点整图证据，按层选择浮点或新增查表 | Gemma 有 Tanh-GELU × Up 的 RVV 内核。另一条路径为 Erf/Erfc 展开 | P0。分别验收精确式与 Tanh 近似式，区分门控乘法和独立 GELU |
| **Tanh / Erf / Exp** | 暂缺通用 INT8 直接实现证据，可评估分段近似或 LUT | Linalg 各有 3 个 BF16 用例，StableHLO 另有 BF16 Tanh 和 Exp 用例各 12 个。近似变换在 FP32 中计算 | P0。对照快速数学开关，检查饱和区、零点附近及大负数 |
| **Softmax** | MobileNetV1 有量化图实例，导入后涉及查表、移位、归约 | 3 个 Linalg 用例和独立 BF16 RVV 内核。未分解的根算子在异构放置时可能回到 Host | P0。短行、长行、掩码、极大 logits、行和误差及实际设备放置 |
| LeakyReLU / PReLU | 比较、定点负斜率乘法及 Select 组合 | 乘法和 Select 组合 | P1。标量斜率、逐通道广播和负区间舍入 |
| HardSigmoid / HardSwish | 线性变换、Clamp、乘法及重定标组合 | 线性变换、Clamp 和乘法组合 | P1。核对框架斜率、偏置与截断点，补端到端样例 |
| Abs / Neg / Ceil / Floor | Abs、Negate 有用例。取整关注浮点转定点边界 | 有 Abs、Negate、Ceil、Floor 用例 | P1。最小负数、负零、溢出与类型转换 |
| 通用 LUT | 已有专用 Logistic 内核，TOSA 图中有 Table 节点 | 优先用 FP32 近似后回写 BF16 | P1。明确索引位宽、插值和表生命周期，通用自动生成待补 |

**三条需要独立验收的实现路径**

1. **编译器生成。** [快速数学变换](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPUApproximateMath.cpp#L113-L247)默认启用，对 Tanh、Exp、Erf 和特定 Erfc 展开做近似。用 `--coreintnpu-fast-math=false` 建立对照，保留编译产物、误差分布和每元素周期。对照实现也需与独立高精度参考比较。当前近似实现的 Clamp 对 NaN 可返回上界，测试集应包含 NaN、正负无穷和极小值，记录业务允许的行为。
2. **独立 RVV 内核。** [Sigmoid](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/bf16_activations/sigmoid_bf16_cocotb_test.py#L25)与 [Softmax](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/bf16_activations/softmax_bf16_cocotb_test.py#L25)测试分别使用 3、4 ULP 限制，并对极小绝对误差设例外。该容差只适用于对应内核。[Gemma GELU](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/rvv/ml_ops/gemma_kernels/rvv_tanh_gelu_mul.cc)具备独立实现，需验证代码生成是否得到相同路径。
3. **定点查表与融合。** [INT8 Logistic](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/sw/opt/litert-micro/logistic.cc#L32-L83)使用静态表和初始化标志，按 128 项拆半。优先测试同一进程中不同量化参数的多层调用，扩展 VLEN 时检查表分段和索引。对[融合 ReLU 用例](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/models/linalg/check_gen_templates/matmul_bias_relu_trunc_i8.mlir)另补有零点、双舍入及饱和的输出校验。

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-activation)

<a id="eval-models" name="eval-models"></a>

## 模型与量化

**编译路径**　JAX 经 StableHLO、已量化 TFLite 经 TOSA 导入 IREE / MLIR。规则矩阵收缩和部分卷积可匹配 [Zvt](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/matrix_codegen.md#L143-L161)。深度卷积、带零点计算、动态形状或不规则归约需逐层检查 RVV 和 [Host 放置](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/docs/design/affinity_placement.md#L98-L121)。单目标编译不能假设有 Host 回退。ONNX 和 PyTorch 仍需独立端到端验证。

**已完成的模型检查**　下表沿用前期 `tosa_converter_for_tflite 2026.02.0` 的解析与导入记录。本次复核两份模型的 SHA-256。导入结果只说明图结构和量化信息，不代表整图已经在目标阵列上运行。

| 可复核样例 | FlatBuffer 解析 | TOSA 导入结果 | 对产品的含义 |
|---|---|---|---|
| [MobileNetV1 0.25 INT8 dummy](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/tests/cocotb/tutorial/tfmicro/models/mobilenet_v1_0.25_224_int8_dummy.tflite) · SHA-256 `7ed91e83b0c7892de252109e7dd6045ee2632f25dd80523cbefebabcb86e36d1` | 38 个节点。15 个 Conv2D、13 个 Depthwise，其中 14 + 13 个融合 ReLU6。28 层权重均有多个 scale、零点全为 0，输入均单 scale、非零零点 | 33 个 Rescale，其中 28 个逐通道、5 个逐张量。27 个 Clamp，4 个使用 513 项 i16 表的 Table。字节码 242547 B | 优先验证非对称激活与对称权重、Depthwise 和量化 Softmax。dummy 样例只用于数值与链路回归 |
| [YOLOv8n-160](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/examples/yolo-tflite-aot/yolov8n_160.tflite) · SHA-256 `d4a103289b8d1cc00fb86dea7a9318b60a3d7090e0a4ecabc1af5e80d8624252` | 254 个节点。64 个卷积、58 个 Logistic。57 个 Mul 同时消费 x 和 Logistic(x)，符合 SiLU 结构 | 64 个 Conv2D、58 个 Sigmoid、60 个 Mul，含 Exp、归约和倒数。计算张量为 FP32 | 优先验证 SiLU 融合。需要另导出 INT8 和 BF16 模型，测检测精度与端到端时延 |

此处到 TOSA 导入为止。原图中的融合标志与导入后的节点数量不能替代后端指令和设备放置检查。例如 27 个 Clamp 的界限均为完整 i8 范围，需结合输出 scale、零点和前置 Rescale 判断 ReLU6 的实数语义。

**量化交付边界**　现有 [RaiseApplyScale](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/compiler/Transforms/CoreIntNPURaiseApplyScale.cpp) 处理部分重定标模式。先保留外部 INT8 模型的激活零点、权重轴和逐通道 scale，逐层检查偏置、舍入和饱和。独立 PTQ 仍需补代表性校准集、独立验证集、逐层误差及敏感度分析。BF16 语音和 Transformer 样例需另报精度、序列长度、KV 缓存、外存流量和延迟。

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-models)

<a id="eval-simulator" name="eval-simulator"></a>

## 模拟器基线

[CoreIntNPU-MPACT](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/README.md) 提供功能级指令模拟和协同仿真接口。[当前向量长度常量](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/sim/coreintnpu_v2_state.h#L66)为 16 字节。扩展到 32 字节时需同步核对 [M4 指令语义](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/sim/coreintnpu_m4_instructions.cc)、矩阵状态、固件 ABI 和测试。用 MPACT 对照参考结果，用 RTL 仿真核对周期和停顿。

下表摘录编译器仓库[六项示例](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/CMakeLists.txt)对应的基线 JSON。目标均为 VLEN=128，列值为 MPACT 的 `cycles.total` 和 `mem_traffic.ddr`。这些计数用于同版本回归，不能按 800 MHz 或 1 GHz 换算成芯片延迟。各模型、输入和编译路径不同，也不能直接据此比较精度格式的快慢。

| 用例与原始记录 | MPACT 总计数 | DDR 读字节 | DDR 写字节 |
|---|---:|---:|---:|
| [ToyADMOS · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/anomaly_detection_test.baseline.json) | 44,418 | 1,105,088 | 6,688 |
| [KWS · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/keyword_spotting_test.baseline.json) | 247,060 | 4,189,728 | 288,304 |
| [MobileNetV1 · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/mobilenetv1_test.baseline.json) | 1,109,994 | 13,247,904 | 1,651,616 |
| [MobileNetV1 · TFLite INT8](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/mobilenetv1_tflite_test.baseline.json) | 2,161,790 | 3,912,307 | 803,988 |
| [Person Detection · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/person_detection_test.baseline.json) | 676,293 | 8,199,680 | 927,240 |
| [ResNet8 CIFAR-10 · JAX](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/tests/examples/resnet8_cifar10_test.baseline.json) | 318,356 | 5,534,976 | 344,360 |

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-simulator)

<a id="eval-reproduce" name="eval-reproduce"></a>

## 复核版本与测试

| 仓库 | 评估提交 | 范围 |
|---|---|---|
| [CoreIntNPU](https://github.com/CoreIntuition/CoreIntNPU/blob/faab982c2ed9fd9b2bd1c742eccfa1d7d0356de2/README.md) | `faab982c` | RTL、存储映射、算子内核和历史物理实现记录 |
| [CoreIntNPU-Compiler](https://github.com/CoreIntuition/CoreIntNPU-Compiler/blob/73420ffc8a5dc13b184207eb4679d9a143ed7d84/README.md) | `73420ffc` | 变换、放置、HAL、DMA、模型与基线文件 |
| [CoreIntNPU-MPACT](https://github.com/CoreIntuition/CoreIntNPU-MPACT/blob/391b2efc8410edb92f182ef502cedee9fb36e480/README.md) | `391b2efc` | 功能模拟、指令语义与向量长度 |

三个仓库分开评估。编译器提交锁定的硬件子模块为 `2877b354`，与独立硬件评估提交不同。联合回归需记录实际子模块、工具版本、构建参数、固件和模型哈希。

配置好 dev 构建后，在编译器仓库根目录执行下列命令可核对测试清单。本次只执行用例发现，三组模型筛选分别命中 38、3、12 项，共 53 项，另有 3 项变换和 6 项示例。完整运行需先构建编译器、后端和测试产物，按组将 `-N` 换成 `--output-on-failure --no-tests=error`，示例还可能需要下载依赖。

```bash
ctest --preset dev -N -R '^tests/transforms/(approximate_math|raise_apply_scale|matrix_codegen)'
ctest --preset dev -N -R '^tests/models/(linalg|stablehlo)/(matmul_bias_relu_trunc_i8|logistic_.*bf16|softmax_bf16|tanh_.*bf16|erf_bf16|clamp_.*bf16)'
ctest --preset dev -N -R '^tests/models/linalg/exp_bf16_'
ctest --preset dev -N -R '^tests/models/stablehlo/exponential_rank[0-9]+_bf16_'
ctest --preset dev -N -R '^tests/examples/'
```

本次未重跑完整模型、RTL 或板级回归，也未执行商业工艺综合和功耗测量。发布实测数据时应附配置、参考输出、误差、设备放置、数据集、测量窗口及日志。

[English ↗](../../en/product/coreintnpu_evaluation.md#eval-reproduce)
