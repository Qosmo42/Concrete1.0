---
name: software-copyright-pipeline
description: 软著全流程编排：自动联网选题 → 用户确认选题 → 多子代理并行开发可运行软件 → 截图验收 → 生成软件著作权申请材料（代码鉴别材料、操作手册、申请表、PDF、交付包）→ 可选官网登记填报。当用户说“用软著流程做一个新项目”“按软著 skill 做一个软著”“软著选题 + 开发 + 材料”“做一个能申请软著的软件”“走一遍软著全流程”时使用本技能。
metadata:
  version: "1.1.0"
  date: "2026-12-21"
  verified: "Claude Code / Codex / DeepSeek Harness 三端安装；Windows + Word/LibreOffice（自动选择）+ Node 24 + Python 3.13；已在两件软著项目上跑通"
  auto_env: "scripts/ensure_env.py"
---

# 软著全流程 Pipeline

一句话：**先联网选题让用户拍板，再开发会跑的真软件，最后按软著规范出材料、自检、交付。**

全程只强制停一次：**选题确认（G1）**。用户点头后一路自主做到交付，不再反复请示；个人身份事实（著作权人、证件号等）在材料阶段列成待确认清单，官网提交前必须换成真实信息。

## 何时用

用户表达“想做一个软著项目 / 用软著流程做个新软件 / 自动选题然后开发再出材料”时加载本技能并按其执行。用户只想补材料、改手册、做官网填报时，直接跳到对应 Stage，不必从头跑。

**本技能不绑定某个 agent**：下面的流程用“当前 agent 的对应能力”表述，三种主流 agent 的对应关系如下（缺哪项就用通用替代，不要停下）：

| 能力 | Claude Code | Codex | DeepSeek Harness（DSH） |
| --- | --- | --- | --- |
| 执行命令 | Bash 工具 | shell 工具 | run_code / pwsh |
| 看截图 | Read 工具直接读 PNG | 图片查看 / view_image | read_image |
| 并行开发 | Task / Agent 子代理 | 子代理（如可用） | subagent；完成后 send_message 给 lead |
| 向用户提问（G1） | 直接提问并结束回合，等用户回复 | 同左 | ask_user_question，或直接提问 |
| 技能目录 | `~/.claude/skills/`（项目级 `.claude/skills/`） | `~/.codex/skills/` | `~/.agents/skills/` |

如果当前环境没有子代理能力：按 `references/02-development.md` 的分工表**顺序自己实现**（先契约与契约文件，再服务端，再前端），同样交付。没有图片查看能力：用任何能看到 PNG 的方式（例如让子代理读图后把界面元素清单写回来）再写手册。

## 安装与更新（告诉用户用）

- **安装**：在仓库根执行 `python install.py`（Windows 可运行 `install.ps1`，macOS/Linux 用 `bash install.sh`）。它会自动探测已装的 Claude Code / Codex / DSH 并把本技能复制到对应技能目录，然后**自动调用 `scripts/ensure_env.py` 下载安装缺失的环境**。`--check` 只预览；`--agent claude|codex|dsh|all` 可指定。
- 手工安装也行：把 `software-copyright-pipeline/` 整个目录复制到上表对应技能目录即可。
- **更新**：`git pull` 后重跑安装器（会覆盖技能目录并保留环境）。
- 环境装好后，用户只需在任意一个 agent 里说“用软著流程做一个新项目，先联网选题给我确认”。

## 铁律

