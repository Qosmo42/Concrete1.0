![Tressform](docs/banner.webp)

# Tressform

简体中文 | [English](README_EN.md) | [日本語](README_JA.md) | [한국어](README_KO.md) · [更新日志 / Changelog](CHANGELOG.md)

Tressform 是一款 Blender Agent Skill，可根据单张或多视图参考分析、制作、续做、局部修整或只读评审**风格化连续薄面头发**，支持整头、局部或单张发片造型（对话中可使用 `/tref` 简称调用）。目前推荐使用单视图参考，多视图的一致性仍在改进中。

> An Agent Skill for analyzing, building, refining, and reviewing stylized continuous thin-sheet anime hair in Blender from single-view or multi-view references.

- **定位**：用开放的单层四边面塑形，视觉零厚度，保留可编辑控制网格与未应用的细分修改器；影响轮廓或留白的细发可单独建面，纯表面细丝与明暗交由贴图表现。
- **核心能力**：保留参考图可见特征、自主设计未展示区域（如侧面与背面）、塑造连续宽面与共面分流、多角度视觉复查遮挡与衔接，并交付可编辑的 `.blend` 工程。
- **不适用**：写实毛发梳理（Particle Hair / Hair Curves Grooming）。

**快速导航**：[V0.4 更新内容](#v04-更新内容) · [V0.4 效果对比](#效果展示) · [V0.1 初始经典展示](#经典案例展示v01) · [推荐模型](#推荐模型与思考度) · [建模流程](#建模流程) · [安装方法](#环境要求与安装) · [仓库结构](#仓库结构) · [许可说明](#许可说明) · [历史更新日志](CHANGELOG.md)

---

## V0.4 更新内容

本次 **V0.4** 重点强化了**审核环节（多角度视觉复查与遮挡分析）**和**艺术验收标准**，同时优化了复杂多层次角色发型的建模表现（完整历史版本记录、V0.2 → V0.3 对比及 DeepSeek 实测均已归档至 [CHANGELOG.md](CHANGELOG.md)）：

- **三阶段多角度视觉复查与自主返工（[visual-review.md](references/visual-review.md)）**：在**基础形体（B–C）、发片组合后（C–D）和终稿（F）**三个节点引入强制视觉复查。即使技术检查已经通过，只要画面里存在主次不清、转折中断、多余叠层或片间缝隙，Agent 也会按可见成因直接选择修形、重新分束、合并重复层或局部重建，并在恢复全层后用同机位与邻近视角复拍验收。
- **强化艺术验收（[artistic-review.md](references/artistic-review.md)）**：确立「**先独立读无标记完整灰模，再核对参考图与已通过主体**」的审核顺序，避免被初稿先入为主；新增**检查造型改进空间**与**按可见收益取舍**规范——即使剪影吻合、接缝干净，也会审视转折与层次是否还有更好表现，在副本试改后于目标观看尺寸并排比对全层前后图，确认可见净收益才采用。
- **新增自动化遮挡分析与同机位拆解复查（`render_views.py --review` · [visual_review.py](scripts/visual_review.py)）**：纯只读场景快照执行，一键输出无标记全层灰模、发片分色图、自动定位前层遮挡发片（`--watch` / `--candidates`）与成组临时隐藏对比（`--lift`），并生成本地交互复查页 `review.html` 与 `review.json` 采样记录。
- **重大改案「看图选择」与三方案多视角对比页升级（[choice.md](references/choice.md) · [compare_options.py](scripts/compare_options.py)）**：明确区分普通修正（自主处理）与重大改案（推翻已有主形、改标志性轮廓/主发流/换层顺序或改善一处却牺牲另一处重要特征时，保留原版 A、在副本试改 B，展示全层前后图与邻角由用户决定）；离线对比工具扩展支持 **A/B 或 A/B/C 三方案**以及**多视角独立同步局部放大**。
- **复杂发型处理优化**：以《鸣潮》两位结构复杂的角色发型（西格莉卡、心）做示范，V0.4 在发流合理性、层次细节丰富度以及背面/头饰衔接上都有明显进步。

> **关于过往版本**：另外我会把各个版本的 Skill Zip 包都挂到 [Releases](https://github.com/Lynays/tressform/releases) 里，如果你觉得哪次更新可能有负优化，随时都可以去下载过往版本。

---

## 效果展示

下面的均是由本 Skill 通过 Blender 程序化生成，覆盖 **V0.3 vs V0.4 更新对比（《鸣潮》西格莉卡、《鸣潮》心以及之前的复杂盘发）**、**Tressform vs 3D 扩散模型对比**、**猫耳双团子长发（含拓扑展示）**、**层次波浪长发**、**层次短发**与**高马尾（单视图 vs 多视图）**（V0.2 → V0.3 对比与 DeepSeek 实测已经归档到 [changelog/v0.3.md](changelog/v0.3.md)，V0.1 → V0.2 对比已经归档到 [changelog/v0.2.md](changelog/v0.2.md)）：

### 1. V0.4 更新对比：V0.3 vs V0.4

*以下对比均由 **GPT-6.3 Astra（High）** 驱动生成 ｜ 纯灰模 6 视图，左为 V0.3、右为 V0.4*

#### ① 《鸣潮》西格莉卡（Sigrika）· 双灯笼辫与头巾复杂造型

| V0.3（GPT-6.3 Astra High） | V0.4（GPT-6.3 Astra High） |
| :---: | :---: |
| ![西格莉卡 - V0.3 灰模](docs/showcase/sigrika-astra-v3-clay.jpg) | ![西格莉卡 - V0.4 灰模](docs/showcase/sigrika-astra-v4-clay.jpg) |

- **评价**：这组的话 **V0.4 完胜**。V0.3 背面中间是一大块生硬光滑的平壳，头巾边缘也比较像偏硬的叠片，并且头巾没有完全做完，后面还空了一块；V0.4 不仅做出了贴合自然的荷叶边头巾，背面也彻底变成了从头巾下方自然垂落、层次饱满的多层波浪长发与外逸碎发，整体细节更多、走向更合理。唯一的小遗憾是 V0.3 对麻花辫的刻画更明显一点，不过从整体头发造型与背面完成度看，V0.4 这边更好一点。

#### ② 《鸣潮》心（Hsin）· 兽耳双丸子长发造型

| V0.3（GPT-6.3 Astra High） | V0.4（GPT-6.3 Astra High） |
| :---: | :---: |
| ![心 - V0.3 灰模](docs/showcase/hsin-astra-v3-clay.jpg) | ![心 - V0.4 灰模](docs/showcase/hsin-astra-v4-clay.jpg) |

- **评价**：这组 **V0.4 稳胜**。正面两版其实都差不多，但一转到背面和侧面差距就很明显——V0.3 后脑偏光滑圆壳，双丸子下面垂出的长发像两条偏宽扁的平带子；V0.4 后脑有了清晰的发丝分组与收束走向，双丸子的缠绕层次和体量感明显更立体，垂落长发、脸侧碎发与兽耳毛簇的轮廓也更利落自然，细节更多、走向更合理。

#### ③ 复杂盘发对照（同单视图参考）

| V0.3（GPT-6.3 Astra High） | V0.4（GPT-6.3 Astra High） |
| :---: | :---: |
| ![复杂盘发 - V0.3 灰模](docs/showcase/updo-hair-astra-v3-retest-clay.jpg) | ![复杂盘发 - V0.4 灰模](docs/showcase/updo-hair-astra-v4-clay.jpg) |

- **评价**：首先关于为什么没有拿之前的v0.3来对比：因为我感觉我的6.3 Astra貌似被降智了，同样的v0.3 skill，同样的参考图怎么做都做不出来[之前 V0.3 Changelog 里那样](changelog/v0.3.md#updo-comparison)了😭，所以我分别使用v0.3与v0.4，在这个头发上均使用同样的参考图同样的prompt各跑了三轮，然后让gpt帮我打乱盲选，分别选出了各自3轮中最好的一组。接下来回到正题：单看正面和斜侧的第一眼冲击力，V0.3 的发束动态其实非常华丽张扬、很有插画张力；但放大细看会发现 V0.3 背面片条之间裂出了好几道明显的黑缝破口，侧面叠层也偏繁乱，一定程度把盘发本身遮糊了。V0.4 则明显更克制、更像能直接进生产管线的干净资产——背面彻底消除了黑缝破口、回归顺滑饱满的连续宽面，右侧盘发轮廓清晰得多；代价是正面冲击力比 V0.3 收敛了一些，斜侧头顶的几根小弯弧也略显生硬。

---

## 经典案例展示（V0.1）

### 2. 侧编发低发髻：Tressform vs 3D 扩散模型（同参考图详细对比）
*输入：同一张单视图正视参考图 ｜ Tressform 模型：GPT-6.3 Astra（高 / 极高）*

| 参考图（单视图正视） |
| :---: |
| ![侧编发低发髻 - 参考图](docs/showcase/braided-side-bun-ref.png) |

| Tressform · 贴图版（GPT-6.3 Astra 高 / 极高） | Tressform · 灰模 6 视图 |
| :---: | :---: |
| ![Tressform 侧编发低发髻 - 贴图版](docs/showcase/braided-side-bun-astra.jpg) | ![Tressform 侧编发低发髻 - 灰模](docs/showcase/braided-side-bun-astra-clay.jpg) |
| **3D 扩散模型 · GPT-6.3 Astra 重绘贴图** | **3D 扩散模型 · 灰模 6 视图** |
| ![扩散模型侧编发低发髻 - Astra 重绘贴图](docs/showcase/braided-side-bun-diffusion-retextured.jpg) | ![扩散模型侧编发低发髻 - 灰模](docs/showcase/braided-side-bun-diffusion-clay.jpg) |

**对比要点**：
- **面数与拓扑量级**：本例中 Tressform 做出的头发仅 **4,280 个四边面**，而扩散模型生成的网格高达**接近 500 万个三角面**，体量差距超过数百倍。
- **结构与层序清晰度**：Tressform 灰模保持干净的开放薄面分层，背面绕回发流、侧编发、低发髻与丝带边界明确；扩散模型灰模中背面与侧后发束粘连为实心体块，发髻与下垂碎发处存在明显的挤压、穿插与杂乱条带。
- **脱离贴图后的造型成立度**：即使请 GPT-6.3 Astra 为扩散模型重新绘制贴图，正面观感有所改善，但切到灰模或侧/背面视角仍会暴露底模粘连与不规则起伏；Tressform 在关闭贴图后的纯灰模下造型依然利落成立。
- **可编辑性与后续管线**：Tressform 输出连续四边面控制网格与未应用细分，便于直接微调轮廓、展开顺流 UV 与绑骨；扩散模型生成的致密网格难以直接做局部修型与干净的分层绑定。

### 3. 猫耳双团子长发（贴图 / 灰模 / 拓扑全展示）
*输入：单张发型正视图*

| 贴图版（4 视图） | 灰模（4 视图） |
| :---: | :---: |
| ![猫耳双团子长发 - 贴图版](docs/showcase/cat-ear-long-hair-textured.jpg) | ![猫耳双团子长发 - 灰模](docs/showcase/cat-ear-long-hair-clay.jpg) |

**拓扑展示（连续开放四边面与宽面分叉）**：

![猫耳双团子长发 - 拓扑展示](docs/showcase/cat-ear-long-hair-topology.jpg)

### 4. 层次波浪长发
*输入：单张发型正视图 ｜ 模型：GPT-6.3 Astra（高 / 极高）*

| 参考图（单视图正视） | 成品（GPT-6.3 Astra 高 / 极高） |
| :---: | :---: |
| ![层次波浪长发 - 参考图](docs/showcase/long-wavy-hair-ref.jpg) | ![层次波浪长发](docs/showcase/long-wavy-hair-astra.jpg) |

### 5. 层次短发（模型效果对比）

| 参考图（单视图正视） | GPT-6.2 Sol（高）· 单张正视图 | GPT-6.3 Astra（高 / 极高）· 单张正视图 |
| :---: | :---: | :---: |
| ![层次短发 - 参考图](docs/showcase/short-hair-ref.png) | ![层次短发 - GPT-6.2 Sol](docs/showcase/short-hair-sol.jpg) | ![层次短发 - GPT-6.3 Astra](docs/showcase/short-hair-astra.jpg) |

### 6. 高马尾（单视图 vs 多视图对比）

> **说明**：当前版本对**多视图参考**的适配仍在完善中，后续会重点更新优化多视图一致性与约束流程。

| 单张正视图制作（GPT-6.3 Astra 高 / 极高） | 多视图参考制作（适配优化中） |
| :---: | :---: |
| ![高马尾 - 单视图](docs/showcase/ponytail-single-view-astra.jpg) | ![高马尾 - 多视图](docs/showcase/ponytail-multi-view.png) |

---

## 推荐模型与思考度

- **主力推荐**：**GPT-6.3 Astra** 或 **GPT-6.2 Sol**，思考度设为 **高（High）及以上**。
  - **简单发型**（如常规层次短发）：**GPT-6.2 Sol（高）** 即可稳定完成灰模；若追求更精致的贴图，建议由 **GPT-6.3 Astra** 重绘。
  - **复杂发型**（如编发、带头饰/多层次角色发型、复杂盘发、侧盘发髻、高马尾等）：推荐使用 **GPT-6.3 Astra（高 / 极高）**，在立绘细节还原、缺视图空间补全与多轮返工上表现最稳健。
- **Gemini 系列（V0.2 起实测可用）**：
  - **Gemini-4 Neon**：在复杂侧编发单视图参考上能够稳定做出分层与共面分叉；编发类高频交错区域仍建议复核各股的交替顺序与穿插（V0.1 → V0.2 对比见 [changelog/v0.2.md](changelog/v0.2.md)）。
  - **Gemini Helium（极高 / Extra High）**：受益于新版立绘分析与动态分束优化，能力稍弱的模型也能较好完成整体体量、分层与背面绕回。
- **DeepSeek 系列（V0.3 起实测优化）**：
  - **DeepSeek V4.1 Flash-1214（思考度 Max）**：V0.3 相比 V0.2 在结构合理性与还原度上改善显著，避免发束杂糅成团；在侧编发低发髻单次实测中耗时 **20 分 34 秒**、API 花费约 **3–4 元**（对比与耗时截图见 [changelog/v0.3.md](changelog/v0.3.md)，仅单次单案例实测，不同发型耗时与费用可能存在差异）。另外我认为 DeepSeek 做出来的成品仍需要事后人工进行一定调整。如果你本身会建模，并且没有订阅 AI 会员的情况下，那么使用 DeepSeek 或许是不错的选择。
- **Claude 系列**：怕被封号，没试过。

---

## 建模流程

可以只做**读图与分区**，也可以选择**新建或获准重做**、**单片或局部造型实验**、**续做**、**局部修整**或**只读评审与比较**。完整建模按 **A–G** 推进：先按图划分发束，并在基础形体、发片组合后与终稿三个节点进行多角度[视觉复查](references/visual-review.md)，按可见成因修形、重新分束或局部重建。

普通修形由 Agent 自主处理；若存在关键读图歧义或**重大改案**（推翻已有主形、改变标志性轮廓/主发流/换层顺序或有明显代价），Agent 会保留原版 A、在副本试改 B，按[看图选择](references/choice.md)展示全层前后图与邻角由用户决定。[离线对比工具](scripts/compare_options.py)支持 **A/B 或 A/B/C 三方案**、多视角并排与各视角独立同步局部放大，仅依赖 Python 3.9+ 标准库或 Blender 内置 Python。

| 阶段 | 核心内容 | 参考文档 |
| :---: | --- | --- |
| **A** | **读图与视觉分束**：沿发束两侧追踪转折与遮挡，区分可见特征、推测延续与自由设计区域 | [plan.md](references/plan.md) · [visual-analysis.md](references/visual-analysis.md) |
| **B** | **发量与主发流**：确定各主要发区的来向、转折、体积和落点，用粗形验证，固定可复拍的参考机位 | [envelope.md](references/envelope.md) · [flow.md](references/flow.md) |
| **C** | **主体宽面**：从两侧边缘设计带宽、截面、扭转与纵深，搭连续控制排；沿绕回、汇聚和换层处追踪完整路径 | [surface.md](references/surface.md) · [structure.md](references/structure.md) · [strand-design.md](references/strand-design.md) |
| **D** | **内部塑形与搭接分叉**：调整峰线和搭接，分别核对网格的拓扑分叉排与参考视角首次见缝位置，组合后做全层遮挡复查 | [deformation.md](references/deformation.md) · [layers.md](references/layers.md) · [分叉对照](references/examples.md#overlap) |
| **E** | **技术复验**：检查灰模、亮带、拓扑、穿插、截面及同步/镜像重复疑点 | [diagnosis.md](references/diagnosis.md) · [repetition.md](references/repetition.md) |
| **F** | **艺术验收**：先独立读完整灰模，再核对原图与已通过主体；审视造型改进空间并按可见收益取舍，补回遗漏关键造型 | [artistic-review.md](references/artistic-review.md) · [visual-review.md](references/visual-review.md) |
| **G** | **材质与交付**：核对重大改案确认记录，按需完成发流 UV、贴图、实体中性灰设置与重开工程验证 | [delivery.md](references/delivery.md) |

配套后台取证脚本（纯只读、不保存源 `.blend`）提供正交多视图灰模/剪影/亮带/分色渲染、**`--review` 自动遮挡定位与成组临时隐藏复查（`visual_review.py`）**、控制边投影、逐束拆解交线与截面 SVG 生成，详见 [evidence.md](references/evidence.md)、[visual-review.md](references/visual-review.md) 与 [trace.md](references/trace.md)。

---

## 环境要求与安装

### 环境要求
- 本机安装 **Blender**（后台命令行模式运行）。
- **无需安装第三方 Python 包**：所有脚本均使用 Blender 内置 Python（`bpy`、`bmesh`、`mathutils`、`numpy`）及标准库。
- 支持 **Windows（PowerShell）**、**macOS（zsh）** 与 **Linux（Bash）**；如 Blender 不在默认 `PATH` 中，可通过环境变量 `BLENDER_BIN` 指定可执行文件绝对路径。

### 安装方式

#### 方式一：交给 Agent 自动安装（推荐）

直接把下面这段提示词发给 **Claude Code / Codex / Antigravity (Agy) / Cursor / DSH** 等任意 Agent Harness，让它自动完成安装与环境核查：

```text
请帮我安装 Tressform Skill：
1. 将 https://github.com/Lynays/tressform.git 克隆到当前 Agent 环境对应的 skills 目录，并保持目录名为 tressform（确保 SKILL.md 位于 tressform/SKILL.md，保留 references/、assets/、scripts/ 和 agents/）。
2. 检查本机是否已安装 Blender（运行 blender --version；若不在 PATH 中，查找常见安装路径并告诉我如何设置 BLENDER_BIN）。
3. 确认 Skill 已被正确识别后，向我汇报安装路径、Blender 版本以及可以直接开始使用的提示。
```

#### 方式二：从 Releases 下载精简 Zip 包（免 Git）

打开 [Releases 页面](https://github.com/Lynays/tressform/releases)，下载对应版本的 `tressform-vX.X-skill.zip`（例如最新版 `tressform-v0.4-skill.zip`，也可按需选择历史版本），解压后直接把里面的 `tressform/` 文件夹复制到下方对应的 Agent Skills 目录即可使用。

#### 方式三：手动克隆安装

将本仓库克隆到你的 Agent Skills 目录，并保持目录名为 `tressform`：

```bash
# 示例：安装到通用 Agent Skills 目录
git clone https://github.com/Lynays/tressform.git ~/.agents/skills/tressform
```

不同 Agent 常见全局 Skills 目录参考：
- **通用 / 跨工具**：`~/.agents/skills/tressform`
- **Claude Code**：`~/.claude/skills/tressform`
- **Codex**：`~/.codex/skills/tressform`
- **Antigravity (Agy)**：`~/.gemini/antigravity/skills/tressform`
- **Cursor**：`~/.cursor/skills/tressform`

### 调用示例

*(对话中均可用 `/tref` 替代 `$tressform` 作为简称)*

**完整制作（推荐）**：

```text
用 $tressform 按参考图制作可编辑的 Blender 发型。用多角度灰模检查发流、遮挡与衔接，主动修正问题，关键歧义和重大改案先给我看图选择，复查后交付 .blend 文件。
```

**单片 / 局部造型实验**：

```text
用 $tressform 只做一片刘海，上段饱满，下段翻向侧面，发梢朝外。保留可编辑网格，给我看正面、斜侧和右侧灰模。
```

**仅做开做前的立绘分析与分区**：

```text
用 $tressform 先分析这张参考图的发束结构、共面分叉与独立层关系，标出有歧义的局部让我确认，先不启动 Blender。
```

---

## 仓库结构

```text
tressform/
├── SKILL.md              # Skill 主入口与 A–G 流程总控
├── CHANGELOG.md          # 各版本更新简介与历史日志索引（含中/英/日/韩版本）
├── changelog/            # 各版本详细更新说明与历史对比归档（v0.1 / v0.2 / v0.3 / v0.4）
├── agents/openai.yaml    # Agent 展示名与默认触发提示词
├── references/           # 各阶段规范、多角度视觉复查（visual-review.md）、艺术验收、基础发流与发片造型图解
├── assets/               # 发片造型 8 组对比图与离线图册（strand-guide.html）、诊断示意图
├── scripts/              # Blender 建模、渲染、自动化遮挡复查（visual_review.py）与三方案多视角对比（GPL-3.0-or-later）
├── docs/showcase/        # README 与历史 Changelog 效果展示及对比图
├── LICENSE               # Skill 材料使用许可
└── scripts/COPYING       # GNU GPL v3 全文
```

---

## 许可说明

本仓库采用**双许可结构**：

- **Skill 材料**（`SKILL.md`、`agents/`、`references/`、`assets/`、`docs/`、`changelog/` 及其他未另行标明许可的原创内容）：适用根目录下的 [LICENSE](LICENSE)。个人和工作室可免费用于学习、创作、接单与交付商业作品（作品本身不受约束）；出售 Skill 材料、捆绑整合进其他项目或将其作为托管服务向第三方提供需事先取得书面授权（请通过本仓库 Issues 联系维护者）。
- **Python 脚本与 GPL 代码示例**（`scripts/` 目录及文档中标注 `SPDX-License-Identifier: GPL-3.0-or-later` 的代码块）：单独适用 **GPL-3.0-or-later**，全文见 [scripts/COPYING](scripts/COPYING)。
