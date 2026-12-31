# Changelog

简体中文 | [English](CHANGELOG_EN.md) | [日本語](CHANGELOG_JA.md) | [한국어](CHANGELOG_KO.md) · [返回 README](README.md)

本文件汇总 Tressform 各版本的更新简介，点击版本号即可查看完整更新说明与对应版本的对比展示。

---

## [V0.4](changelog/v0.4.md)（2026-12-28）

- **三阶段多角度视觉复查与自主返工（[visual-review.md](references/visual-review.md)）**：在基础形体、发片组合和终稿三处建立视觉复查闭环，即使技术检查通过也会按可见问题选择修形、重新分束或局部重建，并在恢复全层后同机位复拍验收。
- **强化艺术验收（[artistic-review.md](references/artistic-review.md)）**：终稿先独立读无标记完整灰模再核对参考；新增造型改进空间检查与按可见收益取舍规范，副本试改并排比对全层前后图。
- **自动化遮挡分析与拆解复查（`render_views.py --review` · [visual_review.py](scripts/visual_review.py)）**：只读快照输出全层灰模、分色图、自动定位遮挡片（`--watch` / `--candidates`）与成组临时隐藏（`--lift`），并生成本地 `review.html` 与采样记录。
- **重大改案「看图选择」与三方案多视角对比页（[choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py)）**：明确区分普通修正与重大改案，对比页升级支持 A/B/C 三方案及多视角独立局部放大；复杂角色发型处理表现进一步提升。

👉 查看完整说明：[changelog/v0.4.md](changelog/v0.4.md) ｜ V0.4 效果对比：[README.md](README.md#效果展示)

---

## [V0.3](changelog/v0.3.md)（2026-12-24）

- **全发区基础发流设计（[flow.md](references/flow.md)）**：将基础发流规划扩展至每一个主要发区，大幅改善侧面、头顶与背面等非正视角度的结构连贯性与干净度。
- **发片造型图解与 8 组对比图册（[strand-design.md](references/strand-design.md) · [strand-guide.html](assets/strand-guide.html)）**：针对较弱模型“不知道好看的发片长什么样”的痛点，新增 8 组灰模与控制网图例及离线交互图册，指导从两侧边缘设计控制排。
- **单片 / 局部造型实验与多方法混用**：新增独立的单片或局部造型实验入口，支持灵活混用直接排点、几何程序、曲面工具与手工修形，并新增对话简称 `/tref`。
- **DeepSeek 实测优化**：在 DeepSeek V4.1 Flash-1214（思考度 Max）下，结构合理性与还原度明显改善，单次实测耗时由 44 分 47 秒缩短至 20 分 34 秒。

👉 查看完整说明与 V0.2 vs V0.3 对比图（含 DeepSeek 实测）：[changelog/v0.3.md](changelog/v0.3.md)

---

## [V0.2](changelog/v0.2.md)（2026-12-21）

- **立绘视觉分析与动态分束（[visual-analysis.md](references/visual-analysis.md)）**：新增独立「读图与分区」入口，结合三尺度观察与 T 形遮挡判据，确立「保留造型、允许改案」原则。
- **解耦「拓扑分叉」与「可见开口」**：分别控制峰线分化、基础网格开叉排与参考视角首次见缝位置，允许影响外轮廓与脸侧留白的细发单独建面。
- **关键歧义「看图选择」与离线对比工具（[choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py)）**：支持虚线路径与同机位灰模对比，提供零第三方依赖离线 HTML 对比页。
- **跨模型稳健性提升**：在 GPT-6.3 Astra、Gemini-4 Neon 与 Gemini Helium（Extra High）上均实现明显质量跃升。

👉 查看完整说明与 V0.1 vs V0.2 跨模型对比图：[changelog/v0.2.md](changelog/v0.2.md)

---

## [V0.1](changelog/v0.1.md)（2026-12-19）

- 首次发布 Tressform Blender Agent Skill，建立完整的 **A–G** 风格化连续薄面头发建模流程与诊断规范。
- 配套零第三方依赖的只读后台取证与多视图检查脚本，并确立双许可结构（Skill 材料采用根目录 `LICENSE`，Python 脚本采用 `GPL-3.0-or-later`）。

👉 查看完整说明：[changelog/v0.1.md](changelog/v0.1.md)
