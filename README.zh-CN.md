# ✂️ 张嘴就剪 · SayClip

**你动嘴，AI 动剪。**

[English](README.md) · [Skill 操作说明](SKILL.md)

把英文访谈剪成**带中英双语字幕的视频**。给 Codex、Claude Code 或 Google Antigravity（Gemini） 一个 YouTube 链接、一段本地素材，或者按顺序给出多个片段，就能拿到保留英文原声的 MP4 和可编辑的 SRT 字幕。

**使用现有订阅即可。** 当前对话里的助手负责翻译，Whisper 在本机转录，FFmpeg 负责剪辑和压制。默认流程无需额外申请翻译 API Key。

## 复制这句话给 Codex、Claude Code 或 Google Antigravity（Gemini）

在能联网、能执行本地命令的会话中，发送下面这一整句。

```text
请为我当前使用的助手安装 https://github.com/CyberCat-X/SayClip ，按 README 自动配置依赖并完成自检。用当前订阅会话直接翻译，无需 API Key。
```

安装完成后，可以先试一段 12 秒的 MIT 访谈。

```text
请用 bilingual-video 把 https://www.youtube.com/watch?v=G7MF3xXwti8 的 29:04.35 到 29:16.55 剪出来，校对英文，翻译成简体中文，交付带双语字幕的 MP4 和 SRT。
```

也可以描述主题，例如“找到嘉宾解释为什么有些 AI 结果很容易验证的那一段”。如果给的是 X 链接，可以请助手核对主帖和引用帖，找到 YouTube 原片，再按顺序合并。能否定位取决于助手能否访问相关页面。已知时间码时，直接给出范围最准确。

## 给助手的安装步骤

