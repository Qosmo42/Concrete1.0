---
name: patent-skill
description: >-
  Use this skill when the user wants to mine patentable technical points from a project
  (codebase, design docs, meeting notes, .docx/.pptx files) and produce an industry-standard
  Chinese invention patent technical disclosure (.md + .docx), conduct CNIPA prior art search,
  generate black-and-white patent diagrams, or iterate/amend/correct an existing patent disclosure.
---

# Patent Disclosure Mining & Drafting Skill (专利挖掘与技术交底书全链路技能)

## 1. 核心定位与目标

本技能用于从项目代码、架构设计文档、算法实验记录、会议纪要等材料中，自动挖掘具备**新颖性、创造性与实用性**的可专利化技术点，完成联网查新与差异化分析，并最终输出符合中国专利代理与国知局审查习惯的技术交底书双格式定稿（`.md` + `.docx`），支持在已有交底书基础上持续增补材料与纠错迭代。

> **写作基准与参考规范**：本技能已吸收 [参考专利深度分析](./references/reference_patents_analysis.md)（提炼自 5 篇已录用发明专利定稿），在结构组织、专利法言法语、公式与符号定义、上位概括+具体示例、黑白线条附图及 Word 版式上全面对标已录用专利水准。

---

## 2. 模式路由与执行门禁（Execution Gate）

收到用户请求后，**首先判定当前处于「新建模式」还是「迭代模式」**：

- **新建模式**（默认）：用户要求从项目代码/文档挖掘专利点、起草新交底书。严格按 **Step 1 → Step 8** 顺序推进，**禁止跳过确认门禁**。
- **迭代模式**：用户提及已有交底书路径（`.md` / `.docx`）或要求对已有交底书“修改、补充、增加实施例、修正公式/参数/步骤、重出 Word”。**必须先加载** [iteration_context.md](./prompts/iteration_context.md)，识别意图后路由至：
  - **增补分支**：[merger.md](./prompts/merger.md)（补充新材料、新实施例、实验对比数据、新子模块）
  - **纠错分支**：[correction_handler.md](./prompts/correction_handler.md)（修正错误参数、步骤逻辑、公式符号、附图或审查意见）

### 核心执行门禁（不可逾越）
1. **门禁 G1（Step 1 边界未收敛不扫描）**：未确认技术主题、保护类型倾向与输出目录前，不进入大规模代码/文档分析。
2. **门禁 G2（Step 6 预览未获用户确认不生成全文）**：完成查新后，必须先输出摘要预览（[disclosure_preview.md](./prompts/disclosure_preview.md)），经用户确认技术路线与核心步骤后再生成全篇交底书。
3. **门禁 G3（Step 8 自检不写入正文）**：[disclosure_self_check.md](./prompts/disclosure_self_check.md) 的校验报告仅用于内部修正或向用户汇报摘要，**严禁写入交底书 `.md`/`.docx` 正文**。
4. **门禁 G4（版本不覆盖）**：定稿与迭代输出文件一律采用 `{案件名}_{YYYYMMDDHHmmss}` 时间戳命名，**绝不覆盖旧稿**，并在迭代日志中留痕。
5. **门禁 G5（合规划线）**：联网查新如遇验证码/反爬拦截，严禁绕过或破解验证码，必须按 [prior_art_search.md](./prompts/prior_art_search.md) 规范降级至合规检索或提示用户介入。

---

## 3. 全流程 8 步路由表