1. **选题必须用户确认后才能开发**。没拿到明确确认前，不写业务代码、不建源码工程。
2. **不造假**：选题要有真实可访问的联网证据；软件功能要真实可运行、算法真实计算；代码材料只从真实源码抽取；手册里写的控件、数值必须和最终截图一致。
3. **规模**：源码预处理后物理行数要 ≥ 约 3400 行，前后 30 页才不重叠且各占满 30 页；目标源程序量 6000 行以上更稳妥。不够就扩功能，不凑注释。
4. **自包含**：每件软著一个独立项目目录，源码、材料、工具、调研、交付包都在里面；不改动历史项目。
5. **环境自动配置**：第一次运行先执行 `python "<SKILL>/scripts/ensure_env.py"`——缺什么装什么（Python 包、Node 20+、分页后端、浏览器、OfficeCLI 可选），详见 Stage 0。脚本在 Windows 上完整实测；macOS/Linux 用同一套 Python/Bash 脚本（Word COM 仅 Windows，macOS/Linux 走 LibreOffice 后端，安装器会尝试 brew/apt/dnf）。`python` 不在 PATH 时依次试 `python3`、`py -3`；都没有可先运行仓库根 `install.ps1`（会用 winget 补装 Python）或按提示手动装 Python 3.10+。
6. **排版后端**：实测分页需要 Microsoft Word 或 LibreOffice 二选一。`layout_backend.py` 自动选择——装了 Word 用 Word COM（权威口径）；没装 Word 用 LibreOffice 无头转 PDF 实测（本机当前即此环境）。OfficeCLI 可选（仅作 OpenXML 结构校验）。页面截图用 playwright-core（系统 Edge/Chrome，`channel: "msedge"`；无系统浏览器时用 playwright 自带 chromium）；官网填报才用浏览器自动化技能。

## 产出物

```text
<工作目录>/<NN>-<中文项目名>/
├── <app-name>/                  可运行源码（含 README、fixtures、构建产物）
├── 调研/
│   ├── 选题调研.md               ≥5 个候选、评分表、证据 URL、推荐结论
│   └── 选题确认.md               用户确认的原话、最终软件全称与版本
├── 软件著作权申请资料/
│   ├── 草稿/                    申请表信息.md、操作手册.md、代码清单.json、代码校准.json、截图映射.json
│   ├── 正式资料/                代码(前30页).docx、代码(后30页).docx、_操作手册.docx、申请表信息.txt、生成报告.md
│   ├── 截图原始/                NN-页面名.png（3200×2000）
│   └── 提交用PDF/               全部 docx 转出的 PDF、60 页合并的源程序鉴别材料 PDF
├── 工具/                        本 skill 的脚本副本（init_project.py 自动复制）
├── 交付包/*.zip
├── 交付说明.md
└── 待确认清单.md
```

## 流程总览

