# Diffusion Policy · TensorRT & CUDA

**在 MuJoCo 中部署和评测基于图像的机器人抓取策略。** 本项目以 [Diffusion Policy](https://github.com/real-stanford/diffusion_policy) 的 Can PH CNN 检查点为起点，提供从 PyTorch 导出到 C++17 / CUDA 推理、混合精度量化和闭环评测的完整实现。

[快速运行](#quickstart) · [运行时设计](#runtime) · [量化与图改写](#quantization) · [性能与精度](#measurements) · [复现实验](#experiments) · [测试](#tests)

> **适用范围**　固定的 PickPlaceCan 任务、双相机观测、绝对动作、batch 1 和 DDIM 10 步。默认采用 TensorRT FP16、FP32 本体归一化和 CUDA Graph。项目聚焦推理部署，训练与策略定义使用上游实现。实验仅在仿真中完成。

<a id="quickstart"></a>

## 快速运行

仓库只分发源码、构建脚本和运行配置。第一次运行从作者站点取得官方检查点。单回合仿真无需训练数据、离线样本或已有实验报告。只想验证图改写算法时，可以直接运行[纯 CPU 测试](#tests)。

### 1. 配置环境

参考平台为 Ubuntu 24.04 x86-64、RTX 5060 Laptop GPU、Python 3.10、PyTorch 2.8、CUDA 12.8.1、TensorRT 10.9、MuJoCo 2.3.7。需要兼容的 NVIDIA 驱动与 EGL、Git、Conda 和 CMake 3.24+。其他架构需要调整 CUDA 目标并重新构建引擎。

```bash
git clone https://github.com/djns1/diffusion-policy-tensorrt.git
cd diffusion-policy-tensorrt
sudo apt-get update
sudo apt-get install -y build-essential cmake pybind11-dev nlohmann-json3-dev curl time libegl1 libgl1
conda env create -f environment.yml
conda activate diffusion-sim
```

[环境文件](environment.yml) 固定了 Diffusion Policy 与 robomimic 的上游提交。以下命令在仓库根目录执行。

- 已有匹配的 SDK 时，设置 `CUDA_HOME`、`TensorRT_INCLUDE_DIR` 和 `TensorRT_LIBRARY_DIR`，并确保命令行及 Python 可以加载 TensorRT。
- 在上述 Ubuntu 平台，可以运行 `bash toolchain/install.sh`。脚本从 NVIDIA 下载[校验清单](toolchain/nvidia-packages.sha256)中的软件包，按 SHA256 校验后解包到用户目录。请为 SDK、下载缓存、模型及构建文件预留数十 GB 空间。自定义安装位置可设置 `DIFFUSION_SDK_ROOT`。

```bash
source toolchain/activate.sh
nvidia-smi
nvcc --version
trtexec --help
python -c 'import tensorrt as trt; print(trt.__version__)'
env -u DISPLAY python eval_mujoco/check_env.py
```

### 2. 准备模型并运行

```bash
bash scripts/fetch_can.sh
bash scripts/build_fp16.sh
env -u DISPLAY python eval_mujoco/run_native.py --seed 4300000
```

[下载脚本](scripts/fetch_can.sh) 获取 [官方 Can PH 配置与权重](https://diffusion-policy.cs.columbia.edu/data/experiments/image/can_ph/diffusion_policy_cnn/)中的训练编号 0、epoch 350 检查点（约 4.63 GB），并核对摘要。已有文件可以放在 `data/can/official.ckpt` 和 `data/can/config.yaml`。请只加载可信检查点、引擎和插件。

[构建脚本](scripts/build_fp16.sh) 编译原生扩展、提取 EMA 参数、导出两张 ONNX 图，再编译 TensorRT 引擎和只处理 RGB 的视觉分支。默认目标为 SM 120，可通过 `CUDA_ARCHITECTURES` 指定设备架构，编译并行度通过 `BUILD_JOBS` 调整。切换硬件、SDK 或模型时，建议换用新的工作目录重新生成产物。

一次运行保存以下文件。重复运行请指定新的 `--output-dir`。

| 本地路径 | 内容 |
|---|---|
| `results/native-seed-4300000/rollout.mp4` | 第三人称相机和腕部相机并排回放 |
| `results/native-seed-4300000/result.json` | 任务成功标志、首次成功步、平均延迟与尾延迟 |
| `results/native-seed-4300000/actions.npz` | 逐步控制量、奖励、成功标志和预测耗时 |

同一随机种子下关闭 CUDA Graph，或运行上游策略的 PyTorch 参考路径：

```bash
env -u DISPLAY python eval_mujoco/run_native.py --seed 4300000 --no-graph \
    --output-dir results/native-eager-4300000
env -u DISPLAY python eval_mujoco/run_can.py --seed 4300000 --scheduler ddim --steps 10 \
    --checkpoint data/can/ema_model.pt
```

<a id="runtime"></a>

## 运行时设计

```mermaid
flowchart LR
    RGB["两路 RGB × 2 帧"] --> V["TensorRT 视觉编码器"]
    V --> C["条件特征 1 × 274"]
    S["每帧 9 维本体状态"] --> P["FP32 归一化"]
    P --> C
    C --> U
    X["初始噪声"] --> U
    subgraph G["CUDA Graph · 10 步"]
        U["1D U-Net"] --> D["DDIM 更新"]
        D -->|"下一时间步"| U
    end
    D --> A["动作反归一化与旋转转换"]
    A --> O["8 × 7 维控制指令"]
```

- **拆图**　[两个 PyTorch Wrapper](python_export/can_wrappers.py) 分别封装观测编码和单步噪声预测。每次预测只编码一次观测。图像特征每帧 128 维，加入末端位置、四元数和夹爪位置后，两帧共 `2 × (128 + 9) = 274` 维。
- **精度**　[RGB 子图提取](python_export/build_rgb_stage2.py) 检查分支依赖。[CUDA 核](csrc/kernels.cu) 在 GPU 上以 FP32 归一化本体状态并拼入条件向量，同时负责初始噪声、DDIM 更新和动作后处理。
- **调度**　[原生运行时](csrc/runtime.cpp) 为十个时间步分别绑定执行上下文，复用同一个 U-Net 引擎、一块串行工作区和两块交替读写的轨迹缓冲。预热后捕获十步去噪。图外完成观测上传、视觉编码和最终动作回传。
- **动作**　U-Net 输入和噪声预测均为 `[1,16,10]`，时间步为 `90,80,…,0`。从 16 步轨迹取索引 `1:9`，将 6D 旋转表示转为轴角，最终每条指令含 3 维位置、3 维旋转和 1 维夹爪指令。

### 接入自己的仿真循环

[Python 绑定](csrc/bindings.cpp) 接收连续的 NumPy FP32 数组。相机输入为 `[1,2,3,84,84]`，RGB 数值范围为 0 到 1。末端位置、四元数、夹爪位置形状依次为 `[1,2,3]`、`[1,2,4]`、`[1,2,2]`。历史从旧到新，首帧复制一次。下面的 `predict` 由调用方传入观测。

```python
import sys
import numpy as np

sys.path.insert(0, "build/stage3")
import can_native

runtime = can_native.Runtime(
    "artifacts/can-stage2/vision_rgb.engine",
    "artifacts/can-onnx/trt-fp16/noise_pred_net.engine",
    "artifacts/can-stage2/runtime_meta.json",
    external_proprio=True,
    cuda_graph=True,
)
runtime.reseed(4300000)

def predict(agentview, wrist, pos, quat, grip):
    commands = np.empty((8, 7), dtype=np.float32)
    runtime.predict_into(agentview, wrist, pos, quat, grip, commands)
    return commands
```

实际的相机方向、双帧打包和回合重置见 [MuJoCo 接入代码](eval_mujoco/benchmark_native_can.py)。推理入口不加载 PyTorch。

<a id="quantization"></a>

## 混合精度量化与上采样改写

下面的实验需要本地生成校准数据，耗时高于单回合示例。先完成 FP16 构建，再从 PyTorch 的 50 个回合中选取 10 条成功轨迹、共 400 组观测。按轨迹划分 320 组校准和 80 组留出数据，保存初始噪声和各步输出。相邻帧留在同一分组。

```bash
env -u DISPLAY python eval_mujoco/benchmark_can.py --scheduler ddim --steps 10
python eval_mujoco/summarize_can.py --scheduler ddim --steps 10
env -u DISPLAY python eval_mujoco/golden_can.py record --trajectories 10 --frames 400
python eval_mujoco/golden_can.py check
python python_export/validate_can.py --backend ort-cpu
python python_export/stage4_calibrate.py
```

[显式量化](python_export/stage4_quantize.py) 使用逐输出通道的权重尺度和逐张量的激活尺度。预设只指定回退的层名，数值尺度从本次本地校准生成。用 [FP8 预设](configs/fp8-edges-plus.json) 复现混合精度 U-Net，再将第一处上采样改写为 Gather + GEMM：

```bash
variant=artifacts/can-stage4/fp8-edges-plus
python python_export/stage4_quantize.py --dtype fp8 --method max \
    --preset configs/fp8-edges-plus.json --out "$variant"
bash python_export/build_stage4.sh "$variant"
python python_export/stage4_engine_audit.py "$variant"
python python_export/stage5_fuse_onnx.py arm3
bash python_export/build_stage5.sh arm3
python python_export/stage5_engine_audit.py arm3
env -u DISPLAY python eval_mujoco/run_native.py --seed 4300000 \
    --unet-engine artifacts/can-stage5/arm3/noise_pred_net.engine \
    --output-dir results/native-fp8
```

目标层为 `/unet/up_modules.0.2/conv/ConvTranspose`，输入 `[1,1024,4]`，输出 `[1,1024,8]`。使用[静态窗口索引](python_export/stage4_lower.py)构造矩阵，离线重排权重并保持输出通道尺度。检查引擎实际执行策略，确认目标 GEMM 使用 FP8。只有支持该计算路径的 GPU 和 TensorRT 组合才适用。

<details>
<summary>重新扫描敏感度或构建 INT8 对照</summary>

逐层模拟权重和输入的量化误差，固定初始噪声，观察十步递推后的噪声误差、动作误差与夹爪开合方向。候选组合还需用真实引擎校验。项目对参数量最大的八个卷积保留低精度路径。

```bash
python python_export/stage4_sensitivity.py --formats int8 fp8
int8=artifacts/can-stage4/int8-edges-plus
python python_export/stage4_quantize.py --dtype int8 --method max \
    --preset configs/int8-edges-plus.json \
    --lower /unet/up_modules.0.2/conv/ConvTranspose \
    --lower /unet/up_modules.1.2/conv/ConvTranspose --out "$int8"
bash python_export/build_stage4.sh "$int8"
python python_export/stage4_engine_audit.py "$int8"
```

`--selection` 可直接读取当前校准生成的敏感度选择记录，`--preset` 则复用给定层名。混合 INT8 在参考平台上使用两处上采样改写。INT8 与 FP8 的执行图可能不同。

</details>

<a id="measurements"></a>

## 性能与精度

参考测量在一张 RTX 5060 Laptop GPU 上完成。每组使用相同的 50 个 MuJoCo 环境种子，每个种子正式预测 50 次。延迟是一次预测生成 **8 条控制指令**的耗时，排除预热、视频编码和环境步进。下表是原项目的汇总指标，未分发原始观测、轨迹、视频或运行日志。

| 方案 | 均值 ms | P99 ms | 成功回合 | 进程峰值显存 MiB |
|---|---:|---:|---:|---:|
| PyTorch FP32，DDIM-10 | 141.59 | 150.59 | 46 / 50 | 1,566 |
| TensorRT FP16，原生运行时 + CUDA Graph | 17.63 | 18.89 | 47 / 50 | 910 |
| 混合 FP8，原生运行时 + CUDA Graph | 12.21 | 12.94 | 45 / 50 | 686 |
| 混合 FP8 + 目标上采样改写（Arm 3） | 11.25 | 12.00 | 45 / 50 | 668 |

PyTorch 从已在 GPU 上的输入计时到同步返回 GPU 动作。原生版本从打包好的 CPU 观测计时到 7 维指令返回主机，包括输入输出传输。各阶段测量批次不同，驱动、温度和 TensorRT 选择的计算实现也会改变绝对延迟。衡量单项优化时使用同批配对结果。

- **夹爪方向**　初版 FP16 视觉路径在 3,200 条指令中出现两次方向翻转。重编 RGB 引擎并以 FP32 处理本体状态后，该批次未观察到翻号。两项变更同时生效，不能从这组对照单独推断某一层的因果贡献。
- **CUDA Graph**　FP16 版本将十步去噪的 1,460 次主机逐核提交合并为一次图提交。GPU 仍执行相同数量的计算核。配对闭环平均节省 0.79 ms。
- **算子融合**　[自定义插件](csrc/plugins/fused_gn_act_kernel.cu) 将 GroupNorm 与 Mish、可选的 FiLM 或残差加法合并。局部测试略快，但整图出现更多独立转置和切片。仅添加插件时，十步去噪从 1,380 个核增至 1,820 个，完整预测平均慢 0.619 ms。
- **上采样改写**　保留原生 GN 的同批对照中，Arm 0 → Arm 3 平均从 12.249 ms 降至 11.249 ms，下降 8.17%。Arm 3 的 400 组平均动作余弦为 0.998408，低于预设的 0.9988。接近 π 的轴角表示跳变解释了大部分降幅。默认仍使用 FP16，使用者应复核夹爪方向、位置、旋转角和闭环结果。

<a id="experiments"></a>

## 复现实验

以下步骤基于前面生成的文件。对比同一模型的不同精度时，固定观测、初始噪声、时间步和动作后处理。闭环中各策略使用各自的动作推进环境，轨迹可以分叉。耗时测试与 Nsight 采集分开执行。

<details>
<summary>精度回归、配对测速与本地引擎清单</summary>

在完成 FP16 构建和 400 组 Golden 数据采集后执行。初版 FP16 对照可能超过逐元素误差门槛，`--report-only` 保留原始判定和输出张量供后续诊断。

```bash
python python_export/validate_can.py --backend trt-fp16 --report-only
python eval_mujoco/validate_native_can.py --mode external
python eval_mujoco/validate_graph_can.py
python python_export/profile_trt_layers.py
env -u DISPLAY python eval_mujoco/sample_vram.py \
    --output results/can-trt-fp16-ddim10/vram.json -- \
    python eval_mujoco/benchmark_trt_can.py --precision fp16
python eval_mujoco/summarize_trt_can.py --precision fp16
env -u DISPLAY python eval_mujoco/benchmark_graph_can.py
```

若 Graph ON/OFF 在仿真后段出现轨迹差异，配对脚本会写出结果并返回非零状态。请检查 `results/can-graph-ab/closedloop/seeds.csv`，使用 `python eval_mujoco/diagnose_graph_pair.py` 在相同观测下复核。离线 Graph 回归对同一引擎按位比较输出。

完成 FP8 量化、构建与引擎审计后，先在校准集评估候选，再固定本地指纹。以下仅冻结一个候选，多候选实验应在首次冻结时一并列出。

```bash
python eval_mujoco/validate_stage4_quant.py fp16
python eval_mujoco/validate_stage4_quant.py fp8-edges-plus --selection-only
python eval_mujoco/freeze_stage4.py fp8-edges-plus
python eval_mujoco/validate_stage4_quant.py fp8-edges-plus
env -u DISPLAY python eval_mujoco/sample_vram.py \
    --output results/can-stage4-quant/fp8-edges-plus/closedloop/vram.json -- \
    python eval_mujoco/benchmark_stage4_quant.py --variant fp8-edges-plus
python eval_mujoco/summarize_stage4_quant.py
python eval_mujoco/validate_stage5.py arm3
```

精度脚本可能因候选未达到门槛返回非零状态，详细指标保存在本地 `results/`。核查报告后，可通过 `python csrc/can_delivery.py` 为已生成的 FP16 引擎和离线结果建立清单，再运行 `bash eval_mujoco/recheck_can_delivery.sh fp16`。要一并记录实验性 Arm 3，在首次生成清单时加 `--with-arm3`。复核检查可重复性，模型质量应单独判断。

</details>

<details>
<summary>GroupNorm 插件与 FP16 / FP8 GEMM 消融</summary>

| 编号 | 归一化路径 | 第一层上采样 |
|---|---|---|
| Arm 0 | TensorRT 原生 | 混合 FP8 基线中实际执行为 FP16 的转置卷积 |
| Arm 1 | 25 个自定义插件 | FP16 转置卷积 |
| Arm 2 | 25 个自定义插件 | Gather + FP8 GEMM |
| Arm 3 | TensorRT 原生 | Gather + FP8 GEMM |
| Arm 4 | 25 个自定义插件 | Gather + FP16 GEMM |

先完成混合 FP8 构建和上述配对测试。单独编译插件以便在构建、推理和回放期间复用同一份库。

```bash
cmake -S . -B build/stage5 -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_CUDA_COMPILER="$CUDA_HOME/bin/nvcc" -DCAN_BUILD_PYTHON=OFF \
    -DCMAKE_CUDA_ARCHITECTURES="${CUDA_ARCHITECTURES:-120}"
cmake --build build/stage5 --target can_plugins --parallel 2
plugin=build/stage5/libcan_plugins.so
python csrc/tests/test_fused_gn_act.py --library "$plugin"
python python_export/stage5_fuse_onnx.py arm1 arm2
for arm in arm1 arm2; do
    bash python_export/build_stage5.sh "$arm"
    python python_export/stage5_engine_audit.py "$arm"
done
env -u DISPLAY python eval_mujoco/benchmark_stage5_closedloop.py \
    --arms arm0 arm1 arm2 --plugin "$plugin"
env -u DISPLAY python eval_mujoco/benchmark_stage5_closedloop.py --arms arm0 arm3
env -u DISPLAY python eval_mujoco/benchmark_stage5_closedloop.py \
    --arms arm0 arm2 arm3 --plugin "$plugin"
```

[精度切换对照](eval_mujoco/run_stage5_arm142.sh) 还需 Arm 1 的离线记录、Nsight Systems、Compute Sanitizer 和堆分配探针。请确保此前用同一套运行时运行了 Arm 0/1/2 的闭环测试。单独执行以下命令，先查看离线报告，再继续下一项。

```bash
cmake --build build/stage3 --target can_alloc_probe can_malloc_audit --parallel 2
python eval_mujoco/validate_stage5.py arm1 --plugin build/stage5/libcan_plugins.so
python eval_mujoco/validate_stage5.py arm2 --plugin build/stage5/libcan_plugins.so
bash eval_mujoco/run_stage5_arm142.sh
```

原实验中 Arm 1 的平均余弦未通过门槛，仍作为性能对照保留。三组在同一批次下的平均延迟分别为 Arm 1 的 12.753 ms、Arm 4 的 11.982 ms 和 Arm 2 的 11.940 ms。FP16 图改写阶段平均节省 0.771 ms，切换 FP8 路径再省 0.042 ms。两项差值包含周边算子调度和布局的变化。核名称和设备相关，脚本遇到无法归属的核会停止，需结合本机 Inspector 复核。

</details>

<a id="tests"></a>

## 测试

在单独的 Python 3.10 环境下，仅安装 NumPy 与 ONNX 即可验证转置卷积改写、输入约束、INT8 舍入和 FP8 编码。测试使用合成张量，无需权重或 GPU。

```bash
python -m pip install numpy==1.26.4 onnx==1.17.0
python -m unittest discover -v -s tests
```

完整开发环境下可运行下列检查。需要本地测量记录的测试在文件缺失时会显式跳过。

```bash
python -m unittest discover -v -s eval_mujoco -p 'test*stage5*.py'
python python_export/test_validate_stage5_local.py
```

## 目录与使用边界

| 目录 | 用途 |
|---|---|
| [python_export](python_export) | 模型封装、ONNX 导出、量化、图改写、引擎检查 |
| [csrc](csrc) | C++17 运行时、CUDA 核、pybind11 绑定、IPluginV3 和诊断工具 |
| [eval_mujoco](eval_mujoco) | 单回合演示、Golden 数据生成、离线回归、闭环评测及分析 |
| [configs](configs) | 混合精度层名单，仅含节点配置 |
| [scripts](scripts) 与 [toolchain](toolchain) | 资源准备、构建与 SDK 环境 |
| [tests](tests) | 无需模型的 CPU 测试 |

`data/`、`build/`、`artifacts/`、`calibration/` 和 `results/` 由各步骤在本地创建，Git 默认忽略。引擎、校准尺度和 GPU 跟踪文件应在目标机器重新生成。更换任务或检查点时，需要同步调整观测顺序、动作表示、归一化参数、网络形状和原生缓冲区。

## 引用与致谢

本项目基于 Chi 等人的 [Diffusion Policy: Visuomotor Policy Learning via Action Diffusion](https://diffusion-policy.cs.columbia.edu/) 和[上游代码](https://github.com/real-stanford/diffusion_policy/tree/5ba07ac6661db573af695b419a7947ecb704690f)，采用 [robomimic](https://github.com/ARISE-Initiative/robomimic) 与 [robosuite](https://github.com/ARISE-Initiative/robosuite) 运行仿真。使用上游模型、数据和依赖时请遵循各自的许可与引用要求。
