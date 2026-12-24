# 仓库开发指南

## 项目结构

- [笔记索引](notes/README.md) 汇总听、说、读、写四科共 38 份 DOCX 课程笔记，文件位于 `notes/<科目_版本>/笔记/`。
- 编写或修订课程笔记时，先读 [课程 Skill](.agents/skills/ielts-course-notes/SKILL.md)；执行四科练后复盘时，先读 [共同复盘契约](.agents/skills/_shared/review-contract.md) 与对应分科复盘 Skill，再按需读取共用配色与版式规范。
- `scripts/` 存放包结构检查脚本与 DOCX 渲染缓存脚本，`tests/test_course_and_render.py` 与 `tests/test_review_skills.py` 覆盖课程与复盘校验；`examples/synthetic/` 存放原创课程 R01 及写/读复盘示例、生成器与参考 DOCX；`templates/` 存放空白基线与错题模板。
- `docs/assets/` 存放样页预览图；来源与归属标注见 [来源说明](sources/README.md)。

## 开发与隐私边界

- **按改动分级验证**：`main` 统一维护课程笔记、课程 Skill 与四科复盘 Skill。仅改动路径、文档或措辞时，运行 `check_package.py` 与 `unittest` 即可，不因小修重跑整套复盘；只有改动 DOCX 文档、核心分析或排版逻辑时才做对应渲染检查。
- **隐私与来源边界**：原始课程材料、个人作答、录音、本地配置（`config.local.toml`）、渲染缓存与本机绝对路径一律不进入 Git 与公开文档；第三方内容归属与使用边界见 [第三方来源说明](THIRD_PARTY.md)。

## 本地环境与常用命令

在仓库根目录执行（macOS / Linux，需 Python 3.12+；若 `.venv` 已存在则跳过建环境）：

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python examples/synthetic/build.py ../ielts-workspace/outputs/R01.docx
```

生成器离线复现 R01 示例，且要求输出为新文件名。需要渲染 DOCX 时，若缺少 `config.local.toml`，先按 [快速开始](docs/getting-started.md) 从 `config.example.toml` 复制配置，再运行：

```sh
.venv/bin/python scripts/render_docx_cached.py ../ielts-workspace/outputs/R01.docx
```

## 风格与命名

Python 代码采用 4 空格缩进、`snake_case` 函数名、`UPPER_CASE` 常量，并用 `pathlib.Path` 处理中文路径（仓库未配置额外格式化器或 linter）。课程笔记保持中文标题与补零分集号（如 `P05-P06_Part1答题方法.docx`），改名后同步更新 [笔记索引](notes/README.md)。

## 测试与文档验收

- `.venv/bin/python scripts/check_package.py`：检查笔记清单、DOCX 内部结构与私有引用、课程 Skill 引用及本地 Markdown 链接。
- `.venv/bin/python -m unittest discover -s tests -v`：运行隔离单元测试；改动行为时在 `tests/test_*.py` 补充对应的 `test_*` 测试方法。

渲染单元测试使用模拟转换器。凡修改 DOCX 文档，必须实际渲染并逐页检查，按 [质量检查](docs/quality.md) 记录结果；未完成逐页视觉检查的改动须保留 `视觉验收未完成` 标记。

## 提交与 Pull Request

提交信息沿用 `type(scope): summary` 格式（如 `fix(notes): 修正阅读笔记索引`）。PR 需说明改动原因、关联 issue 及已运行的检查；涉及版式调整时列出受影响页码，且仅附已获授权并脱敏的预览图。
