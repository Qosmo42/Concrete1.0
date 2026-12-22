# FinalKit

[English](README.en.md) · v0.5.0 公开测试版

FinalKit 是面向大学生的单科期末复习 Skill。把课件、老师划的范围和练习交给你正在使用的 AI，先拿到能直接背写的答案，再按章节练习、订正。

## 快速使用

1. 从 [v0.5.0 发布页](https://github.com/Morris233/FinalKit/releases/tag/v0.5.0) 下载[通用指令包](https://github.com/Morris233/FinalKit/releases/download/v0.5.0/finalkit-instructions-v0.5.0.zip)。解压后，把 `FinalKit.txt` 全文粘贴到新对话。支持原生技能的平台可选 [Skill 安装包](https://github.com/Morris233/FinalKit/releases/download/v0.5.0/finalkit-skill-v0.5.0.zip)。
2. 上传已脱敏的课程资料，或粘贴章节片段。分批上传时先说“还没传完”。
3. 可以直接这样说。

> 后天考管理学，闭卷，目标 75 分。老师说重点是第二、四章，有名词解释、简答和案例分析。我传了课件、板书和去年的题。帮我整理一份能直接背的资料，再出几道题，答案放最后。

只要局部也可以说“把第四章改成闪卡”“只给开卷索引”或“先让我做题，暂时别给答案”。

## 输入与输出

可提供课件、PDF、Word、教材书目信息、板书照片、手写笔记、导图、聊天截图、旧卷、作业、测验或文字补充。识图、联网与附件范围取决于平台。旧版 PPT、DOC 可先在本地另存为新格式或 PDF。扫描页和复杂公式请附清晰截图。

默认合为一份复习资料，包含必背答案、几行复习顺序、分章要点、易混点、练习和解析。可按整份、单章或功能导出 Markdown、DOCX、PDF、HTML、TXT。无法生成文件时返回可复制文本。

## 功能

- 突击、常规、高分三档。按教师要求、独立材料重复、旧卷、作业测验、教材或大纲五类证据排序。S/A/B/C 与百分制只表示复习优先级。
- 覆盖文社教、经管、数学、计算机、工科、医学教学与思政，可按章节组合。
- 支持批改、错题再练、间隔回顾、思维导图、易混对比、答题模板、公式速查、考前 30 分钟速览和开卷索引。提供权重和学校规则后可换算卷面最低分。

## 安装与平台差异

普通使用无需配置 Python、单独账号或 API Key。Codex 项目可把完整 `finalkit/` 放入 `.agents/skills/` 后输入 `$finalkit`。ChatGPT 和 Claude.ai 的技能入口取决于权限。Gemini 和 DeepSeek 可用通用指令。详见[五个平台的步骤、官方依据和验证状态](adapters/README.md)。

源码入口为 [SKILL.md](skills/finalkit/SKILL.md)。在项目根目录运行 `python tools/package.py` 可生成两种安装包、通用文本和 ZIP 校验值。可选工具详见[命令指南](tools/README.md)。

## 案例

- [管理学输入](examples/management/input.md) → [完整预期输出](examples/management/expected.md)。老师指定三步，教材多出的两步单列。
- [高数判型与变式](examples/math.md)。先检查洛必达法则能否使用。

## 限制

本版不做押题、整套模拟考试、多科排程、网课抓取或音视频转写。模型可能误读公式或引用，重要内容请对照原件。反馈与掌握程度只在本轮维护，不自动创建提醒。见[验收记录](tests/RESULTS.md)。

## 隐私

请先去掉姓名、学号和聊天标识。宿主可能保存输入和文件。详见[隐私说明](PRIVACY.md)。

## 相关项目

[StudentWrite](https://github.com/Morris233/student-write) 帮助组织课程论证和修改作业。FinalKit 聚焦考前复习和练习订正。

## 贡献与许可

欢迎提交虚构样例和学科改进。见[贡献指南](CONTRIBUTING.md)、[更新日志](CHANGELOG.md)和 [MIT 许可证](LICENSE)。