| 阶段 | 做什么 | 产物 | 门禁 |
| --- | --- | --- | --- |
| 0 | 建项目骨架、拷工具、查环境 | 项目目录 | — |
| 1 | 联网调研、5 选 1 评分 | 调研/选题调研.md | — |
| **G1** | **向用户呈现首选与备选，等待确认** | 调研/选题确认.md | **STOP_FOR_USER** |
| 2 | 写契约、并行开发、集成、自测 | 可运行源码 | — |
| 3 | 起服务、交互截图、目检 | 截图原始/*.png | — |
| 4 | 代码材料、申请表、操作手册、DOCX、PDF | 正式资料/、提交用PDF/ | — |
| 5 | 总校验、打包、写交付说明 | 生成报告.md、交付包、交付说明.md、待确认清单.md | — |
| 6 | （可选）官网登记填报，停在签章页 | 流水号、填报截图 | 签章必须用户本人完成 |

按需阅读（都在本 skill 目录下）：

| 要做什么 | 先读 |
| --- | --- |
| Stage 0–1 网络选题、G1 呈现话术 | `references/01-research.md` |
| Stage 2 契约、子代理分工、集成与验收 | `references/02-development.md` |
| Stage 3–5 材料流水线、合规数值、踩坑 | `references/03-materials.md`、`references/pitfalls.md` |
| 申请表逐字段口径 | `references/application-fields.md` |
| 操作手册骨架与写作红线 | `references/manual-rules.md` |
| Stage 6 官网登记 | `references/04-filing.md`（用当前环境的浏览器自动化能力） |

---

## Stage 0 自动配置环境与初始化

0. **自动配置环境**（第一次运行必做，直接执行、不要先问用户）：

```bash
python "<SKILL>/scripts/ensure_env.py"
```

它会检查并在缺失时自动安装：python-docx / pypdf / PyMuPDF；Node.js 20+ 与 npm；分页/导出后端（有 Word 用 Word，没有则安装 LibreOffice）；截图浏览器（系统 Edge/Chrome，没有则装 playwright chromium）；OfficeCLI（可选，失败不影响主流程）。输出里 `[就绪]/[已安装]` 即通过；出现 `[缺失]/[失败]` 时，把该项的手动安装提示告诉用户，同时继续不依赖该项的阶段（例如缺 Node 也可先完成选题与调研）。`--check-only` 只检查；`--skip-heavy` 跳过系统级大件安装。注意：系统级安装（winget/brew/apt）可能耗时数分钟或触发 UAC/sudo，失败就如实记录，不要假装可用。

1. 看工作目录：若已有 `01-…`、`02-…` 等项目，新项目顺延编号，并避开它们已做的领域（选题时再次核对）。
2. 运行初始化（`<SKILL>` 指本 skill 的绝对目录）：

```bash
python "<SKILL>/scripts/init_project.py" --root "<工作目录>" --name "<中文项目名>"
```

它创建 `NN-项目名` 骨架并把 `scripts/*.py|*.ps1`、`templates/` 复制到项目的 `工具/`。下文命令里的 `<PROJECT>` 指这个项目目录，`<PY>` 指本机带 python-docx 与 pypdf 的 Python 3.10+。
3. 确认工具副本可用（失败就报告缺什么，不要假装可用）：

```bash
python "<PROJECT>/工具/extract_code.py" --help > /dev/null
python "<PROJECT>/工具/ensure_env.py" --check-only
```

4. 维护 `<PROJECT>/进度.md`：每完成一个阶段勾掉一项，并在 `调研/选题确认.md` 记录关键决定。

## Stage 1 联网选题（自动）

完整方法、来源与评分表见 `references/01-research.md`。要点：

- 用真实网络检索（GitHub Trending/API、Hacker News Algolia、政策与行业媒体），至少 3 类来源、每条结论带 URL 与日期。
- 产出 **5 个候选**，按 新颖度 / 可实现性 / 演示截图观感 / 代码量 打分，推荐 1 个并给 6~10 个能落到页面的核心功能、技术栈、实现风险。写入 `调研/选题调研.md`。
- 选题要“较新”：站在当下真实的技术热带上（智能体、工具协议、评测、端侧、数据要素等），不选陈年 CRUD；同时必须本机离线可跑、不依赖付费 API、算法真实、界面能截图、代码量够 4000+ 行。
- 软件命名：`<限定词>+<领域>+<功能>+<软件/系统/平台>`，中文为主、≤30 字、不夸大；版本 `V1.0`。

## G1 选题确认（必须停）

把调研结论压成一段给用户（推荐项 + 2~4 个备选 + 一句话理由），明确问“是否按推荐选题做”。有结构化提问工具就用（DSH 的 `ask_user_question`，选项 A 推荐选题 / B 备选 N / 自定义）；Claude Code、Codex 直接输出下面的话术并结束当前回合，等用户下一轮回复。**在用户答复前，不写任何业务代码、不启动开发子代理。**

话术模板：

```text
联网调研完成（2026-xx-xx，证据见 调研/选题调研.md）。

推荐：<软件全称> V1.0
· 定位：<一句话>
· 核心功能：<6~8 个，一行列完>
· 选题依据：<2 条最新证据>
· 实现方式：<技术栈一句话>，本机离线可跑

备选：A … / B … / C …

请回复：确认推荐选题（或选备选几/给出你的方向）。确认后我直接开发并配齐软著材料。
```

用户确认后把原话、最终软件全称、版本号、日期写入 `调研/选题确认.md`，此后不再回问选题。用户改题时按新方向重做调研并再次确认。

## Stage 2 开发

详见 `references/02-development.md`。最小闭环：

1. 写 `docs/CONTRACT.md`（定位、目录归属、唯一真值 `shared/types.ts`、API 表、库函数签名、设计语言、禁止事项），再写 `shared/types.ts` 与设计系统。
2. 主代理先写脚手架（package.json、tsconfig、vite、入口、布局、API 客户端、数据库与服务编排），同时用当前 agent 的并行子代理能力派发（DSH：`subagent`；Claude Code：Task/Agent 工具；Codex：子代理/并行任务；没有子代理就按分工表顺序自己写）：服务端解析/规则、服务端分析/沙箱、前端若干页、样例数据。每个子代理只写自己名下的文件，提示词带齐路径、必读文件、硬约束、汇报格式（模板见 references/02-development.md）。
3. 技术栈优先：`React 18 + Vite + TS strict` 前端、`Express` 服务端、`node:sqlite` 存储；全本地、端口按项目错开。
4. 集成：`npm install` → `npx tsc --noEmit` 零错 → `npx vite build` → 启动服务 → 冒烟验证；对“真行为”实测（拦截真的发生、计数真的变化），修掉误报。
5. 首启自举：首次启动自动导入内置样例、建默认数据、跑一轮分析，保证首屏不空。

## Stage 3 运行与截图

- 启动服务（后台），用 `tools/shoot.mjs` 一类脚本：playwright-core + `channel: "msedge"`、`viewport 1600×1000`、`deviceScaleFactor: 2`，逐页打开、按真实操作路径点一下（选中行、选策略、点执行、点对比、生成报告）后再截。
- **手册配图用视口截图**（1600×1000 → 3200×2000，16:10），不要 fullPage 长图；长图会在 Word 里一图占一页，把文本行密度压到 30 行/页以下。
- 截图前重置到干净数据（删 `data/` 重启重建），避免手册数字与截图对不上；截图后记录最终状态（发现数、执行次数、拦截数、报告数、时间）。
- 脚本收尾打印浏览器 console errors，必须为空；用当前 agent 的看图能力逐张目检关键截图（DSH：read_image；Claude Code：Read 读 PNG；Codex：图片查看 / view_image；错位、英文按钮、占位符都算缺陷）。
- 截图保存到 `软件著作权申请资料/截图原始/NN-页面名.png`，顺序即手册章节顺序。

## Stage 4 材料生成

逐条命令、合规数字与排错见 `references/03-materials.md`。流水线：

```bash
# ① 抽取代码清单（按项目调整 --include/--ext）
python "<PROJECT>/工具/extract_code.py" --project "<PROJECT>/<app>" --out "<PROJECT>/软件著作权申请资料/草稿/代码清单.json"
# ② 自动标定并生成前后各 30 页（实测分页，自动二分选材行数；后端见下）
python "<PROJECT>/工具/calibrate_code.py" --stream "<PROJECT>/软件著作权申请资料/草稿/代码清单.json" \
  --front-out "<PROJECT>/软件著作权申请资料/正式资料/<全称>-代码(前30页).docx" \
  --back-out  "<PROJECT>/软件著作权申请资料/正式资料/<全称>-代码(后30页).docx" \
  --header "<全称> V1.0"
# ③ 申请表信息.md（➤字段：值）→ 校验 → 生成 申请表信息.txt 与 代码提取清单.md
python "<PROJECT>/工具/check_fields.py" "<PROJECT>/软件著作权申请资料/草稿/申请表信息.md"
python "<PROJECT>/工具/make_manifest.py" "<PROJECT>/软件著作权申请资料/草稿/申请表信息.md" \
  "<PROJECT>/软件著作权申请资料/草稿/代码清单.json" "<PROJECT>/软件著作权申请资料/正式资料/申请表信息.txt" \
  "<PROJECT>/软件著作权申请资料/草稿/代码提取清单.md"
# ④ 操作手册：子代理（或自己）读图写作 → 自检 → 生成 DOCX（另可生成总体设计/详细设计/测试案例三份配套文档）
python "<PROJECT>/工具/check_manual.py" "<PROJECT>/软件著作权申请资料/草稿/操作手册.md" --images "<PROJECT>/软件著作权申请资料/草稿/截图映射.json"
python "<PROJECT>/工具/build_docx.py" manual --md "<PROJECT>/软件著作权申请资料/草稿/操作手册.md" \
  --out "<PROJECT>/软件著作权申请资料/正式资料/<全称>_操作手册.docx" --header "<全称> V1.0" \
  --images "<PROJECT>/软件著作权申请资料/草稿/截图映射.json"
# ⑤ 总校验（排版后端实测页数 + OfficeCLI 结构（可选）+ 字段一致性）
python "<PROJECT>/工具/verify_all.py" "<PROJECT>/软件著作权申请资料"
# ⑥ 导出 PDF + 合并 60 页源程序鉴别材料
python "<PROJECT>/工具/export_pdf.py" "<PROJECT>/软件著作权申请资料"
```

要点（其余见参考）：

- `申请表信息.md` 每行 `➤字段：值`，23 项必填；开发目的 ≤50 字，主要功能 500~1300 非空白字符，编程语言 ≤120 字，其余环境类各 ≤50 字，技术特点正文 ≤100 字。著作权人、开发完成日期等身份事实没拿到用户真实值就写进 `待确认清单.md`，并在官网提交前改掉。
- `操作手册.md` 由子代理或自己写：**先用可用图片查看能力逐张看截图后再写**（DSH：read_image；Claude Code：Read 读 PNG；Codex：view_image），只写图上看得见的控件与数字；走 `references/manual-rules.md` 的骨架与红线；每个页面章节一个 `{{IMG:<键>}}` 标记。写完用 `check_manual.py --images 截图映射.json` 校验到零问题。
- `截图映射.json` 是 `{"05-权限画像": "<绝对路径 png>"}` 形式的键值表，键与手册标记逐字一致。
- `export_pdf.py` 用排版后端（Word 或 LibreOffice）把正式资料全部导出 PDF，并把前 30 页、后 30 页合成 60 页 `…-源程序鉴别材料(前30页+后30页).pdf`（官网程序鉴别材料上传这一份）。

## Stage 5 交付

```text
交付包/<主题>_V1.0.zip          含 软件著作权申请资料/ + 交付说明.md + 待确认清单.md
交付说明.md                     交付清单、正式资料明细（页数）、提交步骤、自检结论
待确认清单.md                   需申请人确认的身份事实 + 变更后重生成顺序
```

打包时先把要交付的内容复制到临时 staging 目录，再压缩：Windows 用 .NET `ZipFile.CreateFromDirectory`（`Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)`）；macOS/Linux 用 `zip -r` 或 Python `shutil.make_archive`。不要用 `Compress-Archive` 直接压带中文长路径的目录（曾出现 0 字节失败）。
不要把 node_modules、data、临时探针文件打进包。收尾向用户汇报：选题、产品、正式材料页数、自检结论、仍需用户做的事（如签章）。

## Stage 6 官网登记（可选）

只有用户明确要求“提交/填报”时才做。先加载当前环境可用的浏览器自动化能力：DSH 上加载 `ego-browser` 技能；Claude Code / Codex 用 Playwright MCP、Chrome DevTools MCP 或自写的 Playwright 脚本驱动**用户已登录**的浏览器会话。完整操作序列、控件定位方法与踩坑见 `references/04-filing.md`（以 ego-browser 脚本为例，页面逻辑与控件技巧对其它 Playwright 驱动同样适用）。

- 官网：https://register.ccopyright.com.cn/login.html → 版权登记 → 「计算机软件著作权登记申请」立即登记 → 我是申请人。
- 账号实名信息会自动带出著作权人；开发完成日期控件只有“今天”快捷项，实际日期与早期材料不同步时，先同步申请表再提交，并同步更新项目里的申请表/交付说明。
- 逐屏回读校验（全称、版本、日期、著作权人、六个环境字段、源程序量、选项、上传文件名），确认后提交。
- 提交后状态为「待提交材料（待上传签章页）」，**只能停在签章页**：打印、本人签字、扫描上传必须由用户完成。绝不能代签、伪造签章或点击删除申请。把流水号、状态、剩余步骤告诉用户。
- 最终回复里证件号只显示掩码。

## 常见偏差（早看早避）

- 别照抄网上流传的旧示例产物：旧版的字段名（如只写“技术特点”）与页数口径（写成 84）都可能过时；一律以 `references/application-fields.md` 与 `check_fields.py` 为准。
- 别用估算页数交差：DOCX 是否 30 页以排版后端实测为准（Word 优先，否则 LibreOffice）；`calibrate_code.py` 已自动化，`代码校准.json` 会记录 engine。
- 别把“手册里引用的界面数字”写死在早期草稿里：最终截图后统一对齐（见 `references/pitfalls.md`）。
