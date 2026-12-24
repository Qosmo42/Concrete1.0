# patent-skill

> 面向代码库、设计文档与会议纪要的**自动化专利挖掘与技术交底书生成 Skill**，覆盖「边界收敛 → 文档扫描 → 专利点挖掘评估 → 联网查新 → 摘要预览 → 正文与黑白专利图构建 → 内部自检 → 双格式时间戳定稿 → 增补/纠错迭代」完整链路。

---

## 核心特性

- **全链路 8 步引导 + 双分支迭代**：从 Step 1 案件定界到 Step 8 内部闭环自检，严格设置「执行门禁」，预览确认前不盲目铺写全文，自检报告绝不混入正文。
- **对标 5 篇已录用专利规范**：内置 [参考专利深度分析](references/reference_patents_analysis.md)，沉淀了已录用发明专利在**四段式结构、专利法言法语、“所述”回指链、公式连续编号与符号全定义、上位概括+具体示例、阈值确定依据**等方面的写作准则。
- **多格式文档预处理**：支持 `.docx` / `.pptx`（以及 Windows 环境 `.doc`）一键转换为结构化 Markdown 并抽取内嵌图片。
- **联网查新与去重合并**：支持按正交语义块构造多组检索词调用查新、合规防反爬门禁控制，并自动对多组检索结果按公开号去重与相关性计分。
- **确定性黑白专利级图示**：`3.2` 系统架构框图与 `3.4` 核心方法流程图在 `.md` 中保留 Mermaid 结构源，并由 `diagram_renderer.py`（Matplotlib 300 DPI）渲染为纯白底黑线 PNG（支持虚线分组框、正交箭头、CJK+ASCII 防断词换行），自动嵌入 Word。
- **双格式非覆盖定稿**：一键输出 `{案件名}_{YYYYMMDDHHmmss}.md` 与 `{案件名}_{YYYYMMDDHHmmss}.docx`，保留全部历史版本并记录 `iteration_log.jsonl`。

---

## 仓库目录结构

```text
.
├── SKILL.md                                # Skill 主入口与全局路由/执行门禁
├── prompts/                                # 全流程 8 步与迭代模式 Prompt 规范
│   ├── intake.md                           # Step 1: 收敛案件边界与模式判定
│   ├── project_scan.md                     # Step 2: 扫描文档/代码与提取技术要素
│   ├── patent_points_analyzer.md           # Step 3–4: 挖掘 3–5 候选点与四维评分融合
│   ├── prior_art_search.md                 # Step 5: 分词块查新、合规降级与差异化分析
│   ├── disclosure_preview.md               # Step 6: 全文前摘要预览与确认门禁
│   ├── disclosure_builder.md               # Step 7: 正式构建交底书与图示流程
│   ├── template_reference.md               # Step 7: 标准交底书模板与参考专利写法对照
│   ├── disclosure_self_check.md            # Step 8: 六维内部自检清单（不入正文）
│   ├── iteration_context.md                # 迭代入口: 上下文加载与意图分支路由
│   ├── merger.md                           # 迭代分支 A: 新材料增补与全局对齐
│   └── correction_handler.md               # 迭代分支 B: 纠错与审校意见定点修订
├── references/
│   └── reference_patents_analysis.md       # 5 篇已录用参考专利结构/写法/版式深度剖析
└── tools/
    ├── patent-tool/                        # Go 工具源码模块 (go.mod + main.go)
    ├── patent_tool.py                      # Python 全功能 CLI（无 Go 环境可直接运行）
    ├── diagram_renderer.py                 # 确定性黑白专利级 PNG 图示渲染器
    ├── build_disclosure_docx.py            # Markdown → 国知局规范 .docx 构建器
    ├── render_and_build.bat                # Windows 一键渲染图示并构建双格式定稿脚本
    └── render_and_build.sh                 # Linux/macOS 一键渲染图示并构建脚本
```

---

## 快速安装与使用

### 1. 环境依赖

- **Python 3.9+**，安装依赖包：
  ```bash
  pip install python-docx matplotlib pillow requests
  ```
  > 可选：如需处理旧版 `.doc`（非 `.docx`）文件，在 Windows 上安装 `pywin32` 并确保本机有 Microsoft Word；如需编译 Go 版 `patent-tool`，需 **Go 1.21+**。

### 2. 作为 Agent Skill 挂载（Antigravity / 兼容 Agent）

- **全局挂载**：将本仓库克隆至全局技能目录 `~/.gemini/config/skills/patent-skill`（或在 Windows 创建目录联接 `New-Item -ItemType Junction` 指向本地克隆路径）。
- **项目级挂载**：克隆至目标项目 `.agents/skills/patent-skill/`，并在对话中说明需求（如“帮我扫描当前项目挖掘可专利技术点并生成技术交底书”）即可自动激活。

### 3. 附带工具命令行参考

```bash
# 1. 文档转 Markdown 并抽取图片
python tools/patent_tool.py convert --input path/to/docs --out-dir _patent_work/converted

# 2. 合并多组查新检索结果并去重计分
python tools/patent_tool.py merge-search --inputs hits1.json,hits2.json --out _patent_work/prior_art_merged.json

# 3. 一键渲染黑白专利图并构建时间戳双格式交底书（Windows / Linux）
tools\render_and_build.bat _patent_work\diagram_spec.json _patent_work\figs _patent_work\draft.md patent_output 案件简称
bash tools/render_and_build.sh _patent_work/diagram_spec.json _patent_work/figs _patent_work/draft.md patent_output 案件简称

# 4. 记录迭代日志
python tools/patent_tool.py log-iter --log-dir _patent_work --action merge --base v1.docx --new v2.docx --summary "补充对比实验表" --sections "4.2"
```

---

## 合规说明

- **联网查新**：`search-cnipa` 与 `prior_art_search.md` 内置人机验证/验证码停机门禁，遇反爬或验证码拦截时立即终止抓取并改用公开搜索引擎检索或人工导入检索结果，不提供任何验证码绕过能力。
- **数据真实性**：交底书中的实验数据与性能指标须源自真实扫描材料，未提供测试数据时应明确标注占位，禁止编造虚假指标。
