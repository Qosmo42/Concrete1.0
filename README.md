# 软著全流程 Skill · software-copyright-pipeline

**一句话：联网选题 → 你确认 → agent 自己把软件做出来 → 自动配齐软著申请材料。**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Agents](https://img.shields.io/badge/Agents-Claude%20Code%20%7C%20Codex%20%7C%20DeepSeek%20Harness-blue.svg)](#-支持的-agent)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB.svg)](https://www.python.org/)
[![Version](https://img.shields.io/badge/version-3.1.0-orange.svg)](#)
[![Release](https://img.shields.io/github/v/release/Freedy-FA/software-copyright-pipeline?color=orange&label=release)](https://github.com/Freedy-FA/software-copyright-pipeline/releases/latest)

> 中文软件著作权（软著）全流程技能。把它装进 Claude Code、Codex 或 DeepSeek Harness，说一句“用软著流程做一个新项目”，agent 会**自动联网找当下最新的技术选题**并给你 5 个候选；**你只需确认选题**，之后它开发可运行的真软件、截图验收、生成全套申请材料、打包交付，还可以继续用浏览器帮你填官网登记表（停在需要你本人签字的签章页）。

**关键词**：软著 · 软件著作权 · 软著申请 · 软著材料 · 软著生成 · 软著全流程 · 软著代码 · 软著操作手册 · 软著选题 · 软著自动开发 · 计算机软件著作权登记 · ruanzhu · softcopyright · software copyright skill · Claude Code Skill · Codex Skill · DeepSeek Harness Skill

---

## 目录

- [为什么用它](#为什么用它)
- [流程一览](#流程一览)
- [它做出来什么样](#它做出来什么样)
- [安装（自动配环境）](#安装自动配环境)
- [支持的-agent](#支持的-agent)
- [环境自动配置](#环境自动配置)
- [它交付什么](#它交付什么)
- [仓库结构](#仓库结构)
- [它怎么保证材料不出错](#它怎么保证材料不出错)
- [验证记录](#验证记录)
- [适合与不适合](#适合与不适合)
- [FAQ](#faq)
- [许可](#许可)

---

## 为什么用它

- **选题不是拍脑袋**：真实抓取 GitHub Trending、Hacker News、政策与行业来源，给出 5 个候选、评分表、证据 URL 与日期，推荐 1 个再请你确认——而不是随便起个名字。
- **只停一次**：全流程唯一的强制停顿是**选题确认**。点头之后，开发、截图、写手册、排版、校验、打包一路自动完成；个人身份事实列成“待确认清单”，官网提交前再核对。
- **软件是真软件**：契约先行、多子代理并行开发、跑得起来、点得动；核心功能是真算法（规则匹配、语法分析、数据流、评分、拦截），样例数据真实可复现。
- **材料不是凑的**：代码鉴别材料只从真实源码抽取；前后各 30 页由排版引擎实测自动标定（不是估算）；每一条手册描述都对应最终截图里看得见的控件与数字；申请表字段逐项机检。
- **换 agent 不用改**：同一套脚本，三种主流 agent 通用。安装器自动把技能放进对应目录，并自动补齐 Python / Node / LibreOffice / 浏览器等环境。
- **还能帮你填表**：附经过实办的官网登记操作序列，用浏览器自动填好 R11 软件著作权登记申请、上传 60 页源程序鉴别材料与操作手册 PDF，最后停在“待上传签章页”，把签字交还给你本人。

## 流程一览

```mermaid
flowchart LR
    A["① 联网选题<br/>5 个候选 · 证据 · 评分"] --> G{"G1 用户确认选题"}
    G --> B["② 开发<br/>契约 · 多子代理并行 · 真算法"]
    B --> C["③ 运行验收 & 截图<br/>操作路径交互 · 视口截图"]
    C --> D["④ 生成软著材料<br/>代码 60 页 · 操作手册 · 申请表 · PDF"]
    D --> E["⑤ 总校验 & 打包<br/>实测页数 · 结构校验 · 交付包"]
    E --> F["⑥ 可选：官网登记<br/>自动填表上传 · 停在签章页"]
    style G fill:#fff3cd,stroke:#d39e00,stroke-width:2px
    style F fill:#e8f0fe,stroke:#4285f4
```

| 阶段 | 做什么 | 产物 |
| --- | --- | --- |
| 0 自动配置环境 | `ensure_env.py` 缺什么装什么；建项目骨架 | 可运行的工具链 |
| 1 联网选题 | 真实检索 + 5 选 1 评分 | `调研/选题调研.md` |
| **G1 用户确认** | **把推荐与备选压成一屏，等你说“做这个”** | `调研/选题确认.md` |
| 2 开发 | 写契约 → 并行派发 → 集成联调 → 类型检查/构建/冒烟 | 可运行源码工程 |
| 3 截图验收 | 重置数据 → 按真实操作路径交互 → 视口截图 | `截图原始/*.png` |
| 4 材料 | 代码抽取 → 自动标定 30 页 → 手册读图写作 → 申请表 → DOCX/PDF | `正式资料/`、`提交用PDF/` |
| 5 校验交付 | Word/LibreOffice 实测 + OpenXML 结构校验 + 打包 | `生成报告.md`、交付包 |
| 6 官网登记（可选） | 浏览器自动填报上传，停在签章页 | 登记流水号、过程截图 |

## 它做出来什么样

下面是本流程第一件成品「面向智能体技能包的静态安全审计与隔离执行管理软件 V1.0」的界面截图（13 个功能页，操作手册里逐页配图）：

| 总览看板 | 规则扫描 |
| --- | --- |
| ![总览看板](docs/screenshots/dashboard.jpg) | ![规则扫描](docs/screenshots/rule-scan.jpg) |
| **隔离执行台（真实拦截计数）** | **审计报告中心** |
| ![隔离执行台](docs/screenshots/sandbox-console.jpg) | ![报告中心](docs/screenshots/report-center.jpg) |

材料产物示例（第一件软著实测）：

| 产出 | 实测数字 |
| --- | --- |
| 源程序鉴别材料 | 前 30 页 + 后 30 页，各 30 页，每页约 56 行；60 页合并 PDF |
| 操作手册 | 21 页（Word 口径），13 张功能截图；18 个章节，HTML/Markdown 级机检 |
| 申请表信息 | 23 项必填字段校验通过；主要功能 669 个非空白字符 |
| 源码规模 | 49 个源文件 / 13,628 行（另一件 62 文件 / 21,615 行） |
| 官网登记 | 流水号 2026R11L4326198，状态「待提交材料（待上传签章页）」 |

## 安装（自动配环境）

**前置条件**：本机已安装 Claude Code、Codex 或 DeepSeek Harness 之一，并已能运行（用于执行安装后的技能）。Python 缺失时下面的安装脚本会尝试自动装 Python 3。

### 方式一：一条命令（推荐）

```powershell
# 1) 获取仓库
git clone https://github.com/Freedy-FA/software-copyright-pipeline.git
cd software-copyright-pipeline

# 2) Windows：一行装好（自动探测 agent → 复制技能 → 自动配环境）
.\install.ps1
# 或
python install.py --agent all
```

```bash
# macOS / Linux
git clone https://github.com/Freedy-FA/software-copyright-pipeline.git
cd software-copyright-pipeline
bash install.sh
# 或
python3 install.py --agent all
```

安装器做两件事：

1. 自动探测本机的 **Claude Code / Codex / DeepSeek Harness**，把技能复制到各自技能目录；
2. 自动运行 `scripts/ensure_env.py`，**缺什么装什么**（见[环境自动配置](#环境自动配置)）。

### 方式二：下载 Release 压缩包（不想用 git 时）

到 [Releases](https://github.com/Freedy-FA/software-copyright-pipeline/releases/latest) 下载 `software-copyright-pipeline-v3.1.0.zip`，解压后进入目录运行 `install.ps1` / `install.sh` / `python install.py --agent all` 即可，和 clone 的安装效果相同。

### 方式三：手动复制

把整个仓库目录复制到对应技能目录即可（仓库根 = 技能根，`SKILL.md` 就在根目录）：

| Agent | 个人技能目录 | 安装后路径 |
| --- | --- | --- |
| DeepSeek Harness | `~/.agents/skills/` | `~/.agents/skills/software-copyright-pipeline/` |
| Claude Code | `~/.claude/skills/` | `~/.claude/skills/software-copyright-pipeline/` |
| Codex | `~/.codex/skills/` | `~/.codex/skills/software-copyright-pipeline/` |

### 安装器参数

| 参数 | 作用 |
| --- | --- |
| `python install.py` | 自动探测已装的 agent；一个都没探测到时装到全部三处 |
| `python install.py --agent all` | 三处一次装齐（`claude` / `codex` / `dsh` 可单指） |
| `python install.py --project <目录>` | 额外装一份到该项目的 `.claude/skills/`（Claude Code 项目级） |
| `python install.py --no-deps` | 只复制技能，暂不配置环境 |
| `python install.py --check` | 只预览安装位置，不改动文件 |
| `python install.py --home <目录>` | 指定用户主目录（测试/多用户环境） |

安装完成后，在任意一个 agent 里说：

```text
用软著流程做一个新项目，先联网选题给我确认
```

或直接点名技能 `software-copyright-pipeline`。只想给已有项目补材料、改手册或填报，也可以直接说，技能会从对应阶段切入。

> 更新：`git pull` 后重跑安装器即可（覆盖技能文件，不动环境）。

## 支持的-agent

| 能力 | Claude Code | Codex | DeepSeek Harness |
| --- | --- | --- | --- |
| 执行命令 | Bash 工具 | shell 工具 | run_code / pwsh |
| 看截图写手册 | Read 读 PNG | 图片查看 / view_image | read_image |
| 并行开发 | Task / Agent 子代理 | 子代理（如可用） | subagent + send_message |
| G1 选题确认 | 直接提问并结束回合 | 直接提问并结束回合 | ask_user_question 或直接提问 |
| 技能目录 | `~/.claude/skills/` | `~/.codex/skills/` | `~/.agents/skills/` |

没有子代理能力时，按分工表顺序自己实现；没有结构化提问工具时直接问并等回复；没有图片工具时用任何能读 PNG 的方式。**核心流程、脚本与产物在三种 agent 上一致**。

## 环境自动配置

首次运行技能时，agent 会执行 `python <技能目录>/scripts/ensure_env.py`（非交互，缺什么装什么）：

| 项目 | 缺失时的自动处理 |
| --- | --- |
| Python 包 | `python-docx`、`pypdf`、`pymupdf`：pip 安装，自动尝试默认源 → 清华镜像 → `--user` → `--break-system-packages`；pip 缺失先 `ensurepip` |
| 分页 / 导出后端 | 有 **Microsoft Word** 用 Word COM（权威口径）；没有则自动安装 **LibreOffice**（Windows `winget`、macOS `brew`、Linux `apt-get`/`dnf`） |
| Node.js 20+ / npm | winget / brew / apt / dnf 自动安装（开发阶段需要） |
| 截图浏览器 | 优先系统 Edge / Chrome；都没有则 `npm i -g playwright` + `npx playwright install chromium` |
| OfficeCLI（可选） | 缺失时尝试官方安装脚本；失败不影响主流程（仅少一道 OpenXML 结构校验） |
| 项目依赖 | 每个新项目开发时 `npm install`（`playwright-core` 等自动装入项目） |

每次输出 `[就绪] / [已安装] / [缺失] / [失败]` 清单；系统级安装遇到 UAC/sudo 或网络失败会如实提示手动方式，不假装成功。参数：`--check-only`（只检查）、`--skip-heavy`（不装大件）、`--json`。

**想手动准备环境**：

```bash
pip install python-docx pypdf pymupdf       # 必装
# 二选一：装 Microsoft Word，或装 LibreOffice（Word 缺失时用）

# 然后：
python <技能目录>/scripts/ensure_env.py --check-only   # 应看到 python_packages / layout / node / browser 就绪
```

## 它交付什么

每件软著在独立项目目录里自包含，可直接交付或继续维护：

```text
<工作目录>/<NN>-<中文项目名>/
├── <app>/                         可运行源码（README、fixtures、构建产物）
├── 调研/
│   ├── 选题调研.md                 5 个候选、评分表、证据 URL、推荐结论
│   └── 选题确认.md                 用户确认原话、最终软件全称与版本
├── 软件著作权申请资料/
│   ├── 草稿/                       申请表信息.md、操作手册.md、代码清单.json、代码校准.json、截图映射.json
│   ├── 正式资料/                   代码(前30页).docx、代码(后30页).docx、_操作手册.docx、申请表信息.txt、生成报告.md
│   ├── 截图原始/                   NN-页面名.png（视口 1600×1000 @2x）
│   └── 提交用PDF/                  全部 PDF + 60 页合并的源程序鉴别材料 PDF
├── 工具/                           脚本副本（init_project.py 自动复制）
├── 交付包/<主题>_V1.0.zip
├── 交付说明.md
└── 待确认清单.md
```

除操作手册外，默认还会生成三份配套文档（总体设计说明、详细设计说明、测试案例），在手册“相关文档”表中指向它们，可一并提交。

## 仓库结构

```text
software-copyright-pipeline/            ← 仓库根 = 技能根
├── README.md  LICENSE（MIT）  .gitignore  .claude-plugin/plugin.json
├── install.py  install.ps1  install.sh    一键安装：三端复制 + 自动配环境
├── SKILL.md                                主流程 Stage 0–6 + 唯一强制门禁 G1
├── agents/openai.yaml
├── references/
│   ├── 01-research.md                      联网选题：来源、判据、评分、产出模板、确认话术
│   ├── 02-development.md                   开发：技术栈、契约、子代理分工与提示词、验收、截图脚本
│   ├── 03-materials.md                     材料：抽取→标定→申请表→手册→校验→PDF→打包
│   ├── 04-filing.md                        官网 R11 登记：逐步操作、控件技巧、签章交还用户
│   ├── application-fields.md               申请表 25 字段口径、枚举、长度、易错点
│   ├── manual-rules.md                     操作手册骨架、页面信息、语言红线、截图标记
│   └── pitfalls.md                         真实踩坑：排版、OfficeCLI、Node、AST、官网控件…
├── scripts/                                13 个脚本（跨平台 Python；排版后端自动选择）
│   ├── ensure_env.py                       环境自检 + 自动安装
│   ├── init_project.py                     建项目骨架 + 复制工具
│   ├── extract_code.py                     代码清单（可配目录/扩展名，全角按 2 列折行）
│   ├── layout_backend.py                   Word/LibreOffice 双排版后端 + 导出 PDF
│   ├── calibrate_code.py                   实测二分标定 → 前后各 30 页 DOCX + 代码校准.json
│   ├── build_docx.py                       生成代码/手册 DOCX（宋体/Consolas、页眉、主题字体清理）
│   ├── make_manifest.py                    申请表信息.txt + 代码提取清单.md
│   ├── check_fields.py                     申请字段完整性/枚举/长度校验
│   ├── check_manual.py                     手册章节/表头/禁词/厚度/截图映射校验
│   ├── verify_all.py                       总校验 → 生成报告.md
│   ├── export_pdf.py                       导出 PDF + 合并 60 页源程序鉴别材料
│   ├── merge_pdf.py                        合并两份 PDF（可单独用）
│   └── pagecount.ps1                       读取单个 DOCX 的 Word 实测页数（Word 环境）
├── templates/                              申请表信息模板.md、进度.md
└── docs/screenshots/                       README 示例图
```

## 它怎么保证材料不出错

- **代码只来自真实源码**：`extract_code.py` 按完整文件抽取、剔除纯空行、按 90 显示列确定性折行、文件切换插 `// File:` 标记；源程序量单独统计（含空行注释）。
- **页数是实测的，不是估的**：`calibrate_code.py` 对“前 n 行 / 后 n 行”二分搜索，每一步让排版引擎真实分页，直到前后两份各恰好 30 页且不重叠。Word 优先；没有 Word 自动用 LibreOffice，并在报告里写明后端。
- **排完还复检**：`verify_all.py` 重新分页读取页数、行数、页眉；OfficeCLI 在临时副本上做 OpenXML 结构校验（避免缓存误判）；对照代码清单核对源程序量、页数、主要功能字数；比对截图标记与映射。
- **手册有机检也有事实源**：章节/表格表头/禁词/套话/列表写法/每章最小字数/技术词/截图映射全部自动检查；手册由 agent 逐张看最终截图写作，只写图上看得见的控件和数字。
- **字段口径内置**：23 项必填、6 个枚举白名单、8 项 ≤50 字、技术特点 ≤100 字、编程语言 ≤120 字、主要功能 500~1300 非空白字符、页数固定 60——`check_fields.py` 逐项卡。
- **踩坑沉淀成规则**：Word 分页边界、OfficeCLI 校验缓存、页眉 XML 顺序、手册行密度、Node 权限模型没有 `--allow-net`、AST 误报、截图后数字漂移、官网日期控件只有“今天”、签章页不能代签……33 条都写在 references 里。

## 验证记录

- **2026-12-01**：用本流程完成第一件软著「面向智能体技能包的静态安全审计与隔离执行管理软件 V1.0」，在中国版权保护中心完成官网提交（流水号 **2026R11L4326198**，状态「待提交材料（待上传签章页）」）。共 11 个内置样例、44 项发现；代码前后各 30 页，手册 21 页含 13 张截图，程序鉴别材料以 60 页合并 PDF 上传。
- **2026-12-21**：第二件软著「面向智能体应用的全链路轨迹采集与回归评测管理软件 V1.0」材料已生成；流水线封装为本技能并回归测试：`init` / `extract`（49 文件 13,628 行；62 文件 21,615 行）/ `calibrate`（LibreOffice 后端 1680 行 = 30 页）/ `make_manifest` / `check_fields` / `check_manual` / `verify_all` / `export_pdf`（6 份 PDF + 合并 60 页）全部通过。
- **环境自举**：在干净的 Python venv（无任何包）中运行 `ensure_env.py`，自动 pip 安装 `python-docx / pypdf / pymupdf` 并 import 成功；安装器在 Claude Code、Codex、DeepSeek Harness 三处目录真实安装并校验一致。
- **平台**：Windows 11 + Python 3.13 + Node 24 实测。macOS / Linux 的脚本分支（LibreOffice 后端、brew/apt/dnf 安装、bash 安装器）已编写但未在真机回归，欢迎提 Issue 反馈。

## 适合与不适合

**适合**：想用 AI 快速做出一件“能拿得出手、能申请软著”的完整软件；需要把杂乱的源码/截图整理成规范申请材料；想给团队沉淀一套可复用的软著制作流程。

**不适合**：只需要代码生成、不关心软著材料；期望一键自动拿到证书（软著审查仍需时间，签章必须本人完成）；完全离线、无法安装依赖的机器。

## FAQ

**Q：需要付费 API 吗？**
不需要。选题、开发、材料全流程离线本机完成，不依赖任何付费大模型接口或云服务。

**Q：用到哪些开源依赖？**
`python-docx`、`pypdf`、`PyMuPDF`；开发阶段新项目用 React / Vite / Express / `node:sqlite` / playwright-core 等（由项目内 `npm install` 装入）。项目生成后由用户自行决定其许可。

**Q：它会帮我直接提交到版权中心吗？**
默认只做到材料交付。只有你明确说“提交/填报”，它才会用浏览器自动填官网表单、上传 PDF 并提交；到“申请确认签章页”会停下——**打印、本人签字、扫描上传这三步必须你亲自完成**，agent 不会代签。

**Q：选题不满意怎么办？**
G1 环节会同时给出推荐项与备选，你可以选备选、直接说“我想做 XXX”，或让它再换方向。确认前不会写任何业务代码。

**Q：已经有项目了能用吗？**
可以。直接告诉它“给这个项目补软著材料”，会从 Stage 4 材料流水线切入；已有材料格式不对也能用 `check_fields.py` / `check_manual.py` / `verify_all.py` 体检。

**Q：安全吗？**
所有脚本开源可读；`ensure_env.py` 只做依赖安装与版本探测，不收集、不上传你的源码、截图或材料。技能会生成真实代码并在本机运行、截图，建议在个人机器或隔离环境中使用。

## 许可

[MIT License](LICENSE) © 2026 ZhangJianFa
