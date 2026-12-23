# 依赖来源与适用范围

本实验包不附带第三方依赖权重、谱面、人工标签或上游逐行结果。复现脚本通过 Git 读取下列确切提交，在本地保留各项目的 LICENSE。以下列出接口、量表、公式和配置来源。每一项继续适用原项目的许可及其对第三方组件的声明。

| 公开来源 | 使用范围 |
|---|---|
| [VSRG-DanEstimation-Benchmark](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/blob/41eef53aa875ea13e8006e83bfa1501ef6e44ff9/LICENSE) | 主线和 [PR #22](https://github.com/LeoBlackMT/VSRG-DanEstimation-Benchmark/blob/d03159b9f739ba246b2adc6b5a7dc8c94dd6acfa/LICENSE) 的网页统计比较。上游 MIT **不包含** samples 目录。样本验证时临时获取 |
| [osumania_map_analyser](https://github.com/LeoBlackMT/osumania_map_analyser/blob/cd8b1813caf44d69742c322ff52b3a33732c7288/LICENSE) | Mixed、Sunny、XDC1、Etterna、Interlude、Companella 等本地接口，以及 4K RC 与 LN 段位换算表。仓库中随附的独立组件及上游项目仍按各自条款使用 |
| [Koishi 5.1](https://github.com/AquaStoneLZS/Koishi/blob/6828d6186c816bbe464677d98b17fd0d8bf11179/LICENSE) | 在其适用范围内作为 RC 预测来源。只做统计计数的支持向量检查使用临时副本暴露特征提取函数，不改动用户的依赖 |
| [Dan-Overlay LN](https://github.com/acarranzao1a-png/Dan-Overlay/blob/9c2b9163cacf577b1356b359fb7e08a2cc8fb42b/LICENSE) | LN 课程 16 级配置和 OLS 回归。释放特征由本实现从音符计算，因此不能将此支路视作该项目的完整官方实现 |
| [Dan-Overlay ISOR 4](https://github.com/acarranzao1a-png/Dan-Overlay/blob/20f4616034c58f3abfa86286b8fd9cc9f5972c99/LICENSE) | 固定测试分支提交，加载 NumPy 引擎与公开模型，禁用原生 DLL。Dual 采用树分支，原始完整预测和物理基础分数只用于诊断 |
| [onnxruntime-common 1.24.3](https://www.npmjs.com/package/onnxruntime-common/v/1.24.3) | 本地 JS 运行所需的 npm 依赖，版本与完整性校验值见锁文件。Python 侧使用 NumPy、libarchive-c 和系统 libarchive |

下方保留上游 MIT 声明。此声明不向第三方谱面、样本标签、游戏素材或第三方独立组件授予额外权利。

## MIT License

```text
Copyright (c) 2026 Leo_Black
Copyright (c) 2026 Guanjing (观景台) <https://github.com/2419445078-hash>
Copyright (c) 2026 8DOUL

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```
