# Dual 1.0 · osu!mania 4K 段位估计

Dual 从原速 4K 谱面的按键和释放事件估算段位。RC 与 LN 分开校准，预测时根据长条结构自动选择分支。输入只需一份本地 `.osu` 文件，无需人工段位或谱面 ID。

**主线 1,397 张谱面全部得到数值，总体 RMSE 为 0.2900，未达到 0.10 目标。** RC 使用的外部 ISOR 4 树模型训练集包含主线 1,295 张 RC 中的 1,262 张。主线也用于开发阶段比较方案，不能据此推断新谱面的独立误差。

[English & reproduction guide](REPRODUCE.md) · [汇总指标](metrics.json) · [依赖与许可](THIRD_PARTY.md) · [冻结版本与校验值](FROZEN.json)

## 估算一张谱面

测试环境为 Linux x86-64、Python 3.12、Node.js 24、npm、Git 和系统 libarchive。在项目根目录运行以下命令，将最后一行的路径换成有权使用的本地谱面。

```bash
python3 check.py
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 fetch_sources.py
python3 solution/predict.py "/path/to/chart.osu"
```

`check.py` 离线核对源码、校准参数和汇总统计。首次安装需要联网，`fetch_sources.py` 按固定提交获取依赖、保留对应许可并核对 185 个文件。安装后可本地推断。输出 JSON 中的 `Dual` 为最终预测，`branch` 为实际采用的分支，`Concord4` 为对照值。使用现有参数即可预测。

## 主线与复测

主线固定于 [41eef53](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/tree/41eef53aa875ea13e8006e83bfa1501ef6e44ff9)。下表采用网站的分组和统计方法。各行两种算法均覆盖该组全部谱面。总体 RMSE 按所有谱面的平方误差计算，RC 与 LN 的分组以基准清单为准。

| 范围 | 数值覆盖 | Mixed RMSE | Dual RMSE | Dual MAE |
| --- | ---: | ---: | ---: | ---: |
| RC | 1,295 / 1,295 | 0.3140 | 0.1859 | 0.1208 |
| LN | 102 / 102 | 1.5212 | 0.8444 | 0.6064 |
| 总体 | 1,397 / 1,397 | 0.5102 | **0.2900** | 0.1563 |

冻结方案后，在[另一版数据 d03159b](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/tree/d03159b9f739ba246b2adc6b5a7dc8c94dd6acfa)的 1,686 张谱面上复测。Dual 的 RC、LN 和总体 RMSE 分别为 0.2869、0.7944 和 0.3507。该版本与主线有大量重叠。

排除与主线有相同谱面 ID、规范化谱名或歌曲信息、相对时序、按键布局、镜像或长公共片段的记录后，剩余 **117 张 RC，分属 37 组**。相同范围内，Mixed 的 RMSE 为 1.2150，Dual 为 **0.6795**，单独的 ISOR 树模型为 0.6085。Dual 与 Mixed 的 RMSE 差值按关联组配对自助抽样 10,000 次，95% 区间为 [−0.8915, −0.2813]。

**排重后没有 LN 样本**，因此缺少独立的 LN 及混合范围成绩。排重只针对主线，外部预训练仍可能存在交集。详见 [ISOR 训练披露](https://github.com/acarranzao1a-png/Dan-Overlay/blob/20f4616034c58f3abfa86286b8fd9cc9f5972c99/src/08_isor_engine/README.md)和[其他依赖的已知重叠与不确定性](REPRODUCE.md#estimation-and-training)。

## RC 与 LN 的独立校准

两个模式分别生成 1,280 个节奏原型，每个模式有 5,120 条合成记录。同一原型的变体只进入一个分区。每个模式的三组回归参数均保存在 [solution/models](solution/models)。

| 每个模式的任务 | 训练 | 验证 | 合成测试 |
| --- | ---: | ---: | ---: |
| 时长归一化 | 2,240 | 480 | 480 |
| 课程与单段的一致性 | 672 | 144 | 144 |
| 邻近速度和镜像下的稳定性 | 672 | 144 | 144 |
| 合计 | 3,584 | 768 | 768 |

新增回归只学习合成音符上的一致性，参照值来自物理量或冻结估算器。没有使用评测标签或逐谱误差训练这些参数。合成测试衡量代理任务，不能解释为真实段位精度。

如需重建六份合成数据并复核六组参数，完成依赖安装后可单独运行 `python3 refit.py --jobs 4`。它使用临时目录并对照冻结值检查结果，常规预测无需此步骤。

## 文件与数据边界

- [预测入口](solution/predict.py)与[融合逻辑](solution/dual.py)只接收谱面内容，原始 OD、文件名、基准类别和目标值均不参与预测。
- [评测运行器](solution/benchmark.py)、[网站指标核对](solution/verify.mjs)和[排重脚本](solution/independence.py)配合使用。具体命令见[复现指南](REPRODUCE.md#reproduce)。
- 仓库不附带原谱、人工标签表、逐谱预测或第三方权重。仅使用经授权取得的评测材料，遵守[上游样本声明](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/blob/41eef53aa875ea13e8006e83bfa1501ef6e44ff9/samples/Disclaimer.md)，并在下载后 24 小时内删除相关文件。
