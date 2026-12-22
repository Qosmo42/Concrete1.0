# CoreInt-Lite 单核 NPU

[English](../en/index.md) · v0.1 设计评估

**面向边缘视觉与语音推理的 RISC-V NPU IP**。在单核内用 Zvt 执行密集乘加，用 RVV 处理激活、归约和重定标。

[查看产品规格](product/coreintnpu_product.md) · [查看验证依据](product/coreintnpu_evaluation.md)

<a id="home-status" name="home-status"></a>

## 如何选型

公开 RTL 基线为 64 PE。12 nm 产品以 **256 PE** 为设计目标，**512 PE** 用于扩展评估。两种阵列均计划评估 800 MHz 与 1 GHz。请按精度和目标频点查看[理论峰值与带宽](product/coreintnpu_product.md#spec-peak)。

| 状态 | v0.1 适用范围 |
|---|---|
| **已验证** | [两份模型文件的 SHA-256](product/coreintnpu_evaluation.md#eval-models) 和[六条基线记录](product/coreintnpu_evaluation.md#eval-simulator)已按评估提交核对，仅覆盖文件与记录 |
| **已有实现** | [64 PE RTL 与 VLEN=128](product/coreintnpu_evaluation.md#eval-hardware) |
| **设计目标** | [12 nm 单核 256 PE](product/coreintnpu_product.md#spec-overview)，目标频率待签核 |
| **评估中** | [512 PE 扩展配置](product/coreintnpu_product.md#spec-acceptance)，需验证供数、派发和整网收益 |

<a id="home-architecture" name="home-architecture"></a>

## 系统架构

![单核目标架构。蓝色虚线表示主机与 RV32 的控制路径，绿色实线表示外存经 AXI4、DMA 和片上 SRAM 向 RVV 和 Zvt 供数。](../assets/coreint-lite.svg)

RV32 标量核负责任务调度。规划中的数据路径从 AXI4 经 DMA 搬入片上存储，再为 RVV 和矩阵单元供数。核内复用决定了[外部接口的带宽需求](product/coreintnpu_product.md#spec-integration)。

<a id="home-validation" name="home-validation"></a>

## 从模型到验证

先将已量化 TFLite 或 JAX 模型导入 IREE / MLIR，编译为固件。使用 MPACT 核对功能，再用 RTL 统计周期。首批评估聚焦 [MobileNetV1 INT8](product/coreintnpu_evaluation.md#eval-models) 和 [BF16 激活](product/coreintnpu_evaluation.md#eval-activation)。

<a id="home-progress" name="home-progress"></a>

## 研发进度

[里程碑](https://github.com/CoreIntuition/CoreIntNPUDocs/milestones) · [M1 单核评估与验证](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/1) · [M2 多核需求调研](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/2)

各仓库的子任务和验证依据汇总在对应的跟踪任务中。

[硬件](https://github.com/CoreIntuition/CoreIntNPU) · [编译器](https://github.com/CoreIntuition/CoreIntNPU-Compiler) · [模拟器](https://github.com/CoreIntuition/CoreIntNPU-MPACT)
