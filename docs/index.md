# CoreInt-Lite

**Single-core RISC-V NPU IP for edge inference**  
**面向边缘推理的单核 RISC-V NPU IP**

v0.1 · Design review / 设计评估

| Language | Product | Evidence |
|---|---|---|
| [中文首页](zh/index.md) | [产品规格](zh/product/coreintnpu_product.md) | [评估记录](zh/product/coreintnpu_evaluation.md) |
| [English overview](en/index.md) | [Product specification](en/product/coreintnpu_product.md) | [Evaluation notes](en/product/coreintnpu_evaluation.md) |

## 12 nm · INT8 + BF16

| Scope / 范围 | Status / 状态 |
|---|---|
| Model hashes and baseline records / 模型哈希与基线记录 | Verified / 已验证 |
| 64 PE RTL | Implemented / 已有实现 |
| 256 PE | Design target / 设计目标 |
| 512 PE | Under evaluation / 评估中 |

800 MHz and 1 GHz are target clocks for the two proposed arrays.  
800 MHz 与 1 GHz 均为两种规划阵列的目标频率，尚待验证。

![CoreInt-Lite design target / 单核目标架构，展示 RV32、RVV、Zvt 与存储和 DMA 数据通路](assets/coreint-lite.svg)

[里程碑 · Milestones](https://github.com/CoreIntuition/CoreIntNPUDocs/milestones) · [M1 单核验证 · Single core](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/1) · [M2 多核调研 · Multi-core study](https://github.com/CoreIntuition/CoreIntNPUDocs/issues/2)

[Hardware](https://github.com/CoreIntuition/CoreIntNPU) · [Compiler](https://github.com/CoreIntuition/CoreIntNPU-Compiler) · [Simulator](https://github.com/CoreIntuition/CoreIntNPU-MPACT)
