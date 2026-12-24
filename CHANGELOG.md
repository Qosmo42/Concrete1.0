# Changelog

## v3.1.0 — 2026-12-21

首个公开发布版本。

### 新增
- **全流程编排**（`SKILL.md`）：Stage 0–6 —— 自动配置环境 → 联网选题 → **G1 用户确认（唯一强制门禁）** → 多子代理开发 → 运行与截图 → 生成申请材料 → 总校验交付 → 可选官网登记。
- **自动环境配置**（`scripts/ensure_env.py`）：缺什么装什么——`python-docx` / `pypdf` / `pymupdf`（pip，多源回退）、Node 20+/npm、分页/导出后端（Word 优先，缺失自动装 LibreOffice）、截图浏览器（系统 Edge/Chrome 或 playwright chromium）、OfficeCLI（可选）。
- **三端安装器**（`install.py` / `install.ps1` / `install.sh`）：自动探测并安装到 Claude Code（`~/.claude/skills/`）、Codex（`~/.codex/skills/`）、DeepSeek Harness（`~/.agents/skills/`），装完自动配环境；支持 `--agent`、`--project`、`--check`、`--no-deps`。
- **跨 agent 适配**：子代理、看截图、向用户提问、浏览器自动化均给出三端对应方式与无该能力时的替代路径。
- **材料流水线脚本**（`scripts/`）：`init_project`、`extract_code`、`layout_backend`（Word/LibreOffice 双后端）、`calibrate_code`（实测二分标定前后各 30 页）、`build_docx`、`make_manifest`、`check_fields`、`check_manual`、`verify_all`、`export_pdf`、`merge_pdf`、`pagecount`。
- **参考手册**（`references/`）：联网选题、开发契约与子代理提示词、材料生成、官网 R11 登记操作序列、申请表字段口径、操作手册规则、33 条真实踩坑。
- **模板与示例**：申请表信息模板、进度清单、4 张成品界面截图。

### 验证
- 两件软著项目实测：49 文件 / 13,628 行；62 文件 / 21,615 行；前/后各 30 页（LibreOffice 后端 1680 行 = 30 页）；操作手册 21 页含 13 张截图；6 份 PDF + 合并 60 页源程序鉴别材料。
- 干净 venv 验证自动 pip 安装；三种 agent 目录真实安装并逐文件校验一致；官方登记系统实办流水号 2026R11L4326198。

## 许可
MIT License © 2026 ZhangJianFa
