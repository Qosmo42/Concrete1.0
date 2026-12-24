# 写/读复盘原创示例与复现说明

本仓库提供写作与阅读两套原创复盘示例，用于演示复盘文档结构、高亮语义及缺项降级规则。示例内的题目、作答、平台反馈、分数、计时和自述均为原创模拟数据，不含真实考题或个人记录。

首页的[口语样页](assets/speaking-review-sample.png)仅展示原话标注与修订版式，仓库不附录音。想试口语复盘，可用[一段录音和原题](getting-started.md#用一段录音做口语复盘)直接开始。只有文字稿时可做语言修订，不评发音或总分。

## 本地复现命令

按[快速开始](getting-started.md)准备好 Python 虚拟环境后，在仓库根目录运行[示例生成器](../examples/synthetic/reviews/build.py)（输出必须使用新文件名）。脚本仅对已准备好的复盘内容排版，不调用外部平台，也不对新作文自动评分。

```sh
.venv/bin/python examples/synthetic/reviews/build.py writing ../ielts-workspace/outputs/writing-review.docx
.venv/bin/python examples/synthetic/reviews/build.py reading ../ielts-workspace/outputs/reading-review.docx
```

## 示例内容说明

- **写作示例**（[输入](../examples/synthetic/reviews/writing.toml) / [成品 DOCX](../examples/synthetic/reviews/writing.docx)，共 4 页）：第 1、3 页分别核对图表题（Task 1）与议论文（Task 2）的原稿、平台分数和三条模拟建议；第 2、4 页保留原写作计划，补足比较与论证，建议终稿分别为 155 词和 254 词（按空白分隔）。
- **阅读示例**（[输入](../examples/synthetic/reviews/reading.toml) / [成品 DOCX](../examples/synthetic/reviews/reading.docx)，共 2 页）：第 1 页覆盖 1–4 题并演示多选题按整组计时；第 2 页演示材料缺失时的保守降级处理（无原文时不编造证据解释，缺多选组时不推算全卷）。

## 参考视觉检查与哈希基线

两份成品共 6 页已在 macOS LibreOffice（160 DPI）环境下按[质量检查](quality.md)逐页核验：图例、框线、段落、题号与选项清晰，表格未跨页，无截断；同环境重复生成字节一致，复渲命中缓存。不同操作系统与办公软件下的分页一致性请按需实测。

以下为参考文件 SHA-256（供核对复现一致性）：

| 练习 | 输入 TOML | 成品 DOCX |
| --- | --- | --- |
| 写作 | `6ebf5a031c913cbd8711bc6c27d258667375bdb67477e641312d106c956afcb4` | `b2635b6aaf5e422127c9d147bb586f91aabd92cf4f84435b6d250889002e6579` |
| 阅读 | `cefc5d872496bd6fe98d1b12274bc14a07b22550a6b49dfbadabb33f87295366` | `56367f089265f20470fd4c32f6e4e0bf304e8c5b341461006dcb8dd435d86ed3` |
