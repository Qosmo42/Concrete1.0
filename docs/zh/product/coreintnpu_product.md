# CoreInt-Lite 产品规格

[English](../../en/product/coreintnpu_product.md) · v0.1

- [产品定义](#spec-overview)
- [峰值算力与带宽](#spec-peak)
- [片上存储与系统集成](#spec-integration)
- [编译器与模型](#spec-compiler)
- [工艺与验收](#spec-acceptance)

<a id="spec-overview" name="spec-overview"></a>

## 产品定义

当前公开 RTL 为单核 64 PE。800 MHz 为首个时序验证点，1 GHz 为高频目标。512 PE 仅供扩展评估。

面向边缘视觉、关键词唤醒、语音及轻量 Transformer 推理。矩阵单元承担密集乘加，RVV 处理激活、归约、重定标和不适合矩阵分块的算子，标量核负责控制及调度。

| 项目 | 首版产品目标 | 扩展验证 |
|---|---|---|
| 工艺与核数 | 12 nm FinFET，单核 | 同工艺、同核数 |
| 执行架构 | RV32 标量核、256 位 RVV、Zvt 矩阵单元 | 保持相同的软件接口 |
| 矩阵阵列 | **256 PE**，TE=32，COMPRATIO=1/4 | **512 PE**，TE=32，COMPRATIO=1/2 |
| 矩阵寄存器 | 16 个 32×32 字节块，共 16 KiB | 同容量，复核端口吞吐 |
| 目标时钟 | 800 MHz、1 GHz | 800 MHz、1 GHz |
| INT8 × INT8 → INT32 | 1,024 MAC/拍 | 2,048 MAC/拍 |
| BF16 × BF16 → FP32 | 512 MAC/拍 | 1,024 MAC/拍 |
| 局部输入供数目标 | 32 B/拍 | 64 B/拍，验证双路 256 位写回 |
| 片上 SRAM 规划 | 0.5～1 MiB | 1～2 MiB，另做同容量对照 |
| 接口规划 | 128 位 AXI4 数据主口，DMA、中断、控制从口 | 评估第二路 128 位数据主口 |

本版矩阵乘法只定义表中两组输入和累加格式。INT32 和 FP32 用于累加或中间计算。矩阵峰值不包含标量和 RVV 吞吐。本文确定产品范围，现有开源实现的指令集可能更宽。

[English ↗](../../en/product/coreintnpu_product.md#spec-overview)

<a id="spec-peak" name="spec-peak"></a>

## 峰值算力与带宽

| 单核配置 | 目标频率 | INT8 TOPS | BF16 TFLOPS | 核内输入需求 GB/s | 单路 AXI4 峰值 GB/s | 双路合计 GB/s |
|---|---:|---:|---:|---:|---:|---:|
| **256 PE** | **800 MHz** | **1.6384** | **0.8192** | 25.6 | 12.8 | 25.6 |
| **256 PE** | **1 GHz** | **2.0480** | **1.0240** | 32.0 | 16.0 | 32.0 |
| 512 PE | 800 MHz | 3.2768 | 1.6384 | 51.2 | 12.8 | 25.6 |
| 512 PE | 1 GHz | 4.0960 | 2.0480 | 64.0 | 16.0 | 32.0 |

每 PE 每拍按 4 次 INT8 MAC 或 2 次 BF16 MAC 计算，一次 MAC 计两次运算。稠密理论峰值等于 PE 数 × 每拍 MAC 数 × 2 × 频率（GHz）÷ 1000。两种精度分别计算。

**256 PE 的频率门槛**　若系统要求同时达到 INT8 2 TOPS 与 BF16 1 TFLOPS，最低理论频率为 976.5625 MHz。两个目标点中仅 1 GHz 满足该峰值要求。800 MHz 必须按表中数值标注。持续吞吐还受矩阵利用率、数据复用和访存影响。

核内需求按满块、输入复用和连续供数计算，推导见[供数和派发评估](coreintnpu_evaluation.md#eval-hardware)。外部按每路 128 位、总线与核心同频、单方向连续传输计算。双路是扩展预算。实际系统另计总线频率、协议开销、争用、结果写回及外存限制。

[English ↗](../../en/product/coreintnpu_product.md#spec-peak)

<a id="spec-integration" name="spec-integration"></a>

## 片上存储与系统集成

- **存储分配**　SRAM 规划包含 ITCM、DTCM 与划入 IP 预算的共享区。矩阵寄存器单列。512 KiB 可按 64 KiB ITCM、256 KiB DTCM、192 KiB 共享区做容量评估，最终组合取决于存储宏和固件映射。
- **地址约束**　沿用 Highmem 时，DTCM 从 `0x0010_0000` 起，至 CSR 基址 `0x0020_0000` 前结束，上限 1 MiB。超出部分单独映射。编译器分块只计实际 DTCM，并扣除栈与保留区。
- **系统接口**　先验证单路 AXI4 数据口与中断。32 位 APB 或 AXI-Lite 控制口由 SoC 接口设计确定。验收覆盖启动、地址窗口、缓存同步、完成通知、异常与超时恢复。
- **数据搬运**　对比同步拷贝与 DMA 双缓冲。记录有效带宽、Bank 冲突和重叠比例。核内 DMA 接入编译器、双外口并发及目标 SoC 内存控制器适配均待验证。

[English ↗](../../en/product/coreintnpu_product.md#spec-integration)

<a id="spec-compiler" name="spec-compiler"></a>

## 编译器与模型

| 范围 | 首版目标 | 验收重点 |
|---|---|---|
| 模型入口 | 已量化 TFLite 经 TOSA 导入，JAX 经 StableHLO 导入 | 固定模型、输入形状和转换工具版本 |
| 代码生成 | IREE / MLIR、LLVM、RVV 与 Zvt，生成 RV32 固件 | 逐层核对设备放置、矩阵指令、尾块和内存占用 |
| INT8 | 卷积、全连接、矩阵乘、池化和重定标 | 核对逐通道权重、激活零点、舍入与饱和 |
| BF16 | 矩阵乘、注意力相关算子、归约及归一化 | 验证累加精度、数值误差和转换开销 |
| 激活 | 优先 ReLU、ReLU6、Clamp、Sigmoid、SiLU、GELU、Tanh、Softmax | 分精度核验融合、查表、近似误差和 Host 回退 |
| 模型验证 | MobileNetV1、KWS，扩展至 YOLOv8n 和 BF16 语音或 Transformer 样例 | 真实数据集精度、端到端延迟、能耗及 Host 占时 |

现有路径覆盖部分算子和示例。首版先接收外部量化产物，独立 PTQ 校准及逐层敏感度分析仍需补齐。[模型与工具链评估](coreintnpu_evaluation.md#eval-models)列出了已检查的模型和待补工作。另见[激活算子证据](coreintnpu_evaluation.md#eval-activation)。

[English ↗](../../en/product/coreintnpu_product.md#spec-compiler)

<a id="spec-acceptance" name="spec-acceptance"></a>

## 工艺与验收

面积、典型功耗和可签核频率均待定。详见[工艺证据](coreintnpu_evaluation.md#eval-process)。

| 里程碑 | 通过条件 |
|---|---|
| 256 PE 功能验证 | RTL、模拟器、编译目标和固件配置一致。INT8 与 BF16 满块、尾块、非对齐形状及激活用例对齐参考结果 |
| 800 MHz / 1 GHz 独立签核 | 分别提供 1.25 ns / 1.00 ns 约束下的布局布线后多角时序、真实存储宏面积和同负载功耗报告。只发布通过验证的频点 |
| 软件交付 | 固定版本和模型，记录精度、P50/P95 延迟、每次推理能耗、片上峰值占用、实际设备放置及回退比例 |
| 512 PE 扩展评审 | 先与 256 PE 同频、同容量、同外存带宽对照，再单独测双口收益。报告整网加速、面积增量、功耗和每次推理能耗后决定是否产品化 |

[English ↗](../../en/product/coreintnpu_product.md#spec-acceptance)
