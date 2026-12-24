# AI Team

在 Codex 桌面客户端、Codex CLI 或 Orca 的本地 Codex 会话里，让 Kimi、Gemini 和国内 MiniMax 并行处理不同的文本任务。当前 Codex 会话负责拆分任务、复核和整合。运行时直接调用各家官方 CLI，无需启动 Orca。

## 使用

在 Codex 输入 `$ai-team`，在 Orca 的 Codex 会话中也可输入 `/ai-team`。

```text
$ai-team 只查询四家会员余量，不启动生成任务。
```

```text
$ai-team 请联合审查这份简报。Kimi 检查论证，Gemini 复核数字，MiniMax 整理关键事实。
请你核对三方结论并输出修订稿。
```

Codex 会把完成任务所需的文本发给相应厂商。先确认材料可以交给这些服务处理，避免发送密钥、个人身份资料和未获授权的文档。工作成员只接收主控提供的文本，每个成员每次最多 20,000 个字符。

## 安装

此版本在 macOS 上验证，使用 Python 3.11 或更高版本。先安装四个客户端并分别完成会员登录。

| 成员 | 本地命令 | 登录方式 |
| --- | --- | --- |
| Codex | 桌面客户端自带的 Codex 或 `codex` | 默认用户目录的 ChatGPT 个人会员 |
| Kimi | `kimi` | Kimi Code OAuth |
| Gemini | `agy` | Antigravity 的 Google OAuth |
| MiniMax | `mcode` | 国内 Token Plan，选择套餐支持的 MiniMax 模型 |

安装好 Git 后，在 Mac 终端运行以下命令即可首次安装，无需登录 GitHub。每位使用者都需要自己的 AI 会员账号。已有同名技能时请先核对版本，避免覆盖本地修改。

```sh
mkdir -p "$HOME/.agents/skills"
git clone https://github.com/Napoleoncqf/ai-team.git "$HOME/.agents/skills/ai-team"
mkdir -p "$HOME/.local/share/ai-team/checks"
chmod 700 "$HOME/.local/share/ai-team" "$HOME/.local/share/ai-team/checks"
python3 -m venv "$HOME/.local/share/ai-team/venv"
"$HOME/.local/share/ai-team/venv/bin/python" -m pip install -r "$HOME/.agents/skills/ai-team/requirements.txt"
python3 "$HOME/.agents/skills/ai-team/scripts/team.py" status
```

保持 `checks` 目录为空。若客户端首次使用时要求确认登录或信任工作目录，请进入这个空目录，手动打开对应的官方 CLI 并检查提示。完成后退出 CLI，再运行 `status`。在 Codex 新会话中选择技能。

## 额度与异常处理

- 子进程使用受限的环境变量列表，不继承 API Key。Codex 查验个人套餐，Gemini 关闭额外点数，MiniMax 要求国内 Token Plan，Kimi 使用托管登录。
- 任一可见额度窗口低于 10% 或无法验证时，暂停派发给该成员。主控未通过检查时不派发任何任务。检查依据是请求前的客户端读数，无法替代账单核对。若只允许套餐内用量，请同时在厂商账户中关闭可选的超额消费和自动充值。
- Kimi 和 MiniMax 的部分余量来自终端界面。客户端升级或语言变化可能影响解析。退出码非零时应先看 JSON 中每位成员的结果，避免重复派发已完成的任务。
- Google 返回地区限制后，脚本会暂停 Gemini。在确认服务恢复后，用 `$ai-team 复测 Gemini` 发出一次简短测试。答对后恢复派发。

## 本地测试

在仓库根目录执行以下命令。测试使用模拟账户和响应，不调用模型，也不需要真实会员。

```sh
"$HOME/.local/share/ai-team/venv/bin/python" -B -m unittest discover -s tests -v
```

具体分工和任务输入格式见 [SKILL.md](SKILL.md)。
