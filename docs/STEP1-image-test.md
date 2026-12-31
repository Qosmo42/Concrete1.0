# 第 1 步：出图验证

2026-12-19，在这台 Mac 上实测。

## 结论

| 要验证的 | 结果 |
|---|---|
| `codex exec` 无界面出图 | ✅ 约 29 秒，退出码 0 |
| 拿到图片文件路径 | ✅ |
| 接着原会话重画 | ✅ 约 25 秒，只改了要求改的部分 |
| 把图片路径交给 `claude -p` | ✅ 约 2 秒，描述正确 |
| 指定生图模型、尺寸、质量 | ❌ 内置出图工具没有这些参数 |
| 和 ChatGPT 网页版用同一个生图模型 | ❌ 按官方文档，目前不是同一个 |

## 环境

- Codex：`codex-cli 0.179.0-alpha.5.1`，ChatGPT 账号登录。它不在 PATH 里，在 ChatGPT.app 内：
  `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`
- Claude Code：`2.1.352`，在 PATH 里

下面用 `$CODEX` 代表上面的 Codex 路径。

## 命令

### 1. 出图

```bash
$CODEX exec --json --skip-git-repo-check -s read-only -C "$PWD" -o last.txt \
  '$imagegen 用内置 image_gen 工具只生成一张图……' </dev/null
```

| 参数 | 作用 |
|---|---|
| `$imagegen`（写在提示词里） | 明确要求用出图技能 |
| `--json` | 输出逐行 JSON，第一行就有会话 id（`thread_id`） |
| `-s read-only` | 只读沙箱。出图不受影响，图片由 Codex 程序自己保存 |
| `--skip-git-repo-check` | 允许在非 git 目录运行 |
| `-o` | 最后一条回复写进文件 |
| `</dev/null` | 关掉标准输入，否则它可能一直等 |

### 2. 接原会话重画

```bash
$CODEX exec resume --json --skip-git-repo-check \
  -c 'sandbox_mode="read-only"' -c 'approval_policy="never"' \
  -o last.txt <thread_id> '不满意，请基于上一张图重画……' </dev/null
```

### 3. 让 Claude 读图

```bash
claude -p "读取图片文件 <绝对路径>，描述画面" --output-format json \
  --tools Read --allowedTools Read --permission-prompts none --strict-mcp-config </dev/null
```

Claude 的回答：「白色背景上，左边是一个红色圆形，右边是一个蓝色正方形。」

这里的 `--strict-mcp-config` 是为了测试时不加载 MCP。流水线里要用设计 MCP，**不能带这个参数**。

## 图片位置

`~/.codex/generated_images/<thread_id>/exec-<uuid>.png`

| | 项目内副本 | 尺寸 |
|---|---|---|
| 第一次 | [step1-v1.png](assets/step1-v1.png) | 1254×1254 |
| 重画 | [step1-v2.png](assets/step1-v2.png) | 1254×1254 |

## 生图模型查证

**Codex 内置出图：`gpt-image-2`。** [官方文档](https://learn.chatgpt.com/codex/image-generation)原文：「Built-in image generation uses gpt-image-2 and counts toward your general Codex usage limits.」本机程序里，生图接口旁边也只有 `gpt-image-2` 这一个内置模型名。

工具的全部参数只有四个：`prompt`、`transparent_background`、`referenced_image_paths`、`num_last_images_to_include`。测试时我在提示词里要求用 `gpt-image-2.6-flare`、1024×1024、medium 质量，都没有对应参数可传，实际得到 1254×1254。

**ChatGPT 网页版：Images 2.6**，2026-11-04 发布（[发布说明](https://help.openai.com/en/articles/6825453-chatgpt-release-notes)）。OpenAI 没公布网页版对应的具体模型 id。

**还不能完全确定的：**
- 图片自带的来源信息只写了 `gpt-image`，没有版本号，所以无法从图片本身证明用的是哪一版。
- OpenAI 的 Images 2.5 [公告](https://openai.com/index/introducing-chatgpt-images-2-5/)说该版也面向 Codex 用户推出，和上面的 Codex 文档不一致。这里以 Codex 文档和本机程序为准。

**要固定模型，目前查到的办法是 API Key。** [图片接口](https://developers.openai.com/api/docs/guides/image-generation)可以指定 `gpt-image-2.6-sunburst` 或 `gpt-image-2.6-flare`、尺寸和质量，按量付费。本次没有测试。

## 遇到的问题

1. **`codex` 命令找不到。** 它在 ChatGPT.app 里。适配器要会自己找，不能只看 PATH。
2. **`--json` 输出里没有图片路径。** 出图事件只说「完成」。可靠做法：用 `thread_id` 找到对应文件夹，比较运行前后多出来的文件。重画的图在同一个文件夹，所以不能直接取「唯一的一张」。
3. **`claude -p` 默认读不了项目外的图片。** 不加 `--allowedTools Read` 时，读取被自动拒绝，**但退出码仍是 0**。适配器要检查 JSON 里的 `permission_denials`，不能只看退出码。
4. **`--allowedTools Read` 放得偏宽**，项目外的文件也能读。流水线里更稳妥的是先把图复制到项目内再交给 Claude（尚未测试）。
5. **`codex exec resume` 没有 `-s` 参数**，沙箱要用 `-c` 设。帮助里把 `-c` 标为已弃用，以后升级可能要改。
6. **第一次运行有一条审批警告**（无界面模式会直接拒绝审批请求），没影响出图。第二次加了 `approval_policy="never"`，警告消失。
7. **出图更耗额度。** 官方文档说平均比同类对话快 3–5 倍消耗额度。

## 没有动的东西

- 没有修改全局配置：`~/.codex/config.toml` 和 `~/.claude/settings.json` 在重画和读图测试后校验值与之前一致。
- 两个命令行照常在自己的目录里留下了这次的会话记录和图片。
- 没有读取任何登录令牌。