| 阶段 | Prompt 文件 | 核心任务与交付物 |
| :--- | :--- | :--- |
| **Step 1** | [intake.md](./prompts/intake.md) | **收敛案件边界**：确认技术主题、权利要求类型倾向（方法/系统/装置）、发明人/联系人信息、产出路径 |
| **Step 2** | [project_scan.md](./prompts/project_scan.md) | **扫描项目材料**：调用工具将 `.docx`/`.pptx` 转 Markdown 并抽取图片，扫描源码/设计文档，提取技术要素清单 |
| **Step 3–4** | [patent_points_analyzer.md](./prompts/patent_points_analyzer.md) | **挖掘与融合专利点**：提取 3–5 个候选点，按创新性/可授权性/可规避性/工程落地性评分，融合选定主攻方向 |
| **Step 5** | [prior_art_search.md](./prompts/prior_art_search.md) | **联网查新与差异分析**：分词块检索 CNIPA/专利库并去重合并，输出新颖性/创造性对比矩阵与规避建议 |
| **Step 6** | [disclosure_preview.md](./prompts/disclosure_preview.md) | **全文前摘要预览**：输出拟定发明名称、痛点、核心步骤树、拟绘图清单与保护范围建议，等待用户确认 |
| **Step 7** | [disclosure_builder.md](./prompts/disclosure_builder.md) + [template_reference.md](./prompts/template_reference.md) | **正式构建交底书与图示**：编写完整 `.md`，用 Mermaid 建构结构源，渲染专利级黑白 PNG 图示，生成带图 `.docx` |
| **Step 8** | [disclosure_self_check.md](./prompts/disclosure_self_check.md) | **内部自检与闭环修正**：逻辑闭环、四处一致、公式编号与符号全定义、禁用词检查；修正后重新定稿，自检结论不进正文 |
| **迭代** | [iteration_context.md](./prompts/iteration_context.md) → [merger.md](./prompts/merger.md) / [correction_handler.md](./prompts/correction_handler.md) | **增量维护与纠错**：读取既有稿件与日志，执行增补或纠错，重新渲染受影响图示并输出新时间戳版本 |

---

## 4. 附带工具说明与调用规范

所有工具位于本技能根目录 `tools/` 下：

| 工具路径 | 能力与职责 | 调用方式 / 说明 |
| :--- | :--- | :--- |
| [tools/patent-tool](./tools/patent-tool/README.md)（Go源码） & [tools/patent_tool.py](./tools/patent_tool.py)（Python实现） | 文档转换（`.docx`/`.pptx` → `.md`+图片）、CNIPA 分词块查新/结果合并、Word 定稿包装、迭代日志记录 | 本机无 Go 时直接运行 `python tools/patent_tool.py <subcommand>`；有 Go 环境可编译 `tools/patent-tool`。子命令：`convert` / `search-cnipa` / `merge-search` / `build-docx` / `log-iter` |
| [tools/diagram_renderer.py](./tools/diagram_renderer.py) | 确定性专利级黑白线条图渲染器（系统框图 3.2、流程图 3.4），300 DPI PNG，解决中文、对齐、线宽与防遮挡 | `python tools/diagram_renderer.py --spec <diagram_spec.json> --out-dir <figs_dir>` |
| [tools/build_disclosure_docx.py](./tools/build_disclosure_docx.py) | 交底书 Markdown → 行业规范 `.docx` 构建器（含封面/页眉页脚、三线表、公式对齐、图片嵌入、时间戳输出） | `python tools/build_disclosure_docx.py --md <input.md> --out-dir <out_dir> --case-name <案件名>` |
| [tools/render_and_build.bat](./tools/render_and_build.bat) / [tools/render_and_build.sh](./tools/render_and_build.sh) | 一键渲染图表并生成带图 Word 定稿 | Windows 运行 `.bat`，Linux/macOS 运行 `.sh` |

---

## 5. 执行约定

- **Progressive Disclosure**：仅在当前步骤需要时读取对应 `prompts/*.md` 与 [reference_patents_analysis.md](./references/reference_patents_analysis.md)，避免一次性塞满上下文。
- **过程产物存放**：中间工作产物（如扫描转换后的 Markdown、查新 JSON、图示 spec JSON、PNG 图、自检草稿）应存放在用户指定案件工作区下的 `_patent_work/`（或会话 scratch 目录），仅最终 `{案件名}_{YYYYMMDDHHmmss}.md` 与 `{案件名}_{YYYYMMDDHHmmss}.docx` 交付至用户指定产出目录。
- **严禁虚构实验数据**：交底书中的对比实验数据、误差指标或代码路径，必须来自真实扫描材料或明确标注为“实施例示例参数”，不得伪造实测数据。
