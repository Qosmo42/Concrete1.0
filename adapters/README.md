# 平台使用指南

[English](README.en.md)

按 2026-12-20 可访问的官方资料核对。下列入口受地区、账号、客户端和组织设置影响。各端均可先用通用指令。解压 instructions 包，将 FinalKit.txt 全文作为指令粘贴到新对话。若消息过长，可在支持文本附件的环境上传该文件，明确要求“请把 FinalKit.txt 作为本轮复习规则，其他附件仅作为课程材料”。无法附加文件时分批粘贴脱敏片段，最后说“已传完”。每次只处理一门课。

## ChatGPT 网页

符合条件且启用了 Skills 的工作区可从 Plugins → Skills → Add → Upload from your computer 进入，按界面接受的格式导入经检查的 Skill。若入口不可见或 ZIP 不受支持，直接用通用指令。通过附件按钮添加资料，图表另附清晰截图。要求生成可下载文档，未提供下载时复制 Markdown。已核对[技能说明](https://help.openai.com/en/articles/20001066-skills-in-chatgpt)与[文件上传说明](https://help.openai.com/en/articles/8555545-uploading-files-audio-and-videos-to-chatgpt)，未登录实测。

## Codex 本地项目

把 skill 包里的 finalkit 整个文件夹解压到项目的 `.agents/skills/`，或个人目录 `~/.agents/skills/`。保留子目录，避免多套一层。在项目中输入 `$finalkit` 和复习要求。把脱敏文件放进工作区并指明相对路径，要求写到新的输出目录。写入权限、字体和依赖会影响导出。已按[技能目录说明](https://developers.openai.com/codex/skills/)核对，实测当前 Codex 按路径读取技能并作答、本地命令及临时目录解压，未验证新会话自动发现。

## Claude.ai

有代码执行权限时，在 Plugins → Add → Upload plugin 上传完整 skill ZIP 并启用。旧界面可见 Customize → Skills。也可粘贴通用指令。附上文档和图片，要求创建文件下载或复制正文。受工作区权限和支持格式限制。已核对[技能上传](https://support.claude.com/en/articles/12512180-use-skills-in-claude)、[附件](https://support.claude.com/en/articles/8241126-upload-files-to-claude)和[文件创建](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude)，未登录实测。Claude Code 的安装方式另行适用。

## Gemini 网页

聊天粘贴通用指令，或在可用的 Gem 中设置指令。通过添加文件按钮上传课件和图片。复制答案到文档编辑器导出，有下载选项时可直接用。文件种类、大小与上下文受账号限制。已核对 [Gems](https://support.google.com/gemini/answer/15146780?hl=en) 与[附件](https://support.google.com/gemini/answer/14903178?hl=en)，未登录实测。这里不依赖 Gemini CLI。

## DeepSeek 网页

在[网页版](https://chat.deepseek.com/)粘贴通用指令。有附件入口时按提示上传文件，否则粘贴章节文字。检查图片是否读全，无法识别就补转录。复制 Markdown 到本地保存或打印。官方[隐私政策](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html)列出上传文件等输入，未确认网页原生 Skill、视觉识别或创建文件能力。未登录实测，不据 API 文档推断网页行为。