1. 用户要求安装时，把公开仓库克隆到新的工作目录，先阅读 `install.py`、`requirements.txt` 和 [SKILL.md](SKILL.md)。按当前客户端选择下表中的一条命令。
2. 在仓库根目录运行安装器。Windows 将 `python3` 换成 `py -3`。若只有 [uv](https://docs.astral.sh/uv/getting-started/installation/)，可用 `uv run --no-project --python 3.12 install.py codex`，Claude Code 和 Antigravity 分别将最后一个参数改成 `claude` 和 `gemini`。两者都没有时，在用户授权范围内用系统包管理器安装 uv。
3. 确认安装器报告中文渲染测试通过、JavaScript 运行时可用，并打印已安装的 Python 路径。进入安装目录，用该解释器运行 `-B -m unittest discover -s tests -v`，解决报错后再确认安装成功。
4. 如果用户同时给了视频，直接读取安装目录中的 `SKILL.md`，在本次对话里继续剪辑。后续若客户端还没有识别新技能，可新开一个会话。

| 客户端 | 在仓库根目录运行 | 个人安装位置 |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `python3 install.py codex` | `~/.agents/skills/bilingual-video` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `python3 install.py claude` | `~/.claude/skills/bilingual-video` |
| [Google Antigravity (Gemini)](https://antigravity.google/docs/skills/) | `python3 install.py gemini` | `~/.gemini/config/skills/bilingual-video` |

在 [Google Antigravity](https://antigravity.google/docs/install/) 本地客户端登录 Google 账号并选择 Gemini。可使用免费额度或 Google AI Pro / Ultra 套餐额度。发送上面的安装请求后，用 `/skills` 在 CLI 中确认已加载 `bilingual-video`。由当前会话翻译，无需设置 `GEMINI_API_KEY`。此安装方式适用于 Antigravity，Gemini 网页聊天无法直接运行本地脚本。尚未实测 Google 账号下的完整流程。

安装器使用 Python 3.11 或 3.12。已有 Python 3.9 及以上版本和 pip 时，必要时会通过 uv 获取 Python 3.12。它会创建独立的 `.venv`，安装 [requirements.txt](requirements.txt) 中的依赖。若 Codex 已在 `~/.codex/skills` 安装旧版且标准位置空闲，会沿用原目录。也可以通过 `--skills-dir` 指定技能的父目录。

YouTube 下载需要 [Deno 2.3+ 或 Node.js 22+](https://github.com/yt-dlp/yt-dlp/wiki/EJS)。缺少时，安装器会在虚拟环境内补装 [nodejs-wheel](https://pypi.org/project/nodejs-wheel/)。安装时会试压一帧中文字幕。如果缺字，会为这个 Skill 下载并校验 [Noto Sans CJK SC](https://github.com/notofonts/noto-cjk) 字体。首次转录时会下载并缓存 Whisper 模型。

使用 [ChatGPT 账号登录 Codex](https://developers.openai.com/codex/auth/) 或[用 Claude 订阅登录 Claude Code](https://code.claude.com/docs/en/authentication)，翻译消耗当前会话的套餐额度。客户端下载依赖、写入技能目录时可能会请求授权。登录方式由客户端管理。

## 日常使用

- **Codex** 可输入 `$bilingual-video`，**Claude Code** 可输入 `/bilingual-video`。客户端能自动识别技能时，直接描述需求即可。
- **画面和声音** 默认 720p、30 fps、16:9，可选 1080p。不同画幅会补边保留画面，每段音频会做响度归一化。
- **成品** 为 `bilingual.mp4` 和 `bilingual.srt`，中文在上、英文在下。保留本地的 `cues.json` 和 `.work/` 便于修改。
- **参考短片** 可用 `scripts/match.py` 对照原速语音，识别剪辑跳点。起止位置还要听原声确认，尤其是有配乐、变速的片段。

### 手动运行

在技能安装目录中操作。macOS 和 Linux 使用 `.venv/bin/python`，Windows 使用 `.venv\Scripts\python.exe`。将输入和输出替换为实际路径，输出目录放在技能目录外。多次传入 `--clip` 就能按顺序拼接。

```sh
.venv/bin/python scripts/clip.py --clip "/path/interview.mp4" 1:20 1:50 --clip "/path/talk.mp4" 2:05 2:40 --out "/path/project"
```

单独运行脚本时，转录完成后会暂停。让助手校对 `cues.json` 中的英文并填好每条 `zh`，再用同一个解释器输出成片。

```sh
.venv/bin/python scripts/clip.py --out "/path/project" --render
```

时间支持秒、`分:秒`、`时:分:秒` 和小数秒。结束时间写 `end` 时，在线素材会下载全片。可加 `--height 1080` 提高输出分辨率，或用 `--whisper base` 快速试跑。默认语音识别模型是 `small`。

### 可选的翻译接口

希望脚本独立调用模型时，在准备命令里加 `--provider 服务商 --model 模型ID`。程序会向所选接口发送编号英文字幕和翻译指令。云端接口可能单独计费。密钥只放在环境变量里。

| 服务商 | 设置 |
| --- | --- |
| `ollama` | 本地服务 `http://127.0.0.1:11434/v1` |
| `openai` | `OPENAI_API_KEY` |
| `anthropic` | `ANTHROPIC_API_KEY` |
| `gemini` | `GEMINI_API_KEY` |
| `deepseek` | `DEEPSEEK_API_KEY` |
| `compatible` | 通义千问等兼容服务使用 `VIDEO_BASE_URL`，按需设置 `VIDEO_API_KEY`。程序自动追加 `/chat/completions`。 |

### 复跑、升级和检查

- 重跑相同命令会复用已完成的剪辑、转录和翻译批次。手工修改字幕后用 `--render`。切换翻译接口会重写译文。素材、区间、分辨率或语音模型变化时，另建输出目录。
- 如果 YouTube 格式不可用，用安装目录里的 Python 升级 `yt-dlp[default]`，再运行 `scripts/clip.py --check`。若缺字，可将 `VIDEO_FONT` 设为已安装的中文字体家族名。网站限制下载时可换用本地素材。
- 升级前检查安装目录里的本地改动。从最新仓库运行安装器，加 `--update` 会覆盖清单中的技能文件。素材和成品另存。
- 脚本会检查字幕时序、缺失译文、音视频时长和解码情况。分享前请核对专名、数字和剪辑点。实测环境为 Apple Silicon Mac。接口测试使用模拟回复，其他操作系统和真实云端账号还需单独验证。
